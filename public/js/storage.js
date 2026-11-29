/**
 * localStorage wrapper. Storage can be unavailable (private mode, embedded
 * views), so every access fails soft.
 */
const PREFIX = 'uaqa:';

/** Safe JSON-backed `localStorage` wrapper that fails soft when storage is disabled. */
export const storage = {
  /**
   * @template T
   * @param {string} key
   * @param {T} [fallback]
   * @returns {T}
   */
  get(key, fallback = /** @type {T} */ (null)) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  /**
   * @param {string} key
   * @param {unknown} value
   * @returns {void}
   */
  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // Not persisting is acceptable. The app still works for this session.
    }
  },
};
