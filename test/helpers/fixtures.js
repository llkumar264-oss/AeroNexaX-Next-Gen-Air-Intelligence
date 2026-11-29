/**
 * Test fixtures shaped like real upstream responses.
 * The PM2.5 series follows a typical North-Indian winter day: a night peak
 * and a mid-afternoon dip.
 */

/** 2026-11-26 00:00 in Asia/Kolkata (UTC+5:30). */
export const FIXTURE_START_EPOCH = Date.parse('2026-11-25T18:30:00Z');
export const IST_OFFSET_SECONDS = 19_800;

export const smogCurve = (/** @type {number} */ hour) =>
  Math.round(200 + 120 * Math.cos(((hour - 2) / 24) * 2 * Math.PI));

export function openMeteoPayload({ hours = 96, curve = smogCurve } = {}) {
  const time = [];
  const pm25 = [];
  const pm10 = [];
  for (let h = 0; h < hours; h += 1) {
    const day = 26 + Math.floor(h / 24);
    time.push(`2026-11-${day}T${String(h % 24).padStart(2, '0')}:00`);
    pm25.push(curve(h % 24));
    pm10.push(curve(h % 24) * 1.6);
  }
  return {
    latitude: 28.625,
    longitude: 77.25,
    utc_offset_seconds: IST_OFFSET_SECONDS,
    timezone: 'Asia/Kolkata',
    current: {
      time: '2026-11-26T09:00',
      pm2_5: 240,
      pm10: 380,
      nitrogen_dioxide: 70,
      ozone: 30,
      sulphur_dioxide: 15,
      carbon_monoxide: 1800,
    },
    hourly: { time, pm2_5: pm25, pm10 },
  };
}

export const geocodePayload = {
  results: [{ id: 1273294, name: 'Delhi', latitude: 28.65195, longitude: 77.23149, admin1: 'Delhi', country: 'India' }],
};

/**
 * Typical Delhi household; tests override fields as needed.
 * @param {Record<string, any>} [overrides]
 * @returns {import('../../src/types.js').Profile}
 */
export function sampleProfile(overrides = {}) {
  const base = {
    household: { size: 4, children: true, elderly: true, pregnant: false, respiratory: false, heart: false },
    commute: { mode: 'two_wheeler', distanceKm: 12, daysPerWeek: 5 },
    home: {
      roomAreaM2: 16,
      ventilation: 'leaky',
      purifierCadr: 0,
      cookingFuel: 'lpg',
      kitchenExhaust: false,
      heating: 'none',
      incense: true,
      smokingIndoors: false,
    },
    lifestyle: { exerciseMinutes: 30, errandHours: 1 },
  };
  return /** @type {import('../../src/types.js').Profile} */ ({
    household: { ...base.household, ...overrides.household },
    commute: { ...base.commute, ...overrides.commute },
    home: { ...base.home, ...overrides.home },
    lifestyle: { ...base.lifestyle, ...overrides.lifestyle },
  });
}
