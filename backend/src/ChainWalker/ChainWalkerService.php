<?php

declare(strict_types=1);

namespace SPO\ChainWalker;

use SPO\Core\ElasticClient;

/**
 * Chain Walker Service — Orchestrates the Full Trace Pipeline
 *
 * This service is the single entry point for supply chain tracing.
 * It coordinates the HopTraversal (or SspChainWalker), GraphBuilder,
 * and BreakClassifier to produce the complete trace result consumed
 * by the frontend's Chain Walker / Broken Connections view.
 *
 * Pipeline:
 *   1. Accept domain + mode (publisher or SSP)
 *   2. Dispatch to the appropriate walker (HopTraversal or SspChainWalker)
 *   3. Pass raw hops through GraphBuilder to create nodes + edges + analysis
 *   4. Assemble the final response matching the frontend API contract
 *
 * The service keeps the controller thin — controllers handle HTTP concerns
 * (request parsing, response formatting), while this service contains
 * all business logic orchestration.
 *
 * API contract (from AGENT_CONTEXT.md):
 *   POST /api/chain-walker/trace
 *   Body: { "domain": "example.com", "mode": "publisher"|"ssp" }
 *   Response: { "data": { tracedDomain, ownerDomain, hops, errors, fetchStats, graph, analysis } }
 */
class ChainWalkerService
{
    /** @var ElasticClient */
    private $es;

    public function __construct(ElasticClient $es)
    {
        $this->es = $es;
    }

    /**
     * Execute a full supply chain trace.
     *
     * Dispatches to the appropriate walker based on mode, builds the graph,
     * and assembles the API response.
     *
     * @param string $domain Normalized domain to trace
     * @param string $mode "publisher" or "ssp"
     * @return array{
     *   tracedDomain: string,
     *   ownerDomain: string|null,
     *   hops: array,
     *   errors: string[],
     *   fetchStats: array{adsTxtFetched: int, sellersJsonFetched: int, cacheHits: int, errors: int},
     *   graph: array{nodes: array, edges: array},
     *   analysis: array{totalChains: int, statusCounts: array, hops: array}
     * }
     */
    public function trace(string $domain, string $mode): array
    {
        // ─── Step 1: Dispatch to the appropriate walker ──────────────
        //
        // Publisher mode: walks forward from publisher through SSPs and intermediaries
        // SSP mode: walks backward from SSP to find publishers, then forward to intermediaries
        if ($mode === 'ssp') {
            $walkerResult = $this->traceSsp($domain);
        } else {
            $walkerResult = $this->tracePublisher($domain);
        }

        $hops = $walkerResult['hops'];
        $errors = $walkerResult['errors'];
        $fetchStats = $walkerResult['fetch_stats'];
        $ownerDomain = $walkerResult['owner_domain'];

        // ─── Step 2: Build graph from hops ───────────────────────────
        //
        // GraphBuilder converts the flat hop list into:
        //   - Typed nodes (PUBLISHER, SSP, INTERMEDIARY) with NodeIds
        //   - Classified edges with break types and statuses
        //   - Hop-level analysis summaries
        $graphResult = GraphBuilder::build($hops, $domain, $mode);

        // ─── Step 3: Assemble API response ───────────────────────────
        //
        // Response format matches the frontend's ChainWalkerResult + Graph + Analysis.
        // Field names use camelCase to match the React frontend conventions.
        return [
            'tracedDomain' => $domain,
            'ownerDomain' => $ownerDomain,
            'hops' => $this->formatHops($hops),
            'errors' => $errors,
            'fetchStats' => [
                'adsTxtFetched' => $fetchStats['ads_txt_fetched'],
                'sellersJsonFetched' => $fetchStats['sellers_json_fetched'],
                'cacheHits' => $fetchStats['cache_hits'],
                'errors' => $fetchStats['errors'],
            ],
            'graph' => [
                'nodes' => $graphResult['nodes'],
                'edges' => $graphResult['edges'],
            ],
            'analysis' => $graphResult['analysis'],
        ];
    }

    /**
     * Execute a publisher-mode trace using HopTraversal.
     *
     * @param string $domain Publisher domain to trace
     * @return array Walker result with hops, errors, fetch_stats, owner_domain
     */
    private function tracePublisher(string $domain): array
    {
        $walker = new HopTraversal($this->es);
        return $walker->walkPublisher($domain);
    }

    /**
     * Execute an SSP-mode trace using SspChainWalker.
     *
     * @param string $sspDomain SSP domain to trace
     * @return array Walker result with hops, errors, fetch_stats, owner_domain
     */
    private function traceSsp(string $sspDomain): array
    {
        $walker = new SspChainWalker($this->es);
        return $walker->walkSsp($sspDomain);
    }

    /**
     * Format raw hops for the API response.
     *
     * Converts internal snake_case field names to the camelCase format
     * expected by the frontend's ChainHop interface. Also enriches each
     * hop with its edge status and diagnosis.
     *
     * @param array<int, array> $hops Raw hops from the walker
     * @return array<int, array> Formatted hops for the API response
     */
    private function formatHops(array $hops): array
    {
        $formatted = [];

        foreach ($hops as $hop) {
            $breakType = $hop['break_type'] ?? BreakClassifier::VALID;
            $edgeStatus = BreakClassifier::breakTypeToEdgeStatus($breakType);

            $formattedHop = [
                'hop' => $hop['hop'],
                'fromDomain' => $hop['from_domain'],
                'toDomain' => $hop['to_domain'],
                'sellerId' => $hop['seller_id'],
                'adsTxtRelationship' => $hop['ads_txt_relationship'],
                'sellersJsonSellerType' => $hop['sellers_json_seller_type'],
                'breakType' => $breakType,
                'isConfidential' => $hop['is_confidential'],
                'edgeStatus' => $edgeStatus,
                'diagnosis' => BreakClassifier::diagnose(
                    $breakType,
                    $hop['from_domain'],
                    $hop['to_domain'],
                    $hop['ads_txt_relationship']
                ),
            ];

            // Include direction for SSP mode hops
            if (isset($hop['direction'])) {
                $formattedHop['direction'] = $hop['direction'];
            }

            $formatted[] = $formattedHop;
        }

        return $formatted;
    }
}
