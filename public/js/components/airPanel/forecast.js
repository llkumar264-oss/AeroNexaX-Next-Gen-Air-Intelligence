import { computeIndex } from '/shared/aqi.js';
import { el, replaceChildren, svg } from '../../dom.js';
import { WHO_GUIDELINE } from './gauge.js';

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
            el('th', { scope: 'row' }, point.time.slice(11, 16)),
            el('td', {}, Math.round(point.pm25)),
            el('td', {}, computeIndex({ pm25: point.pm25 }, standard)?.label ?? '—'),
          ),
        ),
      ),
    ),
  );
}

/**
 * Render the 24-hour PM2.5 bar chart SVG and its companion table.
 * @param {Element} chart
 * @param {Element} caption
 * @param {Element | null} tableHost
 * @param {any[]} hourly
 * @param {any} windows
 * @param {'naqi' | 'us'} standard
 * @returns {void}
 */
export function renderForecast(chart, caption, tableHost, hourly, windows, standard) {
  // Draw at the real pixel width so text never gets squashed on phones.
  const width = Math.max(300, Math.round(chart.clientWidth) || 720);
  const height = width < 500 ? 180 : 220;
  const tickEvery = width < 500 ? 6 : 3;
  const pad = { top: 16, right: 8, bottom: 26, left: 34 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(60, ...hourly.map((p) => p.pm25)) * 1.1;
  const barW = innerW / hourly.length;
  const y = (/** @type {number} */ value) => pad.top + innerH - (value / max) * innerH;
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
      rx: 6,
    });
  });

  const bars = hourly.map((point, i) => {
    const index = computeIndex({ pm25: point.pm25 }, standard);
    return svg(
      'rect',
      {
        class: `forecast__bar lvl-${index?.level ?? 'none'}`,
        x: pad.left + i * barW + barW * 0.18,
        y: y(point.pm25),
        width: barW * 0.64,
        height: Math.max(1, pad.top + innerH - y(point.pm25)),
        rx: 3,
      },
      svg('title', {}, `${point.time.slice(11, 16)}: ${Math.round(point.pm25)} µg/m³, ${index?.label ?? ''}`),
    );
  });

  const labels = hourly
    .map((point, i) =>
      i % tickEvery === 0
        ? svg(
            'text',
            { class: 'forecast__tick', x: pad.left + i * barW + barW / 2, y: height - 8 },
            point.time.slice(11, 16),
          )
        : null,
    )
    .filter(Boolean);

  const gridValues = [0, Math.round(max / 2 / 50) * 50, Math.floor(max / 50) * 50].filter(
    (v, i, all) => all.indexOf(v) === i,
  );
  const grid = gridValues.map((v) => [
    svg('line', { class: 'forecast__grid', x1: pad.left, x2: width - pad.right, y1: y(v), y2: y(v) }),
    svg('text', { class: 'forecast__axis', x: pad.left - 6, y: y(v) + 4 }, v),
  ]);
  const who = svg('line', {
    class: 'forecast__who',
    x1: pad.left,
    x2: width - pad.right,
    y1: y(WHO_GUIDELINE.pm25),
    y2: y(WHO_GUIDELINE.pm25),
  });

  replaceChildren(
    chart,
    svg(
      'svg',
      { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-labelledby': 'forecast-caption' },
      grid.flat(),
      bands,
      bars,
      who,
      labels,
    ),
  );

  const peak = hourly.reduce((a, b) => (b.pm25 > a.pm25 ? b : a));
  caption.textContent = `Hourly PM2.5 for the next ${hourly.length} hours. The dashed line is the WHO guideline of ${WHO_GUIDELINE.pm25} µg/m³. Peak ${Math.round(peak.pm25)} µg/m³ at ${peak.time.slice(11, 16)}.${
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
