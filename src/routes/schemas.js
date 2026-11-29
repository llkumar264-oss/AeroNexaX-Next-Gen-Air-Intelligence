import { z } from 'zod';
import { COMMUTE_MODES, VENTILATION } from '../domain/exposure.js';
import { LANGUAGES } from '../services/assistant.js';
import { CATEGORY_IDS, STATUSES } from '../domain/complaints.js';

const BOUNDS = Object.freeze({
  minLat: -90,
  maxLat: 90,
  minLon: -180,
  maxLon: 180,
  maxPlaceName: 120,
  maxGeocodeQuery: 80,
  maxHouseholdSize: 20,
  maxCommuteKm: 150,
  daysPerWeek: 7,
  minRoomAreaM2: 5,
  maxRoomAreaM2: 200,
  maxPurifierCadr: 3000,
  maxExerciseMin: 300,
  maxErrandHours: 12,
  minQuestion: 3,
  maxQuestion: 500,
  minRadiusKm: 0.5,
  maxRadiusKm: 8,
  defaultRadiusKm: 5,
  minDescription: 10,
  maxDescription: 600,
  maxSeverity: 5,
  maxNote: 300,
});

const stripControlChars = (/** @type {string} */ value) => value.replace(/\p{Cc}/gu, ' ').trim();

const latitude = z.coerce.number().min(BOUNDS.minLat).max(BOUNDS.maxLat);
const longitude = z.coerce.number().min(BOUNDS.minLon).max(BOUNDS.maxLon);
const placeName = z
  .string()
  .trim()
  .max(BOUNDS.maxPlaceName)
  .regex(/^[^<>{}]*$/, 'Place name contains unsupported characters')
  .transform(stripControlChars);

export const coordinatesQuery = z.object({ lat: latitude, lon: longitude }).strict();

export const geocodeQuery = z
  .object({
    q: z.string().trim().min(2, 'Type at least 2 characters').max(BOUNDS.maxGeocodeQuery).transform(stripControlChars),
  })
  .strict();

const location = z.object({ lat: latitude, lon: longitude, name: placeName.default('Your location') }).strict();

export const profileSchema = z
  .object({
    household: z
      .object({
        size: z.number().int().min(1).max(BOUNDS.maxHouseholdSize),
        children: z.boolean(),
        elderly: z.boolean(),
        pregnant: z.boolean(),
        respiratory: z.boolean(),
        heart: z.boolean(),
      })
      .strict(),
    commute: z
      .object({
        mode: z.enum(Object.keys(COMMUTE_MODES)),
        distanceKm: z.number().min(0).max(BOUNDS.maxCommuteKm),
        daysPerWeek: z.number().int().min(0).max(BOUNDS.daysPerWeek),
      })
      .strict(),
    home: z
      .object({
        roomAreaM2: z.number().min(BOUNDS.minRoomAreaM2).max(BOUNDS.maxRoomAreaM2),
        ventilation: z.enum(Object.keys(VENTILATION).filter((key) => key !== 'open')),
        purifierCadr: z.number().min(0).max(BOUNDS.maxPurifierCadr),
        cookingFuel: z.enum(['lpg', 'induction', 'biomass']),
        kitchenExhaust: z.boolean(),
        heating: z.enum(['none', 'electric', 'brazier']),
        incense: z.boolean(),
        smokingIndoors: z.boolean(),
      })
      .strict(),
    lifestyle: z
      .object({
        exerciseMinutes: z.number().int().min(0).max(BOUNDS.maxExerciseMin),
        errandHours: z.number().min(0).max(BOUNDS.maxErrandHours),
      })
      .strict(),
  })
  .strict();

const language = z.enum(Object.keys(LANGUAGES)).default('en');

export const planBody = z.object({ location, profile: profileSchema, language }).strict();

export const askBody = z
  .object({
    location,
    profile: profileSchema,
    language,
    question: z
      .string()
      .trim()
      .min(BOUNDS.minQuestion, 'Ask a slightly longer question')
      .max(BOUNDS.maxQuestion)
      .transform(stripControlChars),
  })
  .strict();

export const complaintsQuery = z
  .object({
    lat: latitude,
    lon: longitude,
    radiusKm: z.coerce.number().min(BOUNDS.minRadiusKm).max(BOUNDS.maxRadiusKm).default(BOUNDS.defaultRadiusKm),
    status: z.enum(STATUSES).optional(),
    category: z.enum(CATEGORY_IDS).optional(),
  })
  .strict();

export const complaintBody = z
  .object({
    location,
    language,
    category: z.enum(CATEGORY_IDS),
    description: z
      .string()
      .trim()
      .min(BOUNDS.minDescription, 'Describe what you see in at least 10 characters')
      .max(BOUNDS.maxDescription)
      .regex(/^[^<>{}]*$/, 'Description contains unsupported characters')
      .transform(stripControlChars),
    severity: z.number().int().min(1).max(BOUNDS.maxSeverity).optional(),
  })
  .strict();

export const complaintId = z.object({ id: z.uuid() }).strict();

export const statusBody = z
  .object({
    status: z.enum(STATUSES),
    note: z
      .string()
      .trim()
      .max(BOUNDS.maxNote)
      .regex(/^[^<>{}]*$/)
      .transform(stripControlChars)
      .default(''),
  })
  .strict();
