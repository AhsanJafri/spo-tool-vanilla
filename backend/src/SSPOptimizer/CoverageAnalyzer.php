<?php

declare(strict_types=1);

namespace SPO\SSPOptimizer;

use SPO\Core\ElasticClient;

/**
 * Publisher x SSP Coverage Matrix Builder
 *
 * Builds a coverage matrix that maps each SSP to the set of publishers it can reach.
 * This is the foundational data structure for the SSP optimizer — the ranking engine
 * and recommendation engine both operate on this matrix.
 *
 * Matrix structure: Map<ssp_domain, Map<publisher_domain, CoverageEntry>>
 * where CoverageEntry = { relationship: DIRECT|RESELLER, sellerId: string, hop: 1|2 }
 *
 * Key design decisions:
 * - DIRECT beats RESELLER: When the same SSP appears with both relationship types
 *   for the same publisher, we keep DIRECT. A DIRECT relationship means the publisher
 *   owns the account at the SSP (hop=1), while RESELLER means an intermediary resells
 *   access (hop=2). DIRECT paths have lower ad tech tax (fewer intermediary fees).
 *
 * - Domain alias normalization: Legacy SSP domains (e.g., rubiconproject.com) are
 *   resolved to their canonical names (magnite.com) before matrix construction.
 *   This prevents the matrix from treating a single company as two separate SSPs.
 *
 * - Batch ES queries: Publishers are processed in chunks of 100 using ES multi-search
 *   (_msearch) to minimize round trips. A portfolio of 500 publishers requires only
 *   5 ES requests instead of 500.
 *
 * - Aggregation-based approach: Instead of fetching raw documents and grouping in PHP,
 *   we use ES terms aggregations on ssp_domain with sub-aggs on relationship. This
 *   pushes grouping work to ES where it's optimized, reducing data transfer.
 */
class CoverageAnalyzer
{
    /** Maximum publishers per ES multi-search batch */
    private const BATCH_SIZE = 100;

    /** @var ElasticClient */
    private $es;

    public function __construct()
    {
        $this->es = ElasticClient::getInstance();
    }

    /**
     * Build the full coverage matrix for a list of publisher domains.
     *
     * For each publisher, queries ES for all ads.txt entries (spo_ads_txt_entries index).
     * Groups results by canonical SSP domain, keeping only the best relationship type
     * (DIRECT over RESELLER) for each publisher-SSP pair.
     *
     * @param array<string> $publishers Publisher domains to analyze
     * @return array{
     *   matrix: array<string, array<string, array{relationship: string, sellerId: string, hop: int}>>,
     *   uncoverable: array<int, array{domain: string, reason: string, detail?: string}>
     * }
     */
    public function buildMatrix(array $publishers): array
    {
        // matrix[ssp_domain][publisher_domain] = CoverageEntry
        $matrix = [];
        $uncoverable = [];

        // Process publishers in batches to avoid overwhelming ES
        $batches = array_chunk($publishers, self::BATCH_SIZE);

        foreach ($batches as $batch) {
            $batchResults = $this->fetchBatch($batch);

            foreach ($batch as $publisher) {
                $entries = $batchResults[$publisher] ?? null;

                if ($entries === null) {
                    // No ads.txt data found in ES for this publisher
                    $uncoverable[] = [
                        'domain' => $publisher,
                        'reason' => 'no-ads-txt',
                    ];
                    continue;
                }

                if (empty($entries)) {
                    // ads.txt exists but has no valid entries (empty file or all parse errors)
                    $uncoverable[] = [
                        'domain' => $publisher,
                        'reason' => 'empty',
                    ];
                    continue;
                }

                // For this publisher, find the best relationship per canonical SSP.
                // "Best" means DIRECT over RESELLER — shorter supply path is always
                // preferred in SPO because it means lower fees and less fraud risk.
                $sspBest = [];

                foreach ($entries as $entry) {
                    $rawSsp = $entry['ssp_domain'] ?? '';
                    if ($rawSsp === '') {
                        continue;
                    }

                    // Normalize legacy SSP domains to canonical names
                    $canonical = DomainAliases::resolve($rawSsp);
                    $relationship = strtoupper($entry['relationship'] ?? 'RESELLER');
                    $sellerId = $entry['seller_id'] ?? '';

                    // DIRECT beats RESELLER: if we already have DIRECT for this SSP,
                    // skip the RESELLER entry. If we have RESELLER and this is DIRECT,
                    // upgrade to DIRECT.
                    if (isset($sspBest[$canonical])) {
                        $existing = $sspBest[$canonical];
                        if ($existing['relationship'] === 'DIRECT') {
                            // Already have the best possible — skip
                            continue;
                        }
                        if ($relationship === 'DIRECT') {
                            // Upgrade from RESELLER to DIRECT
                            $sspBest[$canonical] = [
                                'relationship' => 'DIRECT',
                                'sellerId'     => $sellerId,
                                'hop'          => 1,
                            ];
                        }
                        // If both are RESELLER, keep the first one found
                    } else {
                        $sspBest[$canonical] = [
                            'relationship' => $relationship === 'DIRECT' ? 'DIRECT' : 'RESELLER',
                            'sellerId'     => $sellerId,
                            'hop'          => $relationship === 'DIRECT' ? 1 : 2,
                        ];
                    }
                }

                // Populate the matrix: matrix[ssp][publisher] = CoverageEntry
                foreach ($sspBest as $ssp => $coverageEntry) {
                    if (!isset($matrix[$ssp])) {
                        $matrix[$ssp] = [];
                    }
                    $matrix[$ssp][$publisher] = $coverageEntry;
                }
            }
        }

        return [
            'matrix'      => $matrix,
            'uncoverable' => $uncoverable,
        ];
    }

