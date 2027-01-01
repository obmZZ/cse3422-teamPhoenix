import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { ZodError } from 'zod';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { ApiError } from './lib/errors.js';
import { attachSession } from './lib/auth.js';
import { isMutationOriginAllowed, isSafeHttpMethod } from './lib/origin.js';
import { getMailHealth } from './lib/mailer.js';
import { getOutboxStats } from './services/emailOutbox.js';
import { authRouter } from './routes/auth.js';
import { academicRouter } from './routes/academic.js';
import { publicRouter } from './routes/public.js';
import { usersRouter } from './routes/users.js';
import { postsRouter } from './routes/posts.js';
import { mediaRouter } from './routes/media.js';
import { reportsRouter } from './routes/reports.js';
import { notificationsRouter } from './routes/notifications.js';
import { adminRouter } from './routes/admin.js';

/**
 * Rate limiters are scoped by risk: credential endpoints are strict, writes
 * are moderate, uploads are expensive and therefore hourly. Tests disable all
 * limits explicitly through DISABLE_RATE_LIMIT=true.
 */
function limiter(windowMs: number, max: number, skipReads = false) {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: (req) =>
      config.disableRateLimit ||
      (skipReads && ['GET', 'HEAD', 'OPTIONS'].includes(req.method)),
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait a moment and try again.',
        },
      });
    },
  });
}

