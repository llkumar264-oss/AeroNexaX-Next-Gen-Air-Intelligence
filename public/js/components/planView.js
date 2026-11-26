import { $, el, fmt, replaceChildren } from '../dom.js';
import { storage } from '../storage.js';

const CATEGORY_LABELS = Object.freeze({
  home: 'Home',
  cooking: 'Cooking',
  heating: 'Heating',
  activity: 'Activity',
  commute: 'Commute',
  health: 'Health',
  community: 'Community',
});

const SEGMENT_LABELS = Object.freeze({
  sleep: 'Sleep',
  home: 'Home',
  commute: 'Commute',
  exercise: 'Exercise',
  errands: 'Outside',
});

const COMMITMENTS_KEY = 'commitments';

function impactPills(impact) {
  if (!impact) return [el('span', { class: 'pill pill--soft' }, 'Good habit')];
  const pills = [];
  const { exposureReductionPct: pct, cigarettesAvoidedPerWeek: cigs, co2KgPerWeek: co2 } = impact;
  if (pct > 0) pills.push(el('span', { class: 'pill pill--good' }, `−${fmt(pct)}% exposure`));
  if (cigs > 0) pills.push(el('span', { class: 'pill' }, `${fmt(cigs)} fewer cigarettes / week`));
  if (co2 > 0) pills.push(el('span', { class: 'pill pill--earth' }, `−${fmt(co2)} kg CO₂ / week`));
  if (pct !== null && pct <= 0 && co2 > 0) {
    pills.push(
      el(
        'span',
        { class: 'pill pill--warn', title: 'Helps the city’s air, but not your own exposure' },
        'Trade-off: no exposure gain for you',
      ),
    );
  }
  return pills.length ? pills : [el('span', { class: 'pill pill--soft' }, 'Small effect today')];
}

function renderDoseBars(host, baseline, improved) {
  const scale = baseline.totalUg || 1;
  const bar = (label, dose) =>
    el(
      'div',
      { class: 'dose' },
      el('span', { class: 'dose__label' }, label),
      el(
        'span',
        { class: 'dose__track', role: 'img', 'aria-label': `${label}: ${fmt(dose.totalUg)} micrograms per day` },
        dose.segments.map((segment) => {
          const part = el('span', {
            class: `dose__seg dose__seg--${segment.id}`,
            title: `${segment.label}: ${fmt(segment.doseUg)} µg`,
          });
          part.style.setProperty('--share', String(segment.doseUg / scale));
          return part;
        }),
      ),
      el('span', { class: 'dose__value' }, `${fmt(dose.totalUg)} µg`),
    );
  const legend = el(
    'ul',
    { class: 'dose__legend', 'aria-hidden': 'true' },
    Object.entries(SEGMENT_LABELS).map(([id, label]) => el('li', {}, el('i', { class: `dose__seg--${id}` }), label)),
  );
  replaceChildren(host, bar('Today', baseline), bar('With plan', improved), legend);
}

function renderTimeline(list, schedule) {
  replaceChildren(
    list,
    schedule.map((item) =>
      el(
        'li',
        { class: `timeline__item timeline__item--${item.kind}` },
        el('time', {}, item.time),
        el('div', {}, el('strong', {}, item.title), el('p', {}, item.detail)),
      ),
    ),
  );
}

function setSourceBadge(badge, source) {
  badge.textContent = source === 'gemini' ? 'Explained by Gemini' : 'Calculated';
  badge.dataset.source = source;
}

/** Compact version of the plan for the overview dashboard. */
export function renderBrief(plan) {
  const { narrative, totals, improved, baseline } = plan;
  setSourceBadge($('#brief-source'), narrative.source);
  const top = plan.actions.filter((action) => (action.impact?.exposureReductionPct ?? 0) > 0).slice(0, 3);
  replaceChildren(
    $('#brief'),
    el('p', { class: 'brief__headline' }, narrative.headline),
    el('p', { class: 'brief__summary' }, narrative.summary),
    el(
      'div',
      { class: 'brief__impact' },
      el(
        'span',
        {},
        el('strong', {}, fmt(baseline.cigarettesPerDay)),
        ' → ',
        el('strong', { class: 'good' }, fmt(improved.cigarettesPerDay)),
        ' cigarettes / day',
      ),
      el('span', { class: 'pill pill--good' }, `−${fmt(totals.exposureReductionPct)}% exposure`),
    ),
    top.length
      ? el(
          'ol',
          { class: 'brief__actions' },
          top.map((action) =>
            el(
              'li',
              {},
              el('span', {}, action.title),
              el('span', { class: 'pill' }, `−${fmt(action.impact.exposureReductionPct)}%`),
            ),
          ),
        )
      : null,
    narrative.caution ? el('p', { class: 'callout callout--small' }, narrative.caution) : null,
  );
}

