/**
 * Small in-memory LRU cache with per-entry TTL.
 * A Map keeps insertion order, so re-inserting on read makes it an LRU list.
 * Concurrent misses for the same key share one in-flight promise
 * (no stampede on the upstream API).
 */
const DEFAULT_MAX_ENTRIES = 500;

export class TtlCache {
  #entries = new Map();
  #inflight = new Map();

  /**
   * @param {{ ttlMs: number, maxEntries?: number, now?: () => number }} options
   */
  constructor({ ttlMs, maxEntries = DEFAULT_MAX_ENTRIES, now = Date.now }) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.now = now;
  }

  /**
   * Read an entry if present and unexpired, refreshing its LRU position.
   * @param {string} key
   * @returns {any}
   */
  get(key) {
    const entry = this.#entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.#entries.delete(key);
      return undefined;
    }
    this.#entries.delete(key);
    this.#entries.set(key, entry);
    return entry.value;
  }

  /**
   * Store a value with the configured TTL and evict the oldest entry if over capacity.
   * @param {string} key
   * @param {any} value
   * @returns {void}
   */
  set(key, value) {
    this.#entries.delete(key);
    this.#entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
    if (this.#entries.size > this.maxEntries) {
      this.#entries.delete(this.#entries.keys().next().value);
    }
  }

  get size() {
    return this.#entries.size;
  }

  /**
   * Return the cached value or compute, cache and return it.
   * Failures are not cached.
   * @template T
   * @param {string} key
   * @param {() => Promise<T>} compute
   * @returns {Promise<T>}
   */
  async getOrCompute(key, compute) {
    const cached = this.get(key);
    if (cached !== undefined) return cached;
    if (this.#inflight.has(key)) return await this.#inflight.get(key);

    const pending = compute()
      .then((value) => {
        this.set(key, value);
        return value;
      })
      .finally(() => this.#inflight.delete(key));
    this.#inflight.set(key, pending);
    return await pending;
  }
}
