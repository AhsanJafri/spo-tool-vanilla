/**
 * Chain Walker Service
 * Walks the ads.txt / sellers.json supply chain for a given publisher domain.
 * Converted from TypeScript -- all business logic preserved exactly.
 *
 * @module services/chainWalker
 */

import { parseAdsTxt } from '../parsers/adsTxtParser.js';
import { parseSellersJson } from '../parsers/sellersJsonParser.js';
import { fetchAdsTxt, fetchSellersJson } from './fetchProxy.js';
import { normalizedDomain } from '../utils/graphHelpers.js';

const MAX_HOPS = 5;

/**
 * Classify a DIRECT ads.txt entry against its sellers.json match.
 * DIRECT means the publisher claims to own the account at the SSP.
 * - seller_type should be PUBLISHER or BOTH
 * - seller domain should match publisher's OWNERDOMAIN
 *
 * @param {string} sellerType
 * @param {string|undefined} sellerDomain
 * @param {string|undefined} publisherOwnerDomain
 * @param {boolean} isConfidential
 * @returns {string} BreakType
 */
function classifyDirect(sellerType, sellerDomain, publisherOwnerDomain, isConfidential) {
  if (isConfidential) return 'CONFIDENTIAL';

  // DIRECT + INTERMEDIARY is a mismatch
  if (sellerType === 'INTERMEDIARY') return 'RELATIONSHIP_MISMATCH';

  // Check domain: for DIRECT, the seller's domain should match the publisher
  if (publisherOwnerDomain && sellerDomain && sellerDomain !== publisherOwnerDomain) {
    return 'DOMAIN_MISMATCH';
  }

  // DIRECT + PUBLISHER or BOTH = valid
  return 'VALID';
}

/**
 * Classify a RESELLER ads.txt entry against its sellers.json match.
 * RESELLER means there's an intermediary between publisher and SSP.
 * - seller_type should be INTERMEDIARY or BOTH
 * - seller domain will be the intermediary's domain
 *
 * @param {string} sellerType
 * @param {boolean} isConfidential
 * @returns {string} BreakType
 */
function classifyReseller(sellerType, isConfidential) {
  if (isConfidential) return 'CONFIDENTIAL';

  // RESELLER + PUBLISHER is a mismatch
  if (sellerType === 'PUBLISHER') return 'RELATIONSHIP_MISMATCH';

  // RESELLER + INTERMEDIARY or BOTH = valid
  return 'VALID';
}

/**
 * Walk the supply chain starting from a publisher domain.
 *
 * Hop structure:
 *   Hop 1: Publisher's DIRECT SSP connections (publisher owns the account)
 *   Hop 2: RESELLER entries -- publisher authorized SSP via intermediary
 *   Hop 3: SSP -> intermediary discovered from sellers.json
 *   Hop 4+: Deeper intermediary chains from sellers.json
 *
 * Each hop creates graph edges that BFS can traverse sequentially.
 *
 * @param {string} publisherDomain
 * @param {((progress: {phase: string, hop: number, detail: string}) => void)} [onProgress]
 * @returns {Promise<{publisherDomain: string, ownerDomain?: string, hops: Array, errors: string[], fetchStats: Object}>}
 */
