import { api } from '../api.js';
import { debounce, el, replaceChildren } from '../dom.js';

/**
 * @param {HTMLButtonElement} locateButton
 * @param {(text: string) => void} setMessage
 * @param {(place: import('../../../src/types.js').LocationPoint) => void} onSelect
 */
function bindGeolocation(locateButton, setMessage, onSelect) {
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
}

/**
 * @param {HTMLElement} list
 * @param {any[]} results
 * @param {(place: any) => void} onChoose
 */
function renderPlaceResults(list, results, onChoose) {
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
          onclick: () => onChoose(place),
        },
        el('strong', {}, place.name),
        place.region ? el('span', {}, place.region) : null,
      ),
    ),
  );
}

/**
 * @param {HTMLButtonElement} locateButton
 * @param {(text: string) => void} setMessage
 * @param {(place: import('../../../src/types.js').LocationPoint) => void} onSelect
 * @param {HTMLElement[]} quickPicks
 */
function bindQuickAndGeo(locateButton, setMessage, onSelect, quickPicks) {
  bindGeolocation(locateButton, setMessage, onSelect);
  for (const chip of quickPicks) {
    chip.addEventListener('click', () => {
      const { place, lat, lon } = chip.dataset;
      onSelect({ lat: Number(lat), lon: Number(lon), name: place });
    });
  }
}

/**
 * @param {{
 *   input: HTMLInputElement,
 *   list: HTMLElement,
 *   getResults: () => any[],
 *   getActive: () => number,
 *   highlight: (index: number) => void,
 *   close: () => void,
 * }} opts
 */
function bindKeyboardNav({ input, list, getResults, getActive, highlight, close }) {
  input.addEventListener('keydown', (event) => {
    const results = getResults();
    if (list.hidden || !results.length) return;
    /** @type {Record<string, number>} */
    const moves = { ArrowDown: 1, ArrowUp: -1 };
    if (event.key in moves) {
      event.preventDefault();
      highlight((getActive() + moves[event.key] + results.length) % results.length);
    } else if (event.key === 'Escape') {
      close();
    }
  });
}

/**
 * @param {{
 *   list: HTMLElement,
 *   input: HTMLInputElement,
 *   setMessage: (text: string) => void,
 *   setResults: (results: any[]) => void,
 *   choose: (place: any) => void,
 *   close: () => void,
 * }} opts
 */
const SEARCH_DEBOUNCE_MS = 250;

/**
 * @param {{
 *   list: HTMLElement,
 *   input: HTMLInputElement,
 *   setMessage: (text: string) => void,
 *   setResults: (results: any[]) => void,
 *   choose: (place: any) => void,
 *   close: () => void,
 * }} opts
 */
function makeDebouncedSearch({ list, input, setMessage, setResults, choose, close }) {
  /** @type {AbortController | null} */
  let controller = null;
  return debounce(async (/** @type {string} */ query) => {
    controller?.abort();
    controller = new AbortController();
    try {
      const { results } = await api.geocode(query, controller.signal);
      setResults(results);
      setMessage(results.length ? '' : `No places found for “${query}”.`);
      if (!results.length) {
        close();
        return;
      }
      renderPlaceResults(list, results, choose);
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) {
        setMessage(error instanceof Error ? error.message : 'Search failed.');
      }
    }
  }, SEARCH_DEBOUNCE_MS);
}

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
  const search = makeDebouncedSearch({
    list,
    input,
    setMessage,
    setResults: (next) => {
      results = next;
    },
    choose,
    close,
  });
  input.addEventListener('input', () => {
    const query = input.value.trim();
    if (query.length < 2) {
      results = [];
      close();
      return;
    }
    search(query);
  });
  bindKeyboardNav({ input, list, getResults: () => results, getActive: () => activeIndex, highlight, close });
  input.addEventListener('blur', close);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const pick = results[Math.max(activeIndex, 0)];
    if (pick) choose(pick);
    else setMessage('Type a place name and pick it from the list.');
  });
  bindQuickAndGeo(locateButton, setMessage, onSelect, quickPicks);
}
