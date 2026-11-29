import { api } from '../api.js';
import { el, replaceChildren } from '../dom.js';
import { storage } from '../storage.js';

const KEY = 'saved-places';
const MAX = 6;
const COORDINATE_TOLERANCE_DEG = 0.01;
const sameSpot = (
  /** @type {import('../../../src/types.js').LocationPoint} */ a,
  /** @type {import('../../../src/types.js').LocationPoint} */ b,
) => Math.abs(a.lat - b.lat) < COORDINATE_TOLERANCE_DEG && Math.abs(a.lon - b.lon) < COORDINATE_TOLERANCE_DEG;

/**
 * Saved places, each shown as a mini AQI tile that loads on click.
 * @param {{
 *   list: Element | null,
 *   onSelect: (place: import('../../../src/types.js').LocationPoint) => void,
 *   getStandard: () => 'naqi' | 'us',
 * }} options
 * @returns {{
 *   render: () => Promise<void>,
 *   has: (place: import('../../../src/types.js').LocationPoint) => boolean,
 *   toggle: (place: import('../../../src/types.js').LocationPoint) => boolean,
 * }}
 */
export function createSavedPlaces({ list, onSelect, getStandard }) {
  /** @type {import('../../../src/types.js').LocationPoint[]} */
  let places = storage.get(KEY, []);

  async function render() {
    if (!places.length) {
      replaceChildren(
        list,
        el('li', { class: 'muted small' }, 'No saved places yet. Save home, work or your parents’ area to compare.'),
      );
      return;
    }
    const results = await Promise.allSettled(places.map((place) => api.air(place)));
    replaceChildren(
      list,
      places.map((place, i) => {
        const index = results[i].status === 'fulfilled' ? results[i].value.indices[getStandard()] : null;
        return el(
          'li',
          {},
          el(
            'button',
            {
              type: 'button',
              class: `saved__tile lvl-border-${index?.level ?? 'none'}`,
              onclick: () => onSelect(place),
            },
            el('span', { class: 'saved__name' }, place.name),
            el('span', { class: `saved__value lvl-text-${index?.level ?? 'none'}` }, index ? index.value : '—'),
            el('span', { class: 'saved__label' }, index?.label ?? 'Unavailable'),
          ),
        );
      }),
    );
  }

  return {
    render,
    has: (place) => places.some((saved) => sameSpot(saved, place)),
    toggle(place) {
      places = this.has(place)
        ? places.filter((saved) => !sameSpot(saved, place))
        : [{ name: place.name, lat: place.lat, lon: place.lon }, ...places].slice(0, MAX);
      storage.set(KEY, places);
      render();
      return this.has(place);
    },
  };
}
