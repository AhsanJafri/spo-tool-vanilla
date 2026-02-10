<?php

declare(strict_types=1);

namespace SPO\Density;

use SPO\Core\Controller;
use SPO\Core\Request;
use SPO\Core\Response;

/**
 * Density Scoring API Controller
 *
 * Handles HTTP endpoints for publisher density scoring:
 * - GET  /api/density/score/:domain — Score a single publisher
 * - POST /api/density/score         — Score multiple publishers in batch
 *
 * This controller is intentionally thin — it handles HTTP concerns
 * (parameter extraction, validation, response formatting) and delegates
 * all business logic to DensityService.
 */
class DensityController extends Controller
{
    private DensityService $service;

    public function __construct()
    {
        parent::__construct();
        $this->service = new DensityService($this->es);
    }

    /**
     * GET /api/density/score/:domain
     *
     * Score a single publisher domain. Returns the density score (0-100),
     * tier classification, and the underlying metrics that produced it.
     *
     * Response: { "data": { "domain": "...", "score": N, "tier": "...", "metrics": {...} } }
     *
     * @param array<string, string> $params Route parameters (contains 'domain')
     */
    public function scoreSingle(array $params): void
    {
        $domain = $params['domain'] ?? '';

        if ($domain === '') {
            Response::error('Domain parameter is required', 400);
            return;
        }

        $domain = $this->normalizeDomain($domain);

        try {
            $score = $this->service->scoreDomain($domain);
            Response::json($score);
        } catch (\Throwable $e) {
            Response::error(
                'Failed to score domain: ' . $e->getMessage(),
                500
            );
        }
    }

    /**
     * POST /api/density/score
     *
     * Score multiple publisher domains in a single request. Designed for
     * bulk analysis workflows where an ad buyer wants to evaluate their
     * entire publisher portfolio at once.
     *
     * Request body: { "domains": ["example.com", "news.com", ...] }
     *
     * Response: {
     *   "data": {
     *     "results": [{ "domain": "...", "status": "success", "score": {...} }, ...],
     *     "summary": { "total": N, "success": N, "errors": N, "avgScore": N }
     *   }
     * }
     *
     * Limits: Max 10,000 domains per request to prevent resource exhaustion.
     *
     * @param array<string, string> $params Route parameters (unused for POST)
     */
    public function scoreBatch(array $params): void
    {
        $this->requireBodyParams(['domains']);

        $domains = Request::bodyParam('domains', []);

        if (!is_array($domains)) {
            Response::error('domains must be an array of domain strings', 400);
            return;
        }

        if (empty($domains)) {
            Response::error('domains array cannot be empty', 400);
            return;
        }

        // Cap at 10k domains to prevent a single request from consuming
        // excessive ES resources and blocking other users
        $maxDomains = 10000;
        if (count($domains) > $maxDomains) {
            Response::error(
                "Too many domains. Maximum is {$maxDomains} per request, got " . count($domains),
                400
            );
            return;
        }

        // Normalize and deduplicate domains
        $normalized = [];
        $seen = [];

        foreach ($domains as $domain) {
            if (!is_string($domain) || trim($domain) === '') {
                continue;
            }

            $clean = $this->normalizeDomain($domain);

            if (!isset($seen[$clean])) {
                $seen[$clean] = true;
                $normalized[] = $clean;
            }
        }

        if (empty($normalized)) {
            Response::error('No valid domains provided after normalization', 400);
            return;
        }

        try {
            $batchResult = $this->service->scoreBatch($normalized);
            Response::json($batchResult);
        } catch (\Throwable $e) {
            Response::error(
                'Batch scoring failed: ' . $e->getMessage(),
                500
            );
        }
    }
}
