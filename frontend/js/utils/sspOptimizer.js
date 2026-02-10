/**
 * SSP Optimizer Utilities
 * Functions for SSP optimization calculations.
 *
 * @module utils/sspOptimizer
 */

import { parseAdsTxt } from '../parsers/adsTxtParser.js';

/** @type {Object.<string, string>} */
export const SSP_DOMAIN_ALIASES = Object.freeze({
  'rubiconproject.com': 'magnite.com',
  'appnexus.com': 'xandr.com',
  'spotxchange.com': 'spotx.tv',
  'contextweb.com': 'pulsepoint.com',
  'lijit.com': 'sovrn.com',
  'rhythmone.com': 'unruly.co',
});

/**
 * Resolve an SSP domain to its canonical name.
 * @param {string} domain
 * @returns {string}
 */
export function canonicalSSP(domain) {
  return SSP_DOMAIN_ALIASES[domain] ?? domain;
}

/** @type {Set<string>} */
export const WALLED_GARDEN_SSPS = new Set([
  'google.com',
  'doubleclick.net',
  'facebook.com',
  'taboola.com',
  'outbrain.com',
]);

/** @type {Set<string>} */
export const SEMI_WALLED_SSPS = new Set([
  'aps.amazon.com',
  'amazon-adsystem.com',
]);

/**
 * Classify an SSP's access type for DSPs.
 * @param {string} ssp
 * @returns {'open' | 'walled' | 'semi-walled'}
 */
export function getAccessType(ssp) {
  if (WALLED_GARDEN_SSPS.has(ssp)) return 'walled';
  if (SEMI_WALLED_SSPS.has(ssp)) return 'semi-walled';
  return 'open';
}

/**
 * Build a coverage matrix from raw ads.txt entries for a set of publishers.
 *
 * @param {Map<string, import('../types/constants.js').AdsTxtEntry[]>} publisherEntries
 * @returns {Map<string, Map<string, import('../types/constants.js').CoverageEntry>>}
 */
export function buildCoverageMatrix(publisherEntries) {
  const matrix = new Map();

  for (const [publisher, entries] of publisherEntries) {
    const sspBest = new Map();

    for (const entry of entries) {
      const canonical = canonicalSSP(entry.domain);
      const existing = sspBest.get(canonical);
      if (!existing || (entry.relationship === 'DIRECT' && existing.entry.relationship === 'RESELLER')) {
        sspBest.set(canonical, { canonical, entry });
      }
    }

    for (const [sspDomain, { entry }] of sspBest) {
      if (!matrix.has(sspDomain)) matrix.set(sspDomain, new Map());
      matrix.get(sspDomain).set(publisher, {
        relationship: entry.relationship,
        sellerId: entry.sellerId,
        hop: entry.relationship === 'DIRECT' ? 1 : 2,
      });
    }
  }

  return matrix;
}

/**
 * Build coverage matrix from pre-computed JSON data.
 *
 * @param {import('../types/constants.js').SSPCoverageMatrix} precomputed
 * @param {string[]} publishers
 * @returns {Map<string, Map<string, import('../types/constants.js').CoverageEntry>>}
 */
export function buildCoverageMatrixFromPrecomputed(precomputed, publishers) {
  const pubSet = new Set(publishers.map(p => p.toLowerCase()));
  const matrix = new Map();

  for (const [rawSsp, pubEntries] of Object.entries(precomputed.matrix)) {
    const ssp = canonicalSSP(rawSsp);

    for (const [pub, entry] of Object.entries(pubEntries)) {
      if (!pubSet.has(pub)) continue;

      if (!matrix.has(ssp)) matrix.set(ssp, new Map());
      const existing = matrix.get(ssp).get(pub);
      if (!existing || (entry.relationship === 'DIRECT' && existing.relationship === 'RESELLER')) {
        matrix.get(ssp).set(pub, entry);
      }
    }
  }

  return matrix;
}

/**
 * Rank SSPs by coverage of the given publisher set.
 *
 * @param {Map<string, Map<string, import('../types/constants.js').CoverageEntry>>} matrix
 * @param {number} totalPublisherCount
 * @returns {import('../types/constants.js').SSPRanking[]}
 */
