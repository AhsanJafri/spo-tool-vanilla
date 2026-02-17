<?php

declare(strict_types=1);

namespace SPO\SSPOptimizer;

/**
 * SSP Optimizer Analysis Orchestrator
 *
 * Coordinates the full SSP optimization pipeline:
 *   1. FETCH: Query ES for ads.txt entries for all requested publishers
 *   2. BUILD: Construct the publisher x SSP coverage matrix
 *   3. RANK: Score and sort SSPs by coverage metrics
 *   4. RECOMMEND: Run greedy set-cover to find optimal SSP combination
 *
 * This service is the single entry point called by the controller. It delegates
 * each step to a specialized component:
 *   - CoverageAnalyzer: Steps 1-2 (ES queries + matrix construction)
 *   - RankingEngine: Step 3 (SSP scoring and sorting)
 *   - RecommendationEngine: Step 4 (greedy set-cover algorithm)
 *
 * The pipeline produces an OptimizerResult that tells a DSP buyer:
 *   - Which SSPs provide the best coverage of their target publishers
 *   - Which SSPs to prioritize (based on DIRECT relationship count)
 *   - The minimum set of SSPs needed for maximum coverage
 *   - Which publishers cannot be reached through any open SSP
 */
class SSPOptimizerService
{
    /** @var CoverageAnalyzer */
    private $coverageAnalyzer;
    /** @var RankingEngine */
    private $rankingEngine;
    /** @var RecommendationEngine */
    private $recommendationEngine;

    public function __construct()
    {
        $this->coverageAnalyzer = new CoverageAnalyzer();
        $this->rankingEngine = new RankingEngine();
        $this->recommendationEngine = new RecommendationEngine();
    }

    /**
     * Run the full SSP optimizer analysis for a list of publishers.
     *
     * Pipeline:
     *   publishers[] -> CoverageAnalyzer -> matrix -> RankingEngine -> rankings
     *                                             \-> RecommendationEngine -> recommendations
     *
     * @param array<string> $publishers Normalized publisher domains
     * @return array{
     *   publisherCount: int,
     *   sspCount: int,
     *   rankings: array,
     *   recommendations: array,
     *   publishers: array<string>,
     *   uncoverable: array
     * }
     */
    public function analyze(array $publishers): array
    {
        // Step 1-2: Fetch ads.txt data from ES and build the coverage matrix.
        // This is the most expensive step — involves ES multi-search queries.
        $result = $this->coverageAnalyzer->buildMatrix($publishers);
        $matrix = $result['matrix'];
        $uncoverable = $result['uncoverable'];

        // Coverable publishers = those that have at least one SSP entry in the matrix.
        // These are the publishers we can actually include in ranking and recommendation.
        $coverablePublishers = $this->extractCoverablePublishers($matrix);

        // Step 3: Rank all SSPs by coverage of the coverable publisher set.
        // Rankings give a per-SSP view: how many publishers does each SSP reach?
        $rankings = $this->rankingEngine->rank($matrix, count($publishers));

        // Step 4: Greedy set-cover to find the minimum SSP combination.
        // Recommendations tell the DSP: "add these SSPs in this order for
        // maximum coverage with minimum partners."
        $recommendations = $this->recommendationEngine->recommend($matrix, $coverablePublishers);

        return [
            'publisherCount'  => count($publishers),
            'sspCount'        => count($rankings),
            'rankings'        => $rankings,
            'recommendations' => $recommendations,
            'publishers'      => $publishers,
            'uncoverable'     => $uncoverable,
        ];
    }

    /**
     * Extract the set of publishers that appear in at least one SSP's coverage.
     *
     * Publishers not in any SSP's coverage are already captured in the
     * "uncoverable" list by the CoverageAnalyzer. The recommendation engine
     * only works with coverable publishers because you can't recommend an SSP
     * for a publisher that has no ads.txt entries.
     *
     * @param array<string, array<string, array{relationship: string, sellerId: string, hop: int}>> $matrix
     * @return array<string> Unique publisher domains that have at least one SSP entry
     */
    private function extractCoverablePublishers(array $matrix): array
    {
        $publishers = [];

        foreach ($matrix as $ssp => $pubMap) {
            foreach ($pubMap as $publisher => $entry) {
                $publishers[$publisher] = true;
            }
        }

        return array_keys($publishers);
    }
}
