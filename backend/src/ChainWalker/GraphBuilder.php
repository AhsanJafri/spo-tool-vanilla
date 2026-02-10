<?php

declare(strict_types=1);

namespace SPO\ChainWalker;

/**
 * Graph Builder for Supply Chain Visualization
 *
 * Converts the flat list of chain hops (from HopTraversal) into a graph
 * structure with typed nodes and classified edges. The graph is consumed
 * by the frontend's React Force Graph / D3 visualization.
 *
 * Graph model (matches types/graph.ts):
 *
 *   Nodes:
 *     - PUBLISHER: The root domain being traced (NodeId = "domain")
 *     - SSP: An ad exchange or supply-side platform (NodeId = "domain:seller_id")
 *     - INTERMEDIARY: A reseller or middleman (NodeId = "domain:seller_id")
 *
 *   Edges:
 *     - Connect two NodeIds with a relationship type (DIRECT/RESELLER)
 *     - Carry break type classification and edge status
 *     - Include chain hop number for layered visualization
 *
 *   NodeId format:
 *     - Publishers: just "domain" (e.g., "example.com")
 *     - SSPs/Intermediaries: "domain:sellerId" (e.g., "google.com:pub-1234567890")
 *     - The seller_id suffix disambiguates multiple accounts at the same SSP
 *
 * The analysis section aggregates edge statuses into hop-level summaries
 * and overall status counts (green/yellow/orange/red), matching the
 * frontend's analyzeChains() in chainAnalysis.ts.
 */
class GraphBuilder
{
    /**
     * Build a complete graph + analysis from chain hops.
     *
     * @param array<int, array> $hops Array of hop data from HopTraversal
     * @param string $rootDomain The publisher domain being traced
     * @param string $mode "publisher" or "ssp" — affects node type assignment
     * @return array{
     *   nodes: array<int, array>,
     *   edges: array<int, array>,
     *   analysis: array{totalChains: int, statusCounts: array, hops: array}
     * }
     */
    public static function build(array $hops, string $rootDomain, string $mode = 'publisher'): array
    {
        $nodes = [];
        $edges = [];
        $nodeIndex = [];  // nodeId => true (dedup tracker)

        // ─── Create root node ────────────────────────────────────────
        //
        // The root node is the entity being traced. In publisher mode,
        // it's the publisher. In SSP mode, it's the SSP.
        $rootNodeId = $rootDomain;
        $rootNodeType = ($mode === 'ssp') ? 'SSP' : 'PUBLISHER';

        $nodes[] = [
            'id' => $rootNodeId,
            'domain' => $rootDomain,
            'type' => $rootNodeType,
            'isConfidential' => false,
            'connectionCount' => 0,
            'issueCount' => 0,
            'status' => 'healthy',
        ];
        $nodeIndex[$rootNodeId] = 0;  // index into $nodes array

        // ─── Process each hop into nodes and edges ───────────────────
        foreach ($hops as $hop) {
            $fromDomain = $hop['from_domain'] ?? '';
            $toDomain = $hop['to_domain'] ?? '';
            $sellerId = $hop['seller_id'] ?? '';
            $hopNumber = (int) ($hop['hop'] ?? 1);
            $relationship = $hop['ads_txt_relationship'] ?? 'DIRECT';
            $breakType = $hop['break_type'] ?? BreakClassifier::VALID;
            $sellerType = $hop['sellers_json_seller_type'] ?? null;
            $isConfidential = (bool) ($hop['is_confidential'] ?? false);

            // Determine edge status from break type (green/yellow/orange/red)
            $edgeStatus = BreakClassifier::breakTypeToEdgeStatus($breakType);

            // ── Create "from" node if it doesn't exist ───────────────
            //
            // The "from" node is typically the publisher (hop 1-2) or
            // an intermediary (hop 3+). Publishers use bare domain as
            // NodeId; intermediaries use domain:sellerId.
            $fromNodeId = self::resolveNodeId($fromDomain, null, $hopNumber, $rootDomain, 'from');
            if (!isset($nodeIndex[$fromNodeId])) {
                $fromNodeType = self::inferNodeType($fromDomain, $rootDomain, $hopNumber, 'from', $mode);
                $nodes[] = [
                    'id' => $fromNodeId,
                    'domain' => $fromDomain,
                    'type' => $fromNodeType,
                    'isConfidential' => false,
                    'connectionCount' => 0,
                    'issueCount' => 0,
                    'status' => 'healthy',
                ];
                $nodeIndex[$fromNodeId] = count($nodes) - 1;
            }

            // ── Create "to" node ─────────────────────────────────────
            //
            // The "to" node is always an SSP or intermediary. We use
            // "domain:sellerId" format because a publisher may have
            // multiple seller_ids at the same SSP (e.g., different
            // ad units or sub-accounts).
            $toNodeId = self::resolveNodeId($toDomain, $sellerId, $hopNumber, $rootDomain, 'to');
            if (!isset($nodeIndex[$toNodeId])) {
                $toNodeType = self::inferNodeType($toDomain, $rootDomain, $hopNumber, 'to', $mode);
                $nodes[] = [
                    'id' => $toNodeId,
                    'domain' => $toDomain,
                    'sellerId' => $sellerId,
                    'type' => $toNodeType,
                    'sellerType' => $sellerType,
                    'isConfidential' => $isConfidential,
                    'connectionCount' => 0,
                    'issueCount' => 0,
                    'status' => 'healthy',
                ];
                $nodeIndex[$toNodeId] = count($nodes) - 1;
            }

            // ── Create edge ──────────────────────────────────────────
            //
            // Each edge represents one authorization relationship in the
            // supply chain. The edge carries the full classification result.
            $edgeId = "{$fromNodeId}->{$toNodeId}";

            // Determine edge direction for SSP mode visualization
            $direction = null;
            if ($mode === 'ssp') {
                // In SSP mode: publisher→SSP edges are upstream,
                // SSP→intermediary edges are downstream
                $direction = ($hopNumber <= 2) ? 'upstream' : 'downstream';
            }

            $edges[] = [
                'id' => $edgeId,
                'from' => $fromNodeId,
                'to' => $toNodeId,
                'relationship' => $relationship,
                'status' => $edgeStatus,
                'source' => 'ADS_TXT',
                'breakType' => $breakType,
                'chainHop' => $hopNumber,
                'sellerId' => $sellerId,
                'direction' => $direction,
            ];

            // Update connection counts and issue tracking on nodes
            if (isset($nodeIndex[$fromNodeId])) {
                $nodes[$nodeIndex[$fromNodeId]]['connectionCount']++;
                if ($edgeStatus === BreakClassifier::STATUS_ISSUE) {
                    $nodes[$nodeIndex[$fromNodeId]]['issueCount']++;
                }
            }
            if (isset($nodeIndex[$toNodeId])) {
                $nodes[$nodeIndex[$toNodeId]]['connectionCount']++;
                if ($edgeStatus === BreakClassifier::STATUS_ISSUE) {
                    $nodes[$nodeIndex[$toNodeId]]['issueCount']++;
                }
            }
        }

        // ── Update node health status based on issue ratio ───────────
        //
        // Node status reflects the overall health of its connections:
        //   - healthy: no issues
        //   - warning: some issues (< 50% of connections)
        //   - critical: many issues (>= 50% of connections)
        foreach ($nodes as &$node) {
            if ($node['issueCount'] === 0) {
                $node['status'] = 'healthy';
            } elseif ($node['connectionCount'] > 0 && ($node['issueCount'] / $node['connectionCount']) >= 0.5) {
                $node['status'] = 'critical';
            } else {
                $node['status'] = 'warning';
            }
        }
        unset($node);

        // ── Build analysis summary ───────────────────────────────────
        $analysis = self::buildAnalysis($edges, $mode);

        return [
            'nodes' => $nodes,
            'edges' => $edges,
            'analysis' => $analysis,
        ];
    }

