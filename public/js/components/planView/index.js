import { CATEGORY_LABELS } from '/shared/planner.js';
import { $, el, fmt, replaceChildren } from '../../dom.js';
import { storage } from '../../storage.js';
import { impactPills, renderBrief, renderDoseBars, renderTimeline, setSourceBadge } from './renderers.js';

const COMMITMENTS_KEY = 'commitments';

export { renderBrief };

/**
 * @param {any} action
 * @param {Map<string, string>} tips
 * @param {boolean} isCommitted
 * @param {(id: string, checked: boolean) => void} onToggle
 */
function buildActionCard(action, tips, isCommitted, onToggle) {
  const checkboxId = `commit-${action.id}`;
  const category = CATEGORY_LABELS[/** @type {keyof typeof CATEGORY_LABELS} */ (action.category)];
  return el(
    'li',
    { class: 'action card' },
    el(
      'div',
      { class: 'action__head' },
      el('span', { class: `tag tag--${action.category}` }, category),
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
        checked: isCommitted,
        onchange: (/** @type {Event} */ event) =>
          onToggle(action.id, /** @type {HTMLInputElement} */ (event.target).checked),
      }),
      'I’ll do this',
    ),
  );
}

/** @param {any} plan */
function updatePlanSummary(plan) {
  const { narrative, totals, baseline, improved } = plan;
  /** @type {HTMLElement} */ ($('#plan-title')).textContent = narrative.headline;
  /** @type {HTMLElement} */ ($('#plan-summary')).textContent = narrative.summary;
  setSourceBadge(/** @type {HTMLElement | null} */ ($('#plan-source')), narrative.source);
  const caution = /** @type {HTMLElement} */ ($('#plan-caution'));
  caution.textContent = narrative.caution;
  caution.hidden = !narrative.caution;

  /** @type {HTMLElement} */ ($('#impact-before')).textContent = fmt(baseline.cigarettesPerDay);
  /** @type {HTMLElement} */ ($('#impact-after')).textContent = fmt(improved.cigarettesPerDay);
  /** @type {HTMLElement} */ ($('#impact-pct')).textContent = `${fmt(totals.exposureReductionPct)}%`;
  /** @type {HTMLElement} */ ($('#impact-cigs')).textContent = fmt(totals.cigarettesAvoidedPerWeek);
  /** @type {HTMLElement} */ ($('#impact-co2')).textContent =
    totals.co2KgPerWeek > 0 ? `${fmt(totals.co2KgPerWeek)} kg` : '—';
}

/**
 * @param {any[]} actions
 * @param {string} activeFilter
 * @param {(value: string) => void} onSelect
 */
function renderFilterButtons(actions, activeFilter, onSelect) {
  const categories = [...new Set(actions.map((action) => action.category))];
  const makeBtn = (/** @type {string} */ value, /** @type {string} */ label) =>
    el(
      'button',
      {
        type: 'button',
        class: 'chip chip--small',
        'aria-pressed': String(activeFilter === value),
        onclick: () => onSelect(value),
      },
      label,
    );
  replaceChildren(
    $('#action-filters'),
    makeBtn('all', 'All'),
    categories.map((c) => makeBtn(c, CATEGORY_LABELS[/** @type {keyof typeof CATEGORY_LABELS} */ (c)])),
  );
}

/**
 * Renders the plan and its commitment tracker.
 * @returns {{ render: (plan: any) => void }}
 */
export function createPlanView() {
  /** @type {Set<string>} */
  const committed = new Set(storage.get(COMMITMENTS_KEY, []));
  /** @type {any} */
  let currentPlan = null;
  let activeFilter = 'all';

  function updateCommittedTotal() {
    const total = (currentPlan?.actions ?? [])
      .filter((/** @type {any} */ action) => committed.has(action.id))
      .reduce(
        (/** @type {number} */ sum, /** @type {any} */ action) =>
          sum + Math.max(0, action.impact?.cigarettesAvoidedPerWeek ?? 0),
        0,
      );
    const output = /** @type {HTMLElement} */ ($('#impact-committed'));
    output.textContent = committed.size ? `${fmt(total)} / wk` : 'Tick “I’ll do this” below';
    output.classList.toggle('is-empty', committed.size === 0);
  }

  function toggleCommitment(/** @type {string} */ id, /** @type {boolean} */ checked) {
    if (checked) committed.add(id);
    else committed.delete(id);
    storage.set(COMMITMENTS_KEY, [...committed]);
    updateCommittedTotal();
  }

  function renderActions() {
    /** @type {Map<string, string>} */
    const tips = new Map((currentPlan.narrative.tips ?? []).map((/** @type {any} */ tip) => [tip.actionId, tip.why]));
    const visible = currentPlan.actions.filter(
      (/** @type {any} */ action) => activeFilter === 'all' || action.category === activeFilter,
    );
    replaceChildren(
      $('#actions'),
      visible.map((/** @type {any} */ action) =>
        buildActionCard(action, tips, committed.has(action.id), toggleCommitment),
      ),
    );
  }

  const refreshFilters = () =>
    renderFilterButtons(currentPlan.actions, activeFilter, (value) => {
      activeFilter = value;
      refreshFilters();
      renderActions();
    });

  return {
    /** @param {any} plan */
    render(plan) {
      currentPlan = plan;
      /** @type {HTMLElement} */ ($('#plan-empty')).hidden = true;
      /** @type {HTMLElement} */ ($('#plan-body')).hidden = false;
      activeFilter = 'all';
      updatePlanSummary(plan);
      renderDoseBars($('#dose-bars'), plan.baseline, plan.improved);
      renderTimeline($('#timeline'), plan.schedule);
      refreshFilters();
      renderActions();
      updateCommittedTotal();
    },
  };
}