/**
 * Renders the plan and its commitment tracker.
 */
export function createPlanView() {
  const committed = new Set(storage.get(COMMITMENTS_KEY, []));
  let currentPlan = null;
  let activeFilter = 'all';

  function updateCommittedTotal() {
    const total = (currentPlan?.actions ?? [])
      .filter((action) => committed.has(action.id))
      .reduce((sum, action) => sum + Math.max(0, action.impact?.cigarettesAvoidedPerWeek ?? 0), 0);
    const output = $('#impact-committed');
    output.textContent = committed.size ? `${fmt(total)} / wk` : 'Tick “I’ll do this” below';
    output.classList.toggle('is-empty', committed.size === 0);
  }

  function toggleCommitment(id, checked) {
    if (checked) committed.add(id);
    else committed.delete(id);
    storage.set(COMMITMENTS_KEY, [...committed]);
    updateCommittedTotal();
  }

  function renderActions() {
    const tips = new Map((currentPlan.narrative.tips ?? []).map((tip) => [tip.actionId, tip.why]));
    const visible = currentPlan.actions.filter((action) => activeFilter === 'all' || action.category === activeFilter);

    replaceChildren(
      $('#actions'),
      visible.map((action) => {
        const checkboxId = `commit-${action.id}`;
        return el(
          'li',
          { class: 'action card' },
          el(
            'div',
            { class: 'action__head' },
            el('span', { class: `tag tag--${action.category}` }, CATEGORY_LABELS[action.category]),
            tips.has(action.id) ? el('span', { class: 'tag tag--ai' }, 'Picked for you') : null,
          ),
          el('h4', { class: 'action__title' }, action.title),
          el('div', { class: 'action__pills' }, impactPills(action.impact)),
          tips.has(action.id) ? el('p', { class: 'action__why' }, tips.get(action.id)) : null,
          el('p', { class: 'action__how' }, action.how),
          el(
            'label',
            { class: 'action__commit', for: checkboxId },
            el('input', {
              id: checkboxId,
              type: 'checkbox',
              checked: committed.has(action.id),
              onchange: (event) => toggleCommitment(action.id, event.target.checked),
            }),
            'I’ll do this',
          ),
        );
      }),
    );
  }

  function renderFilters() {
    const categories = [...new Set(currentPlan.actions.map((action) => action.category))];
    const button = (value, label) =>
      el(
        'button',
        {
          type: 'button',
          class: 'chip chip--small',
          'aria-pressed': String(activeFilter === value),
          onclick: () => {
            activeFilter = value;
            renderFilters();
            renderActions();
          },
        },
        label,
      );
    replaceChildren(
      $('#action-filters'),
      button('all', 'All'),
      categories.map((c) => button(c, CATEGORY_LABELS[c])),
    );
  }

  return {
    render(plan) {
      currentPlan = plan;
      $('#plan-empty').hidden = true;
      $('#plan-body').hidden = false;
      activeFilter = 'all';
      const { narrative, totals, baseline, improved } = plan;

      $('#plan-title').textContent = narrative.headline;
      $('#plan-summary').textContent = narrative.summary;
      setSourceBadge($('#plan-source'), narrative.source);
      const caution = $('#plan-caution');
      caution.textContent = narrative.caution;
      caution.hidden = !narrative.caution;

      $('#impact-before').textContent = fmt(baseline.cigarettesPerDay);
      $('#impact-after').textContent = fmt(improved.cigarettesPerDay);
      $('#impact-pct').textContent = `${fmt(totals.exposureReductionPct)}%`;
      $('#impact-cigs').textContent = fmt(totals.cigarettesAvoidedPerWeek);
      $('#impact-co2').textContent = totals.co2KgPerWeek > 0 ? `${fmt(totals.co2KgPerWeek)} kg` : '—';

      renderDoseBars($('#dose-bars'), baseline, improved);
      renderTimeline($('#timeline'), plan.schedule);
      renderFilters();
      renderActions();
      updateCommittedTotal();
    },
  };
}
