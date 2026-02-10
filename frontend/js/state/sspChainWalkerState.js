/**
 * SSP Chain Walker State
 * Vanilla JS port of the useSspChainWalker React hook.
 * Manages async state for SSP-direction chain walking with
 * upstream/downstream direction support.
 *
 * @module state/sspChainWalkerState
 */

import { createStore } from './store.js';
import { walkSspChain } from '../services/sspChainWalker.js';
import { buildSspGraph } from '../services/sspGraphBuilder.js';
import { loadGraph, clearGraph } from './graphStore.js';

// ── Initial state ──────────────────────────────────────────────────────

const INITIAL_STATE = {
  /** @type {'idle'|'fetching'|'complete'|'error'} */
  status: 'idle',
  /** @type {Object|null} SspWalkProgress */
  progress: null,
  /** @type {Object|null} SspChainResult */
  result: null,
  /** @type {string|null} Error message */
  error: null,
};

const store = createStore(INITIAL_STATE);

// ── Actions ────────────────────────────────────────────────────────────

/**
 * Trace the supply chain from an SSP's perspective.
 *
 * @param {string} sspDomain - The SSP domain to trace from.
 * @param {string} direction - 'upstream' | 'downstream' | 'both'
 * @returns {Promise<void>}
 */
export async function traceSspChain(sspDomain, direction) {
  store.setState({
    status: 'fetching',
    progress: null,
    result: null,
    error: null,
  });
  clearGraph();

  try {
    const chainResult = await walkSspChain(sspDomain, direction, (p) => {
      store.setState({ progress: p });
    });

    // Check if we got any data
    const totalHops = chainResult.upstream.length + chainResult.downstream.length;
    if (totalHops === 0 && chainResult.errors.length > 0) {
      store.setState({
        error: chainResult.errors.join('; '),
        status: 'error',
      });
      return;
    }

    // Build and load graph
    const { nodes, edges } = buildSspGraph(chainResult);
    loadGraph(nodes, edges);

    store.setState({
      result: chainResult,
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
 * Reset SSP chain walker state to initial values and clear the graph.
 */
export function resetSspChain() {
  store.setState({ ...INITIAL_STATE });
  clearGraph();
}

// ── Getters ────────────────────────────────────────────────────────────

/** @returns {{ status, progress, result, error }} */
export function getSspChainState() {
  return store.getState();
}

// ── Subscriptions ──────────────────────────────────────────────────────

/**
 * Subscribe to a specific state key.
 * @param {string} key - 'status' | 'progress' | 'result' | 'error'
 * @param {Function} fn - Callback (newValue, oldValue)
 * @returns {Function} Unsubscribe function
 */
export function subscribeSspChain(key, fn) {
  return store.subscribe(key, fn);
}

/**
 * Get the raw store for advanced usage.
 * @returns {Object}
 */
export function getSspChainStore() {
  return store;
}
