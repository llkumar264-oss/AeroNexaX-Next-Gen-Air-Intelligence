import { COMMUTE_MODES, DIY_FILTER_BOX_CADR, recommendedCadr } from '../exposure.js';
import { EXHAUST_CAPTURE, RECIRCULATION_CABIN_FACTOR, source, withoutSource } from './scenario.js';

export const UNHEALTHY_LEVEL = 3;
const MODERATE_LEVEL = 2;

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

const weeklyCommuteKm = (/** @type {{ distanceKm: number, daysPerWeek: number }} */ { distanceKm, daysPerWeek }) =>
  distanceKm * 2 * daysPerWeek;

/**
 * Action catalogue. `when` decides relevance; `apply` changes the scenario for
 * exposure actions; `co2` returns weekly kg CO₂ avoided for emission actions.
 *
 * Order matters: exposure changes are applied as a chain, and each action is
 * credited with its marginal effect at its step. Removing indoor sources comes
 * before sealing the home, because sealing a home that still burns incense
 * traps the smoke inside.
 */
export const ACTIONS = [
  {
    id: 'cleaner-cooking',
    category: 'cooking',
    title: 'Move off wood, dung or coal for cooking',
    how: 'Switch to LPG, PNG or induction (subsidised LPG connections exist in many regions). If you must use solid fuel, cook outdoors or under a chimney hood.',
    when: (/** @type {any} */ { profile }) => profile.home.cookingFuel === 'biomass',
    apply: (/** @type {any} */ s) => {
      const next = withoutSource(s, 'biomassCooking');
      return { ...next, sources: [...next.sources, source('lpgCooking')] };
    },
  },
  {
    id: 'no-incense',
    category: 'home',
    title: 'Pause incense, dhoop and mosquito coils on smog days',
    how: 'One mosquito coil can release as much fine particulate as dozens of cigarettes. Use a plug-in repellent, nets or an electric diya instead.',
    when: (/** @type {any} */ { profile }) => profile.home.incense,
    apply: (/** @type {any} */ s) => withoutSource(s, 'incense'),
  },
  {
    id: 'smoke-outside',
    category: 'health',
    title: 'Keep smoking out of the house',
    how: 'Indoor smoke stays trapped for hours when the windows are shut. Smoke outside, away from doors, or use this season to cut down.',
    when: (/** @type {any} */ { profile }) => profile.home.smokingIndoors,
    apply: (/** @type {any} */ s) => withoutSource(s, 'smoking'),
  },
  {
    id: 'safe-heating',
    category: 'heating',
    title: 'Replace the angithi with an electric or oil heater',
    how: 'Burning coal or wood indoors fills a closed room with particulates and carbon monoxide, which can kill in your sleep. Never sleep with a brazier burning.',
    when: (/** @type {any} */ { profile }) => profile.home.heating === 'brazier',
    apply: (/** @type {any} */ s) => withoutSource(s, 'brazier'),
  },
  {
    id: 'kitchen-exhaust',
    category: 'cooking',
    title: 'Vent cooking fumes outside',
    how: 'Run a chimney or exhaust fan while you cook and for 10 minutes after. Cover pans and use the back burners. Do heavy frying when the air outside is cleanest.',
    when: (/** @type {any} */ { profile }) => !profile.home.kitchenExhaust,
    apply: (/** @type {any} */ s) => ({
      ...s,
      sources: s.sources.map((/** @type {{ id: string, emission: number, hours: number }} */ src) =>
        src.id.endsWith('Cooking') ? { ...src, emission: src.emission * (1 - EXHAUST_CAPTURE) } : src,
      ),
    }),
  },
  {
    id: 'filter-box',
    category: 'home',
    title: 'Build a DIY filter box for the room you sleep in',
    how: 'Tape four MERV-13 filters into a cube and put a box fan on top, blowing outwards. Run it on high with the door closed. It costs a fraction of a branded purifier.',
    when: (/** @type {any} */ { profile }) => profile.home.purifierCadr === 0,
    apply: (/** @type {any} */ s) => ({ ...s, cadr: DIY_FILTER_BOX_CADR }),
  },
  {
    id: 'size-purifier',
    category: 'home',
    title: 'Give your room enough clean air',
    how: 'Your purifier is undersized for this room. Run it on the highest setting with doors closed, or add a second unit or a DIY filter box.',
    when: (/** @type {any} */ { profile, scenario }) =>
      profile.home.purifierCadr > 0 && profile.home.purifierCadr < recommendedCadr(scenario.volumeM3).m3PerHour,
    apply: (/** @type {any} */ s) => ({ ...s, cadr: recommendedCadr(s.volumeM3).m3PerHour }),
  },
  {
    id: 'seal-gaps',
    category: 'home',
    title: 'Seal window and door gaps',
    how: 'Fit foam weather-strips to windows and a draught stopper under doors. Draughty homes let in most of the smog outside.',
    when: (/** @type {any} */ { profile }) => profile.home.ventilation === 'leaky',
    apply: (/** @type {any} */ s) => ({ ...s, ventilation: 'average' }),
  },
  {
    id: 'exercise-timing',
    category: 'activity',
    title: 'Move your workout to the cleanest hours',
    how: 'Heavy breathing multiplies the dose you inhale. Exercise during the cleanest window of the day, or indoors when the air is unhealthy.',
    when: (/** @type {any} */ { profile }) => profile.lifestyle.exerciseMinutes > 0,
    apply: (/** @type {any} */ s, /** @type {{ level: number }} */ { level }) =>
      level >= UNHEALTHY_LEVEL ? { ...s, exerciseIndoors: true } : { ...s, exerciseAtCleanWindow: true },
  },
  {
    id: 'n95-outdoors',
    category: 'health',
    title: 'Wear a well-fitted N95 when outside',
    how: 'Cloth and surgical masks barely filter smog particles. An N95 or FFP2 that seals around the nose works. Check the fit by feeling for leaks as you breathe out.',
    when: (/** @type {any} */ { profile, level }) =>
      level >= MODERATE_LEVEL &&
      (profile.lifestyle.errandHours > 0 || !['car', 'metro', 'wfh'].includes(profile.commute.mode)),
    apply: (/** @type {any} */ s) => ({ ...s, maskOutdoors: true }),
  },
  {
    id: 'car-recirculate',
    category: 'commute',
    title: 'Drive on air recirculation',
    how: 'Keep windows up and recirculation on in traffic. Replace the cabin filter each winter, ideally with an activated-carbon one.',
    when: (/** @type {any} */ { profile }) => profile.commute.mode === 'car' && profile.commute.distanceKm > 0,
    apply: (/** @type {any} */ s) => ({ ...s, carCabinFactor: RECIRCULATION_CABIN_FACTOR }),
  },
  {
    id: 'switch-to-transit',
    category: 'commute',
    title: 'Take the metro or train instead',
    how: 'Fewer vehicles on the road means less exhaust and less road dust for your whole neighbourhood. Try it on the days with the worst forecast first.',
    when: (/** @type {any} */ { profile }) =>
      ['car', 'two_wheeler'].includes(profile.commute.mode) && weeklyCommuteKm(profile.commute) > 0,
    apply: (/** @type {any} */ s) => ({ ...s, commute: { ...s.commute, mode: 'metro' } }),
    co2: (/** @type {any} */ { commute }) =>
      weeklyCommuteKm(commute) *
      (COMMUTE_MODES[/** @type {keyof typeof COMMUTE_MODES} */ (commute.mode)].co2KgPerKm -
        COMMUTE_MODES.metro.co2KgPerKm),
  },
  {
    id: 'carpool',
    category: 'commute',
    title: 'Carpool with a colleague or neighbour',
    how: 'Sharing one car between two commuters halves your share of the emissions and the traffic.',
    when: (/** @type {any} */ { profile }) => profile.commute.mode === 'car' && weeklyCommuteKm(profile.commute) > 0,
    co2: (/** @type {any} */ { commute }) => (weeklyCommuteKm(commute) * COMMUTE_MODES.car.co2KgPerKm) / 2,
  },
  {
    id: 'ventilate-smart',
    category: 'home',
    title: 'Air out the house only in the clean window',
    how: 'Shut homes build up CO₂ and humidity. Open windows wide for 10–15 minutes during the cleanest forecast hours, then close them and let the filter catch up.',
    when: (/** @type {any} */ { air }) => Boolean(air.windows),
  },
  {
    id: 'wet-clean',
    category: 'home',
    title: 'Mop instead of sweeping',
    how: 'Dry sweeping and dusting throw settled particles back into the air. Use a damp mop and a damp cloth.',
    when: (/** @type {any} */ { level }) => level >= MODERATE_LEVEL,
  },
  {
    id: 'medicines-ready',
    category: 'health',
    title: 'Keep inhalers and medicines within reach',
    how: 'Smog spikes trigger asthma, COPD and heart symptoms. Follow the action plan from your doctor and get help fast for chest pain or severe breathlessness.',
    when: (/** @type {any} */ { profile }) => profile.household.respiratory || profile.household.heart,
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
    when: (/** @type {any} */ { level }) => level >= UNHEALTHY_LEVEL + 1,
  },
];

export const ACTION_IDS = Object.freeze(ACTIONS.map((action) => action.id));
