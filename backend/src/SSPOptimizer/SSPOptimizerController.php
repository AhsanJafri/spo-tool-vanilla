<?php

declare(strict_types=1);

namespace SPO\SSPOptimizer;

use SPO\Core\Controller;
use SPO\Core\Request;
use SPO\Core\Response;

/**
 * SSP Optimizer API Controller
 *
 * Handles:
 *   POST /api/ssp-optimizer/analyze — Full portfolio optimization
 *   GET  /api/ssp-optimizer/ssp/:ssp — Single SSP detail lookup
 *
 * This endpoint accepts a list of publisher domains and returns:
 * - SSP rankings (all SSPs sorted by coverage quality)
 * - SSP recommendations (greedy set-cover optimal combination)
 * - Uncoverable publishers (those with no ads.txt data)
 *
 * Request body:
 *   { "publishers": ["example.com", "news.com", "blog.org", ...] }
 *
 * Response:
 *   {
 *     "data": {
 *       "publisherCount": 10,
 *       "sspCount": 25,
 *       "rankings": [SSPRanking...],
 *       "recommendations": [SSPRecommendation...],
 *       "publishers": ["example.com", ...],
 *       "uncoverable": [UncoverablePublisher...]
 *     }
 *   }
 *
 * The endpoint is designed for portfolio-level analysis where a DSP buyer
 * provides their target publisher list and gets back actionable SPO guidance.
 * Typical use case: "I want to reach these 200 publishers — which SSPs should
 * I connect to, and in what order?"
 */
class SSPOptimizerController extends Controller
{
    /**
     * POST /api/ssp-optimizer/analyze
     *
     * Validates the publisher list, normalizes domains, and delegates
     * to SSPOptimizerService for the full analysis pipeline.
     *
     * @param array<string, string> $params Route parameters (unused for this endpoint)
     */
    public function analyze(array $params): void
    {
        // Validate required field
        $this->requireBodyParams(['publishers']);

        $rawPublishers = Request::bodyParam('publishers', []);

        // Validate that publishers is a non-empty array
        if (!is_array($rawPublishers) || empty($rawPublishers)) {
            Response::error(
                'publishers must be a non-empty array of domain strings',
                400
            );
            return;
        }

        // Cap the publisher list to prevent abuse — analyzing 10,000 publishers
        // would generate massive ES queries. 500 is generous for real-world use.
        $maxPublishers = 500;
        if (count($rawPublishers) > $maxPublishers) {
            Response::error(
                "Too many publishers. Maximum is {$maxPublishers}, got " . count($rawPublishers),
                400
            );
            return;
        }

        // Normalize and deduplicate publisher domains.
        // Publishers in ads.txt are case-insensitive per IAB spec.
        $publishers = [];
        $seen = [];

        foreach ($rawPublishers as $raw) {
            if (!is_string($raw) || trim($raw) === '') {
                continue;
            }
            $normalized = $this->normalizeDomain($raw);
            if ($normalized !== '' && !isset($seen[$normalized])) {
                $seen[$normalized] = true;
                $publishers[] = $normalized;
            }
        }

        if (empty($publishers)) {
            Response::error(
                'No valid publisher domains provided after normalization',
                400
            );
            return;
        }

        // Run the full analysis pipeline: fetch -> matrix -> rank -> recommend
        $service = new SSPOptimizerService();

        try {
            $result = $service->analyze($publishers);
            Response::json($result);
        } catch (\Throwable $e) {
            Response::error(
                'SSP optimizer analysis failed: ' . $e->getMessage(),
                500
            );
        }
    }

    /**
     * GET /api/ssp-optimizer/ssp/:ssp
     *
     * Returns metadata for a single SSP: alias resolution, access type
     * classification, and known aliases. Useful for the frontend to display
     * SSP detail cards and explain walled garden classifications.
     *
     * @param array<string, string> $params Route parameters with 'ssp' key
     */
    public function sspDetail(array $params): void
    {
        $rawSsp = $params['ssp'] ?? '';

        if ($rawSsp === '') {
            Response::error('SSP domain parameter is required', 400);
            return;
        }

        $ssp = strtolower(trim($rawSsp));
        $canonical = DomainAliases::resolve($ssp);
        $accessType = DomainAliases::getAccessType($canonical);

        // Check if this SSP was resolved from an alias
        $isAlias = ($canonical !== $ssp);

        Response::json([
            'ssp'         => $canonical,
            'inputDomain' => $ssp,
            'isAlias'     => $isAlias,
            'accessType'  => $accessType,
            'aliases'     => DomainAliases::getAllAliases(),
        ]);
    }
}
