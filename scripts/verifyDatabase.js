/**
 * `npm run db:verify`
 *
 * Safe, read-only-ish connectivity check:
 * - loads server/.env
 * - connects via the shared database module (ping + idempotent indexes)
 * - confirms the selected database name
 * - checks studios/bookings collections are accessible
 * - reports document counts and index names
 * - closes the connection cleanly
 *
 * It never prints the connection URI or credentials, and never deletes
 * or modifies user data (index creation is idempotent).
 */
// Load server/.env through the one shared loader — the exact same file
// and values the API server uses (see src/config/env.js). This must run
// before anything reads environment variables.
import { loadServerEnv, getMongoUri, getMongoDbName } from '../src/config/env.js';
loadServerEnv();

import { connectDatabase, closeDatabase, COLLECTIONS, INDEX_SPECS, summarizeConnectionError } from '../src/config/database.js';

async function main() {
  if (!getMongoUri()) {
    console.error(
      'Configuration error: MONGODB_URI is not set. Copy server/.env.example to server/.env and set MONGODB_URI first.'
    );
    process.exit(1);
  }

  const expectedDbName = getMongoDbName();
  let db;
  try {
    db = await connectDatabase();
  } catch (err) {
    console.error(`Database verification failed: ${err.message}`);
    // Secret-free underlying cause (e.g. a DNS SRV refusal, an auth
    // failure, or an Atlas IP-allowlist rejection) to make transient
    // environment problems diagnosable without exposing the URI.
    if (err.cause) {
      console.error(`Underlying connection error: ${summarizeConnectionError(err)}`);
    }
    process.exit(1);
  }

  try {
    const pingOk = await db.command({ ping: 1 }).then((r) => r.ok === 1);
    console.log(`Ping: ${pingOk ? 'OK' : 'FAILED'}`);
    console.log(`Database selected: ${db.databaseName} (expected "${expectedDbName}")`);
    if (db.databaseName !== expectedDbName) {
      console.error('Database name mismatch — check MONGODB_DB_NAME and the URI path.');
      process.exitCode = 1;
      return;
    }

    for (const name of [COLLECTIONS.studios, COLLECTIONS.bookings]) {
      const collection = db.collection(name);
      const count = await collection.countDocuments({});
      const indexes = await collection.indexes();
      const indexNames = indexes.map((idx) => idx.name).sort();
      const expectedForCollection = INDEX_SPECS.filter((s) => s.collection === name).map(
        (s) => s.options.name
      );
      const missing = expectedForCollection.filter((n) => !indexNames.includes(n));
      console.log(
        `Collection "${name}": accessible, ${count} document(s), indexes=[${indexNames.join(', ')}]` +
          (missing.length ? ` — MISSING expected indexes: ${missing.join(', ')}` : ' — all expected indexes present')
      );
      if (missing.length) process.exitCode = 1;
    }

    if (process.exitCode !== 1) {
      console.log('MongoDB verification passed.');
    }
  } finally {
    await closeDatabase();
  }
}

main().catch((err) => {
  console.error(`Database verification failed: ${err.message}`);
  process.exit(1);
});
