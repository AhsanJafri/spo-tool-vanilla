/**
 * Fetch Proxy Service
 * Provides ads.txt and sellers.json fetching from curated static data.
 * Converted from TypeScript -- all business logic preserved.
 *
 * @module services/fetchProxy
 */

import { normalizedDomain } from '../utils/graphHelpers.js';
import { CURATED_ADS_TXT, CURATED_SELLERS_JSON, UNAVAILABLE_DOMAINS } from '../data/curatedSupplyChain.js';

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetch a publisher's ads.txt from curated static data.
 * Returns real data sourced from live ads.txt files.
 * @param {string} domain
 * @returns {Promise<string>}
 */
export async function fetchAdsTxt(domain) {
  const cleanDomain = normalizedDomain(domain);
  const data = CURATED_ADS_TXT[cleanDomain];
  if (!data) {
    throw new Error(`No ads.txt data available for ${cleanDomain}`);
  }
  // Small delay to simulate network fetch for realistic UX
  await delay(200);
  return data;
}

/**
 * Fetch an SSP/intermediary's sellers.json from curated static data.
 * Returns real data sourced from live sellers.json files.
 * @param {string} domain
 * @returns {Promise<string>}
 */
export async function fetchSellersJson(domain) {
  const cleanDomain = normalizedDomain(domain);
  if (UNAVAILABLE_DOMAINS.has(cleanDomain)) {
    throw new Error(`sellers.json unavailable for ${cleanDomain}`);
  }
  const data = CURATED_SELLERS_JSON[cleanDomain];
  if (!data) {
    throw new Error(`No sellers.json data available for ${cleanDomain}`);
  }
  // Small delay to simulate network fetch
  await delay(50);
  return data;
}
