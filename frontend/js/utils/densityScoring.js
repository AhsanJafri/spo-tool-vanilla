/**
 * Density Scoring Utilities
 * Functions for calculating publisher density scores.
 *
 * @module utils/densityScoring
 */

import { getDensityTier } from '../types/constants.js';

/**
 * Extract raw density metrics from a parsed ads.txt result.
 *
 * @param {import('../types/constants.js').AdsTxtResult} adsTxt
 * @returns {import('../types/constants.js').DensityMetrics}
 */
export function extractDensityMetrics(adsTxt) {
  const totalEntries = adsTxt.entries.length;
  const directCount = adsTxt.entries.filter((e) => e.relationship === 'DIRECT').length;
  const resellerCount = adsTxt.entries.filter((e) => e.relationship === 'RESELLER').length;
  const directPct = totalEntries > 0 ? Math.round((directCount / totalEntries) * 100) : 0;

  const sspDomains = new Set();
  const directDomainSet = new Set();
  const resellerDomainSet = new Set();
  for (const entry of adsTxt.entries) {
    sspDomains.add(entry.domain);
    if (entry.relationship === 'DIRECT') {
      directDomainSet.add(entry.domain);
    } else {
      resellerDomainSet.add(entry.domain);
    }
  }
  const uniqueSSPs = sspDomains.size;
  const directDomains = Array.from(directDomainSet).sort();
  const resellerDomains = Array.from(resellerDomainSet).sort();

  return { totalEntries, directCount, resellerCount, directPct, uniqueSSPs, directDomains, resellerDomains };
}

/**
 * Calculate density score (0-100, higher = denser/more bloated).
 *
 * Three weighted factors:
 * - Volume (40%): min(100, totalEntries / 25)
 * - Reseller volume (35%): min(100, resellerCount / 20)
 * - SSP spread (25%): min(100, uniqueSSPs)
 *
 * @param {import('../types/constants.js').AdsTxtResult} adsTxt
 * @param {string} domain
 * @returns {import('../types/constants.js').DensityScore}
 */
export function calculateDensityScore(adsTxt, domain) {
  const metrics = extractDensityMetrics(adsTxt);
  const { totalEntries, resellerCount, uniqueSSPs } = metrics;

  if (totalEntries === 0) {
    return {
      domain,
      score: 0,
      tier: getDensityTier(0),
      metrics,
    };
  }

  const volume = Math.min(100, totalEntries / 25);
  const resellerVolume = Math.min(100, resellerCount / 20);
  const sspSpread = Math.min(100, uniqueSSPs);

  const score = Math.round(volume * 0.4 + resellerVolume * 0.35 + sspSpread * 0.25);

  return {
    domain,
    score,
    tier: getDensityTier(score),
    metrics,
  };
}
