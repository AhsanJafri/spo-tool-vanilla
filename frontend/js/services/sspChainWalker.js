/**
 * SSP Chain Walker Service
 * Walks chains from the SSP perspective (upstream and downstream tracing).
 * Converted from TypeScript -- all business logic preserved exactly.
 *
 * @module services/sspChainWalker
 */

import { parseSellersJson } from '../parsers/sellersJsonParser.js';
import { fetchSellersJson } from './fetchProxy.js';
import { normalizedDomain } from '../utils/graphHelpers.js';

const MAX_UPSTREAM_HOPS = 5;
const MAX_DOWNSTREAM_HOPS = 5;

/**
 * Walk the supply chain from an SSP's perspective.
 *
 * UPSTREAM (finding publishers who list this SSP):
 *   Hop 1: Publishers in SSP's sellers.json (seller_type=PUBLISHER)
 *   Hop 2: Publishers in intermediaries' sellers.json (SSP -> int -> publisher)
 *   Hop 3+: Deeper chains through multiple intermediaries
 *
 * DOWNSTREAM (SSP's reseller network):
 *   Hop 1: Intermediaries in SSP's sellers.json
 *   Hop 2+: Deeper intermediary chains
 *
 * @param {string} sspDomain - The SSP domain to trace from
 * @param {string} direction - 'upstream', 'downstream', or 'all'
 * @param {((progress: {phase: string, hop: number, detail: string}) => void)} [onProgress]
 * @returns {Promise<Object>} SspChainResult
 */
export async function walkSspChain(sspDomain, direction, onProgress) {
  const domain = normalizedDomain(sspDomain);
  /** @type {Array<Object>} */
  const upstream = [];
  /** @type {Array<Object>} */
  const downstream = [];
  /** @type {string[]} */
  const errors = [];
  const fetchStats = {
    adsTxtFetched: 0,
    sellersJsonFetched: 0,
    cacheHits: 0,
    errors: 0,
  };

  /** @type {Map<string, Object|null>} */
  const sellersJsonCache = new Map();
  const visitedDomains = new Set();
  visitedDomains.add(domain);

  // Helper to fetch sellers.json with caching
  async function getSellersJson(targetDomain) {
    const key = normalizedDomain(targetDomain);
    if (sellersJsonCache.has(key)) {
      fetchStats.cacheHits++;
      return sellersJsonCache.get(key);
    }

    try {
      const raw = await fetchSellersJson(key);
      fetchStats.sellersJsonFetched++;
      const result = parseSellersJson(raw, `https://${key}/sellers.json`);
      sellersJsonCache.set(key, result);
      return result;
    } catch (err) {
      fetchStats.errors++;
      sellersJsonCache.set(key, null);
      return null;
    }
  }

  // --- Fetch SSP's sellers.json (needed for both directions) ---
  onProgress?.({ phase: 'sellers.json', hop: 0, detail: `Fetching sellers.json for ${domain}` });
  const sspSellersJson = await getSellersJson(domain);

  if (!sspSellersJson) {
    errors.push(`Could not fetch sellers.json for SSP ${domain}`);
    return {
      sspDomain: domain,
      upstream,
      downstream,
      errors,
      fetchStats,
      sspPositionDistribution: [],
      uniquePublisherCount: 0,
    };
  }

  // --- UPSTREAM: Find publishers who reach this SSP ---
  if (direction === 'upstream' || direction === 'all') {
    onProgress?.({ phase: 'upstream', hop: 1, detail: `Building upstream paths for ${domain}` });

    await walkUpstream(
      domain,
      sspSellersJson,
      1,
      upstream,
      visitedDomains,
      fetchStats,
      onProgress,
      getSellersJson
    );
  }

  // --- DOWNSTREAM: Follow INTERMEDIARY entries from SSP's sellers.json ---
  if (direction === 'downstream' || direction === 'all') {
    // Reset visited for downstream (can overlap with upstream)
    const downstreamVisited = new Set();
    downstreamVisited.add(domain);

    await walkDownstream(
      domain,
      sspSellersJson,
      1,
      downstream,
      downstreamVisited,
      fetchStats,
      onProgress,
      getSellersJson
    );
  }

  // Compute SSP position distribution (upstream only)
  /** @type {Map<number, number>} */
  const hopCounts = new Map();
  const uniquePublishers = new Set();
  for (const hop of upstream) {
    hopCounts.set(hop.hop, (hopCounts.get(hop.hop) || 0) + 1);
    uniquePublishers.add(hop.publisherDomain);
  }

  const sspPositionDistribution = Array.from(hopCounts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([hop, count]) => ({ hop, count }));

  return {
    sspDomain: domain,
    upstream,
    downstream,
    errors,
    fetchStats,
    sspPositionDistribution,
    uniquePublisherCount: uniquePublishers.size,
  };
}

