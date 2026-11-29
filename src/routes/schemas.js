import { z } from 'zod';
import { COMMUTE_MODES, VENTILATION } from '../domain/exposure.js';
import { LANGUAGES } from '../services/assistant.js';
import { CATEGORY_IDS, STATUSES } from '../domain/complaints.js';

const stripControlChars = (/** @type {string} */ value) => value.replace(/\p{Cc}/gu, ' ').trim();

const latitude = z.coerce.number().min(-90).max(90);
const longitude = z.coerce.number().min(-180).max(180);
const placeName = z
  .string()
  .trim()
  .max(120)
  .regex(/^[^<>{}]*$/, 'Place name contains unsupported characters')
  .transform(stripControlChars);

export const coordinatesQuery = z.object({ lat: latitude, lon: longitude }).strict();

export const geocodeQuery = z
  .object({
    q: z.string().trim().min(2, 'Type at least 2 characters').max(80).transform(stripControlChars),
  })
  .strict();

const location = z.object({ lat: latitude, lon: longitude, name: placeName.default('Your location') }).strict();

export const profileSchema = z
  .object({
    household: z
      .object({
        size: z.number().int().min(1).max(20),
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
        distanceKm: z.number().min(0).max(150),
        daysPerWeek: z.number().int().min(0).max(7),
      })
      .strict(),
    home: z
      .object({
        roomAreaM2: z.number().min(5).max(200),
        ventilation: z.enum(Object.keys(VENTILATION).filter((key) => key !== 'open')),
        purifierCadr: z.number().min(0).max(3000),
        cookingFuel: z.enum(['lpg', 'induction', 'biomass']),
        kitchenExhaust: z.boolean(),
        heating: z.enum(['none', 'electric', 'brazier']),
        incense: z.boolean(),
        smokingIndoors: z.boolean(),
      })
      .strict(),
    lifestyle: z
      .object({
        exerciseMinutes: z.number().int().min(0).max(300),
        errandHours: z.number().min(0).max(12),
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
    question: z.string().trim().min(3, 'Ask a slightly longer question').max(500).transform(stripControlChars),
  })
  .strict();

export const complaintsQuery = z
  .object({
    lat: latitude,
    lon: longitude,
    radiusKm: z.coerce.number().min(0.5).max(8).default(5),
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
      .min(10, 'Describe what you see in at least 10 characters')
      .max(600)
      .regex(/^[^<>{}]*$/, 'Description contains unsupported characters')
      .transform(stripControlChars),
    severity: z.number().int().min(1).max(5).optional(),
  })
  .strict();

export const complaintId = z.object({ id: z.uuid() }).strict();

export const statusBody = z
  .object({
    status: z.enum(STATUSES),
    note: z
      .string()
      .trim()
      .max(300)
      .regex(/^[^<>{}]*$/)
      .transform(stripControlChars)
      .default(''),
  })
  .strict();
