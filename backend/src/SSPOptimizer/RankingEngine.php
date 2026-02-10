<?php

declare(strict_types=1);

namespace SPO\SSPOptimizer;

/**
 * SSP Ranking Engine
 *
 * Ranks SSPs by their coverage metrics across a set of publishers.
 * This gives DSP buyers a view of which SSPs offer the broadest and most
 * direct access to their target publisher portfolio.
 *
 * Ranking sort order: directCount DESC -> totalPublishers DESC -> avgHop ASC
 *
 * Why this sort order matters for SPO:
 * 1. directCount first: DIRECT relationships mean the publisher owns the account
 *    at the SSP. This is the shortest supply path (1 hop), meaning:
 *    - Lower ad tech tax (fewer intermediary fees deducted from the bid)
 *    - Less fraud risk (fewer entities in the chain to verify)
 *    - Faster auction (fewer server-to-server calls in the bid chain)
 *
 * 2. totalPublishers second: Among SSPs with equal DIRECT counts, prefer those
 *    that reach more publishers total (including via RESELLER relationships).
 *
 * 3. avgHop last (ascending): Lower average hop distance = more efficient paths.
 *    An SSP with avgHop=1.2 is better than one with avgHop=1.8 because more of
 *    its publisher relationships are DIRECT.
 *
 * Each SSP ranking also includes an accessType classification (open/walled/semi-walled)
 * so the UI can flag SSPs that require special platform access for DSP buyers.
 */
class RankingEngine
{
    /**
     * Rank all SSPs from the coverage matrix.
     *
     * For each SSP in the matrix, computes:
     * - totalPublishers: number of publishers this SSP can reach
     * - directCount: publishers with DIRECT relationship (hop=1)
     * - resellerCount: publishers with RESELLER relationship (hop=2)
     * - avgHop: weighted average hop distance (DIRECT=1, RESELLER=2)
     * - coveragePct: percentage of the total requested publisher set this SSP covers
     * - accessType: open|walled|semi-walled classification for DSP buyers
     *
     * @param array<string, array<string, array{relationship: string, sellerId: string, hop: int}>> $matrix
     *   Coverage matrix: matrix[ssp][publisher] = CoverageEntry
     * @param int $totalPublisherCount Total number of publishers in the analysis request
     * @return array<int, array{
     *   ssp: string,
     *   totalPublishers: int,
     *   directCount: int,
     *   resellerCount: int,
     *   avgHop: float,
     *   coveragePct: float,
     *   publishers: array<string, array{relationship: string, sellerId: string, hop: int}>,
     *   accessType: string
     * }>
     */
    public function rank(array $matrix, int $totalPublisherCount): array
    {
        $rankings = [];

        foreach ($matrix as $ssp => $pubMap) {
            $directCount = 0;
            $resellerCount = 0;

            foreach ($pubMap as $publisher => $entry) {
                if ($entry['relationship'] === 'DIRECT') {
                    $directCount++;
                } else {
                    $resellerCount++;
                }
            }

            $total = $directCount + $resellerCount;

            // Average hop distance: DIRECT=1 hop, RESELLER=2 hops.
            // This metric quantifies how "direct" an SSP's access is on average.
            // Lower is better — an avgHop of 1.0 means all relationships are DIRECT.
            $avgHop = $total > 0
                ? round(($directCount * 1 + $resellerCount * 2) / $total, 2)
                : 0.0;

            // Coverage percentage: what fraction of the requested publisher set
            // does this SSP reach? A DSP buyer wants SSPs with high coverage.
            $coveragePct = $totalPublisherCount > 0
                ? round(($total / $totalPublisherCount) * 100, 2)
                : 0.0;

            $rankings[] = [
                'ssp'             => $ssp,
                'totalPublishers' => $total,
                'directCount'     => $directCount,
                'resellerCount'   => $resellerCount,
                'avgHop'          => $avgHop,
                'coveragePct'     => $coveragePct,
                'publishers'      => $pubMap,
                'accessType'      => DomainAliases::getAccessType($ssp),
            ];
        }

        // Sort: directCount DESC, then totalPublishers DESC, then avgHop ASC.
        // This prioritizes SSPs with the most DIRECT relationships — the core
        // principle of Supply Path Optimization.
        usort($rankings, function (array $a, array $b): int {
            // Primary: more DIRECT relationships = better
            if ($b['directCount'] !== $a['directCount']) {
                return $b['directCount'] - $a['directCount'];
            }

            // Secondary: more total publishers = better reach
            if ($b['totalPublishers'] !== $a['totalPublishers']) {
                return $b['totalPublishers'] - $a['totalPublishers'];
            }

            // Tertiary: lower average hop = shorter supply path
            // Use float comparison with epsilon to handle floating point
            $diff = $a['avgHop'] - $b['avgHop'];
            if (abs($diff) > 0.001) {
                return $diff < 0 ? -1 : 1;
            }

            return 0;
        });

        return $rankings;
    }
}
