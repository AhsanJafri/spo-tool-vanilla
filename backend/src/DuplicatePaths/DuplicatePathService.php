<?php

declare(strict_types=1);

namespace SPO\DuplicatePaths;

use SPO\Core\ElasticClient;

/**
 * Duplicate Path Detection Service — Orchestrator
 *
 * Orchestrates the complete duplicate path analysis pipeline:
 *   1. Query ES to build the supply chain graph (adjacency list)
 *   2. Enumerate ALL paths from source using BFS
 *   3. Group paths by destination to find duplicates
 *   4. Classify severity of each duplicate
 *   5. Identify fault entities (who caused the divergence)
 *
 * WHAT IS DUPLICATE PATH DETECTION?
 * In programmatic advertising, a publisher's inventory reaches buyers (DSPs)
 * through "supply paths" — chains of authorization from publisher → SSP → buyer.
 * When the same publisher's inventory is reachable via multiple paths to the
 * same SSP, the SSP may bid against itself for the same impression.
 *
 * This is the "double-bidding" problem:
 *   - Publisher lists SSP directly in ads.txt (path A)
 *   - Publisher also lists an intermediary, who also connects to the same SSP (path B)
 *   - The SSP receives the bid request via both paths
 *   - It submits two bids (one per path), not knowing they're for the same impression
 *   - The auction clears at a higher price because the SSP competed against itself
 *   - Advertiser overpays, publisher's CPM is artificially inflated
 *
 * This service finds all such duplicates by building the full supply chain
 * graph from Elasticsearch data and running exhaustive path enumeration.
 *
 * TWO ANALYSIS MODES:
 * - Publisher mode: "As a publisher, which SSPs can I reach via multiple routes?"
 *   → Trace from publisher, find SSPs at path endpoints with 2+ paths
 *   → Helps publishers clean up redundant ads.txt entries
 *
 * - SSP mode: "As an SSP, which publishers reach me via multiple routes?"
 *   → Trace from SSP, find publishers at path endpoints with 2+ paths
 *   → Helps SSPs identify double-bid risk in their supply chain
 */
class DuplicatePathService
{
    /** @var ElasticClient */
    private $es;
    /** @var PathEnumerator */
    private $enumerator;
    /** @var SeverityClassifier */
    private $classifier;
    /** @var FaultAnalyzer */
    private $faultAnalyzer;

    /**
     * SSP domain aliases — mergers/rebrands that should be treated as the same entity.
     * Without alias normalization, paths through "rubiconproject.com" and "magnite.com"
     * would look like different SSPs even though they're the same company.
     */
    private const DOMAIN_ALIASES = [
        'rubiconproject.com' => 'magnite.com',
        'appnexus.com' => 'xandr.com',
        'spotxchange.com' => 'spotx.tv',
        'contextweb.com' => 'pulsepoint.com',
        'lijit.com' => 'sovrn.com',
        'rhythmone.com' => 'unruly.co',
    ];

    public function __construct()
    {
        $this->es = ElasticClient::getInstance();
        $this->enumerator = new PathEnumerator();
        $this->classifier = new SeverityClassifier();
        $this->faultAnalyzer = new FaultAnalyzer();
    }

