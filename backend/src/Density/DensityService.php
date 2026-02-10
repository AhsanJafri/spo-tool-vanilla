<?php

declare(strict_types=1);

namespace SPO\Density;

use SPO\Core\ElasticClient;

/**
 * Density Scoring Service
 *
 * Orchestrates single-domain and batch scoring by wiring together the
 * MetricsExtractor (data from ES), ScoringEngine (algorithm), and
 * BatchProcessor (efficient multi-domain queries).
 *
 * This service is the single entry point that DensityController calls.
 * It keeps the controller thin (HTTP concerns only) and the individual
 * components focused (extraction, scoring, batching).
 */
class DensityService
{
    private MetricsExtractor $extractor;
    private ScoringEngine $engine;
    private BatchProcessor $batchProcessor;

    public function __construct(ElasticClient $es)
    {
        $this->extractor      = new MetricsExtractor($es);
        $this->engine          = new ScoringEngine();
        $this->batchProcessor  = new BatchProcessor($es, $this->extractor, $this->engine);
    }

    /**
     * Score a single publisher domain.
     *
     * Extracts metrics from ES, runs the scoring algorithm, and returns
     * the complete DensityScore object matching the frontend contract.
     *
     * @param string $domain Normalized publisher domain
     * @return array{domain: string, score: int, tier: string, metrics: array}
     */
    public function scoreDomain(string $domain): array
    {
        $metrics = $this->extractor->extractForDomain($domain);
        return $this->engine->score($metrics, $domain);
    }

    /**
     * Score multiple publisher domains in an efficient batch.
     *
     * Uses ES _msearch to minimize HTTP round-trips. Domains are processed
     * in chunks of 50, and each domain gets an individual result (success
     * or error) so the frontend can show partial results.
     *
     * @param array<string> $domains List of normalized publisher domains
     * @return array{
     *   results: array<int, array{domain: string, status: string, score?: array, error?: string}>,
     *   summary: array{total: int, success: int, errors: int, avgScore: int}
     * }
     */
    public function scoreBatch(array $domains): array
    {
        return $this->batchProcessor->processBatch($domains);
    }
}
