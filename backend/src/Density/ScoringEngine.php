<?php

declare(strict_types=1);

namespace SPO\Density;

/**
 * Density Scoring Engine
 *
 * Calculates a publisher's "density score" (0-100) based on their ads.txt file.
 * Higher scores = more bloated supply chain = worse for ad buyers.
 *
 * This is the backend implementation of the exact same algorithm used in the
 * React frontend (src/utils/densityScoring.ts). Both MUST produce identical
 * results for any given set of metrics.
 *
 * WHY DENSITY SCORING MATTERS FOR AD BUYERS:
 *
 * When a publisher's ads.txt is bloated, buyers face three concrete problems:
 *
 * 1. Ad Tech Tax (Volume factor, 40% weight):
 *    More SSP relationships = more intermediaries taking fees on each impression.
 *    A publisher with 2500+ ads.txt entries is paying multiple middlemen,
 *    and those fees come out of the buyer's bid price.
 *
 * 2. Opaque Supply Chain (Reseller Volume factor, 35% weight):
 *    RESELLER entries mean the publisher authorized intermediaries to resell
 *    their inventory. Many resellers = long, opaque chain where it's hard
 *    to verify the impression is legitimate. This is where ad fraud hides.
 *
 * 3. Bid Duplication (SSP Spread factor, 25% weight):
 *    When a publisher is listed on 100+ exchanges, the same impression gets
 *    offered to buyers through many paths simultaneously. Buyers waste money
 *    bidding against themselves through different SSPs for the same eyeball.
 */
class ScoringEngine
{
    // ── Weight Constants ─────────────────────────────────────────────
    // These weights reflect relative importance to ad buyers:
    // - Volume gets the most weight because total entry count is the
    //   strongest signal of supply chain complexity.
    // - Reseller volume is next because resellers are the primary source
    //   of unauthorized/duplicate inventory.
    // - SSP spread gets the least weight because some large publishers
    //   legitimately work with many exchanges.

    private const WEIGHT_VOLUME = 0.40;
    private const WEIGHT_RESELLER = 0.35;
    private const WEIGHT_SSP_SPREAD = 0.25;

    // ── Normalization Divisors ───────────────────────────────────────
    // These divisors scale raw counts to 0-100 before weighting.
    // Chosen based on industry data: a publisher with 2500+ entries
    // is in the extreme tail of the distribution.

    private const VOLUME_DIVISOR = 25;        // 2500 entries → score of 100
    private const RESELLER_DIVISOR = 20;      // 2000 resellers → score of 100
    private const SSP_SPREAD_MAX = 100;       // 100+ unique SSPs → score of 100

    // ── Tier Boundaries ─────────────────────────────────────────────
    // Must match frontend getDensityTier() in types/density.ts exactly.

    private const TIER_LEAN_MAX = 20;
    private const TIER_MODERATE_MAX = 40;
    private const TIER_DENSE_MAX = 60;
    private const TIER_HEAVY_MAX = 80;

    /**
     * Calculate the density score from extracted metrics.
     *
     * EXACT FORMULA (must match frontend):
     *   volume        = min(100, totalEntries / 25)
     *   resellerVol   = min(100, resellerCount / 20)
     *   sspSpread     = min(100, uniqueSSPs)
     *   score         = round(volume * 0.40 + resellerVol * 0.35 + sspSpread * 0.25)
     *
     * @param array{
     *   totalEntries: int,
     *   directCount: int,
     *   resellerCount: int,
     *   directPct: int,
     *   uniqueSSPs: int,
     *   directDomains: string[],
     *   resellerDomains: string[]
     * } $metrics Extracted density metrics
     * @param string $domain Publisher domain being scored
     * @return array{
     *   domain: string,
     *   score: int,
     *   tier: string,
     *   metrics: array
     * } Complete density score result
     */
    public function score(array $metrics, string $domain): array
    {
        $totalEntries  = $metrics['totalEntries'] ?? 0;
        $resellerCount = $metrics['resellerCount'] ?? 0;
        $uniqueSSPs    = $metrics['uniqueSSPs'] ?? 0;

        // Empty ads.txt = score of 0 (no supply chain to evaluate)
        if ($totalEntries === 0) {
            return [
                'domain'  => $domain,
                'score'   => 0,
                'tier'    => self::getTier(0),
                'metrics' => $metrics,
            ];
        }

        // Normalize each factor to 0-100 range before applying weights.
        // min(100, ...) caps each factor so no single component can
        // disproportionately inflate the score.
        $volume        = min(100, $totalEntries / self::VOLUME_DIVISOR);
        $resellerVol   = min(100, $resellerCount / self::RESELLER_DIVISOR);
        $sspSpread     = min(100, $uniqueSSPs);  // Already on 0-100 scale

        // Weighted combination — round() matches frontend Math.round()
        $score = (int) round(
            $volume      * self::WEIGHT_VOLUME
            + $resellerVol * self::WEIGHT_RESELLER
            + $sspSpread   * self::WEIGHT_SSP_SPREAD
        );

        return [
            'domain'  => $domain,
            'score'   => $score,
            'tier'    => self::getTier($score),
            'metrics' => $metrics,
        ];
    }

    /**
     * Classify a score into a density tier.
     *
     * MUST match frontend getDensityTier() exactly:
     *   0-20:  lean     — clean ads.txt, few partners
     *   21-40: moderate — reasonable, normal for mid-size publishers
     *   41-60: dense    — getting bloated, review recommended
     *   61-80: heavy    — significant bloat, many unauthorized resellers likely
     *   81-100: extreme — severely bloated, immediate action needed
     */
    public static function getTier(int $score): string
    {
        if ($score <= self::TIER_LEAN_MAX) {
            return 'lean';
        }
        if ($score <= self::TIER_MODERATE_MAX) {
            return 'moderate';
        }
        if ($score <= self::TIER_DENSE_MAX) {
            return 'dense';
        }
        if ($score <= self::TIER_HEAVY_MAX) {
            return 'heavy';
        }
        return 'extreme';
    }
}
