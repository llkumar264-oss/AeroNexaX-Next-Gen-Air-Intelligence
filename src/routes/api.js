import { Router } from 'express';
import { buildPlan, summarizeAir } from '../domain/planner.js';
import { cigarettesEquivalent } from '../domain/exposure.js';
import { askBody, coordinatesQuery, geocodeQuery, planBody } from './schemas.js';
import { parse } from './validate.js';

/**
 * Core air-quality, geocoding, plan, and Q&A routes.
 * @param {{
 *   airQuality: { getConditions: (lat: number, lon: number) => Promise<any> },
 *   geocoding: { search: (q: string) => Promise<any[]> },
 *   assistant: { explainPlan: (input: any) => Promise<any>, answer: (input: any) => Promise<any> },
 *   aiLimiter: import('express').RequestHandler,
 *   meta: { aiEnabled: boolean, moderation: boolean },
 * }} deps
 * @returns {import('express').Router}
 */
export function createApiRouter({ airQuality, geocoding, assistant, aiLimiter, meta }) {
  const router = Router();

  router.get('/meta', (_req, res) => {
    res.json(meta);
  });

  router.get('/geocode', async (req, res) => {
    const { q } = parse(geocodeQuery, req.query);
    res.set('Cache-Control', 'public, max-age=86400');
    res.json({ results: await geocoding.search(q) });
  });

  router.get('/air', async (req, res) => {
    const { lat, lon } = parse(coordinatesQuery, req.query);
    const conditions = await airQuality.getConditions(lat, lon);
    const air = summarizeAir(conditions);
    res.set('Cache-Control', 'public, max-age=300');
    res.json({
      ...conditions,
      indices: { naqi: air.naqi, us: air.us },
      level: air.level,
      cigarettesToday: cigarettesEquivalent(air.mean24h),
    });
  });

  router.post('/plan', aiLimiter, async (req, res) => {
    const { location, profile, language } = parse(planBody, req.body);
    // Pollution data is always fetched server-side, never trusted from the client.
    const conditions = await airQuality.getConditions(location.lat, location.lon);
    const plan = buildPlan(/** @type {import('../types.js').Profile} */ (profile), conditions);
    const narrative = await assistant.explainPlan({ plan, profile, placeName: location.name, language });
    res.set('Cache-Control', 'no-store');
    res.json({ ...plan, narrative });
  });

  router.post('/ask', aiLimiter, async (req, res) => {
    const { location, profile, language, question } = parse(askBody, req.body);
    const conditions = await airQuality.getConditions(location.lat, location.lon);
    const plan = buildPlan(/** @type {import('../types.js').Profile} */ (profile), conditions);
    const reply = await assistant.answer({ question, plan, profile, placeName: location.name, language });
    res.set('Cache-Control', 'no-store');
    res.json(reply);
  });

  return router;
}
