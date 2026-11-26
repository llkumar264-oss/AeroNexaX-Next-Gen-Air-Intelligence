/**
 * Deterministic clean-air planner.
 *
 * Every recommendation is scored by re-running the exposure model with that
 * one change applied, so each "impact" figure is computed, never guessed.
 * The AI layer only explains and personalises these results. It never makes
 * up the numbers.
 */

import { computeIndex, healthAdvice, pm25Level, STANDARDS } from './aqi.js';
import {
  COMMUTE_MODES,
  DIY_FILTER_BOX_CADR,
  INDOOR_SOURCES,
  CIGARETTE_EQUIVALENT_UG_M3,
  dailyDose,
  recommendedCadr,
  roomVolume,
} from './exposure.js';
import { round } from './math.js';

/** An adult breathes roughly 12 m³ a day at mixed activity. Used to turn dose into cigarettes. */
const REFERENCE_DAILY_INHALATION_M3 = 12;
const UG_PER_CIGARETTE = CIGARETTE_EQUIVALENT_UG_M3 * REFERENCE_DAILY_INHALATION_M3;
const EXHAUST_CAPTURE = 0.6;
const RECIRCULATION_CABIN_FACTOR = 0.5;
const DEFAULT_CABIN_FACTOR = 0.8;
const UNHEALTHY_LEVEL = 3;

export const CATEGORY_LABELS = Object.freeze({
  home: 'Home',
  cooking: 'Cooking',
  heating: 'Heating',
  activity: 'Activity',
  commute: 'Commute',
  health: 'Health',
  community: 'Community',
});

export const CATEGORIES = Object.freeze(Object.keys(CATEGORY_LABELS));

/**
 * Whether any household member belongs to a smog-sensitive group.
 * @param {{ household: object }} profile
 * @returns {boolean}
 */
export const isSensitiveHousehold = ({ household }) =>
  Boolean(household.children || household.elderly || household.pregnant || household.respiratory || household.heart);

// Induction removes the flame, but the food itself still gives off fumes.
const COOKING_SOURCES = Object.freeze({
  lpg: { id: 'lpgCooking', scale: 1 },
  induction: { id: 'lpgCooking', scale: 0.5 },
  biomass: { id: 'biomassCooking', scale: 1 },
});

const withoutSource = (scenario, id) => ({ ...scenario, sources: scenario.sources.filter((s) => s.id !== id) });
const source = (id, scale = 1) => ({
  id,
  emission: INDOOR_SOURCES[id].emission * scale,
  hours: INDOOR_SOURCES[id].hours,
});

/**
 * Translate the household profile into model inputs.
 * @param {object} profile validated household profile
 * @returns {object}
 */
export function baselineScenario(profile) {
  const { home, commute, lifestyle } = profile;
  const exhaustScale = home.kitchenExhaust ? 1 - EXHAUST_CAPTURE : 1;
  const sources = [];
  const cooking = COOKING_SOURCES[home.cookingFuel];

  if (cooking) sources.push(source(cooking.id, cooking.scale * exhaustScale));
  if (home.incense) sources.push(source('incense'));
  if (home.smokingIndoors) sources.push(source('smoking'));
  if (home.heating === 'brazier') sources.push(source('brazier'));

  return {
    volumeM3: roomVolume(home.roomAreaM2),
    ventilation: home.ventilation,
    cadr: home.purifierCadr,
    sources,
    commute: { ...commute },
    carCabinFactor: DEFAULT_CABIN_FACTOR,
    exerciseMinutes: lifestyle.exerciseMinutes,
    exerciseIndoors: false,
    exerciseAtCleanWindow: false,
    maskOutdoors: false,
    errandHours: lifestyle.errandHours,
  };
}

function airFor(scenario, air) {
  const exerciseOutdoor = scenario.exerciseAtCleanWindow && air.windows ? air.windows.best.meanPm25 : air.mean24h;
  return { outdoorMean: air.mean24h, exerciseOutdoor };
}

const doseOf = (scenario, air) => dailyDose(scenario, airFor(scenario, air));

const weeklyCommuteKm = ({ distanceKm, daysPerWeek }) => distanceKm * 2 * daysPerWeek;

/**
 * Action catalogue. `when` decides relevance; `apply` changes the scenario for
 * exposure actions; `co2` returns weekly kg CO₂ avoided for emission actions.
 *
 * Order matters: exposure changes are applied as a chain, and each action is
 * credited with its marginal effect at its step. Removing indoor sources comes
 * before sealing the home, because sealing a home that still burns incense
 * traps the smoke inside.
 */
