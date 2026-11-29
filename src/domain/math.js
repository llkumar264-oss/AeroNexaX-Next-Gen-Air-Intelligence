/**
 * Pure numeric helpers shared across the domain modules and the browser.
 */

/**
 * Round `value` to `digits` decimal places.
 * @param {number} value
 * @param {number} [digits=0]
 * @returns {number}
 */
const DECIMAL_BASE = 10;

/**
 * Round `value` to `digits` decimal places.
 * @param {number} value
 * @param {number} [digits=0]
 * @returns {number}
 */
export function round(value, digits = 0) {
  const factor = DECIMAL_BASE ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * Clamp `value` to the inclusive `[min, max]` range.
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
