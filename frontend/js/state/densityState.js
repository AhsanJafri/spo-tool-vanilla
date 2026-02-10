/**
 * Density Analysis State
 * Vanilla JS port of the useDensityAnalysis React hook.
 * Manages async state for single, batch, and geo-based density analysis.
 *
 * @module state/densityState
 */

import { createStore } from './store.js';
import { fetchLiveAdsTxt } from '../services/liveAdsTxtFetcher.js';

// ── Initial state ──────────────────────────────────────────────────────

const INITIAL_STATE = {
  /** @type {Object[]} Array of DensityResult objects */
  results: [],
  /** @type {boolean} */
  isLoading: false,
  /** @type {Object|null} { completed: number, total: number, currentDomain: string } */
  progress: null,
};

const store = createStore(INITIAL_STATE);

// ── Internal flag for abort ────────────────────────────────────────────

let abortFlag = false;

// ── Internal helpers ───────────────────────────────────────────────────

/**
 * Add a result, replacing any existing entry for the same domain to avoid duplicates.
 * @param {Object} result - DensityResult
 */
function addResult(result) {
  const prev = store.getState().results;
  const filtered = prev.filter((r) => r.domain !== result.domain);
  store.setState({ results: [...filtered, result] });
}

/**
 * Clean a raw domain string: trim, lowercase, strip protocol/path.
 * @param {string} d
 * @returns {string}
 */
function cleanDomain(d) {
  return d.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
}

// ── Top publishers per geo (ported from liveAdsTxtFetcher) ─────────────

const GEO_PUBLISHERS = {
  US: [
    'nytimes.com', 'washingtonpost.com', 'cnn.com', 'foxnews.com',
    'usatoday.com', 'nbcnews.com', 'abcnews.go.com', 'cbsnews.com',
    'huffpost.com', 'buzzfeed.com',
  ],
  UK: [
    'bbc.co.uk', 'theguardian.com', 'telegraph.co.uk', 'dailymail.co.uk',
    'independent.co.uk', 'mirror.co.uk', 'express.co.uk', 'thesun.co.uk',
    'metro.co.uk', 'standard.co.uk',
  ],
  DE: [
    'bild.de', 'spiegel.de', 'faz.net', 'welt.de', 'zeit.de',
    'sueddeutsche.de', 'focus.de', 'stern.de', 't-online.de', 'heise.de',
  ],
  FR: [
    'lemonde.fr', 'lefigaro.fr', 'liberation.fr', 'leparisien.fr',
    'france24.com', 'bfmtv.com', '20minutes.fr', 'lexpress.fr',
    'nouvelobs.com', 'huffingtonpost.fr',
  ],
  GLOBAL: [
    'nytimes.com', 'theguardian.com', 'bbc.co.uk', 'cnn.com',
    'reuters.com', 'bild.de', 'lemonde.fr', 'washingtonpost.com',
    'foxnews.com', 'dailymail.co.uk',
  ],
};

/**
 * Get top publishers for a given geo code.
 * @param {string} geoCode
 * @returns {string[]}
 */
function getTopPublishersForGeo(geoCode) {
  return GEO_PUBLISHERS[geoCode.toUpperCase()] || GEO_PUBLISHERS.GLOBAL;
}

// ── Actions ────────────────────────────────────────────────────────────

/**
 * Analyze a single publisher domain.
 * @param {string} domain
 * @returns {Promise<void>}
 */
export async function analyzeSingle(domain) {
  const cleaned = cleanDomain(domain);
  if (!cleaned) return;

  store.setState({
    isLoading: true,
    progress: { completed: 0, total: 1, currentDomain: cleaned },
  });

  const result = await fetchLiveAdsTxt(cleaned);
  addResult(result);

  store.setState({
    progress: null,
    isLoading: false,
  });
}

/**
 * Analyze a batch of publisher domains.
 * @param {string[]} domains
 * @returns {Promise<void>}
 */
export async function analyzeBatch(domains) {
  const cleaned = domains.map(cleanDomain).filter(Boolean);
  if (cleaned.length === 0) return;

  store.setState({
    isLoading: true,
    progress: { completed: 0, total: cleaned.length, currentDomain: cleaned[0] },
  });
  abortFlag = false;

  for (let i = 0; i < cleaned.length; i++) {
    if (abortFlag) break;

    const domain = cleaned[i];
    store.setState({
      progress: { completed: i, total: cleaned.length, currentDomain: domain },
    });

    const result = await fetchLiveAdsTxt(domain);
    addResult(result);

    store.setState({
      progress: { completed: i + 1, total: cleaned.length, currentDomain: domain },
    });
  }

  store.setState({
    progress: null,
    isLoading: false,
  });
}

/**
 * Analyze top publishers for a given geo region.
 * @param {string} geoCode - e.g. 'US', 'UK', 'DE', 'FR', 'GLOBAL'
 * @returns {Promise<void>}
 */
export async function analyzeGeo(geoCode) {
  const publishers = getTopPublishersForGeo(geoCode);
  await analyzeBatch(publishers);
}

/**
 * Clear all density results.
 */
export function clearResults() {
  store.setState({ results: [], progress: null });
}

/**
 * Abort any in-progress batch analysis.
 */
export function abortAnalysis() {
  abortFlag = true;
}

// ── Getters ────────────────────────────────────────────────────────────

/** @returns {{ results, isLoading, progress }} */
export function getDensityState() {
  return store.getState();
}

// ── Subscriptions ──────────────────────────────────────────────────────

/**
 * Subscribe to a specific state key.
 * @param {string} key - 'results' | 'isLoading' | 'progress'
 * @param {Function} fn - Callback (newValue, oldValue)
 * @returns {Function} Unsubscribe function
 */
export function subscribeDensity(key, fn) {
  return store.subscribe(key, fn);
}

/**
 * Get the raw store for advanced usage.
 * @returns {Object}
 */
export function getDensityStore() {
  return store;
}