const ACTIONS = [
  {
    id: 'cleaner-cooking',
    category: 'cooking',
    title: 'Move off wood, dung or coal for cooking',
    how: 'Switch to LPG, PNG or induction (subsidised LPG connections exist in many regions). If you must use solid fuel, cook outdoors or under a chimney hood.',
    when: ({ profile }) => profile.home.cookingFuel === 'biomass',
    apply: (s) => {
      const next = withoutSource(s, 'biomassCooking');
      return { ...next, sources: [...next.sources, source('lpgCooking')] };
    },
  },
  {
    id: 'no-incense',
    category: 'home',
    title: 'Pause incense, dhoop and mosquito coils on smog days',
    how: 'One mosquito coil can release as much fine particulate as dozens of cigarettes. Use a plug-in repellent, nets or an electric diya instead.',
    when: ({ profile }) => profile.home.incense,
    apply: (s) => withoutSource(s, 'incense'),
  },
  {
    id: 'smoke-outside',
    category: 'health',
    title: 'Keep smoking out of the house',
    how: 'Indoor smoke stays trapped for hours when the windows are shut. Smoke outside, away from doors, or use this season to cut down.',
    when: ({ profile }) => profile.home.smokingIndoors,
    apply: (s) => withoutSource(s, 'smoking'),
  },
  {
    id: 'safe-heating',
    category: 'heating',
    title: 'Replace the angithi with an electric or oil heater',
    how: 'Burning coal or wood indoors fills a closed room with particulates and carbon monoxide, which can kill in your sleep. Never sleep with a brazier burning.',
    when: ({ profile }) => profile.home.heating === 'brazier',
    apply: (s) => withoutSource(s, 'brazier'),
  },
  {
    id: 'kitchen-exhaust',
    category: 'cooking',
    title: 'Vent cooking fumes outside',
    how: 'Run a chimney or exhaust fan while you cook and for 10 minutes after. Cover pans and use the back burners. Do heavy frying when the air outside is cleanest.',
    when: ({ profile }) => !profile.home.kitchenExhaust,
    apply: (s) => ({
      ...s,
      sources: s.sources.map((src) =>
        src.id.endsWith('Cooking') ? { ...src, emission: src.emission * (1 - EXHAUST_CAPTURE) } : src,
      ),
    }),
  },
  {
    id: 'filter-box',
    category: 'home',
    title: 'Build a DIY filter box for the room you sleep in',
    how: 'Tape four MERV-13 filters into a cube and put a box fan on top, blowing outwards. Run it on high with the door closed. It costs a fraction of a branded purifier.',
    when: ({ profile }) => profile.home.purifierCadr === 0,
    apply: (s) => ({ ...s, cadr: DIY_FILTER_BOX_CADR }),
  },
  {
    id: 'size-purifier',
    category: 'home',
    title: 'Give your room enough clean air',
    how: 'Your purifier is undersized for this room. Run it on the highest setting with doors closed, or add a second unit or a DIY filter box.',
    when: ({ profile, scenario }) =>
      profile.home.purifierCadr > 0 && profile.home.purifierCadr < recommendedCadr(scenario.volumeM3).m3PerHour,
    apply: (s) => ({ ...s, cadr: recommendedCadr(s.volumeM3).m3PerHour }),
  },
  {
    id: 'seal-gaps',
    category: 'home',
    title: 'Seal window and door gaps',
    how: 'Fit foam weather-strips to windows and a draught stopper under doors. Draughty homes let in most of the smog outside.',
    when: ({ profile }) => profile.home.ventilation === 'leaky',
    apply: (s) => ({ ...s, ventilation: 'average' }),
  },
  {
    id: 'exercise-timing',
    category: 'activity',
    title: 'Move your workout to the cleanest hours',
    how: 'Heavy breathing multiplies the dose you inhale. Exercise during the cleanest window of the day, or indoors when the air is unhealthy.',
    when: ({ profile }) => profile.lifestyle.exerciseMinutes > 0,
    apply: (s, { level }) =>
      level >= UNHEALTHY_LEVEL ? { ...s, exerciseIndoors: true } : { ...s, exerciseAtCleanWindow: true },
  },
  {
    id: 'n95-outdoors',
    category: 'health',
    title: 'Wear a well-fitted N95 when outside',
    how: 'Cloth and surgical masks barely filter smog particles. An N95 or FFP2 that seals around the nose works. Check the fit by feeling for leaks as you breathe out.',
    when: ({ profile, level }) =>
      level >= 2 && (profile.lifestyle.errandHours > 0 || !['car', 'metro', 'wfh'].includes(profile.commute.mode)),
    apply: (s) => ({ ...s, maskOutdoors: true }),
  },
  {
    id: 'car-recirculate',
    category: 'commute',
    title: 'Drive on air recirculation',
    how: 'Keep windows up and recirculation on in traffic. Replace the cabin filter each winter, ideally with an activated-carbon one.',
    when: ({ profile }) => profile.commute.mode === 'car' && profile.commute.distanceKm > 0,
    apply: (s) => ({ ...s, carCabinFactor: RECIRCULATION_CABIN_FACTOR }),
  },
  {
    id: 'switch-to-transit',
    category: 'commute',
    title: 'Take the metro or train instead',
    how: 'Fewer vehicles on the road means less exhaust and less road dust for your whole neighbourhood. Try it on the days with the worst forecast first.',
    when: ({ profile }) =>
      ['car', 'two_wheeler'].includes(profile.commute.mode) && weeklyCommuteKm(profile.commute) > 0,
    apply: (s) => ({ ...s, commute: { ...s.commute, mode: 'metro' } }),
    co2: ({ commute }) =>
      weeklyCommuteKm(commute) * (COMMUTE_MODES[commute.mode].co2KgPerKm - COMMUTE_MODES.metro.co2KgPerKm),
  },
  {
    id: 'carpool',
    category: 'commute',
    title: 'Carpool with a colleague or neighbour',
    how: 'Sharing one car between two commuters halves your share of the emissions and the traffic.',
    when: ({ profile }) => profile.commute.mode === 'car' && weeklyCommuteKm(profile.commute) > 0,
    co2: ({ commute }) => (weeklyCommuteKm(commute) * COMMUTE_MODES.car.co2KgPerKm) / 2,
  },
  {
    id: 'ventilate-smart',
    category: 'home',
    title: 'Air out the house only in the clean window',
    how: 'Shut homes build up CO₂ and humidity. Open windows wide for 10–15 minutes during the cleanest forecast hours, then close them and let the filter catch up.',
    when: ({ air }) => Boolean(air.windows),
  },
  {
    id: 'wet-clean',
    category: 'home',
    title: 'Mop instead of sweeping',
    how: 'Dry sweeping and dusting throw settled particles back into the air. Use a damp mop and a damp cloth.',
    when: ({ level }) => level >= 2,
  },
  {
    id: 'medicines-ready',
    category: 'health',
    title: 'Keep inhalers and medicines within reach',
    how: 'Smog spikes trigger asthma, COPD and heart symptoms. Follow the action plan from your doctor and get help fast for chest pain or severe breathlessness.',
    when: ({ profile }) => profile.household.respiratory || profile.household.heart,
  },
  {
    id: 'report-burning',
    category: 'community',
    title: 'Report garbage and leaf burning',
    how: 'Open burning nearby can be worse than the city average. Report it to your local pollution control board (in India, through the CPCB Sameer app).',
    when: () => true,
  },
  {
    id: 'check-on-neighbours',
    category: 'community',
    title: 'Check on older neighbours',
    how: 'People living alone may not know how bad the air is. Share the clean-air window and offer your filtered room during the worst hours.',
    when: ({ level }) => level >= UNHEALTHY_LEVEL + 1,
  },
];

