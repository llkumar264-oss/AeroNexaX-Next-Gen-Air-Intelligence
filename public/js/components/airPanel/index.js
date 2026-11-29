import { POLLUTANTS } from '/shared/aqi.js';
import { $, fmt } from '../../dom.js';
import { renderForecast, renderOutlook } from './forecast.js';
import { renderGauge, renderPollutants, renderWindows, STANDARD_NAMES, WHO_GUIDELINE } from './gauge.js';

/**
 * Tint the whole page and its smog overlay to the current level.
 * @param {number | null | undefined} level
 * @returns {void}
 */
export function applyAtmosphere(level) {
  document.body.dataset.level = Number.isInteger(level) ? String(level) : 'none';
}

/**
 * Render the live-conditions dashboard.
 * @param {any} air response from /api/air
 * @param {'naqi' | 'us'} standard
 * @param {string} placeName
 * @returns {void}
 */
export function renderAirPanel(air, standard, placeName) {
  const index = air.indices[standard];
  applyAtmosphere(index?.level);
  /** @type {HTMLElement} */ ($('#place-name')).textContent = placeName;
  /** @type {HTMLElement} */ ($('#observed-at')).textContent = air.observedAt
    ? `Model estimate for ${air.observedAt.slice(11, 16)} local time · ${air.timezone}`
    : '';
  /** @type {HTMLElement} */ ($('#pm25-now')).textContent = fmt(Math.round(air.pollutants.pm25));
  /** @type {HTMLElement} */ ($('#cigarettes-today')).textContent = fmt(air.cigarettesToday);
  /** @type {HTMLElement} */ ($('#kpi-index-label')).textContent = STANDARD_NAMES[standard];
  /** @type {HTMLElement} */ ($('#kpi-index')).textContent = index ? String(index.value) : '—';
  /** @type {HTMLElement} */ ($('#kpi-index-hint')).textContent = index?.label ?? '';
  /** @type {HTMLElement} */ ($('#kpi-index')).className = `kpi__value lvl-text-${index?.level ?? 'none'}`;
  /** @type {HTMLElement} */ ($('#kpi-who')).textContent =
    `${fmt(air.pollutants.pm25 / WHO_GUIDELINE.pm25)}× the WHO guideline`;
  const dominantKey = /** @type {keyof typeof POLLUTANTS | undefined} */ (index?.dominant);
  /** @type {HTMLElement} */ ($('#dominant')).textContent =
    index && dominantKey
      ? `Driven by ${POLLUTANTS[dominantKey].label} (${POLLUTANTS[dominantKey].name.toLowerCase()}). ${POLLUTANTS[dominantKey].note}`
      : '';
  /** @type {HTMLElement} */ ($('#kpi-window')).textContent = air.windows
    ? `${air.windows.best.start}–${air.windows.best.end}`
    : '—';
  /** @type {HTMLElement} */ ($('#kpi-window-hint')).textContent = air.windows
    ? `~${fmt(air.windows.best.meanPm25)} µg/m³`
    : '';
  renderOutlook($('#outlook'), air.outlook, standard);

  renderGauge($('#gauge'), index, standard);
  renderPollutants($('#pollutants'), air.pollutants);
  renderWindows($('#windows'), air.windows);
  const chart = $('#forecast-chart');
  const caption = $('#forecast-caption');
  if (air.hourly.length && chart && caption) {
    renderForecast(chart, caption, $('#forecast-table'), air.hourly, air.windows, standard);
  }
}
