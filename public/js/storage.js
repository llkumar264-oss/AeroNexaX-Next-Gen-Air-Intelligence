/**
 * localStorage wrapper. Storage can be unavailable (private mode, embedded
 * views), so every access fails soft.
 */
const PREFIX = 'uaqa:';

/** Safe JSON-backed `localStorage` wrapper that fails soft when storage is disabled. */
export const storage = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // Not persisting is acceptable. The app still works for this session.
    }
  },
};
