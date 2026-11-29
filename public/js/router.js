import { $, $$ } from './dom.js';

export const ROUTES = Object.freeze(['overview', 'plan', 'activity', 'lab', 'community', 'ask']);

/**
 * Hash router (#/overview, #/plan …). Works on static hosting, keeps the
 * back button meaningful and needs no server routes.
 * @param {{ onChange: (route: string) => void }} options
 * @returns {{ go: (route: string) => string }}
 */
export function initRouter({ onChange }) {
  const views = /** @type {HTMLElement[]} */ ($$('[data-view]'));
  const links = /** @type {HTMLElement[]} */ ($$('[data-route]'));

  function show() {
    const requested = location.hash.replace(/^#\/?/, '');
    const route = ROUTES.includes(requested) ? requested : 'overview';
    for (const view of views) view.hidden = view.dataset.view !== route;
    for (const link of links) {
      if (link.dataset.route === route) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const activeLink = links.find((l) => l.dataset.route === route);
    const label = route === 'overview' ? 'Overview' : (activeLink?.textContent?.trim() ?? route);
    document.title = `${label} · Urban Air Quality Assistant`;
    onChange(route);
  }

  addEventListener('hashchange', () => {
    show();
    /** @type {HTMLElement | null} */ ($('#main'))?.focus({ preventScroll: true });
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  show();

  return { go: (route) => (location.hash = `#/${route}`) };
}
