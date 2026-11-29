import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:8080/' });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  Element: dom.window.Element,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  localStorage: dom.window.localStorage,
  location: dom.window.location,
  addEventListener: dom.window.addEventListener.bind(dom.window),
  dispatchEvent: dom.window.dispatchEvent.bind(dom.window),
  scrollTo: () => {},
  HashChangeEvent: dom.window.HashChangeEvent,
});

const { el, svg, replaceChildren, applyLanguageDir, setFieldError, clearFieldError } =
  await import('../public/js/dom.js');
const { storage } = await import('../public/js/storage.js');
const { createStore } = await import('../public/js/state.js');
const { formatAnswer } = await import('../public/js/components/chat.js');
const { alertText } = await import('../public/js/share.js');
const { initRouter } = await import('../public/js/router.js');

test('dom helpers create safe text nodes, SVG, RTL attributes, and field errors', () => {
  const box = el('div', { class: 'box' }, '<script>alert(1)</script>');
  assert.equal(box.querySelector('script'), null);
  assert.equal(box.textContent, '<script>alert(1)</script>');

  const icon = svg('svg', { viewBox: '0 0 10 10' }, svg('circle', { cx: 5, cy: 5, r: 4 }));
  assert.equal(icon.namespaceURI, 'http://www.w3.org/2000/svg');

  applyLanguageDir(box, 'ur');
  assert.equal(box.lang, 'ur');
  assert.equal(box.dir, 'rtl');
  applyLanguageDir(box, 'en');
  assert.equal(box.dir, 'ltr');

  const input = /** @type {HTMLInputElement} */ (el('input', { type: 'text' }));
  const err = el('p', { id: 'err-1' });
  setFieldError(input, err, 'Required');
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.equal(input.getAttribute('aria-describedby'), 'err-1');
  assert.equal(err.textContent, 'Required');
  clearFieldError(input, err);
  assert.equal(input.getAttribute('aria-invalid'), null);
  assert.equal(err.textContent, '');

  replaceChildren(box, el('span', {}, 'clean'));
  assert.equal(box.children.length, 1);
});

test('storage handles valid JSON and falls back on corrupted JSON', () => {
  storage.set('k', { a: 1 });
  assert.deepEqual(storage.get('k'), { a: 1 });
  dom.window.localStorage.setItem('uaqa:v1:bad', '{not-json');
  assert.deepEqual(storage.get('bad', { ok: false }), { ok: false });
});

test('createStore updates state and notifies subscribers', () => {
  const store = createStore({ place: null, air: null, standard: 'naqi', route: 'overview' });
  /** @type {string[]} */
  const seen = [];
  const off = store.subscribe((next) => seen.push(next.route));
  store.set({ route: 'plan' });
  off();
  store.set({ route: 'lab' });
  assert.deepEqual(seen, ['plan']);
  assert.equal(store.get().route, 'lab');
});

test('formatAnswer never creates raw HTML elements from model text', () => {
  const blocks = formatAnswer('Safe line\n- <img src=x onerror=alert(1)>\n- Second bullet');
  const host = el('div', {}, blocks);
  assert.equal(host.querySelector('img'), null);
  assert.equal(host.querySelectorAll('li').length, 2);
});

test('alertText formats concise share message', () => {
  const msg = alertText({
    placeName: 'Delhi',
    index: { value: 180, label: 'Unhealthy' },
    air: {
      pollutants: { pm25: 90 },
      windows: { best: { start: '14:00', end: '16:00' }, worst: { start: '07:00', end: '09:00' } },
    },
  });
  assert.match(msg, /Delhi/);
  assert.match(msg, /14:00/);
});

test('initRouter switches aria-current and hidden attributes', () => {
  dom.window.document.body.innerHTML =
    '<nav class="nav"><a href="#overview" data-route="overview">O</a><a href="#plan" data-route="plan">P</a></nav><section id="view-overview" data-view="overview"></section><section id="view-plan" data-view="plan" hidden></section>';
  /** @type {string[]} */
  const routes = [];
  initRouter({ onChange: (r) => routes.push(r) });
  dom.window.location.hash = '#plan';
  dom.window.dispatchEvent(new dom.window.HashChangeEvent('hashchange'));
  assert.equal(routes.at(-1), 'plan');
  assert.equal(dom.window.document.querySelector('[data-route="plan"]')?.getAttribute('aria-current'), 'page');
  assert.equal(/** @type {HTMLElement} */ (dom.window.document.querySelector('[data-view="overview"]')).hidden, true);
  assert.equal(/** @type {HTMLElement} */ (dom.window.document.querySelector('[data-view="plan"]')).hidden, false);
});
