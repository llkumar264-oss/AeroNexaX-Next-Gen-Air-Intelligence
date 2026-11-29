/**
 * Shared physical and regulatory constants for air quality and exposure calculations.
 * Sources are cited on each constant.
 */

/** WHO 2021 Global Air Quality Guidelines (24-hour mean, µg/m³; O3 is 8-hour peak). */
export const WHO_GUIDELINES_UG_M3 = Object.freeze({
  pm25: 15,
  pm10: 45,
  no2: 25,
  o3: 100,
  so2: 40,
  co: 4000,
});

/** Berkeley Earth equivalence: 22 µg/m³ PM2.5 over 24 hours ≈ 1 cigarette/day. */
export const CIGARETTE_EQUIVALENT_UG_M3 = 22;

/** US EPA Exposure Factors Handbook: average adult mixed-activity daily inhalation (m³/day). */
export const REFERENCE_DAILY_INHALATION_M3 = 12;

/** CPCB NAQI and US EPA AQI upper index cap. */
export const MAX_AQI_VALUE = 500;

/** Hours in a solar day (used for 24-hour dose accounting and window scans). */
export const HOURS_PER_DAY = 24;

/** Days in a standard week (used for weekly commute and cigarette-equivalent totals). */
export const DAYS_PER_WEEK = 7;

/** Default clean-air / smog-peak forecast window width in hours. */
export const DEFAULT_WINDOW_HOURS = 3;
