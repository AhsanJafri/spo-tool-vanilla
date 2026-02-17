<?php

declare(strict_types=1);

namespace SPO\ChainWalker;

use SPO\Core\ElasticClient;

/**
 * SSP-Mode Chain Walker (Reverse Lookup)
 *
 * While the standard HopTraversal walks FORWARD from a publisher:
 *   Publisher → SSP → Intermediary → ...
 *
 * The SSP chain walker goes in REVERSE — starting from an SSP and finding:
 *   1. All publishers that authorize this SSP in their ads.txt (upstream)
 *   2. All intermediary chains downstream from this SSP (downstream)
 *
 * Use cases:
 *   - "Which publishers use Google AdX?" — query all ads.txt entries where ssp_domain = google.com
 *   - "What does Google's reseller network look like?" — trace downstream from sellers.json
 *   - SSP health dashboard — see how many publishers authorize you, and how many have issues
 *
 * The reverse lookup is done by querying spo_ads_txt_entries WHERE ssp_domain = X
 * instead of the normal WHERE publisher_domain = X.
 *
 * This produces two sets of hops:
 *   - Upstream hops (direction='upstream'): publisher → SSP connections
 *   - Downstream hops (direction='downstream'): SSP → intermediary chains
 *
 * @see HopTraversal for the forward (publisher) mode implementation
 */
class SspChainWalker
{
    /**
     * Maximum publishers to include in the trace.
     * Large SSPs like Google may have 100k+ publishers — we limit
     * to keep response times reasonable and the graph renderable.
     */
    private const MAX_PUBLISHERS = 500;

    /**
     * Maximum intermediary hops to follow downstream from the SSP.
     * Matches the forward-mode MAX_HOPS.
     */
    private const MAX_DOWNSTREAM_HOPS = 5;

    /**
     * Maximum sellers.json entries to process per intermediary domain.
     */
    private const MAX_SELLERS_PER_DOMAIN = 10000;

    /** @var ElasticClient */
    private $es;

    /** @var array<string, array<string, array>|null> sellers.json cache (domain → entries) */
    private $sellersJsonCache = [];

    /** @var array<string, true> Visited domains tracker */
    private $visitedDomains = [];

    /** @var array{ads_txt_fetched: int, sellers_json_fetched: int, cache_hits: int, errors: int} */
    private $fetchStats = [
        'ads_txt_fetched' => 0,
        'sellers_json_fetched' => 0,
        'cache_hits' => 0,
        'errors' => 0,
    ];

    /** @var string[] */
    private $errors = [];

    public function __construct(ElasticClient $es)
    {
        $this->es = $es;
    }

