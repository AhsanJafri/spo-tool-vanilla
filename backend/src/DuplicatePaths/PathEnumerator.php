<?php

declare(strict_types=1);

namespace SPO\DuplicatePaths;

/**
 * BFS-Based Path Enumerator for Supply Chain Graph
 *
 * Enumerates ALL paths from a source node to every reachable destination
 * in the supply chain graph. Unlike shortest-path algorithms (Dijkstra, BFS
 * with global visited set), this enumerator finds EVERY distinct route.
 *
 * WHY ALL PATHS MATTER FOR DOUBLE-BID DETECTION:
 * In programmatic advertising, when an SSP receives a bid request, it checks
 * if it has a supply path to the publisher. If the SSP can reach the same
 * publisher via multiple routes (e.g., directly AND through an intermediary),
 * it may submit multiple bids for the same impression — one for each path.
 * This is "double-bidding":
 *
 *   Publisher → SSP-A (DIRECT)           → bid $2.00
 *   Publisher → Intermediary → SSP-A     → bid $1.80  (same SSP, different path)
 *
 * The advertiser now pays the higher bid ($2.00) when they could have gotten
 * the impression for $1.80. The publisher's CPM is artificially inflated,
 * and the advertiser wastes budget. Finding ALL paths exposes these duplicates.
 *
 * ALGORITHM:
 * - Build adjacency list from ES data (ads.txt + sellers.json cross-references)
 * - BFS from source node with per-path visited sets (not global visited)
 * - Each queue entry carries its own path history to prevent cycles per-path
 *   while still allowing the same node to appear in different paths
 * - Group resulting paths by destination to find duplicates
 *
 * COMPLEXITY:
 * - Worst case O(V * 2^V) for dense graphs, but real ad supply chains are sparse
 * - Typical publisher has 20-60 SSP connections, each SSP has 100-500 sellers
 * - maxDepth cap (default 6) prevents runaway traversal in pathological cases
 */
class PathEnumerator
{
    /**
     * Maximum traversal depth to prevent exponential blowup.
     *
     * Real-world supply chains rarely exceed 4 hops:
     *   Publisher → SSP → Intermediary → SSP (3 hops)
     * A depth of 6 catches all legitimate paths while bounding compute time.
     */
    /** @var int */
    private $maxDepth;

    /**
     * Maximum total paths to enumerate before stopping.
     *
     * Safety valve: some publishers have extremely dense supply chains
     * (e.g., 60+ SSPs each with 500+ sellers). Without a cap, path
     * enumeration could produce millions of paths and exhaust memory.
     */
    /** @var int */
    private $maxPaths;

    /**
     * @param int $maxDepth Maximum hops from source (default 6)
     * @param int $maxPaths Maximum total paths to enumerate (default 5000)
     */
    public function __construct(int $maxDepth = 6, int $maxPaths = 5000)
    {
        $this->maxDepth = $maxDepth;
        $this->maxPaths = $maxPaths;
    }

