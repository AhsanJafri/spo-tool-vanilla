/**
 * SSP Optimizer State
 * Vanilla JS port of the useSSPOptimizer React hook.
 * Manages async state for SSP coverage analysis with support for
 * demo (precomputed) and custom publisher analysis.
 *
 * @module state/sspOptimizerState
 */

import { createStore } from './store.js';

// ── Initial state ──────────────────────────────────────────────────────

const INITIAL_STATE = {
  /** @type {'idle'|'loading'|'complete'|'error'} */
  status: 'idle',
  /** @type {Object|null} OptimizerResult */
  result: null,
  /** @type {string|null} */
  error: null,
  /** @type {Object|null} { completed: number, total: number, currentDomain: string } */
  progress: null,
};

const store = createStore(INITIAL_STATE);

// ── Internal flag for abort ────────────────────────────────────────────

let abortFlag = false;

// ── Lazy-loaded data and utilities ─────────────────────────────────────

let precomputed = null;
let cacheMap = null;
let optimizerUtils = null;

/**
 * Ensure data and utilities are loaded (lazy init).
 * @returns {Promise<void>}
 */
async function ensureLoaded() {
  if (precomputed && cacheMap && optimizerUtils) return;

  // Load the precomputed SSP coverage matrix
  const matrixResp = await fetch(new URL('../data/sspCoverageMatrix.json', import.meta.url));
  precomputed = await matrixResp.json();

  // Load the ads.txt cache
  const cacheResp = await fetch(new URL('../data/adsTxtCache.json', import.meta.url));
  const cacheData = await cacheResp.json();
  cacheMap = new Map();
  for (const entry of cacheData) {
    cacheMap.set(entry.domain, entry.text);
  }

  // Load the optimizer utility functions
  optimizerUtils = await import('../utils/sspOptimizer.js');
}

// ── Internal helpers ───────────────────────────────────────────────────

/**
 * Clean a raw domain string.
 * @param {string} d
 * @returns {string}
 */
function cleanDomain(d) {
  return d.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
}

// ── Actions ────────────────────────────────────────────────────────────

/**
 * Analyze demo publishers using pre-computed matrix for instant results.
 * @returns {Promise<void>}
 */
export async function analyzeDemo() {
  store.setState({
    status: 'loading',
    error: null,
    progress: null,
  });

  try {
    await ensureLoaded();

    const publishers = precomputed.publishers;
    const matrix = optimizerUtils.buildCoverageMatrixFromPrecomputed(precomputed, publishers);
    const analysisResult = optimizerUtils.analyzeSSPCoverage(matrix, publishers, []);

    store.setState({
      result: analysisResult,
      status: 'complete',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    store.setState({
      error: msg,
      status: 'error',
    });
  }
}

/**
 * Analyze a custom list of publisher domains.
 * Uses pre-computed cache for known publishers, marks unknown as uncoverable.
 * Tracks uncoverable publishers with reasons.
 *
 * @param {string[]} domains
 * @returns {Promise<void>}
 */
export async function analyzePublishers(domains) {
  const cleaned = domains.map(cleanDomain).filter(Boolean);

  if (cleaned.length === 0) {
    store.setState({ error: 'No valid domains provided' });
    return;
  }

  // Deduplicate
  const unique = [...new Set(cleaned)];

  store.setState({
    status: 'loading',
    error: null,
    progress: { completed: 0, total: unique.length, currentDomain: unique[0] },
  });
  abortFlag = false;

  try {
    await ensureLoaded();

    // Separate cached vs uncached publishers
    const cachedPubs = [];
    const uncachedPubs = [];

    for (const domain of unique) {
      if (precomputed.publishers.includes(domain)) {
        cachedPubs.push(domain);
      } else if (cacheMap.has(domain)) {
        cachedPubs.push(domain);
      } else {
        uncachedPubs.push(domain);
      }
    }

    // Build matrix from pre-computed data for cached publishers
    const matrix = new Map();

    // Add pre-computed entries
    if (cachedPubs.length > 0) {
      const precomputedMatrix = optimizerUtils.buildCoverageMatrixFromPrecomputed(precomputed, cachedPubs);
      for (const [ssp, pubMap] of precomputedMatrix) {
        if (!matrix.has(ssp)) matrix.set(ssp, new Map());
        for (const [pub, entry] of pubMap) {
          matrix.get(ssp).set(pub, entry);
        }
      }
    }

    // For cached-but-not-precomputed domains, parse from adsTxtCache
    const cachedTexts = new Map();
    for (const domain of cachedPubs) {
      if (!precomputed.publishers.includes(domain) && cacheMap.has(domain)) {
        cachedTexts.set(domain, cacheMap.get(domain));
      }
    }
    if (cachedTexts.size > 0) {
      const extraMatrix = optimizerUtils.parseAndBuildMatrix(cachedTexts);
      for (const [ssp, pubMap] of extraMatrix) {
        if (!matrix.has(ssp)) matrix.set(ssp, new Map());
        for (const [pub, entry] of pubMap) {
          matrix.get(ssp).set(pub, entry);
        }
      }
    }

    let completed = cachedPubs.length;
    store.setState({
      progress: {
        completed,
        total: unique.length,
        currentDomain: cachedPubs.length > 0 ? cachedPubs[cachedPubs.length - 1] : unique[0],
      },
    });

    // Track failures for uncached publishers
    const successfulPubs = [...cachedPubs];
    const uncoverable = [];

    // Mark all uncached publishers as uncoverable (no backend available)
    for (const domain of uncachedPubs) {
      uncoverable.push({
        domain,
        reason: 'fetch-error',
        detail: 'Not available in cached data',
      });
    }
    completed += uncachedPubs.length;
    store.setState({
      progress: {
        completed,
        total: unique.length,
        currentDomain: uncachedPubs[uncachedPubs.length - 1] || unique[0],
      },
    });

    if (successfulPubs.length === 0 && uncoverable.length > 0) {
      // Still show results so uncoverable publishers are visible
      store.setState({
        error: 'No ads.txt data could be retrieved for any of the provided domains',
        result: {
          publisherCount: 0,
          sspCount: 0,
          rankings: [],
          recommendations: [],
          publishers: [],
          uncoverable,
        },
        status: 'complete',
        progress: null,
      });
      return;
    }

    const analysisResult = optimizerUtils.analyzeSSPCoverage(matrix, successfulPubs, uncoverable);
    store.setState({
      result: analysisResult,
      status: 'complete',
      progress: null,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    store.setState({
      error: msg,
      status: 'error',
      progress: null,
    });
  }
}

/**
 * Reset optimizer state to initial values.
 */
export function resetOptimizer() {
  abortFlag = true;
  store.setState({ ...INITIAL_STATE });
}

// ── Getters ────────────────────────────────────────────────────────────

/** @returns {{ status, result, error, progress }} */
export function getOptimizerState() {
  return store.getState();
}

// ── Subscriptions ──────────────────────────────────────────────────────

/**
 * Subscribe to a specific state key.
 * @param {string} key - 'status' | 'result' | 'error' | 'progress'
 * @param {Function} fn - Callback (newValue, oldValue)
 * @returns {Function} Unsubscribe function
 */
export function subscribeOptimizer(key, fn) {
  return store.subscribe(key, fn);
}

/**
 * Get the raw store for advanced usage.
 * @returns {Object}
 */
export function getOptimizerStore() {
  return store;
}