    /**
     * Run the complete duplicate path analysis for a domain.
     *
     * This is the main entry point called by the controller. It orchestrates
     * the full pipeline: graph construction → path enumeration → duplicate
     * detection → severity classification → fault attribution.
     *
     * @param string $domain The domain to analyze
     * @param string $mode 'publisher' or 'ssp'
     * @return array{tracedDomain: string, mode: string, duplicates: array<int, array>, totalPaths: int}
     */
    public function analyze(string $domain, string $mode): array
    {
        // Step 1: Build the supply chain graph as an adjacency list from ES data.
        // This queries ads.txt entries for the domain, then cross-references each
        // SSP's sellers.json to build the complete reachability graph.
        $adjacency = ($mode === 'publisher')
            ? $this->buildPublisherGraph($domain)
            : $this->buildSspGraph($domain);

        // Step 2: Enumerate ALL paths from the source node.
        // Unlike shortest-path BFS, this finds every distinct route through
        // the graph, because duplicate detection requires knowing about ALL
        // paths, not just the optimal one.
        $allPaths = $this->enumerator->enumerateAllPaths($domain, $adjacency);
        $totalPaths = count($allPaths);

        // Step 3: Group paths by destination and filter to duplicates only.
        // Single-path destinations are normal — no double-bid risk there.
        $grouped = $this->enumerator->groupByDestination($allPaths);
        $duplicateGroups = $this->enumerator->filterDuplicates($grouped);

        // Step 4: Build the response for each duplicate entity with severity
        // classification and fault attribution.
        $duplicates = [];
        foreach ($duplicateGroups as $destDomain => $paths) {
            $duplicates[] = $this->buildDuplicateEntity(
                $destDomain,
                $paths,
                $mode
            );
        }

        // Sort by severity (critical first) then by path count descending
        usort($duplicates, function (array $a, array $b): int {
            $severityOrder = ['critical' => 0, 'warning' => 1, 'info' => 2];
            $severityDiff = ($severityOrder[$a['severity']] ?? 3) - ($severityOrder[$b['severity']] ?? 3);
            if ($severityDiff !== 0) {
                return $severityDiff;
            }
            return $b['duplicateCount'] - $a['duplicateCount'];
        });

        return [
            'tracedDomain' => $domain,
            'mode' => $mode,
            'duplicates' => $duplicates,
            'totalPaths' => $totalPaths,
        ];
    }

    /**
     * Build the supply chain graph for a publisher domain.
     *
     * PUBLISHER MODE GRAPH CONSTRUCTION:
     * 1. Query spo_ads_txt_entries for all entries where publisher_domain = $domain
     *    → This gives us every SSP the publisher has authorized (DIRECT or RESELLER)
     * 2. For each SSP found, query spo_sellers_json_entries to find:
     *    a) The matching seller entry (validates the ads.txt listing)
     *    b) Any intermediary/passthrough entries that create additional paths
     * 3. For intermediary entries found in step 2, recursively query their
     *    sellers.json to extend the graph deeper
     *
     * The result is an adjacency list where:
     *   - publisher.com → [ssp1.com, ssp2.com, intermediary.com, ...]
     *   - intermediary.com → [ssp3.com, ssp4.com, ...]
     *   - etc.
     *
     * @param string $domain Publisher domain
     * @return array<string, array<int, array{target: string, sellerId: string, relationship: string, breakType: string, sellerType?: string}>>
     */
    private function buildPublisherGraph(string $domain): array
    {
        $adjacency = [];

        // Step 1: Get all ads.txt entries for this publisher.
        // Each entry represents an authorized supply path from the publisher.
        $adsTxtEntries = $this->getAdsTxtEntries($domain);

        if (empty($adsTxtEntries)) {
            return $adjacency;
        }

        // Step 2: For each ads.txt entry, create an edge from publisher to SSP
        // and validate against sellers.json
        $sspDomains = [];
        foreach ($adsTxtEntries as $entry) {
            $sspDomain = $this->normalizeDomain($entry['ssp_domain'] ?? '');
            $sellerId = $entry['seller_id'] ?? '';
            $relationship = strtoupper($entry['relationship'] ?? 'RESELLER');

            if ($sspDomain === '' || $sellerId === '') {
                continue;
            }

            // Cross-reference with sellers.json to determine break type
            $breakType = 'VALID';
            $sellerType = null;
            $sellerEntry = $this->findSellerEntry($sspDomain, $sellerId);

            if ($sellerEntry === null) {
                $breakType = 'MISSING_IN_SELLERS_JSON';
            } else {
                $sellerType = $sellerEntry['seller_type'] ?? null;

                // Validate relationship alignment per IAB spec:
                // DIRECT + INTERMEDIARY = mismatch, RESELLER + PUBLISHER = mismatch
                if ($relationship === 'DIRECT' && $sellerType === 'INTERMEDIARY') {
                    $breakType = 'RELATIONSHIP_MISMATCH';
                } elseif ($relationship === 'RESELLER' && $sellerType === 'PUBLISHER') {
                    $breakType = 'RELATIONSHIP_MISMATCH';
                }

                // For DIRECT entries, verify domain matches
                if ($relationship === 'DIRECT') {
                    $sellerDomain = $this->normalizeDomain($sellerEntry['domain'] ?? '');
                    if ($sellerDomain !== '' && $sellerDomain !== $domain) {
                        $breakType = 'DOMAIN_MISMATCH';
                    }
                }

                if ($sellerEntry['is_confidential'] ?? false) {
                    $breakType = 'CONFIDENTIAL';
                }
            }

            // Add edge: publisher → SSP
            $edge = [
                'target' => $sspDomain,
                'sellerId' => $sellerId,
                'relationship' => $relationship,
                'breakType' => $breakType,
            ];
            if ($sellerType !== null) {
                $edge['sellerType'] = $sellerType;
            }
            $adjacency[$domain][] = $edge;
            $sspDomains[] = $sspDomain;
        }

        // Step 3: For each SSP, find intermediary chains in their sellers.json.
        // Intermediaries (seller_type = INTERMEDIARY or BOTH with is_passthrough)
        // create additional paths because they re-sell inventory through other SSPs.
        $sspDomains = array_unique($sspDomains);
        $this->expandIntermediaryPaths($adjacency, $sspDomains, 1);

        return $adjacency;
    }