    /**
     * Walk the supply chain starting from an SSP domain (reverse mode).
     *
     * Algorithm:
     *   1. Query spo_ads_txt_entries WHERE ssp_domain = X to find all publishers
     *      that authorize this SSP. This gives us the "upstream" view.
     *
     *   2. For each publisher+seller_id pair, cross-reference against the SSP's
     *      sellers.json to classify the connection (VALID, MISMATCH, etc.)
     *
     *   3. Query the SSP's sellers.json for INTERMEDIARY/BOTH entries to discover
     *      downstream intermediary chains.
     *
     *   4. Follow intermediary chains recursively (like forward mode hop 3+).
     *
     * @param string $sspDomain Normalized SSP domain
     * @return array{
     *   hops: array<int, array>,
     *   errors: string[],
     *   fetch_stats: array,
     *   owner_domain: string|null
     * }
     */
    public function walkSsp(string $sspDomain): array
    {
        // Reset state
        $this->sellersJsonCache = [];
        $this->visitedDomains = [];
        $this->fetchStats = [
            'ads_txt_fetched' => 0,
            'sellers_json_fetched' => 0,
            'cache_hits' => 0,
            'errors' => 0,
        ];
        $this->errors = [];

        $hops = [];
        $this->visitedDomains[$sspDomain] = true;

        // ─── Step 1: Find all publishers that authorize this SSP ─────
        //
        // Reverse lookup: instead of "which SSPs does publisher X use?",
        // we ask "which publishers use SSP X?". This is the key difference
        // between publisher mode and SSP mode.
        $adsTxtEntries = $this->getAdsTxtEntriesForSsp($sspDomain);
        $this->fetchStats['ads_txt_fetched']++;

        if (empty($adsTxtEntries)) {
            $this->errors[] = "No publishers found authorizing SSP {$sspDomain} in ads.txt";
            return [
                'hops' => [],
                'errors' => $this->errors,
                'fetch_stats' => $this->fetchStats,
                'owner_domain' => null,
            ];
        }

        // ─── Step 2: Load the SSP's sellers.json ─────────────────────
        //
        // We need the SSP's sellers.json to cross-reference each publisher's
        // ads.txt entry. This tells us if the SSP acknowledges each publisher.
        $this->loadSellersJsonForDomain($sspDomain);

        // ─── Step 3: Process upstream — publishers → SSP ─────────────
        //
        // Group ads.txt entries by publisher domain to process per-publisher.
        $entriesByPublisher = [];
        foreach ($adsTxtEntries as $entry) {
            $pubDomain = strtolower(trim((string) ($entry['publisher_domain'] ?? '')));
            if ($pubDomain !== '') {
                $entriesByPublisher[$pubDomain][] = $entry;
            }
        }

        // Process each publisher's connections to this SSP
        foreach ($entriesByPublisher as $publisherDomain => $entries) {
            $ownerDomain = null;
            // Extract OWNERDOMAIN for this publisher if available
            foreach ($entries as $entry) {
                if (!empty($entry['owner_domain'])) {
                    $ownerDomain = strtolower(trim((string) $entry['owner_domain']));
                    break;
                }
            }

            foreach ($entries as $entry) {
                $relationship = strtoupper(trim((string) ($entry['relationship'] ?? '')));
                $sellerId = (string) ($entry['seller_id'] ?? '');

                $sellersJsonEntry = $this->lookupSellerEntry($sspDomain, $sellerId);
                $sellersJsonAvailable = $this->isSellersJsonAvailable($sspDomain);

                // Classify based on relationship type — same logic as forward mode
                if ($relationship === 'DIRECT') {
                    $classification = BreakClassifier::classifyDirect(
                        $sellersJsonEntry,
                        $sellersJsonAvailable,
                        $ownerDomain ?? $publisherDomain
                    );
                    $hopNumber = 1;
                } else {
                    $classification = BreakClassifier::classifyReseller(
                        $sellersJsonEntry,
                        $sellersJsonAvailable
                    );
                    $hopNumber = 2;
                }

                // Upstream hop: publisher → SSP
                // Direction is 'upstream' because we're looking at inbound connections
                $hops[] = [
                    'hop' => $hopNumber,
                    'from_domain' => $publisherDomain,
                    'to_domain' => $sspDomain,
                    'seller_id' => $sellerId,
                    'ads_txt_relationship' => $relationship ?: 'RESELLER',
                    'sellers_json_seller_type' => $classification['seller_type'],
                    'break_type' => $classification['break_type'],
                    'is_confidential' => $classification['is_confidential'],
                    'direction' => 'upstream',
                ];
            }
        }

        // ─── Step 4: Process downstream — SSP → intermediaries ───────
        //
        // Look at the SSP's sellers.json for INTERMEDIARY and BOTH entries.
        // These represent the SSP's downstream reseller/intermediary network.
        // We follow these chains just like the forward mode does at hop 3+.
        $hopQueue = [];
        $sellersEntries = $this->sellersJsonCache[$sspDomain] ?? [];

        if (is_array($sellersEntries)) {
            foreach ($sellersEntries as $sellerIdKey => $seller) {
                $sellerType = strtoupper((string) ($seller['seller_type'] ?? ''));
                if ($sellerType !== BreakClassifier::SELLER_INTERMEDIARY && $sellerType !== BreakClassifier::SELLER_BOTH) {
                    continue;
                }

                $sellerDomain = strtolower(trim((string) ($seller['domain'] ?? '')));
                if ($sellerDomain === '' || isset($this->visitedDomains[$sellerDomain])) {
                    continue;
                }

                $hopQueue[] = [
                    'from_domain' => $sspDomain,
                    'from_seller_id' => (string) $sellerIdKey,
                    'to_domain' => $sellerDomain,
                    'hop' => 3,
                ];
            }
        }

        // ─── Step 5: Follow downstream intermediary chains ───────────
        //
        // Same recursive pattern as forward mode hop 3+, but all edges
        // are marked direction='downstream'.
        $currentHop = 3;

        while ($currentHop <= self::MAX_DOWNSTREAM_HOPS) {
            $currentItems = array_filter($hopQueue, function (array $item) use ($currentHop) {
                return $item['hop'] === $currentHop;
            });
            if (empty($currentItems)) {
                break;
            }

            $hopQueue = array_values(array_filter($hopQueue, function (array $item) use ($currentHop) {
                return $item['hop'] !== $currentHop;
            }));

            // Deduplicate by toDomain
            $seenDomains = [];
            $dedupedItems = [];
            foreach ($currentItems as $item) {
                $domain = strtolower($item['to_domain']);
                if (!isset($seenDomains[$domain])) {
                    $seenDomains[$domain] = true;
                    $dedupedItems[] = $item;
                }
            }

            // Pre-fetch sellers.json
            foreach ($dedupedItems as $item) {
                $domain = strtolower($item['to_domain']);
                if (!isset($this->sellersJsonCache[$domain])) {
                    $this->loadSellersJsonForDomain($domain);
                }
            }

            foreach ($dedupedItems as $item) {
                $toDomain = strtolower($item['to_domain']);
                $this->visitedDomains[$toDomain] = true;

                $sellersJsonAvailable = $this->isSellersJsonAvailable($toDomain);
                $classification = BreakClassifier::classifyIntermediaryHop($sellersJsonAvailable);

                // Downstream hop: SSP/intermediary → next intermediary
                $hops[] = [
                    'hop' => $currentHop,
                    'from_domain' => $item['from_domain'],
                    'to_domain' => $toDomain,
                    'seller_id' => $item['from_seller_id'],
                    'ads_txt_relationship' => 'RESELLER',
                    'sellers_json_seller_type' => $classification['seller_type'],
                    'break_type' => $classification['break_type'],
                    'is_confidential' => $classification['is_confidential'],
                    'direction' => 'downstream',
                ];

                if (!$sellersJsonAvailable) {
                    continue;
                }

                // Follow further intermediaries
                $domainSellers = $this->sellersJsonCache[$toDomain] ?? [];
                if (!is_array($domainSellers)) {
                    continue;
                }

                foreach ($domainSellers as $sId => $seller) {
                    $sType = strtoupper((string) ($seller['seller_type'] ?? ''));
                    if ($sType !== BreakClassifier::SELLER_INTERMEDIARY && $sType !== BreakClassifier::SELLER_BOTH) {
                        continue;
                    }

                    $sDomain = strtolower(trim((string) ($seller['domain'] ?? '')));
                    if ($sDomain === '' || isset($this->visitedDomains[$sDomain])) {
                        continue;
                    }

                    if ($currentHop < self::MAX_DOWNSTREAM_HOPS) {
                        $hopQueue[] = [
                            'from_domain' => $toDomain,
                            'from_seller_id' => (string) $sId,
                            'to_domain' => $sDomain,
                            'hop' => $currentHop + 1,
                        ];
                    }
                }
            }

            $currentHop++;
        }

        return [
            'hops' => $hops,
            'errors' => $this->errors,
            'fetch_stats' => $this->fetchStats,
            'owner_domain' => null,
        ];
    }

