<?php

declare(strict_types=1);

namespace SPO\DuplicatePaths;

/**
 * Severity Classifier for Duplicate Supply Paths
 *
 * Classifies the risk level of duplicate paths based on path count,
 * relationship mix (DIRECT vs RESELLER), and intermediary diversity.
 *
 * WHY SEVERITY MATTERS:
 * Not all duplicate paths are equally harmful. The severity classification
 * helps DSPs and publishers prioritize which duplicates to fix first:
 *
 * CRITICAL (must fix — active revenue loss):
 *   - 4+ paths: Extreme redundancy. The SSP is almost certainly double-bidding
 *     on every impression. Each additional path multiplies the bid inflation.
 *   - 3+ paths with DIRECT+RESELLER mix: The publisher has a DIRECT relationship
 *     with the SSP AND the same SSP appears via RESELLER intermediaries. The SSP
 *     sees the publisher's inventory from multiple angles and will bid against
 *     itself. The DIRECT path should always win (lower take rate), but the
 *     RESELLER paths inflate the clearing price.
 *
 * WARNING (should fix — potential waste):
 *   - DIRECT+RESELLER mix (any count): Even with just 2 paths, mixing DIRECT
 *     and RESELLER creates double-bid risk. The SSP can't reliably deduplicate
 *     when it sees the same inventory via different relationship types.
 *   - Different intermediaries: Paths through different intermediaries mean
 *     the SSP can't deduplicate based on seller_id alone. Each intermediary
 *     has its own seller_id, making the same impression look like different
 *     inventory to the SSP.
 *
 * INFO (low priority — likely intentional):
 *   - 2 paths via the same intermediary: The publisher probably lists the
 *     SSP directly AND the intermediary also lists the SSP. This is common
 *     and often intentional (belt-and-suspenders authorization). The SSP
 *     can usually deduplicate these because the seller_id is the same.
 */
class SeverityClassifier
{
    /**
     * Classify the severity of a set of duplicate paths to the same destination.
     *
     * @param array<int, array{path: array<int, array{domain: string, sellerId?: string, relationship?: string, breakType?: string, sellerType?: string}>, destination: string, hopCount: int}> $paths
     * @return string 'critical' | 'warning' | 'info'
     */
    public function classify(array $paths): string
    {
        $pathCount = count($paths);

        if ($pathCount < 2) {
            // Not actually a duplicate — shouldn't reach here, but handle gracefully
            return 'info';
        }

        // Extract relationship types across all paths.
        // A path's relationship is determined by the relationship of the FIRST hop
        // from the source (the ads.txt entry), since that defines how the publisher
        // authorized the connection. Deeper hops are always RESELLER by definition.
        $relationships = $this->extractRelationships($paths);
        $hasDirect = in_array('DIRECT', $relationships, true);
        $hasReseller = in_array('RESELLER', $relationships, true);
        $hasMixedRelationships = $hasDirect && $hasReseller;

        // Extract unique intermediary sets to check if paths diverge through
        // different intermediaries (which prevents SSP-side deduplication)
        $intermediarySets = $this->extractIntermediarySets($paths);
        $hasDifferentIntermediaries = count($intermediarySets) > 1;

        // CRITICAL: 4+ paths — extreme redundancy, guaranteed double-bidding
        if ($pathCount >= 4) {
            return 'critical';
        }

        // CRITICAL: 3+ paths AND mixed DIRECT+RESELLER — the SSP sees the same
        // inventory via its own direct relationship AND through resellers,
        // making deduplication nearly impossible
        if ($pathCount >= 3 && $hasMixedRelationships) {
            return 'critical';
        }

        // WARNING: Mixed relationship types — DIRECT+RESELLER creates double-bid
        // risk even with just 2 paths because the SSP's deduplication logic
        // treats DIRECT and RESELLER inventory differently
        if ($hasMixedRelationships) {
            return 'warning';
        }

        // WARNING: Different intermediaries — even if all paths are RESELLER,
        // each intermediary uses a different seller_id, so the SSP can't
        // correlate the bids as coming from the same publisher
        if ($hasDifferentIntermediaries) {
            return 'warning';
        }

        // INFO: 2 paths via the same intermediary — likely intentional,
        // the SSP can probably deduplicate because seller_ids match
        return 'info';
    }

    /**
     * Extract the first-hop relationship type from each path.
     *
     * The first hop (source → first neighbor) carries the ads.txt relationship
     * that defines how the publisher authorized this supply route. This is the
     * relationship that matters for double-bid risk assessment.
     *
     * @param array<int, array{path: array<int, array{domain: string, relationship?: string}>}> $paths
     * @return array<string> Unique relationship types found ('DIRECT', 'RESELLER')
     */
    private function extractRelationships(array $paths): array
    {
        $relationships = [];

        foreach ($paths as $pathEntry) {
            $hops = $pathEntry['path'];

            // The relationship is on the edge from hop[0] to hop[1].
            // In our path structure, the relationship is stored on hop[1]
            // (the target node of the first edge) because it describes
            // how that node was reached.
            if (count($hops) >= 2 && isset($hops[1]['relationship'])) {
                $relationships[] = $hops[1]['relationship'];
            }
        }

        return array_values(array_unique($relationships));
    }

    /**
     * Extract the set of intermediary domains for each path.
     *
     * Intermediaries are all nodes between source (index 0) and destination
     * (last index). If two paths share the same intermediary set, the SSP
     * can likely deduplicate them. Different intermediary sets mean different
     * seller_ids, preventing deduplication.
     *
     * @param array<int, array{path: array<int, array{domain: string}>}> $paths
     * @return array<string> Unique intermediary set signatures (sorted domain lists)
     */
    private function extractIntermediarySets(array $paths): array
    {
        $signatures = [];

        foreach ($paths as $pathEntry) {
            $hops = $pathEntry['path'];

            // Intermediaries = everything except first (source) and last (destination)
            $intermediaries = [];
            for ($i = 1, $last = count($hops) - 1; $i < $last; $i++) {
                $intermediaries[] = $hops[$i]['domain'];
            }

            sort($intermediaries);
            $sig = implode('|', $intermediaries);
            $signatures[] = $sig;
        }

        return array_values(array_unique($signatures));
    }
}