    /**
     * Build the supply chain graph for an SSP domain.
     *
     * SSP MODE GRAPH CONSTRUCTION:
     * This is the reverse of publisher mode. Instead of tracing outward from
     * a publisher, we look at who reaches the SSP:
     * 1. Query spo_sellers_json_entries for the SSP to find all sellers
     * 2. For each seller, check if they have ads.txt entries pointing to this SSP
     * 3. For intermediary sellers, check their own sellers.json for deeper paths
     *
     * @param string $domain SSP domain
     * @return array<string, array<int, array{target: string, sellerId: string, relationship: string, breakType: string, sellerType?: string}>>
     */
    private function buildSspGraph(string $domain): array
    {
        $adjacency = [];

        // Get all sellers listed in this SSP's sellers.json
        $sellerEntries = $this->getSellersJsonEntries($domain);

        if (empty($sellerEntries)) {
            return $adjacency;
        }

        foreach ($sellerEntries as $seller) {
            $sellerDomain = $this->normalizeDomain($seller['domain'] ?? '');
            $sellerId = $seller['seller_id'] ?? '';
            $sellerType = $seller['seller_type'] ?? '';

            if ($sellerDomain === '' || $sellerId === '') {
                continue;
            }

            // Determine the relationship: sellers.json seller_type tells us
            // what kind of entity is connecting
            $relationship = 'RESELLER';
            if ($sellerType === 'PUBLISHER') {
                $relationship = 'DIRECT';
            }

            // Check if this seller has a corresponding ads.txt entry
            $breakType = 'VALID';
            $hasAdsTxtEntry = $this->checkAdsTxtEntry($sellerDomain, $domain, $sellerId);
            if (!$hasAdsTxtEntry) {
                $breakType = 'MISSING_IN_ADS_TXT';
            }

            if ($seller['is_confidential'] ?? false) {
                $breakType = 'CONFIDENTIAL';
            }

            // In SSP mode, edges go from the SSP outward to the sellers.
            // The "source" for BFS is the SSP domain.
            $edge = [
                'target' => $sellerDomain,
                'sellerId' => $sellerId,
                'relationship' => $relationship,
                'breakType' => $breakType,
                'sellerType' => $sellerType,
            ];
            $adjacency[$domain][] = $edge;

            // For intermediary sellers, check if they have their own sellers.json
            // entries that extend the path further (deeper supply chain)
            if ($sellerType === 'INTERMEDIARY' || $sellerType === 'BOTH') {
                $this->expandIntermediaryReverse($adjacency, $sellerDomain, 1);
            }
        }

        return $adjacency;
    }

