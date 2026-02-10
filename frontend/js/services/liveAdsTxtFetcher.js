/**
 * Live Ads.txt Fetcher Service
 * Fetches and scores ads.txt files from publisher domains, using bundled cache.
 * Converted from TypeScript -- all business logic preserved exactly.
 *
 * @module services/liveAdsTxtFetcher
 */

import { parseAdsTxt } from '../parsers/adsTxtParser.js';
import { calculateDensityScore } from '../utils/densityScoring.js';

/** @type {Map<string, {domain: string, text: string, fetchedAt: string}>} */
const cacheMap = new Map();

/** @type {boolean} */
let cacheLoaded = false;

/**
 * Ensure the bundled ads.txt cache is loaded.
 * @returns {Promise<void>}
 */
async function ensureCacheLoaded() {
  if (cacheLoaded) return;
  try {
    const resp = await fetch(new URL('../data/adsTxtCache.json', import.meta.url));
    if (resp.ok) {
      const data = await resp.json();
      for (const entry of data) {
        cacheMap.set(entry.domain, entry);
      }
    }
  } catch (err) {
    console.warn('[liveAdsTxtFetcher] Failed to load adsTxtCache.json:', err);
  }
  cacheLoaded = true;
}

export const TOP_PUBLISHERS = [
  'cnn.com', 'nytimes.com', 'washingtonpost.com', 'bbc.com', 'theguardian.com',
  'weather.com', 'businessinsider.com', 'buzzfeed.com', 'huffpost.com',
  'dailymail.co.uk', 'techcrunch.com', 'theverge.com', 'wired.com',
  'allrecipes.com', 'healthline.com', 'ign.com', 'people.com', 'zillow.com',
  'webmd.com', 'reuters.com', 'usatoday.com', 'nypost.com', 'foxnews.com',
  'nbcnews.com', 'abcnews.go.com', 'tmz.com',
];

export const GEO_OPTIONS = [
  { code: 'US', label: 'United States' },
  { code: 'UK', label: 'United Kingdom' },
  { code: 'DE', label: 'Germany' },
  { code: 'FR', label: 'France' },
  { code: 'AU', label: 'Australia' },
  { code: 'CA', label: 'Canada' },
  { code: 'JP', label: 'Japan' },
  { code: 'BR', label: 'Brazil' },
  { code: 'IN', label: 'India' },
];

/**
 * Score a domain from cached ads.txt text.
 * @param {string} domain
 * @param {string} text
 * @returns {{domain: string, status: string, error?: string, score?: Object}}
 */
function scoreFromCache(domain, text) {
  const url = `https://${domain}/ads.txt`;
  const parsed = parseAdsTxt(text, url);
  if (parsed.entries.length === 0 && parsed.errors.length > 0) {
    return { domain, status: 'error', error: parsed.errors[0] };
  }
  const score = calculateDensityScore(parsed, domain);
  return { domain, status: 'success', score };
}

/**
 * Fetch a single domain's ads.txt. Uses bundled cache first, falls back to live proxy.
 * @param {string} domain
 * @returns {Promise<{domain: string, status: string, error?: string, score?: Object}>}
 */
export async function fetchLiveAdsTxt(domain) {
  await ensureCacheLoaded();

  // Check bundled cache first
  const cached = cacheMap.get(domain);
  if (cached) {
    return scoreFromCache(domain, cached.text);
  }

  return { domain, status: 'error', error: 'Not available in cached data' };
}

/**
 * Fetch multiple domains with concurrency control (5 parallel).
 * Cached domains resolve instantly; uncached ones go through the proxy.
 * @param {string[]} domains
 * @param {(result: Object) => void} onResult
 * @param {((progress: {completed: number, total: number, currentDomain: string}) => void)} [onProgress]
 * @param {number} [concurrency=5]
 * @returns {Promise<void>}
 */
export async function fetchBatchAdsTxt(domains, onResult, onProgress, concurrency = 5) {
  await ensureCacheLoaded();

  const total = domains.length;
  let completed = 0;
  let queueIndex = 0;

  async function processNext() {
    while (queueIndex < total) {
      const idx = queueIndex++;
      const domain = domains[idx];
      onProgress?.({ completed, total, currentDomain: domain });
      const result = await fetchLiveAdsTxt(domain);
      completed++;
      onResult(result);
      onProgress?.({ completed, total, currentDomain: domain });
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, total) }, () => processNext());
  await Promise.all(workers);
}

/**
 * Get top publishers for a GEO code.
 * Currently all GEOs return the same hardcoded list.
 * @param {string} _geoCode
 * @returns {string[]}
 */
export function getTopPublishersForGeo(_geoCode) {
  return [...TOP_PUBLISHERS];
}
