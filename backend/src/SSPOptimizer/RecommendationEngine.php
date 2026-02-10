<?php

declare(strict_types=1);

namespace SPO\SSPOptimizer;

/**
 * Greedy Set-Cover Recommendation Engine
 *
 * Finds the optimal combination of SSPs to maximize publisher coverage.
 * This is a classic instance of the Weighted Set Cover problem, which is NP-hard.
 *
 * THE ALGORITHM:
 * The greedy approach works by iteratively selecting the SSP that adds the most
 * "value" to the set of uncovered publishers. Each iteration:
 *
 *   1. For each unselected open SSP, compute a score over uncovered publishers:
 *      - DIRECT relationship: score += 3 (weighted 3x)
 *      - RESELLER relationship: score += 1
 *   2. Pick the SSP with the highest score
 *   3. Remove its publishers from the uncovered set
 *   4. Record the step with cumulative coverage stats
 *   5. Repeat until all publishers are covered or no SSP adds value
 *
 * WHY GREEDY?
 * The Weighted Set Cover problem is NP-hard — finding the true optimal solution
 * requires examining all 2^n subsets of SSPs. With 200+ SSPs, that's infeasible.
 * The greedy algorithm provides a log(n)-approximation guarantee (Chvatal 1979):
 * it will use at most O(log n) times more SSPs than the optimal solution. In
 * practice, it performs much better for AdTech portfolios because SSP coverage
 * distributions are highly skewed (a few SSPs cover most publishers).
 *
 * WHY DIRECT IS WEIGHTED 3x:
 * This is the core SPO best practice. A DIRECT relationship means:
 * - 1-hop path: publisher -> SSP -> DSP (shortest possible)
 * - Lower ad tech tax: no intermediary fees (typically 10-30% of bid value)
 * - Less fraud risk: fewer entities in the supply chain to verify
 * - Faster auction: fewer server-to-server calls means lower latency
 * The 3x weight ensures the algorithm prefers SSPs with DIRECT access even if
 * another SSP covers more publishers via RESELLER. This matches how SPO-aware
 * DSPs actually make supply path decisions.
 *
 * WALLED GARDEN EXCLUSION:
 * Walled garden and semi-walled SSPs (Google, Facebook, Amazon, etc.) are excluded
 * from recommendations because DSPs cannot freely connect to them via standard RTB.
 * Including them would produce misleading recommendations — "add Google" isn't
 * actionable advice for a DSP that doesn't have DV360 access.
 */
class RecommendationEngine
{
    /** DIRECT relationships are weighted 3x in the scoring function */
    private const DIRECT_WEIGHT = 3;

    /** RESELLER relationships get a weight of 1 */
    private const RESELLER_WEIGHT = 1;

    /**
     * Find the optimal SSP combination using the greedy set-cover algorithm.
     *
     * @param array<string, array<string, array{relationship: string, sellerId: string, hop: int}>> $matrix
     *   Coverage matrix: matrix[ssp][publisher] = CoverageEntry
     * @param array<string> $allPublishers All publisher domains in the analysis
     * @return array<int, array{
     *   ssp: string,
     *   newlyCovered: int,
     *   directCount: int,
     *   resellerCount: int,
     *   cumulativeCoverage: int,
     *   cumulativePct: float
     * }> Ordered list of recommended SSPs with cumulative coverage at each step
     */
    public function recommend(array $matrix, array $allPublishers): array
    {
        $uncovered = array_flip($allPublishers); // Use keys for O(1) lookup
        $selected = [];   // Set of already-selected SSP domains
        $recommendations = [];
        $totalCovered = 0;
        $totalPublishers = count($allPublishers);

        // Greedy loop: each iteration picks the SSP that adds the most value
        // to the set of still-uncovered publishers.
        while (!empty($uncovered)) {
            $bestSsp = '';
            $bestScore = -1;
            $bestDirect = 0;
            $bestReseller = 0;
            $bestNewlyCovered = 0;

            foreach ($matrix as $ssp => $pubMap) {
                // Skip already-selected SSPs
                if (isset($selected[$ssp])) {
                    continue;
                }

                // Skip walled garden and semi-walled SSPs — DSPs can't freely
                // connect to them, so recommending them isn't actionable.
                if (DomainAliases::getAccessType($ssp) !== 'open') {
                    continue;
                }

                $score = 0;
                $direct = 0;
                $reseller = 0;
                $newlyCovered = 0;

                foreach ($pubMap as $pub => $entry) {
                    // Only count publishers that are still uncovered
                    if (!isset($uncovered[$pub])) {
                        continue;
                    }

                    $newlyCovered++;

                    // DIRECT weighted 3x: shorter path = lower fees, less fraud
                    // risk, faster auction. This is the core SPO scoring principle.
                    if ($entry['relationship'] === 'DIRECT') {
                        $score += self::DIRECT_WEIGHT;
                        $direct++;
                    } else {
                        $score += self::RESELLER_WEIGHT;
                        $reseller++;
                    }
                }

                if ($score > $bestScore) {
                    $bestScore = $score;
                    $bestSsp = $ssp;
                    $bestDirect = $direct;
                    $bestReseller = $reseller;
                    $bestNewlyCovered = $newlyCovered;
                }
            }

            // No SSP adds any value — remaining publishers can't be covered
            // by any open SSP in the matrix (they may only exist in walled gardens).
            if ($bestSsp === '' || $bestScore <= 0) {
                break;
            }

            // Select this SSP and remove its publishers from the uncovered set
            $selected[$bestSsp] = true;
            $pubMap = $matrix[$bestSsp];
            foreach ($pubMap as $pub => $entry) {
                unset($uncovered[$pub]);
            }

            $totalCovered += $bestNewlyCovered;

            $recommendations[] = [
                'ssp'                => $bestSsp,
                'newlyCovered'       => $bestNewlyCovered,
                'directCount'        => $bestDirect,
                'resellerCount'      => $bestReseller,
                'cumulativeCoverage' => $totalCovered,
                'cumulativePct'      => $totalPublishers > 0
                    ? round(($totalCovered / $totalPublishers) * 100, 2)
                    : 0.0,
            ];
        }

        return $recommendations;
    }
}
