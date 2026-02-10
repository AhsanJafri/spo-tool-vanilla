<?php

declare(strict_types=1);

namespace SPO\ChainWalker;

use SPO\Core\Controller;
use SPO\Core\Request;
use SPO\Core\Response;

/**
 * Chain Walker API Controller
 *
 * Handles the POST /api/chain-walker/trace endpoint. This is the primary
 * entry point for the Broken Connections view in the React frontend.
 *
 * The controller is intentionally thin — it handles:
 *   1. Request validation (required fields, valid mode)
 *   2. Domain normalization (lowercase, strip protocol/www)
 *   3. Delegation to ChainWalkerService
 *   4. Response formatting
 *
 * All business logic (chain walking, classification, graph building)
 * lives in ChainWalkerService and its dependencies.
 *
 * API Contract:
 *   POST /api/chain-walker/trace
 *   Body: {
 *     "domain": "example.com",
 *     "mode": "publisher" | "ssp"
 *   }
 *   Response: {
 *     "data": {
 *       "tracedDomain": "example.com",
 *       "ownerDomain": "example.com",
 *       "hops": [ChainHop...],
 *       "errors": [],
 *       "fetchStats": { "adsTxtFetched": 1, "sellersJsonFetched": 12, ... },
 *       "graph": { "nodes": [...], "edges": [...] },
 *       "analysis": { "totalChains": 45, "statusCounts": {...}, "hops": [...] }
 *     }
 *   }
 */
class ChainWalkerController extends Controller
{
    /**
     * Handle POST /api/chain-walker/trace
     *
     * Traces the supply chain for a given domain in either publisher or SSP mode.
     *
     * Publisher mode: starts from a publisher's ads.txt and walks forward through
     * SSPs and intermediaries. Shows the publisher's complete supply path.
     *
     * SSP mode: starts from an SSP and finds all publishers that authorize it,
     * plus the SSP's downstream intermediary network. Shows the SSP's reach.
     *
     * @param array<string, string> $params Route parameters (unused for this endpoint)
     */
    public function trace(array $params = []): void
    {
        // ─── Validate required fields ────────────────────────────────
        //
        // The frontend always sends both 'domain' and 'mode', but we
        // validate anyway for direct API consumers and error safety.
        $this->requireBodyParams(['domain']);

        $body = Request::body();
        $domain = (string) ($body['domain'] ?? '');
        $mode = strtolower(trim((string) ($body['mode'] ?? 'publisher')));

        // ─── Validate mode ───────────────────────────────────────────
        //
        // Only 'publisher' and 'ssp' are valid modes. Any other value
        // gets rejected with a clear error message.
        if (!in_array($mode, ['publisher', 'ssp'], true)) {
            Response::error(
                "Invalid mode '{$mode}'. Must be 'publisher' or 'ssp'.",
                400
            );
            return;
        }

        // ─── Normalize domain ────────────────────────────────────────
        //
        // Uses the base Controller's normalizeDomain() which:
        //   - Lowercases the domain
        //   - Strips http(s):// protocol prefix
        //   - Strips trailing path/slash
        //   - Strips www. prefix (ads.txt is served from root domain)
        //
        // This is critical because ads.txt entries use lowercase domains
        // per IAB spec, and our ES data is stored normalized.
        $domain = $this->normalizeDomain($domain);

        if ($domain === '') {
            Response::error('Domain cannot be empty after normalization.', 400);
            return;
        }

        // ─── Execute trace ───────────────────────────────────────────
        //
        // Delegate to ChainWalkerService which orchestrates:
        //   1. HopTraversal or SspChainWalker (based on mode)
        //   2. GraphBuilder (converts hops to nodes + edges)
        //   3. BreakClassifier (classifies each edge)
        //   4. Response assembly (camelCase, frontend contract)
        try {
            $service = new ChainWalkerService($this->es);
            $result = $service->trace($domain, $mode);

            Response::json($result);
        } catch (\Throwable $e) {
            // Surface internal errors as a 500 with the error message.
            // In production, this should log to a monitoring system instead
            // of exposing raw error messages, but for this SPO tool
            // (internal use), transparency helps debugging.
            Response::error(
                "Chain trace failed: " . $e->getMessage(),
                500
            );
        }
    }
}