/** Same-origin CSRF defense for cookie-authenticated state changes. */
function enforceSameOrigin(req: Request, _res: Response, next: NextFunction): void {
  if (isSafeHttpMethod(req.method)) {
    next();
    return;
  }

  const host = req.get('host');
  if (!host) {
    next(ApiError.forbidden('Request origin is not allowed.'));
    return;
  }

  const allowed = isMutationOriginAllowed({
    origin: req.get('origin'),
    referer: req.get('referer'),
    requestOrigin: `${req.protocol}://${host}`,
    allowedOrigins: config.corsOrigins,
    isProduction: config.isProduction,
    fetchSite: req.get('sec-fetch-site'),
  });

  if (!allowed) {
    next(ApiError.forbidden('Request origin is not allowed.'));
    return;
  }
  next();
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy > 0) app.set('trust proxy', config.trustProxy);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'no-referrer' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
    }),
  );

  // Text responses (JSON feed pages, the SPA, HTML, CSS, JS) compress well.
  // Images are already WebP and are excluded by compression's content-type
  // checks. A reverse proxy can still take over this job without harm.
  app.use(compression({ threshold: 1024 }));

  app.use(
    cors({
      credentials: true,
      origin: (origin, callback) => {
        // Returning false omits CORS headers rather than throwing, allowing
        // same-origin production requests and blocking unknown sites.
        callback(null, !origin || config.corsOrigins.includes(origin));
      },
    }),
  );

  // Minimal structured request logging; never logs bodies, cookies, or tokens.
  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/api')) {
        const duration = Date.now() - startedAt;
        console.info(`${req.method} ${req.path} ${res.statusCode} ${duration}ms`);
      }
    });
    next();
  });

  // Reject a disallowed cross-origin write before parsing its body. This keeps
  // the CSRF boundary in front of the most expensive untrusted input path.
  app.use('/api', enforceSameOrigin);

  // API responses are live and may contain authenticated or account-scoped
  // data. Keep them out of browser, proxy, and search-engine caches. Media
  // routes override this with their own short-lived/public policy.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Robots-Tag', 'noindex');
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());

  // Health probes are public and unauthenticated. Cap their cost so a
  // misconfigured monitor or a public client cannot turn readiness checks into
  // a database/SMTP amplifier.
  app.use(['/api/health', '/api/health/live', '/api/health/ready'], limiter(60_000, 120));

  app.get('/api/health/live', (_req, res) => {
    res.json({
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      time: new Date().toISOString(),
    });
  });

  app.get('/api/health', async (_req, res, next) => {
    try {
      const db = await getDb();
      await db.query('SELECT 1');
      // Readiness includes media storage. Otherwise an instance with a
      // missing or read-only volume would accept traffic and fail uploads.
      await fs.promises.access(config.uploadDir, fs.constants.R_OK | fs.constants.W_OK);

      // A temporary SMTP outage must not drain all web traffic. Registration
      // queues durably, so mail is reported as degraded while core readiness
      // stays green. Detailed provider/outbox state is admin-only below.
      const [mail, outbox] = await Promise.all([
        getMailHealth(),
        getOutboxStats(db).catch(() => null),
      ]);

      res.json({
        status: mail.ok ? 'ok' : 'degraded',
        database: db.kind,
        checks: {
          database: 'ok',
          storage: 'ok',
          mail: mail.ok ? 'ok' : 'degraded',
          outbox: outbox?.failed ? 'attention' : 'ok',
        },
        time: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/health/ready', async (_req, res, next) => {
    try {
      const db = await getDb();
      await db.query('SELECT 1');
      await fs.promises.access(config.uploadDir, fs.constants.R_OK | fs.constants.W_OK);
      const [mail, outbox] = await Promise.all([
        getMailHealth(),
        getOutboxStats(db).catch(() => null),
      ]);
      res.json({
        status: mail.ok ? 'ready' : 'degraded',
        database: db.kind,
        checks: {
          database: 'ok',
          storage: 'ok',
          mail: mail.ok ? 'ok' : 'degraded',
          outbox: outbox?.failed ? 'attention' : 'ok',
        },
        time: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  });

  const api = express.Router();
  api.use(attachSession);
  api.use(limiter(15 * 60 * 1000, 900, true)); // general write budget
  api.use(['/auth/login', '/auth/register'], limiter(15 * 60 * 1000, 20));
  api.use(
    [
      '/auth/forgot-password',
      '/auth/reset-password',
      '/auth/verify-email',
      '/auth/resend-verification',
    ],
    limiter(60 * 60 * 1000, 20),
  );
  // Password changes are credential checks too; a stolen session must not get
  // hundreds of current-password guesses from the general write budget.
  api.use('/users/me/password', limiter(60 * 60 * 1000, 10));
  // Uploads are expensive and get a strict hourly bucket. Image reads are
  // skipped: a campus NAT can load many diagrams in one browsing session.
  api.use('/media', limiter(60 * 60 * 1000, 40, true));

  api.use('/auth', authRouter);
  api.use(academicRouter);
  api.use(publicRouter);
  api.use(usersRouter);
  api.use(postsRouter);
  api.use(mediaRouter);
  api.use(reportsRouter);
  api.use(notificationsRouter);
  api.use(adminRouter);

  api.use((_req, _res, next) => {
    next(ApiError.notFound('That API endpoint does not exist.'));
  });

  app.use('/api/v1', api);

  // Production frontend is served by the API for a simple single-origin
  // deployment. Development uses Vite on port 5173 with an /api proxy.
  if (config.isProduction && fs.existsSync(path.join(config.webDistDir, 'index.html'))) {
    app.use(
      express.static(config.webDistDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || path.extname(req.path)) {
        next();
        return;
      }
      res.sendFile(path.join(config.webDistDir, 'index.html'), {
        headers: { 'Cache-Control': 'no-cache' },
      });
    });
  }

  app.use((req, res) => {
    if (req.path.startsWith('/api')) {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'That API endpoint does not exist.' },
      });
      return;
    }
    res
      .status(404)
      .type('text')
      .send('Qonnect API is running. The web app is available from the Vite dev server.');
  });

  // Central error format. Expected errors are safe; unexpected errors are
  // logged server-side and returned without stack traces or internals.
  app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof ApiError) {
      res.status(error.status).json({
        error: {
          code: error.code,
          message: error.message,
          ...(error.fields ? { fields: error.fields } : {}),
        },
      });
      return;
    }

    if (error instanceof multer.MulterError) {
      const message =
        error.code === 'LIMIT_FILE_SIZE'
          ? `Each image must be ${Math.round(config.maxImageBytes / (1024 * 1024))} MB or smaller.`
          : 'The image upload could not be processed.';
      res.status(400).json({ error: { code: 'UPLOAD_ERROR', message } });
      return;
    }

    if (error instanceof ZodError) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please check the submitted information.',
          fields: Object.fromEntries(
            error.issues.map((issue) => [issue.path.join('.') || 'form', issue.message]),
          ),
        },
      });
      return;
    }

    if (
      error instanceof SyntaxError &&
      'status' in error &&
      (error as SyntaxError & { status?: number }).status === 400
    ) {
      res.status(400).json({
        error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' },
      });
      return;
    }

    console.error(`Unhandled ${req.method} ${req.path}`, error);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong on our side. Please try again.',
      },
    });
  });

  return app;
}