/**
 * Walk upstream to find publishers who can reach this SSP.
 *
 * Hop 1: PUBLISHER entries in SSP's sellers.json (direct relationship)
 * Hop 2+: PUBLISHER entries in intermediaries' sellers.json (via intermediary)
 *
 * @param {string} fromDomain
 * @param {Object} sellersJson
 * @param {number} currentHop
 * @param {Array<Object>} upstream
 * @param {Set<string>} visitedDomains
 * @param {Object} fetchStats
 * @param {Function|undefined} onProgress
 * @param {Function} getSellersJson
 * @param {string[]} [intermediaryPath]
 * @returns {Promise<void>}
 */
async function walkUpstream(
  fromDomain,
  sellersJson,
  currentHop,
  upstream,
  visitedDomains,
  fetchStats,
  onProgress,
  getSellersJson,
  intermediaryPath = []
) {
  if (currentHop > MAX_UPSTREAM_HOPS) return;

  // Get all sellers from this entity's sellers.json
  const publishers = sellersJson.sellers.filter((s) => s.sellerType === 'PUBLISHER');
  const intermediaries = sellersJson.sellers.filter(
    (s) => s.sellerType === 'INTERMEDIARY' || s.sellerType === 'BOTH'
  );

  onProgress?.({
    phase: 'upstream',
    hop: currentHop,
    detail: `Hop ${currentHop}: Found ${publishers.length} publishers, ${intermediaries.length} intermediaries`,
  });

  // Add PUBLISHER entries as upstream hops at this level
  for (const seller of publishers) {
    if (!seller.domain) continue;

    const pubDomain = normalizedDomain(seller.domain);

    // Determine break type
    let breakType = 'VALID';
    if (seller.isConfidential) {
      breakType = 'CONFIDENTIAL';
    }

    // Relationship: hop 1 = DIRECT, hop 2+ = RESELLER (via intermediary)
    const relationship = currentHop === 1 ? 'DIRECT' : 'RESELLER';

    upstream.push({
      hop: currentHop,
      publisherDomain: pubDomain,
      sspDomain: fromDomain,
      sellerId: seller.sellerId,
      relationship,
      breakType,
      intermediaryPath: intermediaryPath.length > 0 ? [...intermediaryPath] : undefined,
      intermediary: intermediaryPath.length > 0 ? intermediaryPath[intermediaryPath.length - 1] : undefined,
    });
  }

  // Process INTERMEDIARY/BOTH entries to find more publishers at deeper hops
  if (currentHop < MAX_UPSTREAM_HOPS && intermediaries.length > 0) {
    /** @type {Array<{domain: string, sellerId: string, name?: string}>} */
    const nextHopQueue = [];

    for (const seller of intermediaries) {
      if (!seller.domain) continue;

      const intDomain = normalizedDomain(seller.domain);

      // Skip if already visited
      if (visitedDomains.has(intDomain)) continue;
      visitedDomains.add(intDomain);

      nextHopQueue.push({
        domain: intDomain,
        sellerId: seller.sellerId,
        name: seller.name,
      });
    }

    if (nextHopQueue.length > 0) {
      onProgress?.({
        phase: 'upstream',
        hop: currentHop + 1,
        detail: `Fetching ${nextHopQueue.length} intermediary sellers.json files for hop ${currentHop + 1}`,
      });

      // Fetch all next-hop sellers.json in parallel
      const fetchPromises = nextHopQueue.map(async (item) => {
        const nextSellersJson = await getSellersJson(item.domain);
        return { item, sellersJson: nextSellersJson };
      });

      const results = await Promise.allSettled(fetchPromises);

      for (const result of results) {
        if (result.status === 'fulfilled' && result.value.sellersJson) {
          const newPath = [...intermediaryPath, result.value.item.domain];
          await walkUpstream(
            fromDomain,
            result.value.sellersJson,
            currentHop + 1,
            upstream,
            visitedDomains,
            fetchStats,
            onProgress,
            getSellersJson,
            newPath
          );
        }
      }
    }
  }
}