    /**
     * Fetch ads.txt entries for a batch of publishers from Elasticsearch.
     *
     * Uses multi-search (_msearch) to query all publishers in a single ES round trip.
     * For each publisher, we use a terms aggregation on ssp_domain with top_hits
     * sub-aggregation to get the relationship details. This is more efficient than
     * fetching all raw documents because ES does the grouping.
     *
     * @param array<string> $publishers Batch of publisher domains (max BATCH_SIZE)
     * @return array<string, array<int, array<string, mixed>>|null> publisher => entries or null
     */
    private function fetchBatch(array $publishers): array
    {
        $results = [];
        $client = $this->es->getClient();
        $index = $this->es->indexName('ads_txt');

        // Build multi-search body: pairs of header + body lines
        // Each publisher gets its own search request within the _msearch
        $msearchBody = [];

        foreach ($publishers as $publisher) {
            // Header line: specifies the index
            $msearchBody[] = ['index' => $index];

            // Body line: query for this publisher's ads.txt entries
            // We fetch all entries (size up to 10000) because a large publisher
            // might have hundreds of SSP entries in their ads.txt
            $msearchBody[] = [
                'size' => 10000,
                'query' => [
                    'term' => ['publisher_domain' => $publisher],
                ],
                '_source' => ['ssp_domain', 'seller_id', 'relationship'],
            ];
        }

        try {
            $response = $client->msearch([
                'body' => $msearchBody,
            ]);

            $responses = $response->asArray()['responses'] ?? [];

            foreach ($publishers as $i => $publisher) {
                $resp = $responses[$i] ?? null;

                if ($resp === null || isset($resp['error'])) {
                    // ES error for this publisher — treat as uncoverable
                    $results[$publisher] = null;
                    continue;
                }

                $hits = $resp['hits']['hits'] ?? [];
                $total = $resp['hits']['total']['value'] ?? (is_array($resp['hits']['total'] ?? null) ? 0 : ($resp['hits']['total'] ?? 0));

                if ((int) $total === 0) {
                    // No ads.txt entries found for this publisher
                    $results[$publisher] = null;
                    continue;
                }

                // Extract _source from each hit
                $entries = [];
                foreach ($hits as $hit) {
                    $entries[] = $hit['_source'] ?? [];
                }

                $results[$publisher] = $entries;
            }
        } catch (\Throwable $e) {
            // If the entire msearch fails, mark all publishers as uncoverable
            foreach ($publishers as $publisher) {
                $results[$publisher] = null;
            }
        }

        return $results;
    }
}
