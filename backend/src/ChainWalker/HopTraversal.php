<?php

declare(strict_types=1);

namespace SPO\ChainWalker;

use SPO\Core\ElasticClient;

/**
 * Multi-Hop Chain Traversal Engine
 *
 * Walks the supply chain from a publisher domain through up to MAX_HOPS
 * levels of SSP and intermediary connections. This is the core algorithm
 * that traces how ad impressions flow from publisher to final buyer.
 *
 * The supply chain works like this (simplified):
 *
 *   Publisher → SSP (DIRECT/RESELLER) → Intermediary → Intermediary → ... → DSP
 *
 * We trace left-to-right by:
 *   1. Reading the publisher's ads.txt to find authorized SSPs
 *   2. Cross-referencing each SSP's sellers.json to verify the relationship
 *   3. Following intermediary chains discovered in sellers.json
 *
 * Hop structure mirrors the frontend chainWalker.ts exactly:
 *   - Hop 1: Publisher DIRECT entries (publisher owns SSP account)
 *   - Hop 2: Publisher RESELLER entries (publisher authorized via intermediary)
 *   - Hop 3+: Intermediary chains discovered from sellers.json
 *
 * Data sources:
 *   - spo_ads_txt_entries: Publisher authorization declarations
 *   - spo_sellers_json_entries: SSP transparency declarations
 *
 * @see https://iabtechlab.com/ads-txt/
 * @see https://iabtechlab.com/sellers-json/
 */
class HopTraversal
{
    /**
     * Maximum number of hops to follow in the chain.
     * Matches the frontend MAX_HOPS = 5.
     *
     * Why 5? The IAB SupplyChain Object (schain) spec recommends that
     * supply chains should be short. In practice:
     *   - Hop 1-2: Direct publisher-SSP relationships (most paths)
     *   - Hop 3-4: One or two intermediary layers (common in programmatic)
     *   - Hop 5: Deep intermediary chains (rare, often indicates inefficiency)
     *
     * Going beyond 5 hops risks infinite loops (circular intermediary references)
     * and diminishing returns (chains that long are usually problematic).
     */
    private const MAX_HOPS = 5;

    /**
     * Maximum number of ads.txt entries to process per publisher.
     * Safety limit to prevent runaway queries on publishers with
     * enormous ads.txt files (some have 10,000+ lines).
     */
    private const MAX_ADS_TXT_ENTRIES = 5000;

    /**
     * Maximum number of sellers.json entries to fetch per SSP.
     * Some large SSPs (e.g., Google) have hundreds of thousands of
     * sellers. We limit the lookup to keep response times reasonable.
     */
    private const MAX_SELLERS_PER_SSP = 10000;

    /** @var ElasticClient */
    private $es;

    /**
     * Cache of sellers.json entries keyed by SSP domain.
     * Each entry is: domain => [seller_id => sellers_json_entry, ...]
     *
     * null value means the domain was queried but has no sellers.json data.
     * Missing key means the domain hasn't been queried yet.
     *
     * @var array<string, array<string, array>|null>
     */
    private $sellersJsonCache = [];

    /**
     * Set of domains already visited to prevent infinite loops.
     * Intermediary chains can be circular (A → B → C → A).
     *
     * @var array<string, true>
     */
    private $visitedDomains = [];

    /**
     * Stats tracking for the trace operation.
     *
     * @var array{ads_txt_fetched: int, sellers_json_fetched: int, cache_hits: int, errors: int}
     */
    private $fetchStats = [
        'ads_txt_fetched' => 0,
        'sellers_json_fetched' => 0,
        'cache_hits' => 0,
        'errors' => 0,
    ];

    /** @var string[] Error messages encountered during traversal */
    private $errors = [];

    public function __construct(ElasticClient $es)
    {
        $this->es = $es;
    }

