import { storage } from './storage.js';

/**
 * @typedef {Object} AppState
 * @property {import('../../src/types.js').LocationPoint | null} place
 * @property {any} air
 * @property {'naqi' | 'us'} standard
 * @property {string} route
 */

/**
 * Create a minimal reactive store with `get`, `set`, and `subscribe`.
 * @param {AppState} initial
 */
export function createStore(initial) {
  /** @type {AppState} */
  let state = { ...initial };
  /** @type {Set<(state: AppState) => void>} */
  const listeners = new Set();

  return {
    /** @returns {AppState} */
    get() {
      return state;
    },
    /**
     * Merge partial updates into the store and notify subscribers.
     * @param {Partial<AppState>} patch
     * @returns {AppState}
     */
    set(patch) {
      state = { ...state, ...patch };
      for (const listener of listeners) listener(state);
      return state;
    },
    /**
     * Subscribe to state changes. Returns an unsubscribe callback.
     * @param {(state: AppState) => void} listener
     * @returns {() => void}
     */
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const store = createStore({
  place: null,
  air: null,
  standard: /** @type {'naqi' | 'us'} */ (storage.get('standard', 'naqi')),
  route: 'overview',
});
