import { POLLUTANTS, STANDARDS } from '/shared/aqi.js';
import { el, fmt, replaceChildren, svg } from '../../dom.js';

/** WHO 2021 air-quality guideline levels, µg/m³ (24 h; ozone is the 8 h peak). */
export const WHO_GUIDELINE = Object.freeze({ pm25: 15, pm10: 45, no2: 25, o3: 100, so2: 40, co: 4000 });
export const STANDARD_NAMES = Object.freeze({ [STANDARDS.NAQI]: 'India NAQI', [STANDARDS.US]: 'US AQI' });
const MAX_INDEX = 500;
const WHO_METER_SCALE = 10;
const WHO_OVER_THRESHOLD = 1.05;

/**
 * Render the circular AQI gauge SVG and centre readout.
 * @param {Element | null} container
 * @param {import('../../../../src/types.js').AqiReading | null} index
 * @param {'naqi' | 'us'} standard
 * @returns {void}
 */
export function renderGauge(container, index, standard) {
  const radius = 80;
  const sweep = 0.75; // 270° arc
  const circumference = 2 * Math.PI * radius;
  const fraction = index ? Math.min(index.value / MAX_INDEX, 1) : 0;
  const track = `${circumference * sweep} ${circumference}`;

  replaceChildren(
    container,
    svg(
      'svg',
      {
        viewBox: '0 0 200 200',
        role: 'img',
        'aria-label': index ? `${STANDARD_NAMES[standard]} ${index.value}, ${index.label}` : 'No data',
      },
      svg('circle', {
        class: 'gauge__track',
        cx: 100,
        cy: 100,
        r: radius,
        'stroke-dasharray': track,
        transform: 'rotate(135 100 100)',
      }),
      svg('circle', {
        class: `gauge__value lvl-${index?.level ?? 'none'}`,
        cx: 100,
        cy: 100,
        r: radius,
        'stroke-dasharray': `${circumference * sweep * fraction} ${circumference}`,
        transform: 'rotate(135 100 100)',
      }),
    ),
    el(
      'div',
      { class: 'gauge__center', 'aria-hidden': 'true' },
      el('span', { class: 'gauge__number' }, index ? index.value : '—'),
      el('span', { class: 'gauge__label' }, index?.label ?? 'No data'),
      el('span', { class: 'gauge__standard' }, STANDARD_NAMES[standard]),
    ),
  );
}

/**
 * Render pollutant breakdown tiles against WHO 2021 guidelines.
 * @param {Element | null} list
 * @param {Record<string, number | null | undefined>} pollutants
 * @returns {void}
 */
export function renderPollutants(list, pollutants) {
  const tiles = Object.entries(POLLUTANTS)
    .filter(([key]) => Number.isFinite(pollutants[key]))
    .map(([key, meta]) => {
      const value = /** @type {number} */ (pollutants[key]);
      const ratio = value / WHO_GUIDELINE[/** @type {keyof typeof WHO_GUIDELINE} */ (key)];
      const meter = el('span', { class: 'meter__fill' });
      meter.style.setProperty('--fill', String(Math.min(ratio / WHO_METER_SCALE, 1)));
      return el(
        'li',
        { class: `pollutant ${ratio > 1 ? 'pollutant--over' : ''}`, title: meta.note },
        el('span', { class: 'pollutant__name' }, meta.label, el('small', {}, meta.name)),
        el('span', { class: 'pollutant__value' }, fmt(Math.round(value)), el('small', {}, ' µg/m³')),
        el('span', { class: 'meter', 'aria-hidden': 'true' }, meter),
        el(
          'span',
          { class: 'pollutant__ratio' },
          ratio >= WHO_OVER_THRESHOLD ? `${fmt(ratio)}× WHO guideline` : 'Within WHO guideline',
        ),
      );
    });
  replaceChildren(list, tiles);
}

/**
 * Render cleanest-hours and smog-peak window cards.
 * @param {Element | null} container
 * @param {import('../../../../src/types.js').AirWindows | null} windows
 * @returns {void}
 */
export function renderWindows(container, windows) {
  if (!windows) {
    replaceChildren(container, el('p', { class: 'muted small' }, 'No hourly forecast available for this place.'));
    return;
  }
  const pill = (
    /** @type {string} */ kind,
    /** @type {string} */ label,
    /** @type {import('../../../../src/types.js').WindowSlot} */ win,
  ) =>
    el(
      'div',
      { class: `window window--${kind}` },
      el('span', { class: 'window__label' }, label),
      el('strong', {}, `${win.start}–${win.end}`),
      el('span', { class: 'muted small' }, `~${fmt(win.meanPm25)} µg/m³`),
    );
  replaceChildren(container, pill('best', 'Cleanest hours', windows.best), pill('worst', 'Smog peak', windows.worst));
}
