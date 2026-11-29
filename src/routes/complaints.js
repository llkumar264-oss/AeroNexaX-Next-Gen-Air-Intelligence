import { Router } from 'express';
import { HTTP_STATUS } from '../lib/constants.js';
import { HttpError } from '../lib/errors.js';
import { summarizeAir } from '../domain/planner.js';
import { complaintBody, complaintId, complaintsQuery, statusBody } from './schemas.js';
import { parse, requireAdmin } from './validate.js';

/**
 * Community pollution-report endpoints.
 * @param {{
 *   complaints: {
 *     list: (query: any) => Promise<any>,
 *     submit: (input: any) => Promise<any>,
 *     confirm: (id: string, ip: string) => Promise<any>,
 *     setStatus: (id: string, status: string, note: string) => Promise<any>,
 *   },
 *   airQuality: { getConditions: (lat: number, lon: number) => Promise<any> },
 *   reportLimiter: import('express').RequestHandler,
 *   adminToken: string,
 * }} deps
 * @returns {import('express').Router}
 */
export function createComplaintsRouter({ complaints, airQuality, reportLimiter, adminToken }) {
  const router = Router();

  router.get('/', async (req, res) => {
    const query = parse(complaintsQuery, req.query);
    res.set('Cache-Control', 'no-store');
    res.json(await complaints.list(query));
  });

  router.post('/', reportLimiter, async (req, res) => {
    const { location, category, description, severity, language } = parse(complaintBody, req.body);
    const conditions = await airQuality.getConditions(location.lat, location.lon);
    const air = summarizeAir(conditions);
    const result = await complaints.submit({
      location,
      category,
      description,
      userSeverity: severity,
      language,
      ip: req.ip,
      air: { level: air.level, airLabel: air.naqi?.label, pm25: air.pm25Now },
    });
    res.status(result.outcome === 'created' ? HTTP_STATUS.created : HTTP_STATUS.ok).json(result);
  });

  router.post('/:id/confirm', reportLimiter, async (req, res) => {
    const { id } = parse(complaintId, req.params);
    const result = await complaints.confirm(id, req.ip);
    if (!result) throw new HttpError(HTTP_STATUS.notFound, 'Report not found.');
    res.json(result);
  });

  router.patch('/:id', requireAdmin(adminToken), async (req, res) => {
    const { id } = parse(complaintId, req.params);
    const { status, note } = parse(statusBody, req.body);
    const item = await complaints.setStatus(id, status, note);
    if (!item) throw new HttpError(HTTP_STATUS.notFound, 'Report not found.');
    res.json({ item });
  });

  return router;
}