export const ACTION_IDS = Object.freeze(ACTIONS.map((action) => action.id));

/** Summarise the air context the planner needs. */
export function summarizeAir({ pollutants, windows }) {
  const naqi = computeIndex(pollutants, STANDARDS.NAQI);
  const us = computeIndex(pollutants, STANDARDS.US);
  const mean24h = windows?.mean ?? pollutants.pm25 ?? 0;
  return {
    pm25Now: pollutants.pm25,
    mean24h,
    naqi,
    us,
    // Decisions use the stricter, health-based US scale. Both indices are still shown.
    level: Math.max(us?.level ?? 0, pm25Level(mean24h, STANDARDS.US) ?? 0),
    windows,
  };
}

const NO_DOSE_IMPACT = Object.freeze({
  exposureReductionPct: null,
  doseSavedUgPerDay: null,
  cigarettesAvoidedPerWeek: null,
});

function doseImpact(savedUg, baselineUg) {
  return {
    exposureReductionPct: baselineUg > 0 ? round((savedUg / baselineUg) * 100) : 0,
    doseSavedUgPerDay: round(savedUg),
    cigarettesAvoidedPerWeek: round((savedUg * 7) / UG_PER_CIGARETTE, 1),
    co2KgPerWeek: null,
  };
}

function buildSchedule({ air, profile, improved }) {
  const { windows, level } = air;
  const items = [];
  if (windows) {
    const bestLevel = pm25Level(windows.best.meanPm25, STANDARDS.US) ?? 0;
    items.push(
      bestLevel < UNHEALTHY_LEVEL
        ? {
            time: windows.best.start,
            kind: 'ventilate',
            title: 'Air out the house',
            detail: `Cleanest hours (${windows.best.start}–${windows.best.end}, ~${windows.best.meanPm25} µg/m³). Open windows wide for 10–15 minutes.`,
          }
        : {
            time: windows.best.start,
            kind: 'ventilate',
            title: 'Keep windows shut today',
            detail: 'Even the cleanest hour is unhealthy. Rely on filtration and keep air exchange to a minimum.',
          },
      {
        time: windows.worst.start,
        kind: 'protect',
        title: 'Smog peak: seal up',
        detail: `Worst stretch (${windows.worst.start}–${windows.worst.end}, ~${windows.worst.meanPm25} µg/m³). Windows shut, filter on high, no frying or incense.`,
      },
    );
    if (profile.lifestyle.exerciseMinutes > 0) {
      items.push(
        level >= UNHEALTHY_LEVEL
          ? {
              time: windows.best.start,
              kind: 'activity',
              title: 'Indoor workout',
              detail: 'Yoga, a home circuit or stairs indoors. Hard breathing outside today would multiply your dose.',
            }
          : {
              time: windows.best.start,
              kind: 'activity',
              title: 'Outdoor exercise',
              detail: `Go during the clean window, away from main roads. About ${profile.lifestyle.exerciseMinutes} minutes.`,
            },
      );
    }
  }
  if (improved.maskOutdoors && profile.commute.mode !== 'wfh') {
    items.push({
      time: '08:30',
      kind: 'commute',
      title: 'Commute with an N95',
      detail: 'Put it on before you step out, and check that it seals.',
    });
  }
  if (improved.cadr > 0) {
    items.push({
      time: '22:00',
      kind: 'sleep',
      title: 'Filtered bedroom',
      detail: 'Close the bedroom door and run the filter on high overnight. Sleep is where you spend the most hours.',
    });
  }
  return items.sort((a, b) => a.time.localeCompare(b.time));
}