    /**
     * Expand the graph by following intermediary chains.
     *
     * When an SSP's sellers.json lists an INTERMEDIARY or passthrough seller,
     * that intermediary has its own sellers.json that may connect to additional
     * SSPs. This function recursively queries those sellers.json files to build
     * the complete graph.
     *
     * DEPTH LIMIT: We cap at 3 levels of intermediary nesting. Real-world
     * supply chains rarely go deeper, and uncapped recursion could loop
     * forever if two intermediaries reference each other.
     *
     * @param array<string, array<int, array>> &$adjacency Adjacency list (modified in place)
     * @param array<string> $sspDomains SSP domains to expand from
     * @param int $depth Current recursion depth
     */
    private function expandIntermediaryPaths(array &$adjacency, array $sspDomains, int $depth): void
    {
        if ($depth > 3) {
            return;
        }

        $nextSspDomains = [];

        foreach ($sspDomains as $sspDomain) {
            // Skip if we already expanded this SSP's sellers.json
            if (isset($adjacency[$sspDomain])) {
                continue;
            }

            // Get intermediary entries from this SSP's sellers.json.
            // We only care about INTERMEDIARY and BOTH types here — PUBLISHER
            // entries are endpoints (they don't create additional paths).
            $sellerEntries = $this->getSellersJsonEntries($sspDomain);

            foreach ($sellerEntries as $seller) {
                $sellerType = $seller['seller_type'] ?? '';
                $isPassthrough = $seller['is_passthrough'] ?? false;

                // Only follow intermediaries: they re-sell inventory and create
                // additional supply paths that may cause duplication
                if ($sellerType !== 'INTERMEDIARY' && $sellerType !== 'BOTH') {
                    continue;
                }

                $sellerDomain = $this->normalizeDomain($seller['domain'] ?? '');
                $sellerId = $seller['seller_id'] ?? '';

                if ($sellerDomain === '' || $sellerId === '') {
                    continue;
                }

                $adjacency[$sspDomain][] = [
                    'target' => $sellerDomain,
                    'sellerId' => $sellerId,
                    'relationship' => 'RESELLER',
                    'breakType' => 'VALID',
                    'sellerType' => $sellerType,
                ];

                $nextSspDomains[] = $sellerDomain;
            }
        }

        if (!empty($nextSspDomains)) {
            $this->expandIntermediaryPaths($adjacency, array_unique($nextSspDomains), $depth + 1);
        }
    }

    /**
     * Expand the graph in reverse (SSP mode) by following intermediary sellers.json.
     *
     * In SSP mode, when we find an intermediary seller, we check their
     * sellers.json to see what additional entities connect through them.
     *
     * @param array<string, array<int, array>> &$adjacency Adjacency list (modified in place)
     * @param string $intermediaryDomain Intermediary domain to expand
     * @param int $depth Current recursion depth
     */
    private function expandIntermediaryReverse(array &$adjacency, string $intermediaryDomain, int $depth): void
    {
        if ($depth > 3 || isset($adjacency[$intermediaryDomain])) {
            return;
        }

        $sellerEntries = $this->getSellersJsonEntries($intermediaryDomain);

        foreach ($sellerEntries as $seller) {
            $sellerDomain = $this->normalizeDomain($seller['domain'] ?? '');
            $sellerId = $seller['seller_id'] ?? '';
            $sellerType = $seller['seller_type'] ?? '';

            if ($sellerDomain === '' || $sellerId === '') {
                continue;
            }

            $adjacency[$intermediaryDomain][] = [
                'target' => $sellerDomain,
                'sellerId' => $sellerId,
                'relationship' => $sellerType === 'PUBLISHER' ? 'DIRECT' : 'RESELLER',
                'breakType' => 'VALID',
                'sellerType' => $sellerType,
            ];

            // Continue expanding if this is another intermediary
            if ($sellerType === 'INTERMEDIARY' || $sellerType === 'BOTH') {
                $this->expandIntermediaryReverse($adjacency, $sellerDomain, $depth + 1);
            }
        }
    }

