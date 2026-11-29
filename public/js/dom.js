/**
 * Minimal DOM helpers. All text goes through textContent, so data from APIs
 * or from the model can never be interpreted as HTML.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * @typedef {Node | string | number | boolean | null | undefined | DomChild[]} DomChild
 */

/**
 * @template {Element} T
 * @param {T} node
 * @param {DomChild[]} children
 * @returns {T}
 */
function appendChildren(node, children) {
  for (const child of /** @type {any[]} */ (children).flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === true) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/**
 * @param {HTMLElement} node
 * @param {string} key
 * @param {unknown} value
 */
function applyProp(node, key, value) {
  if (value === null || value === undefined || value === false) return;
  if (key === 'class') {
    node.className = String(value);
  } else if (key === 'dataset') {
    Object.assign(node.dataset, value);
  } else if (key.startsWith('on') && typeof value === 'function') {
    node.addEventListener(key.slice(2), /** @type {EventListener} */ (value));
  } else {
    node.setAttribute(key, value === true ? '' : String(value));
  }
}

/**
 * Create an HTML element.
 * @param {string} tag
 * @param {Record<string, unknown>} [props] `class`, `dataset`, `on*` handlers, other attributes
 * @param {...DomChild} children
 * @returns {HTMLElement}
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) applyProp(node, key, value);
  return appendChildren(node, children);
}

/**
 * Create an SVG element with attributes.
 * @param {string} tag
 * @param {Record<string, unknown>} [attrs]
 * @param {...DomChild} children
 * @returns {SVGElement}
 */
export function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== null && value !== undefined) node.setAttribute(key, String(value));
  }
  return appendChildren(node, children);
}

/**
 * Query the first element matching `selector` inside `root`.
 * @param {string} selector
 * @param {ParentNode} [root]
 * @returns {any}
 */
export const $ = (selector, root = document) => root.querySelector(selector);

/**
 * Query all elements matching `selector` inside `root` as an array.
 * @param {string} selector
 * @param {ParentNode} [root]
 * @returns {any[]}
 */
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/**
 * Clear `node` and append `children` safely as DOM nodes or text.
 * @template {Element} T
 * @param {T | null} node
 * @param {...DomChild} children
 * @returns {T | null}
 */
export function replaceChildren(node, ...children) {
  if (!node) return null;
  node.replaceChildren();
  return appendChildren(node, children);
}

const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

/**
 * Format a finite number for display, or return `'—'` otherwise.
 * @param {unknown} value
 * @returns {string}
 */
export const fmt = (value) => (typeof value === 'number' && Number.isFinite(value) ? numberFormat.format(value) : '—');

/**
 * Delay invoking `fn` until `waitMs` ms after the last call.
 * @template {(...args: any[]) => void} T
 * @param {T} fn
 * @param {number} waitMs
 * @returns {(...args: Parameters<T>) => void}
 */
export function debounce(fn, waitMs) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), waitMs);
  };
}

/**
 * Coalesce rapid updates (e.g. slider drags) into one per animation frame.
 * @param {() => void} fn
 * @returns {() => void}
 */
export function perFrame(fn) {
  let queued = false;
  return () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      fn();
    });
  };
}

/**
 * Keep `<output>` elements in sync with their range inputs.
 * @param {HTMLFormElement} form
 * @returns {void}
 */
export function bindRangeOutputs(form) {
  for (const output of /** @type {HTMLOutputElement[]} */ ($$('output[id]', form))) {
    const input = /** @type {HTMLInputElement | null} */ ($(`input[aria-describedby="${output.id}"]`, form));
    if (!input) continue;
    const sync = () => {
      output.textContent = `${input.value}${output.dataset.suffix ?? ''}`;
    };
    input.addEventListener('input', sync);
    sync();
  }
}

/**
 * Apply `lang` and `dir` (`rtl` for Urdu) to a content container.
 * @param {HTMLElement | null} element
 * @param {string} [language]
 * @returns {void}
 */
export function applyLanguageDir(element, language = 'en') {
  if (!element) return;
  const lang = language || 'en';
  element.lang = lang;
  element.dir = lang === 'ur' ? 'rtl' : 'ltr';
}

/**
 * Mark an invalid form control with `aria-invalid` and a visible error message.
 * @param {HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement} input
 * @param {HTMLElement | null} errorEl
 * @param {string} message
 * @returns {void}
 */
export function setFieldError(input, errorEl, message) {
  input.setAttribute('aria-invalid', 'true');
  if (errorEl) {
    errorEl.textContent = message;
    if (errorEl.id) input.setAttribute('aria-describedby', errorEl.id);
  }
}

/**
 * Clear validation error state on a form control.
 * @param {HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement} input
 * @param {HTMLElement | null} errorEl
 * @returns {void}
 */
export function clearFieldError(input, errorEl) {
  input.removeAttribute('aria-invalid');
  if (errorEl) errorEl.textContent = '';
}
