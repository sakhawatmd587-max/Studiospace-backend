import express from 'express';
import cors from 'cors';

import { getClientOrigins, isProduction } from './config/env.js';
import { getAuthSecret } from './config/auth.js';
import { requirePasswordComplexity, attachSession, requireAuth } from './middleware/authMiddleware.js';
import {
  signJwt,
  serializeJwtCookie,
  serializeJwtCookieClear,
} from './utils/jwt.js';
import { seedStudios, buildSeedBookings } from './data/seed.js';
import InMemoryStudioRepository from './repositories/inMemoryStudioRepository.js';
import InMemoryBookingRepository from './repositories/inMemoryBookingRepository.js';
import MongoStudioRepository from './repositories/mongoStudioRepository.js';
import MongoBookingRepository from './repositories/mongoBookingRepository.js';
import { getDbIfConnected, getClient } from './config/database.js';
import { createAuth, authNodeHandler } from './config/auth.js';
import StudioService from './services/studioService.js';
import BookingService from './services/bookingService.js';
import UploadService from './services/uploadService.js';
import StudioController from './controllers/studioController.js';
import BookingController from './controllers/bookingController.js';
import UploadController from './controllers/uploadController.js';
import createStudioRoutes from './routes/studioRoutes.js';
import createBookingRoutes from './routes/bookingRoutes.js';
import createUploadRoutes from './routes/uploadRoutes.js';
import createUserRoutes from './routes/userRoutes.js';
import { createHealthRoutes, makeHealthHandler } from './routes/healthRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { sendSuccess } from './utils/apiResponse.js';

/**
 * Build an Express app wired to repositories via dependency injection.
 *
 * Storage selection (in priority order):
 * 1. Explicit repositories in options (automated tests inject the
 *    in-memory repositories here for full isolation).
 * 2. A MongoDB Db passed as options.db, or the process-wide connected
 *    Db from config/database (normal server startup connects first and
 *    passes these in) -> MongoDB repositories.
 * 3. Otherwise, seeded in-memory repositories. This default keeps the
 *    existing test suite working when createApp() is called bare; the
 *    production entry point (src/index.js) never relies on it because
 *    it refuses to start without a successful MongoDB connection.
 *
 * Options: { studioRepository, bookingRepository, uploadService, seed, db, mongoClient, auth }
 * `auth` may be injected explicitly (tests); otherwise a Better Auth
 * instance is created from the resolved MongoDB Db when one is present
 * and BETTER_AUTH_SECRET is configured (see config/auth.js).
 */