    /**
     * Walk the supply chain starting from a publisher domain.
     *
     * This is the main entry point. It:
     *   1. Fetches all ads.txt entries for the publisher from Elasticsearch
     *   2. Groups entries by SSP domain
     *   3. Pre-fetches sellers.json data for all referenced SSPs
     *   4. Processes DIRECT entries (hop 1)
     *   5. Processes RESELLER entries (hop 2) and queues intermediary follow-ups
     *   6. Recursively follows intermediary chains (hop 3+)
     *
     * @param string $publisherDomain Normalized publisher domain
     * @return array{
     *   hops: array<int, array>,
     *   errors: string[],
     *   fetch_stats: array{ads_txt_fetched: int, sellers_json_fetched: int, cache_hits: int, errors: int},
     *   owner_domain: string|null
     * }
     */
    public function walkPublisher(string $publisherDomain): array
    {
        // Reset state for this trace (object may be reused across traces)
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
        $this->visitedDomains[$publisherDomain] = true;

        // ─── Step 1: Fetch all ads.txt entries for this publisher ─────
        //
        // Query Elasticsearch for all lines from this publisher's ads.txt.
        // Each document represents one line: domain, seller_id, relationship.
        $adsTxtEntries = $this->getAdsTxtEntries($publisherDomain);
        $this->fetchStats['ads_txt_fetched']++;

        if (empty($adsTxtEntries)) {
            $this->errors[] = "No ads.txt entries found for {$publisherDomain}";
            return [
                'hops' => [],
                'errors' => $this->errors,
                'fetch_stats' => $this->fetchStats,
                'owner_domain' => null,
            ];
        }

        // Extract OWNERDOMAIN if available. The OWNERDOMAIN variable in ads.txt
        // specifies who actually controls the domain (important for subdomains
        // and domain-parked sites). Used for domain mismatch checks on DIRECT entries.
        $ownerDomain = $this->extractOwnerDomain($adsTxtEntries, $publisherDomain);

        // ─── Step 2: Group entries by SSP domain ─────────────────────
        //
        // We group because we need to fetch sellers.json per SSP domain,
        // not per ads.txt entry. A publisher might have 10 entries at
        // google.com (different seller_ids), but we only fetch google.com's
        // sellers.json once.
        $entriesByDomain = [];
        foreach ($adsTxtEntries as $entry) {
            $sspDomain = strtolower(trim((string) ($entry['ssp_domain'] ?? '')));
            if ($sspDomain === '') {
                continue;
            }
            $entriesByDomain[$sspDomain][] = $entry;
        }

        // ─── Step 3: Pre-fetch sellers.json for all SSP domains ──────
        //
        // Batch-fetch all sellers.json data upfront. This is more efficient
        // than fetching on-demand during hop processing because ES can
        // handle bulk queries better than many sequential queries.
        $sspDomains = array_keys($entriesByDomain);
        foreach ($sspDomains as $sspDomain) {
            $this->loadSellersJsonForDomain($sspDomain);
        }

        // ─── Step 4: Hop 1 — Process DIRECT entries ─────────────────
        //
        // DIRECT entries mean the publisher directly owns the SSP account.
        // These are hop 1 because they represent the most direct connection:
        //   Publisher → SSP (publisher's own account)
        foreach ($entriesByDomain as $sspDomain => $entries) {
            foreach ($entries as $entry) {
                $relationship = strtoupper(trim((string) ($entry['relationship'] ?? '')));
                if ($relationship !== 'DIRECT') {
                    continue;
                }

                $sellerId = (string) ($entry['seller_id'] ?? '');
                $sellersJsonEntry = $this->lookupSellerEntry($sspDomain, $sellerId);
                $sellersJsonAvailable = $this->isSellersJsonAvailable($sspDomain);

                // Classify using BreakClassifier — this determines if the
                // DIRECT relationship is valid or broken
                $classification = BreakClassifier::classifyDirect(
                    $sellersJsonEntry,
                    $sellersJsonAvailable,
                    $ownerDomain
                );

                $hops[] = [
                    'hop' => 1,
                    'from_domain' => $publisherDomain,
                    'to_domain' => $sspDomain,
                    'seller_id' => $sellerId,
                    'ads_txt_relationship' => 'DIRECT',
                    'sellers_json_seller_type' => $classification['seller_type'],
                    'break_type' => $classification['break_type'],
                    'is_confidential' => $classification['is_confidential'],
                ];
            }
        }

        // ─── Step 5: Hop 2 — Process RESELLER entries ────────────────
        //
        // RESELLER entries mean there's an intermediary between publisher and SSP.
        // The publisher doesn't directly own the SSP account — someone else
        // (the reseller/intermediary) manages it on their behalf.
        //
        // For RESELLER entries where the sellers.json shows INTERMEDIARY or BOTH,
        // we queue the intermediary domain for deeper tracing at hop 3+.
        $hopQueue = [];

        foreach ($entriesByDomain as $sspDomain => $entries) {
            foreach ($entries as $entry) {
                $relationship = strtoupper(trim((string) ($entry['relationship'] ?? '')));
                if ($relationship !== 'RESELLER') {
                    continue;
                }

                $sellerId = (string) ($entry['seller_id'] ?? '');
                $sellersJsonEntry = $this->lookupSellerEntry($sspDomain, $sellerId);
                $sellersJsonAvailable = $this->isSellersJsonAvailable($sspDomain);

                $classification = BreakClassifier::classifyReseller(
                    $sellersJsonEntry,
                    $sellersJsonAvailable
                );

                $hops[] = [
                    'hop' => 2,
                    'from_domain' => $publisherDomain,
                    'to_domain' => $sspDomain,
                    'seller_id' => $sellerId,
                    'ads_txt_relationship' => 'RESELLER',
                    'sellers_json_seller_type' => $classification['seller_type'],
                    'break_type' => $classification['break_type'],
                    'is_confidential' => $classification['is_confidential'],
                ];

                // If the seller is an intermediary, queue for deeper tracing.
                // We follow the intermediary's sellers.json to discover the next
                // layer of the supply chain.
                if (
                    $sellersJsonEntry !== null
                    && in_array(
                        strtoupper((string) ($sellersJsonEntry['seller_type'] ?? '')),
                        [BreakClassifier::SELLER_INTERMEDIARY, BreakClassifier::SELLER_BOTH],
                        true
                    )
                    && !empty($sellersJsonEntry['domain'])
                ) {
                    $intermediaryDomain = strtolower(trim((string) $sellersJsonEntry['domain']));
                    if (!isset($this->visitedDomains[$intermediaryDomain])) {
                        $hopQueue[] = [
                            'from_domain' => $sspDomain,
                            'from_seller_id' => $sellerId,
                            'to_domain' => $intermediaryDomain,
                            'hop' => 3,
                        ];
                    }
                }
            }
        }

        // ─── Step 6: Hop 3+ — Follow intermediary chains ────────────
        //
        // Starting from hop 3, we follow the intermediary chain:
        //   SSP → intermediary1 → intermediary2 → ...
        //
        // Each intermediary should publish their own sellers.json listing
        // further intermediaries. We follow these recursively up to MAX_HOPS.
        //
        // This is where supply chain depth becomes visible — long chains
        // (4+ hops) indicate multiple layers of ad tech intermediation,
        // which typically means higher fees and lower transparency.
        $currentHop = 3;

        while ($currentHop <= self::MAX_HOPS) {
            // Get all queue items for the current hop level
            $currentItems = array_filter($hopQueue, function (array $item) use ($currentHop) {
                return $item['hop'] === $currentHop;
            });
            if (empty($currentItems)) {
                break;
            }

            // Remove current items from queue (keep future hops)
            $hopQueue = array_filter($hopQueue, function (array $item) use ($currentHop) {
                return $item['hop'] !== $currentHop;
            });
            $hopQueue = array_values($hopQueue);

            // Deduplicate by toDomain — we only need to fetch sellers.json
            // once per intermediary domain, even if multiple paths lead there
            $seenDomains = [];
            $dedupedItems = [];
            foreach ($currentItems as $item) {
                $domain = strtolower($item['to_domain']);
                if (!isset($seenDomains[$domain])) {
                    $seenDomains[$domain] = true;
                    $dedupedItems[] = $item;
                }
            }

            // Pre-fetch sellers.json for new intermediary domains
            foreach ($dedupedItems as $item) {
                $domain = strtolower($item['to_domain']);
                if (!isset($this->sellersJsonCache[$domain])) {
                    $this->loadSellersJsonForDomain($domain);
                }
            }

            // Process each intermediary domain at this hop level
            foreach ($dedupedItems as $item) {
                $toDomain = strtolower($item['to_domain']);
                $this->visitedDomains[$toDomain] = true;

                $sellersJsonAvailable = $this->isSellersJsonAvailable($toDomain);

                // Classify the connecting edge to this intermediary
                $classification = BreakClassifier::classifyIntermediaryHop($sellersJsonAvailable);

                // Create the hop edge: previous domain → this intermediary
                $hops[] = [
                    'hop' => $currentHop,
                    'from_domain' => $item['from_domain'],
                    'to_domain' => $toDomain,
                    'seller_id' => $item['from_seller_id'],
                    'ads_txt_relationship' => 'RESELLER',
                    'sellers_json_seller_type' => $classification['seller_type'],
                    'break_type' => $classification['break_type'],
                    'is_confidential' => $classification['is_confidential'],
                ];

                // If sellers.json is unavailable, chain is broken — don't follow further
                if (!$sellersJsonAvailable) {
                    continue;
                }

                // Follow further intermediaries listed in this domain's sellers.json.
                // We only follow entries that are INTERMEDIARY or BOTH — PUBLISHER
                // entries at this level are leaf nodes (final destinations).
                $sellersEntries = $this->sellersJsonCache[$toDomain] ?? [];
                if (!is_array($sellersEntries)) {
                    continue;
                }

                foreach ($sellersEntries as $sellerIdKey => $seller) {
                    $sellerType = strtoupper((string) ($seller['seller_type'] ?? ''));
                    if ($sellerType !== BreakClassifier::SELLER_INTERMEDIARY && $sellerType !== BreakClassifier::SELLER_BOTH) {
                        continue;
                    }

                    $sellerDomain = strtolower(trim((string) ($seller['domain'] ?? '')));
                    if ($sellerDomain === '') {
                        continue;
                    }

                    // Prevent infinite loops from circular intermediary chains
                    if (isset($this->visitedDomains[$sellerDomain])) {
                        continue;
                    }

                    // Only queue if we haven't hit the hop limit
                    if ($currentHop < self::MAX_HOPS) {
                        $hopQueue[] = [
                            'from_domain' => $toDomain,
                            'from_seller_id' => (string) $sellerIdKey,
                            'to_domain' => $sellerDomain,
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
            'owner_domain' => $ownerDomain,
        ];
    }

    /**
     * Fetch all ads.txt entries for a publisher domain from Elasticsearch.
     *
     * Queries the spo_ads_txt_entries index for all entries where
     * publisher_domain matches the given domain. This returns the
     * raw parsed ads.txt lines (each line = one SSP authorization).
     *
     * @param string $publisherDomain Normalized publisher domain
     * @return array<int, array<string, mixed>> Array of ads.txt entry documents
     */
    public function getAdsTxtEntries(string $publisherDomain): array
    {
        $query = ElasticClient::boolQuery()
            ->filter(ElasticClient::termQuery('publisher_domain', $publisherDomain))
            ->build();

        $response = $this->es->search('ads_txt', $query, self::MAX_ADS_TXT_ENTRIES);
        return ElasticClient::extractHits($response);
    }

    /**
     * Fetch sellers.json entries for an SSP domain from Elasticsearch.
     *
     * Queries spo_sellers_json_entries for all sellers listed by the given SSP.
     * Results are indexed by seller_id for O(1) lookups during classification.
     *
     * @param string $sspDomain SSP domain to look up
     * @return array<string, array<string, mixed>> Map of seller_id => entry, or empty array
     */
    public function getSellersJsonEntries(string $sspDomain): array
    {
        $query = ElasticClient::boolQuery()
            ->filter(ElasticClient::termQuery('ssp_domain', $sspDomain))
            ->build();

        $response = $this->es->search('sellers_json', $query, self::MAX_SELLERS_PER_SSP);
        $hits = ElasticClient::extractHits($response);

        // Index by seller_id for O(1) lookups when cross-referencing
        // with ads.txt entries. The seller_id is the primary join key
        // between ads.txt and sellers.json per the IAB spec.
        $indexed = [];
        foreach ($hits as $hit) {
            $sellerId = (string) ($hit['seller_id'] ?? '');
            if ($sellerId !== '') {
                $indexed[$sellerId] = $hit;
            }
        }

        return $indexed;
    }

    /**
     * Load sellers.json data for a domain into the cache.
     *
     * Fetches from ES and stores in the in-memory cache. If no entries
     * are found, stores null to indicate "queried but empty" (so we
     * don't re-query the same domain).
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
            $entries = $this->getSellersJsonEntries($domain);
            $this->fetchStats['sellers_json_fetched']++;

            // Store entries or null if empty (so we know we checked)
            $this->sellersJsonCache[$domain] = !empty($entries) ? $entries : null;
        } catch (\Throwable $e) {
            // ES query failed — treat as sellers.json unavailable
            $this->fetchStats['errors']++;
            $this->sellersJsonCache[$domain] = null;
        }
    }

    /**
     * Look up a specific seller entry in the cached sellers.json data.
     *
     * @param string $sspDomain SSP domain
     * @param string $sellerId Seller ID to find
     * @return array|null The matching sellers.json entry, or null if not found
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
     * Check if sellers.json data is available for a domain.
     *
     * Returns true if we successfully loaded sellers.json entries for the domain.
     * Returns false if the domain was queried but had no data (null in cache).
     *
     * @param string $domain SSP or intermediary domain
     * @return bool True if sellers.json data exists for this domain
     */
    private function isSellersJsonAvailable(string $domain): bool
    {
        // If the domain is in the cache and has a non-null value, data is available
        return isset($this->sellersJsonCache[$domain]) && $this->sellersJsonCache[$domain] !== null;
    }

    /**
     * Extract the OWNERDOMAIN from ads.txt entries.
     *
     * The OWNERDOMAIN variable (ads.txt v1.1) specifies the actual owner of the domain.
     * This is critical for subdomains (e.g., news.example.com → OWNERDOMAIN=example.com)
     * and for domain parking scenarios.
     *
     * If OWNERDOMAIN is not set in the data, we fall back to the publisher domain itself.
     *
     * @param array<int, array<string, mixed>> $adsTxtEntries ads.txt entries from ES
     * @param string $publisherDomain The queried publisher domain
     * @return string|null The OWNERDOMAIN value, or null if not available
     */
    private function extractOwnerDomain(array $adsTxtEntries, string $publisherDomain): ?string
    {
        // Check if any entry has an owner_domain field set.
        // In our ES schema, the OWNERDOMAIN variable is stored as owner_domain.
        foreach ($adsTxtEntries as $entry) {
            if (!empty($entry['owner_domain'])) {
                return strtolower(trim((string) $entry['owner_domain']));
            }
        }

        // Fallback: if no OWNERDOMAIN is declared, the publisher domain itself is implied
        return $publisherDomain;
    }

    /**
     * Get the current fetch stats.
     *
     * @return array{ads_txt_fetched: int, sellers_json_fetched: int, cache_hits: int, errors: int}
     */
    public function getFetchStats(): array
    {
        return $this->fetchStats;
    }

    /**
     * Get errors encountered during traversal.
     *
     * @return string[]
     */
    public function getErrors(): array
    {
        return $this->errors;
    }
}