/**
 * Walk downstream from SSP through intermediary chains.
 *
 * @param {string} fromDomain
 * @param {Object} sellersJson
 * @param {number} currentHop
 * @param {Array<Object>} downstream
 * @param {Set<string>} visitedDomains
 * @param {Object} fetchStats
 * @param {Function|undefined} onProgress
 * @param {Function} getSellersJson
 * @returns {Promise<void>}
 */
async function walkDownstream(
  fromDomain,
  sellersJson,
  currentHop,
  downstream,
  visitedDomains,
  fetchStats,
  onProgress,
  getSellersJson
) {
  if (currentHop > MAX_DOWNSTREAM_HOPS) return;

  // Filter to INTERMEDIARY and BOTH entries (downstream partners)
  const intermediaries = sellersJson.sellers.filter(
    (s) => s.sellerType === 'INTERMEDIARY' || s.sellerType === 'BOTH'
  );

  if (intermediaries.length === 0) return;

  onProgress?.({
    phase: 'downstream',
    hop: currentHop,
    detail: `Processing ${intermediaries.length} intermediaries at hop ${currentHop}`,
  });

  // Queue for next hop
  /** @type {Array<{domain: string, sellerId: string}>} */
  const nextHopQueue = [];

  for (const seller of intermediaries) {
    if (!seller.domain) continue;

    const toDomain = normalizedDomain(seller.domain);

    // Determine break type
    let breakType = 'VALID';
    if (seller.isConfidential) {
      breakType = 'CONFIDENTIAL';
    }

    downstream.push({
      hop: currentHop,
      fromDomain,
      toDomain,
      sellerId: seller.sellerId,
      sellerType: seller.sellerType,
      breakType,
      isConfidential: seller.isConfidential ?? false,
    });

    // Queue for deeper tracing if not visited
    if (!visitedDomains.has(toDomain)) {
      visitedDomains.add(toDomain);
      nextHopQueue.push({ domain: toDomain, sellerId: seller.sellerId });
    }
  }

  // Process next hop level
  if (currentHop < MAX_DOWNSTREAM_HOPS && nextHopQueue.length > 0) {
    onProgress?.({
      phase: 'intermediary',
      hop: currentHop + 1,
      detail: `Fetching ${nextHopQueue.length} intermediary sellers.json files`,
    });

    // Fetch all next-hop sellers.json in parallel
    const fetchPromises = nextHopQueue.map(async (item) => {
      const nextSellersJson = await getSellersJson(item.domain);
      return { item, sellersJson: nextSellersJson };
    });

    const results = await Promise.allSettled(fetchPromises);

    for (const result of results) {
      if (result.status === 'fulfilled' && result.value.sellersJson) {
        await walkDownstream(
          result.value.item.domain,
          result.value.sellersJson,
          currentHop + 1,
          downstream,
          visitedDomains,
          fetchStats,
          onProgress,
          getSellersJson
        );
      }
    }
  }
}
