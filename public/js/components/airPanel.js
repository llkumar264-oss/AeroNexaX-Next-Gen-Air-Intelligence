import { POLLUTANTS, STANDARDS, computeIndex } from '/shared/aqi.js';
import { $, el, fmt, replaceChildren, svg } from '../dom.js';

/** WHO 2021 air-quality guideline levels, µg/m³ (24 h; ozone is the 8 h peak). */
const WHO_GUIDELINE = Object.freeze({ pm25: 15, pm10: 45, no2: 25, o3: 100, so2: 40, co: 4000 });
const STANDARD_NAMES = Object.freeze({ [STANDARDS.NAQI]: 'India NAQI', [STANDARDS.US]: 'US AQI' });
const MAX_INDEX = 500;

/** Tint the whole page and its smog overlay to the current level. */
export function applyAtmosphere(level) {
  document.body.dataset.level = Number.isInteger(level) ? String(level) : 'none';
}

function renderGauge(container, index, standard) {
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

function renderPollutants(list, pollutants) {
  const tiles = Object.entries(POLLUTANTS)
    .filter(([key]) => Number.isFinite(pollutants[key]))
    .map(([key, meta]) => {
      const value = pollutants[key];
      const ratio = value / WHO_GUIDELINE[key];
      const meter = el('span', { class: 'meter__fill' });
      meter.style.setProperty('--fill', String(Math.min(ratio / 10, 1)));
      return el(
        'li',
        { class: `pollutant ${ratio > 1 ? 'pollutant--over' : ''}`, title: meta.note },
        el('span', { class: 'pollutant__name' }, meta.label, el('small', {}, meta.name)),
        el('span', { class: 'pollutant__value' }, fmt(Math.round(value)), el('small', {}, ' µg/m³')),
        el('span', { class: 'meter', 'aria-hidden': 'true' }, meter),
        el(
          'span',
          { class: 'pollutant__ratio' },
          ratio >= 1.05 ? `${fmt(ratio)}× WHO guideline` : 'Within WHO guideline',
        ),
      );
    });
  replaceChildren(list, tiles);
}

function renderWindows(container, windows) {
  if (!windows) {
    replaceChildren(container, el('p', { class: 'muted small' }, 'No hourly forecast available for this place.'));
    return;
  }
  const pill = (kind, label, win) =>
    el(
      'div',
      { class: `window window--${kind}` },
      el('span', { class: 'window__label' }, label),
      el('strong', {}, `${win.start}–${win.end}`),
      el('span', { class: 'muted small' }, `~${fmt(win.meanPm25)} µg/m³`),
    );
  replaceChildren(container, pill('best', 'Cleanest hours', windows.best), pill('worst', 'Smog peak', windows.worst));
}

function renderForecast(chart, caption, tableHost, hourly, windows, standard) {
  // Draw at the real pixel width so text never gets squashed on phones.
  const width = Math.max(300, Math.round(chart.clientWidth) || 720);
  const height = width < 500 ? 180 : 220;
  const tickEvery = width < 500 ? 6 : 3;
  const pad = { top: 16, right: 8, bottom: 26, left: 34 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(60, ...hourly.map((p) => p.pm25)) * 1.1;
  const barW = innerW / hourly.length;
  const y = (value) => pad.top + innerH - (value / max) * innerH;
  const inWindow = (point, win) => win && point.epoch >= win.startEpoch && point.epoch < win.endEpoch;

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
        class: `forecast__bar lvl-${index.level}`,
        x: pad.left + i * barW + barW * 0.18,
        y: y(point.pm25),
        width: barW * 0.64,
        height: Math.max(1, pad.top + innerH - y(point.pm25)),
        rx: 3,
      },
      svg('title', {}, `${point.time.slice(11, 16)}: ${Math.round(point.pm25)} µg/m³, ${index.label}`),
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

function renderForecastTable(tableHost, hourly, standard) {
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
            el('td', {}, computeIndex({ pm25: point.pm25 }, standard).label),
          ),
        ),
      ),
    ),
  );
}

const weekday = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

function renderOutlook(list, outlook, standard) {
  if (!outlook?.length) {
    replaceChildren(list, el('li', { class: 'muted small' }, 'No multi-day forecast available.'));
    return;
  }
  const max = Math.max(...outlook.map((day) => day.maxPm25), 1);
  replaceChildren(
    list,
    outlook.map((day, index) => {
      const category = computeIndex({ pm25: day.meanPm25 }, standard);
      const fill = el('span', { class: `outlook__fill lvl-${category.level}` });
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
          el('small', {}, ` µg/m³ · ${category.label}`),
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

/**
 * Render the live-conditions dashboard.
 * @param {object} air response from /api/air
 * @param {string} standard 'naqi' | 'us'
 * @param {string} placeName
 */
export function renderAirPanel(air, standard, placeName) {
  const index = air.indices[standard];
  applyAtmosphere(index?.level);
  $('#place-name').textContent = placeName;
  $('#observed-at').textContent = air.observedAt
    ? `Model estimate for ${air.observedAt.slice(11, 16)} local time · ${air.timezone}`
    : '';
  $('#pm25-now').textContent = fmt(Math.round(air.pollutants.pm25));
  $('#cigarettes-today').textContent = fmt(air.cigarettesToday);
  $('#kpi-index-label').textContent = STANDARD_NAMES[standard];
  $('#kpi-index').textContent = index ? String(index.value) : '—';
  $('#kpi-index-hint').textContent = index?.label ?? '';
  $('#kpi-index').className = `kpi__value lvl-text-${index?.level ?? 'none'}`;
  $('#kpi-who').textContent = `${fmt(air.pollutants.pm25 / WHO_GUIDELINE.pm25)}× the WHO guideline`;
  $('#dominant').textContent = index
    ? `Driven by ${POLLUTANTS[index.dominant].label} (${POLLUTANTS[index.dominant].name.toLowerCase()}). ${POLLUTANTS[index.dominant].note}`
    : '';
  $('#kpi-window').textContent = air.windows ? `${air.windows.best.start}–${air.windows.best.end}` : '—';
  $('#kpi-window-hint').textContent = air.windows ? `~${fmt(air.windows.best.meanPm25)} µg/m³` : '';
  renderOutlook($('#outlook'), air.outlook, standard);

  renderGauge($('#gauge'), index, standard);
  renderPollutants($('#pollutants'), air.pollutants);
  renderWindows($('#windows'), air.windows);
  if (air.hourly.length) {
    renderForecast(
      $('#forecast-chart'),
      $('#forecast-caption'),
      $('#forecast-table'),
      air.hourly,
      air.windows,
      standard,
    );
  }
}
