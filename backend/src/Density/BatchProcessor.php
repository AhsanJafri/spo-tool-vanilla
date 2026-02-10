<?php

declare(strict_types=1);

namespace SPO\Density;

use SPO\Core\ElasticClient;

/**
 * Batch Density Score Processor
 *
 * Efficiently scores 10k+ publisher domains by using Elasticsearch's
 * _msearch (multi-search) API to send many aggregation queries in a
 * single HTTP request.
 *
 * Without batching, scoring 10,000 domains would require 10,000 separate
 * HTTP requests to ES. With _msearch in chunks of 50, it's only 200 requests,
 * each carrying 50 queries. ES processes them in parallel internally.
 *
 * Chunk size tradeoff:
 * - Too small (10): More HTTP round-trips, underutilizes ES parallelism
 * - Too large (500): Risk ES thread pool exhaustion, large response payloads
 * - Sweet spot (50): Balances throughput with ES resource usage
 */
class BatchProcessor
{
    private ElasticClient $es;
    private MetricsExtractor $extractor;
    private ScoringEngine $engine;

    /**
     * Domains per _msearch request. Tuned for typical ES cluster capacity.
     * For clusters with more resources, this can be increased to 100.
     */
    private const CHUNK_SIZE = 50;

    public function __construct(
        ElasticClient $es,
        MetricsExtractor $extractor,
        ScoringEngine $engine
    ) {
        $this->es = $es;
        $this->extractor = $extractor;
        $this->engine = $engine;
    }

    /**
     * Score multiple domains in efficient batches.
     *
     * Returns a result for every requested domain, even if scoring fails.
     * Failed domains get status='error' with a message — this lets the
     * frontend display partial results instead of failing entirely.
     *
     * @param array<string> $domains List of publisher domains to score
     * @return array{
     *   results: array<int, array{domain: string, status: string, score?: array, error?: string}>,
     *   summary: array{total: int, success: int, errors: int, avgScore: int}
     * }
     */
    public function processBatch(array $domains): array
    {
        $results    = [];
        $totalScore = 0;
        $successCount = 0;
        $errorCount   = 0;

        // Process domains in chunks to avoid overwhelming ES
        $chunks = array_chunk($domains, self::CHUNK_SIZE);

        foreach ($chunks as $chunk) {
            $chunkResults = $this->processChunk($chunk);

            foreach ($chunkResults as $result) {
                $results[] = $result;

                if ($result['status'] === 'success') {
                    $totalScore += $result['score']['score'];
                    $successCount++;
                } else {
                    $errorCount++;
                }
            }
        }

        $avgScore = $successCount > 0 ? (int) round($totalScore / $successCount) : 0;

        return [
            'results' => $results,
            'summary' => [
                'total'    => count($domains),
                'success'  => $successCount,
                'errors'   => $errorCount,
                'avgScore' => $avgScore,
            ],
        ];
    }

    /**
     * Process a single chunk of domains via ES _msearch.
     *
     * _msearch format: alternating header/body lines in NDJSON.
     * Each header specifies the index, each body is the search query.
     *
     * ES response contains one result per query in the same order,
     * so we can zip domains with their results by index.
     *
     * @param array<string> $domains Chunk of domains (max CHUNK_SIZE)
     * @return array<int, array{domain: string, status: string, score?: array, error?: string}>
     */
    private function processChunk(array $domains): array
    {
        // Build the _msearch body: alternating header + body lines
        $msearchBody = [];

        foreach ($domains as $domain) {
            $queryParts = $this->extractor->buildQueryForDomain($domain);
            // Header line: specifies which index to search
            $msearchBody[] = ['index' => $queryParts['index']];
            // Body line: the actual search query with aggregations
            $msearchBody[] = $queryParts['body'];
        }

        try {
            $esClient = $this->es->getClient();
            $response = $esClient->msearch(['body' => $msearchBody]);
            $responses = $response->asArray()['responses'] ?? [];
        } catch (\Throwable $e) {
            // If the entire _msearch fails, mark all domains in this chunk as errors
            return array_map(fn(string $d) => [
                'domain' => $d,
                'status' => 'error',
                'error'  => 'Elasticsearch query failed: ' . $e->getMessage(),
            ], $domains);
        }

        $results = [];

        foreach ($domains as $i => $domain) {
            $esResponse = $responses[$i] ?? null;

            if ($esResponse === null || isset($esResponse['error'])) {
                $errorMsg = isset($esResponse['error'])
                    ? (is_array($esResponse['error'])
                        ? ($esResponse['error']['reason'] ?? 'Unknown ES error')
                        : (string) $esResponse['error'])
                    : 'No response from Elasticsearch';

                $results[] = [
                    'domain' => $domain,
                    'status' => 'error',
                    'error'  => $errorMsg,
                ];
                continue;
            }

            try {
                $metrics = $this->extractor->parseAggregations($esResponse);
                $score   = $this->engine->score($metrics, $domain);

                $results[] = [
                    'domain' => $domain,
                    'status' => 'success',
                    'score'  => $score,
                ];
            } catch (\Throwable $e) {
                $results[] = [
                    'domain' => $domain,
                    'status' => 'error',
                    'error'  => 'Scoring failed: ' . $e->getMessage(),
                ];
            }
        }

        return $results;
    }
}
