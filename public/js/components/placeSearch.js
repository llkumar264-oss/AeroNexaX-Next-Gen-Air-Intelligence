import { api } from '../api.js';
import { debounce, el, replaceChildren } from '../dom.js';

/**
 * Accessible place-search combobox (WAI-ARIA 1.2 combobox with listbox popup),
 * plus "use my location" and quick-pick city chips.
 * @param {{
 *   form: HTMLFormElement,
 *   input: HTMLInputElement,
 *   list: HTMLElement,
 *   locateButton: HTMLButtonElement,
 *   quickPicks: HTMLElement[],
 *   message: HTMLElement,
 *   onSelect: (place: import('../../../src/types.js').LocationPoint) => void,
 * }} options
 * @returns {void}
 */
export function initPlaceSearch({ form, input, list, locateButton, quickPicks, message, onSelect }) {
  /** @type {any[]} */
  let results = [];
  let activeIndex = -1;
  /** @type {AbortController | null} */
  let controller = null;

  const setMessage = (/** @type {string} */ text) => {
    message.textContent = text;
  };

  function close() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    activeIndex = -1;
  }

  function highlight(/** @type {number} */ index) {
    activeIndex = index;
    [...list.children].forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
    if (index >= 0) {
      input.setAttribute('aria-activedescendant', `place-option-${index}`);
      list.children[index].scrollIntoView({ block: 'nearest' });
    }
  }

  function choose(/** @type {any} */ place) {
    close();
    input.value = place.region ? `${place.name}, ${place.region}` : place.name;
    setMessage('');
    onSelect({ lat: place.lat, lon: place.lon, name: place.name });
  }

  function render() {
    if (!results.length) {
      close();
      return;
    }
    replaceChildren(
      list,
      results.map((place, index) =>
        el(
          'li',
          {
            id: `place-option-${index}`,
            role: 'option',
            'aria-selected': 'false',
            // mousedown keeps focus in the input, so the list doesn't blur away.
            onmousedown: (/** @type {MouseEvent} */ event) => event.preventDefault(),
            onclick: () => choose(place),
          },
          el('strong', {}, place.name),
          place.region ? el('span', {}, place.region) : null,
        ),
      ),
    );
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  const search = debounce(async (/** @type {string} */ query) => {
    controller?.abort();
    controller = new AbortController();
    try {
      ({ results } = await api.geocode(query, controller.signal));
      setMessage(results.length ? '' : `No places found for “${query}”.`);
      render();
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) {
        setMessage(error instanceof Error ? error.message : 'Search failed.');
      }
    }
  }, 250);

  input.addEventListener('input', () => {
    const query = input.value.trim();
    if (query.length < 2) {
      results = [];
      close();
      return;
    }
    search(query);
  });

  input.addEventListener('keydown', (event) => {
    if (list.hidden || !results.length) return;
    /** @type {Record<string, number>} */
    const moves = { ArrowDown: 1, ArrowUp: -1 };
    if (event.key in moves) {
      event.preventDefault();
      highlight((activeIndex + moves[event.key] + results.length) % results.length);
    } else if (event.key === 'Escape') {
      close();
    }
  });

  input.addEventListener('blur', close);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const pick = results[Math.max(activeIndex, 0)];
    if (pick) choose(pick);
    else setMessage('Type a place name and pick it from the list.');
  });

  locateButton.addEventListener('click', () => {
    if (!('geolocation' in navigator)) {
      setMessage('Your browser cannot share its location. Search for a place instead.');
      return;
    }
    setMessage('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setMessage('');
        onSelect({ lat: coords.latitude, lon: coords.longitude, name: 'Your location' });
      },
      () => setMessage('Location access was blocked. Search for a place instead.'),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  });

  for (const chip of quickPicks) {
    chip.addEventListener('click', () => {
      const { place, lat, lon } = chip.dataset;
      onSelect({ lat: Number(lat), lon: Number(lon), name: place });
    });
  }
}
