<?php

declare(strict_types=1);

namespace SPO\DuplicatePaths;

/**
 * Fault Entity Analyzer for Duplicate Supply Paths
 *
 * Identifies the entity responsible for path divergence — the node where
 * multiple paths to the same destination split apart.
 *
 * WHY FAULT ATTRIBUTION MATTERS:
 * When duplicate paths cause double-bidding, someone needs to fix it. The
 * "fault entity" is the node that creates the divergence. In practice:
 *
 * Example 1 — Publisher lists same SSP directly AND via intermediary:
 *   Path A: publisher.com → ssp.com (DIRECT)
 *   Path B: publisher.com → intermediary.com → ssp.com (RESELLER)
 *   Fault: publisher.com — they authorized both paths
 *
 * Example 2 — Two intermediaries both reach the same SSP:
 *   Path A: publisher.com → intermediary-A.com → ssp.com
 *   Path B: publisher.com → intermediary-B.com → ssp.com
 *   Fault: publisher.com — they authorized both intermediaries
 *
 * Example 3 — One intermediary has two routes to an SSP:
 *   Path A: publisher.com → intermediary.com → ssp-A.com → exchange.com
 *   Path B: publisher.com → intermediary.com → ssp-B.com → exchange.com
 *   Fault: intermediary.com — it routes through multiple SSPs
 *
 * The divergence point is the last node that all paths share before they
 * split. This is found by comparing paths prefix-by-prefix.
 */
class FaultAnalyzer
{
    /**
     * Identify the fault entity for a set of duplicate paths.
     *
     * The fault entity is the last common node before paths diverge.
     * This is the entity whose configuration (ads.txt or sellers.json
     * listings) creates the multiple routes.
     *
     * @param array<int, array{path: array<int, array{domain: string, sellerId?: string, relationship?: string}>}> $paths
     *   All paths to the same destination (minimum 2)
     * @return array{domain: string, name: string, reason: string}|null
     *   Fault entity info, or null if paths have no common prefix
     */
    public function identifyFault(array $paths): ?array
    {
        if (count($paths) < 2) {
            return null;
        }

        // Find the longest common prefix across all paths.
        // The divergence point is the last node in this prefix.
        $divergenceIndex = $this->findDivergenceIndex($paths);

        if ($divergenceIndex < 0) {
            return null;
        }

        // The fault entity is at the divergence index — the last shared node
        $faultNode = $paths[0]['path'][$divergenceIndex];
        $faultDomain = $faultNode['domain'];

        // Build a human-readable reason explaining why this entity is at fault
        $reason = $this->buildReason($paths, $divergenceIndex, $faultDomain);

        return [
            'domain' => $faultDomain,
            'name' => $faultDomain,
            'reason' => $reason,
        ];
    }

    /**
     * Find the index where paths diverge (the last common node).
     *
     * Compares paths element-by-element from the start. The divergence
     * index is the last position where ALL paths have the same domain.
     *
     * Example:
     *   Path A: [pub, interA, ssp]
     *   Path B: [pub, interB, ssp]
     *   Common prefix: [pub] → divergence at index 0
     *
     *   Path A: [pub, inter, sspA, exchange]
     *   Path B: [pub, inter, sspB, exchange]
     *   Common prefix: [pub, inter] → divergence at index 1
     *
     * @param array<int, array{path: array<int, array{domain: string}>}> $paths
     * @return int Index of the last common node, or -1 if no common prefix
     */
    private function findDivergenceIndex(array $paths): int
    {
        if (empty($paths)) {
            return -1;
        }

        // Use the shortest path length as the upper bound
        $minLength = PHP_INT_MAX;
        foreach ($paths as $pathEntry) {
            $len = count($pathEntry['path']);
            if ($len < $minLength) {
                $minLength = $len;
            }
        }

        $lastCommonIndex = -1;
        $referencePath = $paths[0]['path'];

        for ($i = 0; $i < $minLength; $i++) {
            $referenceDomain = $referencePath[$i]['domain'];
            $allMatch = true;

            for ($p = 1; $p < count($paths); $p++) {
                if ($paths[$p]['path'][$i]['domain'] !== $referenceDomain) {
                    $allMatch = false;
                    break;
                }
            }

            if ($allMatch) {
                $lastCommonIndex = $i;
            } else {
                // First mismatch found — the previous index was the divergence point
                break;
            }
        }

        return $lastCommonIndex;
    }

    /**
     * Build a human-readable explanation of why the fault entity is responsible.
     *
     * @param array<int, array{path: array<int, array{domain: string, relationship?: string}>}> $paths
     * @param int $divergenceIndex Index of the fault entity in the path
     * @param string $faultDomain Domain of the fault entity
     * @return string Human-readable explanation
     */
    private function buildReason(array $paths, int $divergenceIndex, string $faultDomain): string
    {
        $pathCount = count($paths);

        // Collect the next-hop domains (the nodes immediately after divergence)
        $nextHops = [];
        foreach ($paths as $pathEntry) {
            $hops = $pathEntry['path'];
            $nextIndex = $divergenceIndex + 1;
            if ($nextIndex < count($hops)) {
                $nextHops[] = $hops[$nextIndex]['domain'];
            }
        }
        $uniqueNextHops = array_values(array_unique($nextHops));

        // If the fault entity is the source node (index 0)
        if ($divergenceIndex === 0) {
            if (count($uniqueNextHops) > 1) {
                return sprintf(
                    '%s authorizes %d different supply routes through: %s',
                    $faultDomain,
                    $pathCount,
                    implode(', ', $uniqueNextHops)
                );
            }
            return sprintf(
                '%s creates %d paths to the same destination',
                $faultDomain,
                $pathCount
            );
        }

        // The fault entity is an intermediary node
        if (count($uniqueNextHops) > 1) {
            return sprintf(
                '%s routes inventory through %d different entities: %s',
                $faultDomain,
                count($uniqueNextHops),
                implode(', ', $uniqueNextHops)
            );
        }

        return sprintf(
            '%s is the divergence point for %d paths to the same destination',
            $faultDomain,
            $pathCount
        );
    }
}