    /**
     * Build hop-level analysis summary.
     *
     * Groups edges by hop number and counts statuses per hop.
     * Matches the frontend's analyzeChains() output format.
     *
     * The frontend uses this data to render:
     *   - Overall status bar (green/yellow/orange/red proportions)
     *   - Per-hop breakdown tables
     *   - SSP mode upstream/downstream separation
     *
     * @param array<int, array> $edges All edges in the graph
     * @param string $mode "publisher" or "ssp"
     * @return array{totalChains: int, statusCounts: array, hops: array}
     */
    private static function buildAnalysis(array $edges, string $mode): array
    {
        $totalStatusCounts = ['green' => 0, 'yellow' => 0, 'orange' => 0, 'red' => 0];
        $totalChains = 0;
        $hopGroups = [];

        // Group edges by hop number
        foreach ($edges as $edge) {
            $hopNum = $edge['chainHop'] ?? 1;
            $edgeStatus = $edge['status'] ?? BreakClassifier::STATUS_UNVERIFIED;

            // Exclude UNVERIFIED edges from analysis counts.
            // Matches frontend: "Exclude UNVERIFIED edges from summaries
            // (sellers.json unavailable)". Unverified edges are shown in
            // the graph but don't count toward health metrics because
            // we can't make a determination either way.
            if ($edgeStatus === BreakClassifier::STATUS_UNVERIFIED) {
                continue;
            }

            if (!isset($hopGroups[$hopNum])) {
                $hopGroups[$hopNum] = [
                    'hop' => $hopNum,
                    'totalCount' => 0,
                    'statusCounts' => ['green' => 0, 'yellow' => 0, 'orange' => 0, 'red' => 0],
                ];
            }

            $color = BreakClassifier::edgeStatusToColor($edgeStatus);
            $hopGroups[$hopNum]['statusCounts'][$color]++;
            $hopGroups[$hopNum]['totalCount']++;
            $totalStatusCounts[$color]++;
            $totalChains++;
        }

        // Sort hops numerically
        ksort($hopGroups);
        $hopSummaries = array_values($hopGroups);

        $result = [
            'totalChains' => $totalChains,
            'statusCounts' => $totalStatusCounts,
            'hops' => $hopSummaries,
        ];

        // In SSP mode, also provide upstream/downstream separation
        if ($mode === 'ssp') {
            $upstream = [];
            $downstream = [];

            foreach ($edges as $edge) {
                $edgeStatus = $edge['status'] ?? BreakClassifier::STATUS_UNVERIFIED;
                if ($edgeStatus === BreakClassifier::STATUS_UNVERIFIED) {
                    continue;
                }

                $direction = $edge['direction'] ?? 'downstream';
                $hopNum = $edge['chainHop'] ?? 1;
                $color = BreakClassifier::edgeStatusToColor($edgeStatus);

                if ($direction === 'upstream') {
                    if (!isset($upstream[$hopNum])) {
                        $upstream[$hopNum] = [
                            'hop' => $hopNum,
                            'totalCount' => 0,
                            'statusCounts' => ['green' => 0, 'yellow' => 0, 'orange' => 0, 'red' => 0],
                        ];
                    }
                    $upstream[$hopNum]['statusCounts'][$color]++;
                    $upstream[$hopNum]['totalCount']++;
                } else {
                    if (!isset($downstream[$hopNum])) {
                        $downstream[$hopNum] = [
                            'hop' => $hopNum,
                            'totalCount' => 0,
                            'statusCounts' => ['green' => 0, 'yellow' => 0, 'orange' => 0, 'red' => 0],
                        ];
                    }
                    $downstream[$hopNum]['statusCounts'][$color]++;
                    $downstream[$hopNum]['totalCount']++;
                }
            }

            ksort($upstream);
            ksort($downstream);

            $result['upstreamHops'] = array_values($upstream);
            $result['downstreamHops'] = array_values($downstream);
        }

        return $result;
    }