    /**
     * Enumerate all paths from source node through the supply chain graph.
     *
     * Uses BFS with per-path visited tracking. Each BFS state carries the
     * full path taken so far, so the same node can appear in different paths
     * (but not in the same path — that would be a cycle).
     *
     * ADJACENCY LIST FORMAT:
     * The $adjacency map represents the supply chain graph:
     *   - Key: node identifier (domain or "domain:sellerId")
     *   - Value: array of edge descriptors to reachable neighbors
     *
     * Each edge descriptor:
     *   - 'target': destination node identifier
     *   - 'sellerId': the seller ID on this edge (from ads.txt or sellers.json)
     *   - 'relationship': 'DIRECT' or 'RESELLER' (from ads.txt relationship field)
     *   - 'breakType': validation result for this hop (VALID, MISSING_IN_SELLERS_JSON, etc.)
     *   - 'sellerType': sellers.json seller_type (PUBLISHER, INTERMEDIARY, BOTH)
     *
     * @param string $sourceNode Starting node (publisher domain or SSP domain)
     * @param array<string, array<int, array{target: string, sellerId: string, relationship: string, breakType: string, sellerType?: string}>> $adjacency
     * @return array<int, array{path: array<int, array{domain: string, sellerId?: string, relationship?: string, breakType?: string, sellerType?: string}>, destination: string, hopCount: int, hasIssues: bool, breakTypes: array<string>}>
     */
    public function enumerateAllPaths(string $sourceNode, array $adjacency): array
    {
        $allPaths = [];

        // BFS queue: each entry is a state containing the current path so far.
        // We track visited nodes PER PATH (not globally) because the same SSP
        // can legitimately appear in multiple different paths — we only need
        // to prevent cycles within a single path.
        //
        // Queue entry structure:
        //   - currentNode: where we are now in the traversal
        //   - path: ordered list of hop descriptors from source to currentNode
        //   - visited: set of node IDs already in this path (cycle detection)
        $queue = [[
            'currentNode' => $sourceNode,
            'path' => [[
                'domain' => $sourceNode,
            ]],
            'visited' => [$sourceNode => true],
        ]];

        while (!empty($queue) && count($allPaths) < $this->maxPaths) {
            $state = array_shift($queue);
            $currentNode = $state['currentNode'];
            $currentPath = $state['path'];
            $visited = $state['visited'];

            // Depth check: path length includes source, so hops = count - 1
            if (count($currentPath) > $this->maxDepth) {
                continue;
            }

            // Get outgoing edges from current node
            $neighbors = $adjacency[$currentNode] ?? [];

            if (empty($neighbors) && count($currentPath) > 1) {
                // Leaf node reached (no outgoing edges) — this is a complete path.
                // Only record paths with at least 2 nodes (source + destination).
                $destination = $currentNode;
                $breakTypes = [];
                $hasIssues = false;

                foreach ($currentPath as $hop) {
                    if (isset($hop['breakType']) && $hop['breakType'] !== 'VALID') {
                        $hasIssues = true;
                        $breakTypes[] = $hop['breakType'];
                    }
                }

                $allPaths[] = [
                    'path' => $currentPath,
                    'destination' => $destination,
                    'hopCount' => count($currentPath) - 1,
                    'hasIssues' => $hasIssues,
                    'breakTypes' => array_unique($breakTypes),
                ];
                continue;
            }

            $hasUnvisitedNeighbor = false;

            foreach ($neighbors as $edge) {
                $target = $edge['target'];

                // Per-path cycle detection: skip if this node is already in
                // the current path. A node CAN appear in different paths
                // (that's the whole point of duplicate detection).
                if (isset($visited[$target])) {
                    continue;
                }

                $hasUnvisitedNeighbor = true;

                // Extend the path with this hop
                $newHop = [
                    'domain' => $target,
                ];
                if (isset($edge['sellerId'])) {
                    $newHop['sellerId'] = $edge['sellerId'];
                }
                if (isset($edge['relationship'])) {
                    $newHop['relationship'] = $edge['relationship'];
                }
                if (isset($edge['breakType'])) {
                    $newHop['breakType'] = $edge['breakType'];
                }
                if (isset($edge['sellerType'])) {
                    $newHop['sellerType'] = $edge['sellerType'];
                }

                $newPath = $currentPath;
                $newPath[] = $newHop;
                $newVisited = $visited;
                $newVisited[$target] = true;

                $queue[] = [
                    'currentNode' => $target,
                    'path' => $newPath,
                    'visited' => $newVisited,
                ];
            }

            // If all neighbors were already visited (cycle in all directions)
            // and we have a multi-hop path, record it as a terminal path
            if (!$hasUnvisitedNeighbor && count($currentPath) > 1) {
                $destination = $currentNode;
                $breakTypes = [];
                $hasIssues = false;

                foreach ($currentPath as $hop) {
                    if (isset($hop['breakType']) && $hop['breakType'] !== 'VALID') {
                        $hasIssues = true;
                        $breakTypes[] = $hop['breakType'];
                    }
                }

                $allPaths[] = [
                    'path' => $currentPath,
                    'destination' => $destination,
                    'hopCount' => count($currentPath) - 1,
                    'hasIssues' => $hasIssues,
                    'breakTypes' => array_unique($breakTypes),
                ];
            }
        }

        return $allPaths;
    }

    /**
     * Group enumerated paths by their destination node.
     *
     * This is the core operation for duplicate detection: destinations
     * with 2+ paths are duplicates (reachable via multiple supply routes).
     *
     * @param array<int, array{path: array, destination: string, hopCount: int, hasIssues: bool, breakTypes: array<string>}> $paths All enumerated paths
     * @return array<string, array<int, array{path: array, destination: string, hopCount: int, hasIssues: bool, breakTypes: array<string>}>> Paths grouped by destination domain
     */
    public function groupByDestination(array $paths): array
    {
        $grouped = [];
        foreach ($paths as $pathEntry) {
            $dest = $pathEntry['destination'];
            $grouped[$dest][] = $pathEntry;
        }
        return $grouped;
    }

    /**
     * Filter grouped paths to only include destinations with 2+ routes.
     *
     * Single-path destinations are normal — they have exactly one supply
     * route and no duplicate/double-bid risk. We only care about entities
     * reachable via multiple distinct paths.
     *
     * @param array<string, array<int, array>> $grouped Output of groupByDestination()
     * @return array<string, array<int, array>> Only destinations with duplicate paths
     */
    public function filterDuplicates(array $grouped): array
    {
        return array_filter($grouped, function (array $paths) {
            return count($paths) >= 2;
        });
    }
}