    /**
     * Build a DuplicateEntity response object for one destination with duplicate paths.
     *
     * Maps the internal path data to the frontend's DuplicateEntity contract
     * defined in /project/src/types/duplicate.ts.
     *
     * @param string $destDomain Destination domain that has duplicate paths
     * @param array<int, array{path: array, destination: string, hopCount: int, hasIssues: bool, breakTypes: array<string>}> $paths
     * @param string $mode 'publisher' or 'ssp'
     * @return array DuplicateEntity structure matching frontend contract
     */
    private function buildDuplicateEntity(string $destDomain, array $paths, string $mode): array
    {
        // Classify severity based on path count, relationship mix, intermediary diversity
        $severity = $this->classifier->classify($paths);

        // Identify the entity responsible for path divergence
        $faultEntity = $this->faultAnalyzer->identifyFault($paths);

        // Find the shortest path for marking
        $minHops = PHP_INT_MAX;
        foreach ($paths as $pathEntry) {
            if ($pathEntry['hopCount'] < $minHops) {
                $minHops = $pathEntry['hopCount'];
            }
        }

        // Build the DuplicatePath objects matching frontend contract
        $duplicatePaths = [];
        $hopsWithDuplicates = [];

        foreach ($paths as $pathEntry) {
            $pathDomains = array_map(
                function (array $hop) {
                    return $hop['domain'];
                },
                $pathEntry['path']
            );

            $pathNodes = [];
            foreach ($pathEntry['path'] as $hop) {
                $node = ['domain' => $hop['domain']];
                if (isset($hop['sellerId'])) {
                    $node['sellerId'] = $hop['sellerId'];
                }
                if (isset($hop['relationship'])) {
                    $node['relationship'] = $hop['relationship'];
                }
                if (isset($hop['breakType'])) {
                    $node['breakType'] = $hop['breakType'];
                }
                if (isset($hop['sellerType'])) {
                    $node['sellerType'] = $hop['sellerType'];
                }
                $pathNodes[] = $node;
            }

            $isShortestPath = ($pathEntry['hopCount'] === $minHops);
            // The duplicate entity is at the last position in the path
            $duplicateAtHop = $pathEntry['hopCount'];

            $duplicatePaths[] = [
                'pathDomains' => $pathDomains,
                'pathNodes' => $pathNodes,
                'hopCount' => $pathEntry['hopCount'],
                'isShortestPath' => $isShortestPath,
                'duplicateAtHop' => $duplicateAtHop,
            ];

            $hopsWithDuplicates[] = $duplicateAtHop;
        }

        // Only keep first shortest path marked
        $shortestMarked = false;
        foreach ($duplicatePaths as &$dp) {
            if ($dp['isShortestPath'] && !$shortestMarked) {
                $shortestMarked = true;
            } elseif ($dp['isShortestPath']) {
                $dp['isShortestPath'] = false;
            }
        }
        unset($dp);

        return [
            'domain' => $destDomain,
            'name' => $destDomain,
            'type' => ($mode === 'publisher') ? 'SSP' : 'PUBLISHER',
            'paths' => $duplicatePaths,
            'duplicateCount' => count($paths),
            'hopsWithDuplicates' => array_values(array_unique($hopsWithDuplicates)),
            'faultEntity' => $faultEntity,
            'severity' => $severity,
        ];
    }

    // ─── Elasticsearch Query Methods ────────────────────────────────────

