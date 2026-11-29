import { POLLUTANTS } from '/shared/aqi.js';
import { $, fmt } from '../../dom.js';
import { renderForecast, renderOutlook } from './forecast.js';
import { renderGauge, renderPollutants, renderWindows, STANDARD_NAMES, WHO_GUIDELINE } from './gauge.js';

const CLOCK_START = 11;
const CLOCK_END = 16;

/**
 * Tint the whole page and its smog overlay to the current level.
 * @param {number | null | undefined} level
 * @returns {void}
 */
export function applyAtmosphere(level) {
  document.body.dataset.level = Number.isInteger(level) ? String(level) : 'none';
}

/**
 * @param {string} id
 * @param {string} text
 */
const setText = (id, text) => {
  const node = /** @type {HTMLElement | null} */ ($(id));
  if (node) node.textContent = text;
};

/** @param {any} index */
function formatDominant(index) {
  const key = /** @type {keyof typeof POLLUTANTS | undefined} */ (index?.dominant);
  if (!index || !key) return '';
  return `Driven by ${POLLUTANTS[key].label} (${POLLUTANTS[key].name.toLowerCase()}). ${POLLUTANTS[key].note}`;
}

/**
 * @param {any} air
 * @param {any} index
 * @param {'naqi' | 'us'} standard
 * @param {string} placeName
 */
function updateAirKpis(air, index, standard, placeName) {
  setText('#place-name', placeName);
  setText(
    '#observed-at',
    air.observedAt
      ? `Model estimate for ${air.observedAt.slice(CLOCK_START, CLOCK_END)} local time · ${air.timezone}`
      : '',
  );
  setText('#pm25-now', fmt(Math.round(air.pollutants.pm25)));
  setText('#cigarettes-today', fmt(air.cigarettesToday));
  setText('#kpi-index-label', STANDARD_NAMES[standard]);
  setText('#kpi-index', index ? String(index.value) : '—');
  setText('#kpi-index-hint', index?.label ?? '');
  const kpiIndex = /** @type {HTMLElement | null} */ ($('#kpi-index'));
  if (kpiIndex) kpiIndex.className = `kpi__value lvl-text-${index?.level ?? 'none'}`;
  setText('#kpi-who', `${fmt(air.pollutants.pm25 / WHO_GUIDELINE.pm25)}× the WHO guideline`);
  setText('#dominant', formatDominant(index));
  setText('#kpi-window', air.windows ? `${air.windows.best.start}–${air.windows.best.end}` : '—');
  setText('#kpi-window-hint', air.windows ? `~${fmt(air.windows.best.meanPm25)} µg/m³` : '');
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
  updateAirKpis(air, index, standard, placeName);
  renderOutlook($('#outlook'), air.outlook, standard);
  renderGauge($('#gauge'), index, standard);
  renderPollutants($('#pollutants'), air.pollutants);
  renderWindows($('#windows'), air.windows);
  const chart = $('#forecast-chart');
  const caption = $('#forecast-caption');
  if (air.hourly.length && chart && caption) {
    renderForecast({
      chart,
      caption,
      tableHost: $('#forecast-table'),
      hourly: air.hourly,
      windows: air.windows,
      standard,
    });
  }
}