    /**
     * Resolve a node's unique ID.
     *
     * NodeId format follows the frontend convention (types/graph.ts):
     *   - Publishers: bare domain ("example.com")
     *   - SSPs/Intermediaries: "domain:sellerId" ("google.com:pub-1234567890")
     *
     * The seller_id suffix is critical because a single SSP domain can
     * appear many times in different contexts (different publisher accounts,
     * different intermediary relationships).
     *
     * @param string $domain Domain for this node
     * @param string|null $sellerId Seller ID (null for publishers)
     * @param int $hop Current hop number
     * @param string $rootDomain The root domain being traced
     * @param string $position "from" or "to" — which side of the edge this node is on
     * @return string The NodeId
     */
    private static function resolveNodeId(
        string $domain,
        ?string $sellerId,
        int $hop,
        string $rootDomain,
        string $position
    ): string {
        // The root domain always uses bare domain format
        if ($domain === $rootDomain) {
            return $domain;
        }

        // "from" nodes at hop 1-2 that are the root domain → bare domain
        if ($position === 'from' && $hop <= 2 && $domain === $rootDomain) {
            return $domain;
        }

        // SSPs and intermediaries use domain:sellerId format
        if ($sellerId !== null && $sellerId !== '') {
            return "{$domain}:{$sellerId}";
        }

        // Fallback to bare domain (shouldn't happen in practice)
        return $domain;
    }

    /**
     * Infer node type from context.
     *
     * Determines whether a node is a PUBLISHER, SSP, or INTERMEDIARY based
     * on its position in the chain (hop number + from/to).
     *
     * In publisher mode:
     *   - Hop 1-2 "from" node = PUBLISHER (the traced domain)
     *   - Hop 1-2 "to" node = SSP (the ad exchange)
     *   - Hop 3+ nodes = INTERMEDIARY (resellers in the chain)
     *
     * In SSP mode:
     *   - The root domain = SSP
     *   - Hop 1-2 "from" nodes = PUBLISHER
     *   - Hop 3+ nodes = INTERMEDIARY
     *
     * @param string $domain The node's domain
     * @param string $rootDomain The traced root domain
     * @param int $hop Current hop number
     * @param string $position "from" or "to"
     * @param string $mode "publisher" or "ssp"
     * @return string Node type: PUBLISHER, SSP, or INTERMEDIARY
     */
    private static function inferNodeType(
        string $domain,
        string $rootDomain,
        int $hop,
        string $position,
        string $mode
    ): string {
        // Root domain type is determined by mode
        if ($domain === $rootDomain) {
            return ($mode === 'ssp') ? 'SSP' : 'PUBLISHER';
        }

        if ($mode === 'publisher') {
            // In publisher mode:
            //   Hop 1-2: publisher → SSP
            //   Hop 3+: intermediary → intermediary
            if ($hop <= 2 && $position === 'to') {
                return 'SSP';
            }
            if ($hop >= 3) {
                return 'INTERMEDIARY';
            }
            return 'SSP';
        }

        // In SSP mode:
        //   Hop 1-2 "from" = publishers reaching this SSP
        //   Hop 3+ = downstream intermediaries
        if ($hop <= 2 && $position === 'from') {
            return 'PUBLISHER';
        }

        return 'INTERMEDIARY';
    }
}