    /**
     * Get all ads.txt entries for a publisher domain.
     *
     * Queries the spo_ads_txt_entries index for all lines from this publisher's
     * ads.txt file. Each entry represents one authorized supply path.
     *
     * @param string $domain Publisher domain
     * @return array<int, array<string, mixed>> ads.txt entry documents
     */
    private function getAdsTxtEntries(string $domain): array
    {
        $query = ElasticClient::boolQuery()
            ->filter(ElasticClient::termQuery('publisher_domain', $domain))
            ->build();

        $response = $this->es->search('ads_txt', $query, 10000);
        return ElasticClient::extractHits($response);
    }

    /**
     * Get all sellers.json entries for an SSP domain.
     *
     * Returns all seller entries from an SSP's sellers.json file. Each entry
     * represents a seller (publisher or intermediary) authorized to sell
     * through this SSP.
     *
     * @param string $domain SSP domain
     * @return array<int, array<string, mixed>> sellers.json entry documents
     */
    private function getSellersJsonEntries(string $domain): array
    {
        $query = ElasticClient::boolQuery()
            ->filter(ElasticClient::termQuery('ssp_domain', $domain))
            ->build();

        $response = $this->es->search('sellers_json', $query, 10000);
        return ElasticClient::extractHits($response);
    }

    /**
     * Find a specific seller entry in an SSP's sellers.json.
     *
     * Cross-references an ads.txt entry (ssp_domain + seller_id) against
     * the SSP's sellers.json to validate the listing. Returns null if the
     * seller_id is not found in the SSP's sellers.json (MISSING_IN_SELLERS_JSON).
     *
     * @param string $sspDomain SSP domain
     * @param string $sellerId Seller ID to look up
     * @return array<string, mixed>|null Seller entry document, or null if not found
     */
    private function findSellerEntry(string $sspDomain, string $sellerId): ?array
    {
        $query = ElasticClient::boolQuery()
            ->filter(ElasticClient::termQuery('ssp_domain', $sspDomain))
            ->filter(ElasticClient::termQuery('seller_id', $sellerId))
            ->build();

        $response = $this->es->search('sellers_json', $query, 1);
        $hits = ElasticClient::extractHits($response);

        return $hits[0] ?? null;
    }

    /**
     * Check if a domain's ads.txt lists a specific SSP with a given seller_id.
     *
     * Used in SSP mode to verify that a seller listed in sellers.json is also
     * authorized in the domain's ads.txt file.
     *
     * @param string $publisherDomain Domain to check ads.txt for
     * @param string $sspDomain SSP domain to look for
     * @param string $sellerId Expected seller ID
     * @return bool True if matching ads.txt entry exists
     */
    private function checkAdsTxtEntry(string $publisherDomain, string $sspDomain, string $sellerId): bool
    {
        $query = ElasticClient::boolQuery()
            ->filter(ElasticClient::termQuery('publisher_domain', $publisherDomain))
            ->filter(ElasticClient::termQuery('ssp_domain', $sspDomain))
            ->filter(ElasticClient::termQuery('seller_id', $sellerId))
            ->build();

        return $this->es->count('ads_txt', $query) > 0;
    }

    /**
     * Normalize a domain string for consistent graph node identification.
     *
     * Applies alias resolution (rubiconproject.com → magnite.com) and
     * standard normalization (lowercase, strip www/protocol/path).
     *
     * @param string $domain Raw domain
     * @return string Normalized domain
     */
    private function normalizeDomain(string $domain): string
    {
        $domain = strtolower(trim($domain));
        $domain = (string) preg_replace('#^https?://#', '', $domain);
        $domain = explode('/', $domain)[0];

        if (strpos($domain, 'www.') === 0) {
            $domain = substr($domain, 4);
        }

        // Apply domain aliases for merged/rebranded SSPs
        return self::DOMAIN_ALIASES[$domain] ?? $domain;
    }
}