/**
 * @param {object} profile validated household profile
 * @param {{ pollutants: Record<string, number>, windows: object|null }} conditions
 */
export function buildPlan(profile, conditions) {
  const air = summarizeAir(conditions);
  const context = { profile, air, level: air.level, scenario: baselineScenario(profile) };
  const baseline = doseOf(context.scenario, air);

  const relevant = ACTIONS.filter((action) => action.when(context));

  // Apply exposure changes as a chain. Each one is credited with its marginal
  // effect and kept only if it lowers the dose. Trade-offs stay visible: moving
  // a car commuter (already on recirculation) to the metro cuts CO₂ but can
  // slightly raise their own exposure, and the plan shows both numbers.
  let improved = context.scenario;
  let improvedDose = baseline.totalUg;

  const actions = relevant.map((action) => {
    let impact = null;
    if (action.apply) {
      const candidate = action.apply(improved, context);
      const candidateDose = doseOf(candidate, air).totalUg;
      impact = doseImpact(improvedDose - candidateDose, baseline.totalUg);
      if (candidateDose < improvedDose) {
        improved = candidate;
        improvedDose = candidateDose;
      }
    }
    if (action.co2) {
      impact = { ...(impact ?? NO_DOSE_IMPACT), co2KgPerWeek: round(action.co2(profile), 1) };
    }
    return { id: action.id, category: action.category, title: action.title, how: action.how, impact };
  });

  const sensitive = isSensitiveHousehold(profile);
  const priority = ({ impact }) =>
    impact
      ? Math.max(0, impact.exposureReductionPct ?? 0) * (sensitive ? 1.5 : 1) + (impact.co2KgPerWeek ?? 0) * 0.5
      : -1;
  actions.sort((a, b) => priority(b) - priority(a));

  const improvedDoseDetail = doseOf(improved, air);

  // Carpooling is an alternative to switching mode, so it is not added on top.
  const co2KgPerWeek = actions
    .filter((action) => action.id !== 'carpool')
    .reduce((sum, action) => sum + (action.impact?.co2KgPerWeek ?? 0), 0);
  const totals = {
    ...doseImpact(baseline.totalUg - improvedDose, baseline.totalUg),
    co2KgPerWeek: round(co2KgPerWeek, 1),
  };

  return {
    air,
    sensitive,
    advisory: healthAdvice(air.level, { sensitive }),
    baseline: { ...baseline, cigarettesPerDay: round(baseline.totalUg / UG_PER_CIGARETTE, 1) },
    improved: { ...improvedDoseDetail, cigarettesPerDay: round(improvedDoseDetail.totalUg / UG_PER_CIGARETTE, 1) },
    totals,
    actions,
    schedule: buildSchedule({ air, profile, improved }),
    purifier: recommendedCadr(context.scenario.volumeM3),
  };
}
