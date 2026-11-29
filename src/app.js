import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import { rateLimit } from 'express-rate-limit';
import { createApiRouter } from './routes/api.js';
import { createComplaintsRouter } from './routes/complaints.js';
import { HTTP_STATUS, JSON_BODY_LIMIT, REPORT_RATE_LIMIT_WINDOW_MS } from './lib/constants.js';
import { ERROR_CODES, HttpError } from './lib/errors.js';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(rootDir, '..', 'public');
const domainDir = path.join(rootDir, 'domain');

const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'script-src-attr': ["'none'"],
      'style-src': ["'self'"],
      'img-src': ["'self'", 'data:'],
      'connect-src': ["'self'"],
      'manifest-src': ["'self'"],
      'worker-src': ["'self'"],
      'object-src': ["'none'"],
      'frame-ancestors': ["'none'"],
      'base-uri': ["'none'"],
      'form-action': ["'self'"],
      'upgrade-insecure-requests': [],
      'require-trusted-types-for': ["'script'"],
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: { policy: 'same-origin' },
  crossOriginResourcePolicy: { policy: 'same-origin' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
});

/**
 * Geolocation is used on purpose. Everything else is switched off.
 * @type {import('express').RequestHandler}
 */
const permissionsPolicy = (_req, res, next) => {
  res.set(
    'Permissions-Policy',
    [
      'geolocation=(self)',
      'camera=()',
      'microphone=()',
      'payment=()',
      'usb=()',
      'interest-cohort=()',
      'browsing-topics=()',
      'accelerometer=()',
      'gyroscope=()',
      'magnetometer=()',
      'display-capture=()',
    ].join(', '),
  );
  next();
};

/** @param {{ windowMs: number, limit: number }} options */
function limiter({ windowMs, limit }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new HttpError(HTTP_STATUS.tooManyRequests, 'Too many requests. Please wait a minute and try again.')),
  });
}

/** @type {import('express').RequestHandler} */
const requireJsonContentType = (req, _res, next) => {
  const hasBody = Number(req.headers['content-length'] ?? 0) > 0 || Boolean(req.headers['transfer-encoding']);
  if ((req.method === 'POST' || req.method === 'PATCH') && (hasBody || req.headers['content-type'] !== undefined)) {
    if (!req.is('application/json')) {
      return next(new HttpError(HTTP_STATUS.unsupportedMediaType, 'Content-Type must be application/json.'));
    }
  }
  return next();
};

/**
 * Build the Express app. Every dependency is injected, so tests can run the
 * real HTTP stack against fake upstream services.
 * @param {{
 *   config: import('./types.js').Config,
 *   logger: import('./types.js').Logger,
 *   airQuality: { getConditions: (lat: number, lon: number) => Promise<any> },
 *   geocoding: { search: (q: string) => Promise<any[]> },
 *   assistant: { enabled: boolean, explainPlan: (input: any) => Promise<any>, answer: (input: any) => Promise<any>, triageComplaint: (input: any) => Promise<any> },
 *   complaints: { list: (q: any) => Promise<any>, submit: (i: any) => Promise<any>, confirm: (id: string, ip: string) => Promise<any>, setStatus: (id: string, s: string, n: string) => Promise<any> },
 * }} deps
 * @returns {import('express').Application}
 */
export function createApp({ config, logger, airQuality, geocoding, assistant, complaints }) {
  const app = express();
  app.disable('x-powered-by');
  // Cloud Run sits behind one Google front-end proxy. Trust it for client IPs.
  app.set('trust proxy', 1);

  app.use(securityHeaders, permissionsPolicy, compression());

  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));

  const apiLimiter = limiter({ windowMs: config.rateLimit.windowMs, limit: config.rateLimit.apiPerWindow });
  const aiLimiter = limiter({ windowMs: config.rateLimit.windowMs, limit: config.rateLimit.aiPerWindow });
  const reportLimiter = limiter({
    windowMs: REPORT_RATE_LIMIT_WINDOW_MS,
    limit: config.rateLimit.reportsPerTenMinutes,
  });
  const meta = { aiEnabled: assistant.enabled, moderation: Boolean(config.complaints.adminToken) };

  app.use(
    '/api',
    apiLimiter,
    requireJsonContentType,
    express.json({ limit: JSON_BODY_LIMIT, strict: true, type: 'application/json' }),
  );
  app.use(
    '/api/complaints',
    createComplaintsRouter({ complaints, airQuality, reportLimiter, adminToken: config.complaints.adminToken }),
  );
  app.use('/api', createApiRouter({ airQuality, geocoding, assistant, aiLimiter, meta }));
  app.use(
    '/api',
    /** @type {import('express').RequestHandler} */ (
      (_req, _res, next) => next(new HttpError(HTTP_STATUS.notFound, 'Not found.'))
    ),
  );

  // Shared pure modules, so the browser runs exactly the server's maths.
  app.use('/shared', express.static(domainDir, { maxAge: '1h', index: false }));
  app.use(
    express.static(publicDir, {
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );

  // Centralised error handler: safe messages out, full detail only in logs.
  // Express recognises error handlers by their four-argument signature.
  app.use((/** @type {any} */ error, req, res, _next) => {
    const isBadJson = error.type === 'entity.parse.failed' || error.type === 'entity.too.large';
    const status = isBadJson ? HTTP_STATUS.badRequest : (error.status ?? HTTP_STATUS.internalError);
    let message = 'Something went wrong on our side.';
    /** @type {string} */
    let code = ERROR_CODES.INTERNAL_ERROR;
    if (isBadJson) {
      message = 'The request body could not be read.';
      code = ERROR_CODES.BAD_REQUEST;
    } else if (error instanceof HttpError) {
      message = error.message;
      code = error.code;
    }

    if (status >= HTTP_STATUS.internalError) {
      logger.error?.('request.failed', { path: req.path, status, error: error.message, cause: error.cause?.message });
    }
    res.status(status).json({ error: { code, message, details: error.details } });
  });

  return app;
}
