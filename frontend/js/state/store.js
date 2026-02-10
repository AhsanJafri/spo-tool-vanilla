/**
 * Pub/sub state store for the SPO Tool.
 * Provides reactive state management without framework dependencies.
 *
 * @param {Object} initialState - The initial state object.
 * @returns {Object} Store API with getState, setState, subscribe, destroy.
 */
export function createStore(initialState) {
  let state = { ...initialState };
  const listeners = new Map();

  return {
    /**
     * Returns the current state snapshot.
     * @returns {Object}
     */
    getState() {
      return state;
    },

    /**
     * Merges updates into state and notifies subscribers of changed keys.
     * @param {Object} updates - Partial state to merge.
     */
    setState(updates) {
      const prev = state;
      state = { ...state, ...updates };
      for (const [key, fns] of listeners) {
        if (prev[key] !== state[key]) {
          fns.forEach(fn => fn(state[key], prev[key]));
        }
      }
    },

    /**
     * Subscribe to changes on a specific state key.
     * @param {string} key - The state key to watch.
     * @param {Function} fn - Callback receiving (newValue, oldValue).
     * @returns {Function} Unsubscribe function.
     */
    subscribe(key, fn) {
      if (!listeners.has(key)) {
        listeners.set(key, new Set());
      }
      listeners.get(key).add(fn);
      return () => listeners.get(key).delete(fn);
    },

    /**
     * Remove all listeners and clean up.
     */
    destroy() {
      listeners.clear();
    },
  };
}
