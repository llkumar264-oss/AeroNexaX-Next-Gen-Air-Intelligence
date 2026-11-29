import { computeIndex } from '/shared/aqi.js';
import { el, replaceChildren, svg } from '../../dom.js';
import { WHO_GUIDELINE } from './gauge.js';

const CLOCK_START = 11;
const CLOCK_END = 16;
const CHART = Object.freeze({
  minWidth: 300,
  defaultWidth: 720,
  compactBreakpoint: 500,
  compactHeight: 180,
  tallHeight: 220,
  compactTickEvery: 6,
  tallTickEvery: 3,
  padTop: 16,
  padRight: 8,
  padBottom: 26,
  padLeft: 34,
  minMaxPm25: 60,
  headroomMultiplier: 1.1,
  barOffsetShare: 0.18,
  barWidthShare: 0.64,
  barRadius: 3,
  bandRadius: 6,
  tickBaselineOffset: 8,
  gridStep: 50,
  axisLabelOffset: 6,
  axisTextDy: 4,
});

const weekday = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/**
 * Render the accessible data table backing the 24-hour forecast chart.
 * @param {Element | null} tableHost
 * @param {any[]} hourly
 * @param {'naqi' | 'us'} standard
 * @returns {void}
 */
export function renderForecastTable(tableHost, hourly, standard) {
  replaceChildren(
    tableHost,
    el(
      'table',
      {},
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          el('th', { scope: 'col' }, 'Hour'),
          el('th', { scope: 'col' }, 'PM2.5 (µg/m³)'),
          el('th', { scope: 'col' }, 'Category'),
        ),
      ),
      el(
        'tbody',
        {},
        hourly.map((point) =>
          el(
            'tr',
            {},
            el('th', { scope: 'row' }, point.time.slice(CLOCK_START, CLOCK_END)),
            el('td', {}, Math.round(point.pm25)),
            el('td', {}, computeIndex({ pm25: point.pm25 }, standard)?.label ?? '—'),
          ),
        ),
      ),
    ),
  );
}

/**
 * @param {any} layout
 * @param {any[]} hourly
 * @param {any} windows
 * @param {'naqi' | 'us'} standard
 */
/** @param {any} layout */
function buildForecastGrid({ width, pad, max, y }) {
  const gridValues = [
    0,
    Math.round(max / 2 / CHART.gridStep) * CHART.gridStep,
    Math.floor(max / CHART.gridStep) * CHART.gridStep,
  ].filter((v, i, all) => all.indexOf(v) === i);
  const grid = gridValues.map((v) => [
    svg('line', { class: 'forecast__grid', x1: pad.left, x2: width - pad.right, y1: y(v), y2: y(v) }),
    svg('text', { class: 'forecast__axis', x: pad.left - CHART.axisLabelOffset, y: y(v) + CHART.axisTextDy }, v),
  ]);
  const who = svg('line', {
    class: 'forecast__who',
    x1: pad.left,
    x2: width - pad.right,
    y1: y(WHO_GUIDELINE.pm25),
    y2: y(WHO_GUIDELINE.pm25),
  });
  return [grid.flat(), who];
}

/**
 * @param {any} layout
 * @param {any[]} hourly
 * @param {any} windows
 * @param {'naqi' | 'us'} standard
 */
function buildForecastLayers(layout, hourly, windows, standard) {
  const { height, tickEvery, pad, innerH, barW, y } = layout;
  const inWindow = (/** @type {any} */ point, /** @type {any} */ win) =>
    win && point.epoch >= win.startEpoch && point.epoch < win.endEpoch;

  const bands = ['best', 'worst'].flatMap((kind) => {
    const indices = hourly.map((p, i) => (inWindow(p, windows?.[kind]) ? i : -1)).filter((i) => i >= 0);
    if (!indices.length) return [];
    return svg('rect', {
      class: `forecast__band forecast__band--${kind}`,
      x: pad.left + indices[0] * barW,
      y: pad.top,
      width: indices.length * barW,
      height: innerH,
      rx: CHART.bandRadius,
    });
  });

  const bars = hourly.map((point, i) => {
    const index = computeIndex({ pm25: point.pm25 }, standard);
    return svg(
      'rect',
      {
        class: `forecast__bar lvl-${index?.level ?? 'none'}`,
        x: pad.left + i * barW + barW * CHART.barOffsetShare,
        y: y(point.pm25),
        width: barW * CHART.barWidthShare,
        height: Math.max(1, pad.top + innerH - y(point.pm25)),
        rx: CHART.barRadius,
      },
      svg(
        'title',
        {},
        `${point.time.slice(CLOCK_START, CLOCK_END)}: ${Math.round(point.pm25)} µg/m³, ${index?.label ?? ''}`,
      ),
    );
  });

  const labels = hourly
    .map((point, i) =>
      i % tickEvery === 0
        ? svg(
            'text',
            { class: 'forecast__tick', x: pad.left + i * barW + barW / 2, y: height - CHART.tickBaselineOffset },
            point.time.slice(CLOCK_START, CLOCK_END),
          )
        : null,
    )
    .filter(Boolean);

  return [...buildForecastGrid(layout), bands, bars, labels];
}