export async function walkChain(publisherDomain, onProgress) {
  const domain = normalizedDomain(publisherDomain);
  /** @type {Array<Object>} */
  const hops = [];
  /** @type {string[]} */
  const errors = [];
  const fetchStats = { adsTxtFetched: 0, sellersJsonFetched: 0, cacheHits: 0, errors: 0 };
  /** @type {Map<string, Object|null>} */
  const sellersJsonCache = new Map();
  const visitedDomains = new Set();

  // --- Phase 1: Fetch & parse publisher's ads.txt ---
  onProgress?.({ phase: 'ads.txt', hop: 0, detail: `Fetching ads.txt for ${domain}` });

  let adsTxtRaw;
  try {
    adsTxtRaw = await fetchAdsTxt(domain);
    fetchStats.adsTxtFetched++;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errors.push(`Failed to fetch ads.txt for ${domain}: ${msg}`);
    return { publisherDomain: domain, hops, errors, fetchStats };
  }

  const adsTxt = parseAdsTxt(adsTxtRaw, `https://${domain}/ads.txt`);
  if (adsTxt.errors.length > 0) {
    console.warn(`[chainWalker] ads.txt parse warnings (${adsTxt.errors.length} total):`, adsTxt.errors.slice(0, 5));
  }

  const ownerDomain = adsTxt.variables.ownerDomain;
  visitedDomains.add(domain);

  // Helper to fetch sellers.json with caching
  async function getSellersJson(sspDomain) {
    const key = normalizedDomain(sspDomain);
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

  // --- Phase 2: Fetch all SSP sellers.json in parallel ---
  onProgress?.({ phase: 'sellers.json', hop: 1, detail: `Processing ${adsTxt.entries.length} ads.txt entries` });

  const entriesByDomain = new Map();
  for (const entry of adsTxt.entries) {
    const key = normalizedDomain(entry.domain);
    const list = entriesByDomain.get(key) || [];
    list.push(entry);
    entriesByDomain.set(key, list);
  }

  const sspDomains = Array.from(entriesByDomain.keys());
  await Promise.allSettled(sspDomains.map((d) => getSellersJson(d)));

  // --- Phase 3: Hop 1 -- DIRECT entries only ---
  for (const [sspDomain, entries] of entriesByDomain) {
    const sellersJson = sellersJsonCache.get(sspDomain) ?? null;

    for (const entry of entries) {
      if (entry.relationship !== 'DIRECT') continue;

      let breakType;
      let sellerType;
      let isConfidential = false;

      if (!sellersJson) {
        breakType = 'SELLERS_JSON_UNAVAILABLE';
      } else {
        const seller = sellersJson.sellerLookup.get(entry.sellerId);
        if (!seller) {
          breakType = 'MISSING_IN_SELLERS_JSON';
        } else {
          sellerType = seller.sellerType;
          isConfidential = seller.isConfidential;
          breakType = classifyDirect(seller.sellerType, seller.domain, ownerDomain, seller.isConfidential);
        }
      }

      hops.push({
        hop: 1,
        fromDomain: domain,
        toDomain: sspDomain,
        sellerId: entry.sellerId,
        adsTxtRelationship: 'DIRECT',
        sellersJsonSellerType: sellerType,
        breakType,
        isConfidential,
      });
    }
  }

  // --- Phase 4: Hop 2 -- RESELLER entries (publisher -> SSP via intermediary) ---
  /** @type {Array<{fromDomain: string, fromSellerId: string, toDomain: string, hop: number}>} */
  const hopQueue = [];

  for (const [sspDomain, entries] of entriesByDomain) {
    const sellersJson = sellersJsonCache.get(sspDomain) ?? null;

    for (const entry of entries) {
      if (entry.relationship !== 'RESELLER') continue;

      let breakType;
      let sellerType;
      let isConfidential = false;

      if (!sellersJson) {
        breakType = 'SELLERS_JSON_UNAVAILABLE';
      } else {
        const seller = sellersJson.sellerLookup.get(entry.sellerId);
        if (!seller) {
          breakType = 'MISSING_IN_SELLERS_JSON';
        } else {
          sellerType = seller.sellerType;
          isConfidential = seller.isConfidential;
          breakType = classifyReseller(seller.sellerType, seller.isConfidential);

          // If the seller is an intermediary, queue for deeper tracing at hop 3
          if ((seller.sellerType === 'INTERMEDIARY' || seller.sellerType === 'BOTH') && seller.domain) {
            const intermediaryDomain = normalizedDomain(seller.domain);
            if (!visitedDomains.has(intermediaryDomain)) {
              hopQueue.push({
                fromDomain: sspDomain,
                fromSellerId: entry.sellerId,
                toDomain: intermediaryDomain,
                hop: 3,
              });
            }
          }
        }
      }

      // Hop 2 edge: publisher -> SSP (RESELLER)
      hops.push({
        hop: 2,
        fromDomain: domain,
        toDomain: sspDomain,
        sellerId: entry.sellerId,
        adsTxtRelationship: 'RESELLER',
        sellersJsonSellerType: sellerType,
        breakType,
        isConfidential,
      });
    }
  }

  // --- Phase 5: Hop 3+ -- Follow intermediary chains ---
  let currentHop = 3;

  while (currentHop <= MAX_HOPS) {
    const currentItems = hopQueue.filter((item) => item.hop === currentHop);
    if (currentItems.length === 0) break;

    const remaining = hopQueue.filter((item) => item.hop !== currentHop);
    hopQueue.length = 0;
    hopQueue.push(...remaining);

    onProgress?.({ phase: 'intermediary', hop: currentHop, detail: `Tracing ${currentItems.length} intermediaries at hop ${currentHop}` });

    // Deduplicate by toDomain
    const seenToDomains = new Set();
    const dedupedItems = [];
    for (const item of currentItems) {
      const key = normalizedDomain(item.toDomain);
      if (!seenToDomains.has(key)) {
        seenToDomains.add(key);
        dedupedItems.push(item);
      }
    }

    // Fetch sellers.json for new intermediary domains
    const domainsToFetch = [];
    for (const item of dedupedItems) {
      const d = normalizedDomain(item.toDomain);
      if (!sellersJsonCache.has(d)) {
        domainsToFetch.push(d);
      }
    }
    if (domainsToFetch.length > 0) {
      await Promise.allSettled(domainsToFetch.map((d) => getSellersJson(d)));
    }

    for (const item of dedupedItems) {
      const toDomain = normalizedDomain(item.toDomain);
      visitedDomains.add(toDomain);

      const sellersJson = sellersJsonCache.get(toDomain) ?? null;

      // Connecting edge: SSP:sellerId -> intermediary domain
      hops.push({
        hop: currentHop,
        fromDomain: item.fromDomain,
        toDomain,
        sellerId: item.fromSellerId,
        adsTxtRelationship: 'RESELLER',
        sellersJsonSellerType: sellersJson ? 'INTERMEDIARY' : undefined,
        breakType: !sellersJson ? 'CHAIN_BROKEN' : 'VALID',
        isConfidential: false,
      });

      if (!sellersJson) continue;

      // Follow further intermediaries
      for (const seller of sellersJson.sellers) {
        if (seller.sellerType !== 'INTERMEDIARY' && seller.sellerType !== 'BOTH') continue;
        if (!seller.domain) continue;

        const nextDomain = normalizedDomain(seller.domain);
        if (visitedDomains.has(nextDomain)) continue;

        if (currentHop < MAX_HOPS) {
          hopQueue.push({
            fromDomain: toDomain,
            fromSellerId: seller.sellerId,
            toDomain: nextDomain,
            hop: currentHop + 1,
          });
        }
      }
    }

    currentHop++;
  }

  return { publisherDomain: domain, ownerDomain, hops, errors, fetchStats };
}