function createApp(options = {}) {
  const { seed = true, uploadService = new UploadService() } = options;

  const resolvedDb = options.db || getDbIfConnected();
  const resolvedClient = options.mongoClient || getClient();
  // MongoDB mode when a Db was supplied explicitly (production startup and
  // fake-db health tests), or when a connected Db exists and the caller did
  // not inject test repositories. Explicitly injected repositories without
  // a Db are the in-memory test path.
  const usingMongo =
    Boolean(resolvedDb) &&
    (Boolean(options.db) || (!options.studioRepository && !options.bookingRepository));

  const studioRepository =
    options.studioRepository ||
    (resolvedDb
      ? new MongoStudioRepository(resolvedDb)
      : new InMemoryStudioRepository(seed ? seedStudios : []));
  const bookingRepository =
    options.bookingRepository ||
    (resolvedDb
      ? new MongoBookingRepository(resolvedDb, resolvedClient)
      : new InMemoryBookingRepository(seed ? buildSeedBookings(seedStudios) : []));

  const auth =
    options.auth !== undefined
      ? options.auth
      : resolvedDb
        ? createAuth(resolvedDb, resolvedClient)
        : null;

  const getDatabaseStatus = async () => {
    if (!usingMongo) return { database: 'memory', connected: true };
    try {
      await resolvedDb.command({ ping: 1 });
      return { database: 'mongodb', connected: true };
    } catch {
      return { database: 'disconnected', connected: false };
    }
  };

  const studioService = new StudioService(studioRepository);
  const bookingService = new BookingService(bookingRepository, studioRepository);
  const studioController = new StudioController(studioService);
  const bookingController = new BookingController(bookingService);
  const uploadController = new UploadController(uploadService);

  const app = express();
  app.disable('x-powered-by');

  app.use(
    cors({
      // Cross-origin session cookies (frontend :3000/:3001 -> API :5000)
      // require credentials; origins are always explicit (never "*").
      // Runs before the Better Auth handler and all API routes so both
      // actual and preflight (OPTIONS) requests get CORS headers.
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-token'],
      optionsSuccessStatus: 204,
      preflightContinue: false,
      origin(origin, callback) {
        // Allow non-browser clients (curl, tests) and configured origins.
        if (!origin) return callback(null, true);
        const allowed = getClientOrigins();
        if (allowed.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
    })
  );

  const jwtSecure =
    isProduction() ||
    String(process.env.BETTER_AUTH_URL || '').toLowerCase().startsWith('https://');

  // Wrap the Better Auth node handler for credential endpoints so a
  // successful sign-in/sign-up also sets the httpOnly JWT cookie, and
  // sign-out clears it. The adapter uses setHeader + writeHead + write/end;
  // we buffer the response, append the cookie header, then flush once.
  function withJwtCookie(handler) {
    return (req, res, next) => {
      const path = req.path || '';
      const isIssue =
        req.method === 'POST' &&
        (path.endsWith('/sign-in/email') || path.endsWith('/sign-up/email'));
      const isClear = req.method === 'POST' && path.endsWith('/sign-out');
      if (!isIssue && !isClear) return handler(req, res, next);

      const secret = getAuthSecret();
      const origWriteHead = res.writeHead.bind(res);
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      let statusCode = null;
      const chunks = [];
      const push = (chunk) => {
        if (chunk === undefined || chunk === null || typeof chunk === 'function') return;
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      };
      res.writeHead = (code) => {
        statusCode = code;
        return res;
      };
      res.write = (chunk) => {
        push(chunk);
        return true;
      };
      res.end = (chunk) => {
        push(chunk);
        const body = Buffer.concat(chunks);
        res.writeHead = origWriteHead;
        res.write = origWrite;
        res.end = origEnd;
        const ok = (statusCode === null ? res.statusCode : statusCode) < 300;
        if (secret && ok && isIssue) {
          try {
            const parsed = JSON.parse(body.toString('utf8'));
            const u = parsed && parsed.user;
            if (u && u.id && u.email) {
              const token = signJwt(
                { sub: String(u.id), email: u.email, name: u.name || '', role: u.role || 'USER' },
                secret
              );
              const existing = res.getHeader('set-cookie');
              const list = !existing ? [] : Array.isArray(existing) ? existing : [existing];
              list.push(serializeJwtCookie(token, { secure: jwtSecure }));
              res.setHeader('set-cookie', list);
            }
          } catch {
            /* non-JSON success body: no JWT issued */
          }
        } else if (ok && isClear) {
          const existing = res.getHeader('set-cookie');
          const list = !existing ? [] : Array.isArray(existing) ? existing : [existing];
          list.push(serializeJwtCookieClear({ secure: jwtSecure }));
          res.setHeader('set-cookie', list);
        }
        if (statusCode !== null) res.statusCode = statusCode;
        origWriteHead(res.statusCode);
        if (body.length) origWrite(body);
        return origEnd();
      };
      return handler(req, res, next);
    };
  }

  // Better Auth MUST be mounted before body parsing: its node handler
  // reads the raw request body itself. When auth is not configured
  // (no MongoDB Db or no BETTER_AUTH_SECRET), /api/auth/* returns a
  // consistent 503 envelope and the rest of the API operates unchanged.
  if (auth) {
    const handler = authNodeHandler(auth);
    // Server-side password policy for sign-up (upper+lowercase, min 6).
    app.post('/api/auth/sign-up/email', requirePasswordComplexity);
    app.all('/api/auth/*', withJwtCookie(handler));
  } else {
    app.all('/api/auth/*', (req, res) =>
      res.status(503).json({
        success: false,
        message:
          'Authentication is not configured on this server instance (a MongoDB connection and BETTER_AUTH_SECRET are required).',
      })
    );
  }

  // Basic payload limit; individual uploads are limited by multer.
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.get('/', (req, res) =>
    sendSuccess(res, 200, 'StudioSpace API', {
      status: 'ok',
      health: '/api/health',
      endpoints: {
        studios: '/api/studios',
        featuredStudios: '/api/studios/featured',
        myStudios: '/api/studios/mine',
        bookings: '/api/bookings',
        imageUpload: '/api/uploads/image',
        auth: '/api/auth/*',
      },
      note: usingMongo
        ? 'Studio and booking data is persisted in MongoDB. Better Auth endpoints are served under /api/auth/* when BETTER_AUTH_SECRET is configured.'
        : 'Authentication and MongoDB persistence are not implemented yet; data is stored in memory and resets on restart.',
    })
  );

  app.use('/api/health', createHealthRoutes(getDatabaseStatus));
  app.get('/health', makeHealthHandler(getDatabaseStatus));

  app.use('/api/studios', createStudioRoutes(studioController, auth, resolvedDb));
  app.use('/api/bookings', createBookingRoutes(bookingController, auth, resolvedDb));
  app.use('/api/uploads', createUploadRoutes(uploadController, auth, { db: resolvedDb }));
  app.use('/api/users', createUserRoutes(auth, resolvedDb));

  // Exchange a verified Better Auth session for the httpOnly JWT cookie
  // (used after Google OAuth redirects, where no credential POST occurs).
  app.post(
    '/api/session/jwt',
    attachSession(auth, resolvedDb),
    requireAuth(auth),
    (req, res) => {
      const secret = getAuthSecret();
      if (!secret || !req.user) {
        return res.status(503).json({ success: false, message: 'Token issuance is not configured' });
      }
      const token = signJwt(
        { sub: String(req.user.id), email: req.user.email, name: req.user.name || '', role: req.user.role || 'USER' },
        secret
      );
      res.setHeader('Set-Cookie', serializeJwtCookie(token, { secure: jwtSecure }));
      return sendSuccess(res, 200, 'JWT session cookie issued', { authenticated: true });
    }
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  // Exposed for tests / introspection; harmless in production.
  app.locals.studioRepository = studioRepository;
  app.locals.bookingRepository = bookingRepository;
  app.locals.studioService = studioService;
  app.locals.bookingService = bookingService;
  app.locals.uploadService = uploadService;
  app.locals.auth = auth;

  return app;
}

export default createApp;
