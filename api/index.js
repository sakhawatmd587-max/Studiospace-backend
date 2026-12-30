// Vercel Serverless Function entrypoint (native ES Modules).
//
// Vercel invokes this module's default export as a (req, res) handler —
// there is intentionally NO app.listen() and NO process.exit() here
// (those live only in src/index.js for local/long-running development).
//
// The Express app is built lazily on first invocation and cached at
// module scope, so warm invocations reuse the same app and the same
// pooled MongoClient (see src/config/database.js). Connection attempts
// use a short serverless budget (2 attempts, 4s server-selection
// timeout, small backoff) so a database problem fails fast with a 503
// envelope instead of hanging until FUNCTION_INVOCATION_TIMEOUT.
// A failed initialization is NOT cached: the next invocation retries.
import { loadServerEnv, getMongoUri } from '../src/config/env.js';
import createApp from '../src/app.js';
import {
  connectDatabase,
  getClient,
} from '../src/config/database.js';
import MongoStudioRepository from '../src/repositories/mongoStudioRepository.js';
import MongoBookingRepository from '../src/repositories/mongoBookingRepository.js';

// Local development parity: dotenv never overrides variables already
// present in the environment (on Vercel they are injected by the platform).
try {
  loadServerEnv();
} catch {
  /* .env absent (production): platform env vars are used as-is */
}

let cachedApp = null;
let cachedPromise = null;

async function initializeApp() {
  if (!getMongoUri()) {
    throw new Error('MONGODB_URI is not configured');
  }
  const db = await connectDatabase({
    connectionAttempts: 2,
    retryBackoffMs: 250,
    serverSelectionTimeoutMS: 4000,
  });
  const mongoClient = getClient();
  const studioRepository = new MongoStudioRepository(db);
  const bookingRepository = new MongoBookingRepository(db, mongoClient);
  // NOTE: demo seeding is intentionally not done here — serverless cold
  // starts must stay fast and side-effect free (local src/index.js only).
  return createApp({ db, mongoClient, studioRepository, bookingRepository });
}

function getApp() {
  if (cachedApp) return Promise.resolve(cachedApp);
  if (!cachedPromise) {
    cachedPromise = initializeApp()
      .then((app) => {
        cachedApp = app;
        return app;
      })
      .catch((err) => {
        cachedPromise = null; // allow the next invocation to retry
        throw err;
      });
  }
  return cachedPromise;
}

export default async function handler(req, res) {
  try {
    const app = await getApp();
    return app(req, res);
  } catch (err) {
    // Fast, explicit 503 (never hang, never leak connection details).
    console.error(`Serverless initialization failed: ${err && err.message ? err.message : err}`);
    if (!res.headersSent) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          success: false,
          message: 'Service temporarily unavailable: database connection could not be established',
        })
      );
    } else {
      try {
        res.end();
      } catch {
        /* response already finished */
      }
    }
    return undefined;
  }
}