    /**
     * Find all ads.txt entries that authorize a given SSP domain.
     *
     * This is the REVERSE lookup: instead of "publisher's authorized SSPs",
     * we find "all publishers that authorize this SSP".
     *
     * @param string $sspDomain SSP domain to search for
     * @return array<int, array<string, mixed>> ads.txt entries referencing this SSP
     */
    private function getAdsTxtEntriesForSsp(string $sspDomain): array
    {
        $query = ElasticClient::boolQuery()
            ->filter(ElasticClient::termQuery('ssp_domain', $sspDomain))
            ->build();

        $response = $this->es->search('ads_txt', $query, self::MAX_PUBLISHERS);
        return ElasticClient::extractHits($response);
    }

    /**
     * Load sellers.json entries for a domain into cache.
     *
     * @param string $domain SSP or intermediary domain
     */
    private function loadSellersJsonForDomain(string $domain): void
    {
        if (isset($this->sellersJsonCache[$domain])) {
            $this->fetchStats['cache_hits']++;
            return;
        }

        try {
            $query = ElasticClient::boolQuery()
                ->filter(ElasticClient::termQuery('ssp_domain', $domain))
                ->build();

            $response = $this->es->search('sellers_json', $query, self::MAX_SELLERS_PER_DOMAIN);
            $hits = ElasticClient::extractHits($response);

            $indexed = [];
            foreach ($hits as $hit) {
                $sellerId = (string) ($hit['seller_id'] ?? '');
                if ($sellerId !== '') {
                    $indexed[$sellerId] = $hit;
                }
            }

            $this->fetchStats['sellers_json_fetched']++;
            $this->sellersJsonCache[$domain] = !empty($indexed) ? $indexed : null;
        } catch (\Throwable $e) {
            $this->fetchStats['errors']++;
            $this->sellersJsonCache[$domain] = null;
        }
    }

    /**
     * Look up a seller entry in cached sellers.json data.
     *
     * @param string $sspDomain SSP domain
     * @param string $sellerId Seller ID
     * @return array|null Matching entry or null
     */
    private function lookupSellerEntry(string $sspDomain, string $sellerId): ?array
    {
        $entries = $this->sellersJsonCache[$sspDomain] ?? null;
        if ($entries === null) {
            return null;
        }
        return $entries[$sellerId] ?? null;
    }

    /**
     * Check if sellers.json data exists for a domain.
     *
     * @param string $domain Domain to check
     * @return bool True if sellers.json data was found
     */
    private function isSellersJsonAvailable(string $domain): bool
    {
        return isset($this->sellersJsonCache[$domain]) && $this->sellersJsonCache[$domain] !== null;
    }

    /**
     * Get fetch stats.
     *
     * @return array{ads_txt_fetched: int, sellers_json_fetched: int, cache_hits: int, errors: int}
     */
    public function getFetchStats(): array
    {
        return $this->fetchStats;
    }
}
