// Load server/.env through the one shared loader (same file/values as
// scripts/verifyDatabase.js; see src/config/env.js). Must run before
// anything reads environment variables.
import { loadServerEnv } from './config/env.js';
loadServerEnv();

import createApp from './app.js';
import {
  getPort,
  getMongoUri,
  getMongoDbName,
  isSeedDemoDataEnabled,
  isProduction,
} from './config/env.js';
import {
  connectDatabase,
  getClient,
  closeDatabase,
  registerGracefulShutdown,
} from './config/database.js';
import MongoStudioRepository from './repositories/mongoStudioRepository.js';
import MongoBookingRepository from './repositories/mongoBookingRepository.js';
import { seedDemoDataIfEmpty } from './services/seedService.js';

/**
 * Production entry point.
 *
 * Startup order: load env -> require MONGODB_URI -> connect to MongoDB
 * (ping + indexes) -> optionally seed demo data (SEED_DEMO_DATA=true)
 * -> build the app with MongoDB repositories -> listen.
 *
 * If MongoDB is not configured or cannot be reached, the process exits
 * with a clear error. It NEVER silently falls back to in-memory storage
 * for normal server execution. (In-memory repositories are still used
 * by automated tests that inject them explicitly.)
 */
async function main() {
  if (!getMongoUri()) {
    console.error(
      'Configuration error: MONGODB_URI is not set. Copy server/.env.example to server/.env and configure MONGODB_URI (MongoDB Atlas connection string) and MONGODB_DB_NAME. The API will not start on temporary in-memory storage instead.'
    );
    process.exit(1);
  }

  let db;
  try {
    db = await connectDatabase();
  } catch (err) {
    console.error(`Startup failed: ${err.message}`);
    process.exit(1);
  }

  const mongoClient = getClient();
  const studioRepository = new MongoStudioRepository(db);
  const bookingRepository = new MongoBookingRepository(db, mongoClient);

  if (isSeedDemoDataEnabled()) {
    try {
      const summary = await seedDemoDataIfEmpty({ studioRepository, bookingRepository });
      console.log(
        `Demo seeding: studios seeded=${summary.studiosSeeded}, bookings seeded=${summary.bookingsSeeded}` +
          (summary.studiosSkippedExisting ? ' (existing studios kept, nothing overwritten)' : '') +
          (summary.bookingsSkippedExisting ? ' (existing bookings kept)' : '')
      );
    } catch (err) {
      console.error(`Demo seeding failed: ${err.message}`);
      await closeDatabase().catch(() => undefined);
      process.exit(1);
    }
  } else {
    console.log('Demo seeding disabled (SEED_DEMO_DATA is not "true"); database left unchanged.');
  }

  const app = createApp({ db, mongoClient, studioRepository, bookingRepository });
  if (!app.locals.auth) {
    const message =
      'WARNING: Better Auth is NOT configured (BETTER_AUTH_SECRET is missing); /api/auth/* returns 503 and resource endpoints have no session enforcement. Set BETTER_AUTH_SECRET in server/.env.';
    if (isProduction()) {
      console.error(`Configuration error: ${message} Refusing to start in production without authentication.`);
      await closeDatabase().catch(() => undefined);
      process.exit(1);
    }
    console.error(message);
  }
  const port = getPort();
  const server = app.listen(port, () => {
    console.log(`StudioSpace API listening on http://localhost:${port}`);
    console.log(`Health check: http://localhost:${port}/api/health`);
    console.log(
      `Connected to MongoDB database "${getMongoDbName()}" (collections: studios, bookings).`
    );
    console.log(
      app.locals.auth
        ? 'Better Auth enabled at /api/auth/* (email/password, USER/HOST roles).'
        : 'Note: Better Auth is disabled — set BETTER_AUTH_SECRET to enable authentication.'
    );
  });

  registerGracefulShutdown(server);
}

main().catch((err) => {
  console.error(`Startup failed: ${err.message}`);
  process.exit(1);
});
