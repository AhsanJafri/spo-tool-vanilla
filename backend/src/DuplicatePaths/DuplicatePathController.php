<?php

declare(strict_types=1);

namespace SPO\DuplicatePaths;

use SPO\Core\Controller;
use SPO\Core\Request;
use SPO\Core\Response;

/**
 * Duplicate Path Detection API Controller
 *
 * Handles POST /api/duplicate-paths/analyze
 *
 * This endpoint traces a domain's supply chain to find entities reachable
 * via multiple paths — indicating double-bidding risk. The frontend's
 * "Duplicate Paths" view calls this endpoint and renders the results as
 * a list of duplicate entities sorted by severity.
 *
 * REQUEST:
 *   POST /api/duplicate-paths/analyze
 *   Body: {
 *     "domain": "example.com",       // Publisher or SSP domain to analyze
 *     "mode": "publisher" | "ssp"    // Analysis direction
 *   }
 *
 * RESPONSE:
 *   {
 *     "data": {
 *       "tracedDomain": "example.com",
 *       "mode": "publisher",
 *       "duplicates": [DuplicateEntity...],  // Entities with 2+ supply paths
 *       "totalPaths": 42                     // Total paths enumerated
 *     }
 *   }
 *
 * WHAT THE RESPONSE MEANS:
 * - Each DuplicateEntity is an SSP (publisher mode) or publisher (SSP mode)
 *   that appears at the end of 2+ distinct supply paths from the traced domain.
 * - The severity indicates double-bid risk: critical > warning > info.
 * - The faultEntity identifies who should fix the duplicate (usually the
 *   node where paths diverge — typically the publisher or an intermediary).
 * - pathNodes array in each path contains the full hop-by-hop chain with
 *   seller IDs and relationship types for the frontend's path visualization.
 */
class DuplicatePathController extends Controller
{
    /**
     * POST /api/duplicate-paths/analyze
     *
     * Analyzes supply chain for duplicate paths (double-bidding risk).
     *
     * Validates the request body, delegates to DuplicatePathService for
     * the heavy lifting (graph construction + BFS + classification), and
     * returns the results in the frontend's expected format.
     *
     * @param array<string, string> $params Route parameters (unused for POST)
     */
    public function analyze(array $params): void
    {
        // Validate required fields
        $this->requireBodyParams(['domain', 'mode']);

        $domain = Request::bodyParam('domain', '');
        $mode = Request::bodyParam('mode', 'publisher');

        // Normalize and validate domain
        $domain = $this->normalizeDomain((string) $domain);
        if ($domain === '') {
            Response::error('Invalid domain: cannot be empty after normalization', 400);
            return;
        }

        // Validate mode
        $mode = strtolower((string) $mode);
        if (!in_array($mode, ['publisher', 'ssp'], true)) {
            Response::error('Invalid mode: must be "publisher" or "ssp"', 400);
            return;
        }

        $service = new DuplicatePathService();

        try {
            $result = $service->analyze($domain, $mode);

            Response::json($result, 200, [
                'analyzedAt' => date('c'),
            ]);
        } catch (\RuntimeException $e) {
            // ES connectivity or query errors surface as RuntimeException
            // from ElasticClient. Return 500 with the error message so
            // the frontend can display a meaningful error state.
            Response::error(
                'Analysis failed: ' . $e->getMessage(),
                500
            );
        }
    }
}