/**
 * Render the 24-hour PM2.5 bar chart SVG and its companion table.
 * @param {{
 *   chart: Element,
 *   caption: Element,
 *   tableHost: Element | null,
 *   hourly: any[],
 *   windows: any,
 *   standard: 'naqi' | 'us',
 * }} options
 * @returns {void}
 */
export function renderForecast({ chart, caption, tableHost, hourly, windows, standard }) {
  // Draw at the real pixel width so text never gets squashed on phones.
  const width = Math.max(CHART.minWidth, Math.round(chart.clientWidth) || CHART.defaultWidth);
  const height = width < CHART.compactBreakpoint ? CHART.compactHeight : CHART.tallHeight;
  const tickEvery = width < CHART.compactBreakpoint ? CHART.compactTickEvery : CHART.tallTickEvery;
  const pad = { top: CHART.padTop, right: CHART.padRight, bottom: CHART.padBottom, left: CHART.padLeft };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(CHART.minMaxPm25, ...hourly.map((p) => p.pm25)) * CHART.headroomMultiplier;
  const barW = innerW / hourly.length;
  const y = (/** @type {number} */ value) => pad.top + innerH - (value / max) * innerH;

  const layers = buildForecastLayers(
    { width, height, tickEvery, pad, innerH, max, barW, y },
    hourly,
    windows,
    standard,
  );
  replaceChildren(
    chart,
    svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-labelledby': 'forecast-caption' }, ...layers),
  );

  const peak = hourly.reduce((a, b) => (b.pm25 > a.pm25 ? b : a));
  caption.textContent = `Hourly PM2.5 for the next ${hourly.length} hours. The dashed line is the WHO guideline of ${WHO_GUIDELINE.pm25} µg/m³. Peak ${Math.round(peak.pm25)} µg/m³ at ${peak.time.slice(CLOCK_START, CLOCK_END)}.${
    windows ? ` Cleanest from ${windows.best.start} to ${windows.best.end}.` : ''
  }`;

  renderForecastTable(tableHost, hourly, standard);
}

/**
 * Render the multi-day outlook list.
 * @param {Element | null} list
 * @param {any[] | null | undefined} outlook
 * @param {'naqi' | 'us'} standard
 * @returns {void}
 */
export function renderOutlook(list, outlook, standard) {
  if (!outlook?.length) {
    replaceChildren(list, el('li', { class: 'muted small' }, 'No multi-day forecast available.'));
    return;
  }
  const max = Math.max(...outlook.map((day) => day.maxPm25), 1);
  replaceChildren(
    list,
    outlook.map((day, index) => {
      const category = computeIndex({ pm25: day.meanPm25 }, standard);
      const fill = el('span', { class: `outlook__fill lvl-${category?.level ?? 'none'}` });
      fill.style.setProperty('--fill', String(day.meanPm25 / max));
      return el(
        'li',
        { class: `outlook__day ${day.isBest ? 'outlook__day--best' : ''}` },
        el(
          'span',
          { class: 'outlook__date' },
          index === 0 ? 'Today' : weekday.format(new Date(`${day.date}T00:00:00Z`)),
        ),
        el('span', { class: 'outlook__track', 'aria-hidden': 'true' }, fill),
        el(
          'span',
          { class: 'outlook__value' },
          el('strong', {}, Math.round(day.meanPm25)),
          el('small', {}, ` µg/m³ · ${category?.label ?? ''}`),
        ),
        el(
          'span',
          { class: 'outlook__hint' },
          day.isBest ? `Best day · cleanest ${day.cleanestHour}` : `Cleanest ${day.cleanestHour}`,
        ),
      );
    }),
  );
}
