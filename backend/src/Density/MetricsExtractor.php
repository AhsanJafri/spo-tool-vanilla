<?php

declare(strict_types=1);

namespace SPO\Density;

use SPO\Core\ElasticClient;

/**
 * Density Metrics Extractor
 *
 * Extracts ads.txt density metrics from Elasticsearch using aggregations.
 * This avoids loading individual documents — ES computes the counts
 * server-side and returns just the summary numbers.
 *
 * For a publisher with 5000 ads.txt entries, this approach transfers ~2KB
 * of aggregation results instead of ~500KB of raw documents.
 *
 * The extracted metrics feed directly into ScoringEngine::score().
 */
class MetricsExtractor
{
    private ElasticClient $es;

    public function __construct(ElasticClient $es)
    {
        $this->es = $es;
    }

    /**
     * Extract density metrics for a single publisher domain.
     *
     * Uses a single ES query with aggregations to compute all metrics
     * server-side. The query fetches zero documents (size: 0) because
     * we only need the aggregation results.
     *
     * Aggregation strategy:
     * - value_count on seller_id → totalEntries
     * - terms on relationship → directCount / resellerCount split
     * - nested terms on ssp_domain under each relationship → domain lists
     * - cardinality on ssp_domain → uniqueSSPs (approximate but fast)
     *
     * @param string $domain Publisher domain (already normalized)
     * @return array{
     *   totalEntries: int,
     *   directCount: int,
     *   resellerCount: int,
     *   directPct: int,
     *   uniqueSSPs: int,
     *   directDomains: string[],
     *   resellerDomains: string[]
     * } Metrics ready for ScoringEngine
     */
    public function extractForDomain(string $domain): array
    {
        $body = [
            'query' => [
                'term' => ['publisher_domain' => $domain],
            ],
            'size' => 0,
            'aggs' => [
                // Total ads.txt entry count for this publisher
                'total_entries' => [
                    'value_count' => ['field' => 'seller_id'],
                ],
                // Breakdown by relationship type (DIRECT / RESELLER)
                // with nested SSP domain lists for each type
                'by_relationship' => [
                    'terms' => ['field' => 'relationship'],
                    'aggs' => [
                        'domains' => [
                            'terms' => [
                                'field' => 'ssp_domain',
                                'size' => 10000,
                            ],
                        ],
                    ],
                ],
                // Distinct SSP count — cardinality uses HyperLogLog,
                // which is approximate but handles 100k+ unique values
                // with <2% error while using constant memory
                'unique_ssps' => [
                    'cardinality' => ['field' => 'ssp_domain'],
                ],
            ],
        ];

        $response = $this->es->search('ads_txt', $body, 0);

        return $this->parseAggregations($response);
    }

    /**
     * Build an ES query body for a single domain's metrics extraction.
     *
     * Separated from extractForDomain() so BatchProcessor can collect
     * multiple query bodies for _msearch without duplicating the
     * aggregation structure.
     *
     * @param string $domain Publisher domain
     * @return array{index: string, body: array} Header + body for msearch
     */
    public function buildQueryForDomain(string $domain): array
    {
        return [
            'index' => $this->es->indexName('ads_txt'),
            'body' => [
                'query' => [
                    'term' => ['publisher_domain' => $domain],
                ],
                'size' => 0,
                'aggs' => [
                    'total_entries' => [
                        'value_count' => ['field' => 'seller_id'],
                    ],
                    'by_relationship' => [
                        'terms' => ['field' => 'relationship'],
                        'aggs' => [
                            'domains' => [
                                'terms' => [
                                    'field' => 'ssp_domain',
                                    'size' => 10000,
                                ],
                            ],
                        ],
                    ],
                    'unique_ssps' => [
                        'cardinality' => ['field' => 'ssp_domain'],
                    ],
                ],
            ],
        ];
    }

    /**
     * Parse ES aggregation response into the metrics array.
     *
     * Handles the nested bucket structure from the by_relationship
     * terms aggregation to split SSP domains into DIRECT vs RESELLER lists.
     *
     * @param array<string, mixed> $response Raw ES search response
     * @return array{
     *   totalEntries: int,
     *   directCount: int,
     *   resellerCount: int,
     *   directPct: int,
     *   uniqueSSPs: int,
     *   directDomains: string[],
     *   resellerDomains: string[]
     * }
     */
    public function parseAggregations(array $response): array
    {
        $aggs = $response['aggregations'] ?? [];

        $totalEntries = (int) ($aggs['total_entries']['value'] ?? 0);
        $uniqueSSPs   = (int) ($aggs['unique_ssps']['value'] ?? 0);

        $directCount    = 0;
        $resellerCount  = 0;
        $directDomains  = [];
        $resellerDomains = [];

        // Parse the by_relationship terms aggregation buckets.
        // Each bucket has key = "DIRECT" or "RESELLER" and contains
        // doc_count + nested domains terms agg.
        $relationshipBuckets = $aggs['by_relationship']['buckets'] ?? [];

        foreach ($relationshipBuckets as $bucket) {
            $key      = strtoupper($bucket['key'] ?? '');
            $docCount = (int) ($bucket['doc_count'] ?? 0);

            // Extract SSP domain names from the nested terms aggregation
            $domainBuckets = $bucket['domains']['buckets'] ?? [];
            $domainList = array_map(
                fn(array $b) => $b['key'],
                $domainBuckets
            );
            sort($domainList);

            if ($key === 'DIRECT') {
                $directCount   = $docCount;
                $directDomains = $domainList;
            } elseif ($key === 'RESELLER') {
                $resellerCount   = $docCount;
                $resellerDomains = $domainList;
            }
        }

        // directPct: what percentage of entries are DIRECT relationships.
        // Higher = healthier — the publisher owns the account, not a reseller.
        $directPct = $totalEntries > 0
            ? (int) round(($directCount / $totalEntries) * 100)
            : 0;

        return [
            'totalEntries'    => $totalEntries,
            'directCount'     => $directCount,
            'resellerCount'   => $resellerCount,
            'directPct'       => $directPct,
            'uniqueSSPs'      => $uniqueSSPs,
            'directDomains'   => $directDomains,
            'resellerDomains' => $resellerDomains,
        ];
    }
}
