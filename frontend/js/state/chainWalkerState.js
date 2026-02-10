/**
 * Chain Walker State
 * Vanilla JS port of the useChainWalker React hook.
 * Manages async state for publisher-direction chain walking and
 * loads results into the graph store.
 *
 * @module state/chainWalkerState
 */

import { createStore } from './store.js';
import { walkChain } from '../services/chainWalker.js';
import { buildGraphFromChain } from '../services/graphBuilder.js';
import { loadGraph, clearGraph } from './graphStore.js';

// ── Initial state ──────────────────────────────────────────────────────

const INITIAL_STATE = {
  /** @type {'idle'|'fetching'|'complete'|'error'} */
  status: 'idle',
  /** @type {Object|null} Walk progress { phase, current, total } */
  progress: null,
  /** @type {Object|null} ChainWalkerResult */
  result: null,
  /** @type {string|null} Error message */
  error: null,
};

const store = createStore(INITIAL_STATE);

// ── Actions ────────────────────────────────────────────────────────────

/**
 * Trace the supply chain for a publisher domain.
 * Fetches chain data, builds a graph, and loads it into the graph store.
 *
 * @param {string} domain - Publisher domain to trace.
 * @returns {Promise<void>}
 */
export async function traceChain(domain) {
  store.setState({
    status: 'fetching',
    progress: null,
    result: null,
    error: null,
  });
  clearGraph();

  try {
    const chainResult = await walkChain(domain, (p) => {
      store.setState({ progress: p });
    });

    // If no hops but there are errors, surface them
    if (chainResult.hops.length === 0 && chainResult.errors.length > 0) {
      store.setState({
        error: chainResult.errors.join('; '),
        status: 'error',
      });
      return;
    }

    // Build graph nodes/edges from chain result and load into graph store
    const { nodes, edges } = buildGraphFromChain(chainResult);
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
 * Reset chain walker state to initial values and clear the graph.
 */
export function resetChain() {
  store.setState({ ...INITIAL_STATE });
  clearGraph();
}

// ── Getters ────────────────────────────────────────────────────────────

/** @returns {{ status, progress, result, error }} */
export function getChainState() {
  return store.getState();
}

// ── Subscriptions ──────────────────────────────────────────────────────

/**
 * Subscribe to a specific state key.
 * @param {string} key - 'status' | 'progress' | 'result' | 'error'
 * @param {Function} fn - Callback (newValue, oldValue)
 * @returns {Function} Unsubscribe function
 */
export function subscribeChain(key, fn) {
  return store.subscribe(key, fn);
}

/**
 * Get the raw store for advanced usage.
 * @returns {Object}
 */
export function getChainStore() {
  return store;
}
