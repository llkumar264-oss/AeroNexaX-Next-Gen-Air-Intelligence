import { computeIndex } from '/shared/aqi.js';
import { INDOOR_SOURCES, indoorConcentration, recommendedCadr, roomVolume } from '/shared/exposure.js';
import { $, $$, bindRangeOutputs, el, fmt, perFrame, replaceChildren } from '../dom.js';

/** Pick the single most useful hint for the current room setup. */
function hintFor({ outdoor, indoor, ventilation, cadr, sources, volumeM3 }) {
  const needed = recommendedCadr(volumeM3);
  if (sources.includes('brazier')) {
    return 'A coal or wood heater in a closed room also builds up carbon monoxide. Never sleep with one burning.';
  }
  if (sources.length && indoor > outdoor) {
    return 'Your indoor sources are now worse than the street outside. Stop them before anything else.';
  }
  if (ventilation === 'open' && outdoor > 35) {
    return 'Open windows let almost all the outdoor smog in. Save them for the cleanest hours.';
  }
  if (cadr < needed.m3PerHour) {
    return `For this room, aim for at least ${needed.m3PerHour} m³/h CADR (${needed.cfm} CFM). A DIY filter box gives about 600.`;
  }
  return 'This room has enough filtration. Keep the door closed so the filter isn’t cleaning the whole house.';
}

/**
 * Live indoor-air simulator, running the same mass-balance model as the
 * server's planner.
 */
export function initIndoorLab(form, { getStandard }) {
  const field = (name) => form.elements.namedItem(name);
  bindRangeOutputs(form);

  function readState() {
    const sources = $$('input[name="source"]:checked', form).map((input) => input.value);
    const volumeM3 = roomVolume(field('area').valueAsNumber);
    return {
      outdoor: field('outdoor').valueAsNumber,
      volumeM3,
      ventilation: form.elements.ventilation.value,
      cadr: field('cadr').valueAsNumber,
      sources,
      emission: sources.reduce((sum, id) => sum + INDOOR_SOURCES[id].emission, 0),
    };
  }

  const update = perFrame(() => {
    const state = readState();
    const indoor = indoorConcentration(state);
    const outdoorIndex = computeIndex({ pm25: state.outdoor }, getStandard());
    const indoorIndex = computeIndex({ pm25: indoor }, getStandard());
    const max = Math.max(state.outdoor, indoor, 1);

    $('#lab-indoor').textContent = fmt(Math.round(indoor));
    const label = $('#lab-label');
    label.textContent = `${indoorIndex.label} · ${state.outdoor > 0 ? `${fmt(Math.round((indoor / state.outdoor) * 100))}% of outdoor` : 'no outdoor smog'}`;
    label.className = `lab__label lvl-text-${indoorIndex.level}`;

    const bar = (name, value, index) => {
      const fill = el('span', { class: `lab__fill lvl-${index.level}` });
      fill.style.setProperty('--fill', String(value / max));
      return el(
        'div',
        { class: 'lab__bar' },
        el('span', {}, name),
        el('span', { class: 'lab__track' }, fill),
        el('span', {}, fmt(Math.round(value))),
      );
    };
    replaceChildren($('#lab-bars'), bar('Outside', state.outdoor, outdoorIndex), bar('Inside', indoor, indoorIndex));
    $('#lab-note').textContent = hintFor({ ...state, indoor });
  });

  form.addEventListener('input', update);
  form.addEventListener('submit', (event) => event.preventDefault());
  update();

  return {
    refresh: update,
    /** Seed the lab from live data and the household profile. */
    seed({ outdoor, areaM2, cadr }) {
      if (Number.isFinite(outdoor)) field('outdoor').value = String(Math.min(600, Math.round(outdoor / 5) * 5));
      if (Number.isFinite(areaM2)) field('area').value = String(areaM2);
      if (Number.isFinite(cadr)) field('cadr').value = String(Math.min(1000, cadr));
      for (const output of $$('output', form)) output.previousElementSibling?.dispatchEvent(new Event('input'));
      update();
    },
  };
}