export function rankSSPs(matrix, totalPublisherCount) {
  /** @type {import('../types/constants.js').SSPRanking[]} */
  const rankings = [];

  for (const [ssp, pubMap] of matrix) {
    const publishers = {};
    let directCount = 0;
    let resellerCount = 0;

    for (const [pub, entry] of pubMap) {
      publishers[pub] = entry;
      if (entry.relationship === 'DIRECT') directCount++;
      else resellerCount++;
    }

    const total = directCount + resellerCount;
    const avgHop = total > 0
      ? Math.round(((directCount * 1 + resellerCount * 2) / total) * 100) / 100
      : 0;
    const coveragePct = Math.round((total / totalPublisherCount) * 10000) / 100;

    rankings.push({
      ssp,
      totalPublishers: total,
      directCount,
      resellerCount,
      avgHop,
      coveragePct,
      publishers,
      accessType: getAccessType(ssp),
    });
  }

  rankings.sort((a, b) =>
    b.directCount - a.directCount ||
    b.totalPublishers - a.totalPublishers ||
    a.avgHop - b.avgHop
  );

  return rankings;
}

/**
 * Greedy algorithm to find the optimal combination of SSPs for full coverage.
 *
 * @param {Map<string, Map<string, import('../types/constants.js').CoverageEntry>>} matrix
 * @param {string[]} allPublishers
 * @returns {import('../types/constants.js').SSPRecommendation[]}
 */
export function findOptimalCombination(matrix, allPublishers) {
  const uncovered = new Set(allPublishers);
  const selected = new Set();
  /** @type {import('../types/constants.js').SSPRecommendation[]} */
  const recommendations = [];
  let totalCovered = 0;

  while (uncovered.size > 0) {
    let bestSsp = '';
    let bestScore = -1;
    let bestDirect = 0;
    let bestReseller = 0;
    let bestNewlyCovered = 0;

    for (const [ssp, pubMap] of matrix) {
      if (selected.has(ssp)) continue;
      if (getAccessType(ssp) !== 'open') continue;

      let score = 0;
      let direct = 0;
      let reseller = 0;
      let newlyCovered = 0;

      for (const [pub, entry] of pubMap) {
        if (!uncovered.has(pub)) continue;
        newlyCovered++;
        if (entry.relationship === 'DIRECT') {
          score += 3;
          direct++;
        } else {
          score += 1;
          reseller++;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestSsp = ssp;
        bestDirect = direct;
        bestReseller = reseller;
        bestNewlyCovered = newlyCovered;
      }
    }

    if (!bestSsp || bestScore <= 0) break;

    selected.add(bestSsp);
    const pubMap = matrix.get(bestSsp);
    for (const pub of pubMap.keys()) {
      uncovered.delete(pub);
    }
    totalCovered += bestNewlyCovered;

    recommendations.push({
      ssp: bestSsp,
      newlyCovered: bestNewlyCovered,
      directCount: bestDirect,
      resellerCount: bestReseller,
      cumulativeCoverage: totalCovered,
      cumulativePct: Math.round((totalCovered / allPublishers.length) * 10000) / 100,
    });
  }

  return recommendations;
}

/**
 * Run the full SSP optimizer analysis pipeline.
 *
 * @param {Map<string, Map<string, import('../types/constants.js').CoverageEntry>>} matrix
 * @param {string[]} publishers
 * @param {import('../types/constants.js').UncoverablePublisher[]} [uncoverable=[]]
 * @returns {import('../types/constants.js').OptimizerResult}
 */
export function analyzeSSPCoverage(matrix, publishers, uncoverable = []) {
  const rankings = rankSSPs(matrix, publishers.length);
  const recommendations = findOptimalCombination(matrix, publishers);

  return {
    publisherCount: publishers.length,
    sspCount: rankings.length,
    rankings,
    recommendations,
    publishers,
    uncoverable,
  };
}

/**
 * Parse raw ads.txt text for multiple publishers and build the coverage matrix.
 *
 * @param {Map<string, string>} publisherTexts
 * @returns {Map<string, Map<string, import('../types/constants.js').CoverageEntry>>}
 */
export function parseAndBuildMatrix(publisherTexts) {
  const publisherEntries = new Map();

  for (const [domain, text] of publisherTexts) {
    const result = parseAdsTxt(text, `https://${domain}/ads.txt`);
    if (result.entries.length > 0) {
      publisherEntries.set(domain, result.entries);
    }
  }

  return buildCoverageMatrix(publisherEntries);
}
