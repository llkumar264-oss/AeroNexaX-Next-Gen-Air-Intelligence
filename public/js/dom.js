/**
 * Minimal DOM helpers. All text goes through textContent, so data from APIs
 * or from the model can never be interpreted as HTML.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function appendChildren(node, children) {
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/**
 * Create an HTML element.
 * @param {string} tag
 * @param {Record<string, unknown>} [props] `class`, `dataset`, `on*` handlers, other attributes
 * @param {...(Node|string|number|null|false|Array)} children
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  return appendChildren(node, children);
}

/** Create an SVG element with attributes. */
export function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== null && value !== undefined) node.setAttribute(key, String(value));
  }
  return appendChildren(node, children);
}

/** Query the first element matching `selector` inside `root`. */
export const $ = (selector, root = document) => root.querySelector(selector);

/** Query all elements matching `selector` inside `root` as an array. */
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/** Clear `node` and append `children` safely as DOM nodes or text. */
export function replaceChildren(node, ...children) {
  node.replaceChildren();
  return appendChildren(node, children);
}

const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

/** Format a finite number for display, or return `'—'` otherwise. */
export const fmt = (value) => (Number.isFinite(value) ? numberFormat.format(value) : '—');

/** Delay invoking `fn` until `waitMs` ms after the last call. */
export function debounce(fn, waitMs) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), waitMs);
  };
}

/** Coalesce rapid updates (e.g. slider drags) into one per animation frame. */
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

/** Keep `<output>` elements in sync with their range inputs. */
export function bindRangeOutputs(form) {
  for (const output of $$('output[id]', form)) {
    const input = $(`input[aria-describedby="${output.id}"]`, form);
    if (!input) continue;
    const sync = () => {
      output.textContent = `${input.value}${output.dataset.suffix ?? ''}`;
    };
    input.addEventListener('input', sync);
    sync();
  }
}
