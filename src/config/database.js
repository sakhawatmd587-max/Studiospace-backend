import dns from 'node:dns';
import { writeSync } from 'node:fs';
import { isIP } from 'node:net';
import { MongoClient } from 'mongodb';
import { getMongoUri, getMongoDbName, getMongoDnsServers } from './env.js';

/**
 * Reusable MongoDB connection module.
 *
 * - One shared MongoClient per process (connection pooling is handled by
 *   the driver; never create a client per request).
 * - connectDatabase() is idempotent and de-duplicates concurrent calls.
 * - Connectivity is verified with a ping after connecting, and required
 *   indexes are created idempotently before the db is handed out.
 * - The connection string is a secret: it is never logged or returned.
 *
 * There is deliberately NO silent fallback to in-memory storage here:
 * if MongoDB cannot be reached, connectDatabase() rejects and the
 * production entry point (src/index.js) exits instead of serving
 * temporary data. In-memory repositories remain available only when a
 * caller injects them explicitly (automated tests / test fixtures).
 */

const COLLECTIONS = {
  studios: 'studios',
  bookings: 'bookings',
};

const INDEX_SPECS = [
  {
    collection: COLLECTIONS.studios,
    keys: { category: 1 },
    options: { name: 'category_1' },
  },
  {
    collection: COLLECTIONS.studios,
    keys: { location: 1 },
    options: { name: 'location_1' },
  },
  {
    collection: COLLECTIONS.studios,
    keys: { hourlyRate: 1 },
    options: { name: 'hourlyRate_1' },
  },
  {
    collection: COLLECTIONS.studios,
    keys: { rating: -1 },
    options: { name: 'rating_-1' },
  },
  {
    collection: COLLECTIONS.studios,
    keys: { createdAt: -1 },
    options: { name: 'createdAt_-1' },
  },
  {
    collection: COLLECTIONS.studios,
    keys: { ownerEmail: 1 },
    options: { name: 'ownerEmail_1' },
  },
  {
    collection: COLLECTIONS.bookings,
    keys: { studioId: 1, bookingDate: 1, status: 1 },
    options: { name: 'studioId_1_bookingDate_1_status_1' },
  },
  {
    collection: COLLECTIONS.bookings,
    keys: { customerEmail: 1 },
    options: { name: 'customerEmail_1' },
  },
  {
    collection: COLLECTIONS.bookings,
    keys: { ownerEmail: 1 },
    options: { name: 'ownerEmail_1' },
  },
  {
    collection: COLLECTIONS.bookings,
    keys: { status: 1 },
    options: { name: 'status_1' },
  },
  {
    collection: COLLECTIONS.bookings,
    keys: { bookingDate: 1 },
    options: { name: 'bookingDate_1' },
  },
];

/** @type {{ client: import('mongodb').MongoClient | null, db: import('mongodb').Db | null, uri: string | null, dbName: string | null, connecting: Promise<import('mongodb').Db> | null }} */
const state = {
  client: null,
  db: null,
  uri: null,
  dbName: null,
  connecting: null,
};

let shutdownHandlersInstalled = false;
let appliedDnsServersKey = null;

/**
 * Apply the configured Node.js DNS servers (MONGODB_DNS_SERVERS) before
 * any MongoClient is created/connected, so `mongodb+srv://` SRV lookups
 * use them. Shared by server startup and scripts/verifyDatabase.js
 * because both go through connectDatabase().
 *
 * - Unset/empty configuration: no-op — normal system DNS is preserved
 *   (the production default).
 * - Invalid entries: throws a clear configuration error before any
 *   connection attempt (entries are never silently ignored).
 *
 * @param {string[]} [serversOverride] explicit list (tests); defaults to env
 * @returns {string[]} the validated server list that was (or is already) applied
 */
function configureMongoDnsServers(serversOverride) {
  let servers;
  if (serversOverride !== undefined) {
    if (!Array.isArray(serversOverride) || serversOverride.some((s) => isIP(String(s).trim()) === 0)) {
      throw new Error(
        'Invalid MONGODB_DNS_SERVERS configuration: every entry must be an IPv4 or IPv6 address (comma-separated, e.g. "8.8.8.8,8.8.4.4").'
      );
    }
    servers = [...new Set(serversOverride.map((s) => String(s).trim()).filter(Boolean))];
  } else {
    servers = getMongoDnsServers();
  }

  if (servers.length === 0) {
    return [];
  }

  const key = servers.join(',');
  if (key === appliedDnsServersKey) {
    return servers;
  }
  dns.setServers(servers);
  appliedDnsServersKey = key;
  return servers;
}

/**
 * Create all required indexes. Safe to run repeatedly: the driver issues
 * createIndexes with identical specs, which MongoDB treats as a no-op
 * when the indexes already exist with the same options.
 */
async function ensureIndexes(db) {
  const byCollection = new Map();
  for (const spec of INDEX_SPECS) {
    if (!byCollection.has(spec.collection)) byCollection.set(spec.collection, []);
    byCollection.get(spec.collection).push(spec);
  }
  await Promise.all(
    [...byCollection.entries()].map(([collectionName, specs]) =>
      db.collection(collectionName).createIndexes(
        specs.map((s) => ({ key: s.keys, ...s.options }))
      )
    )
  );
  return INDEX_SPECS.map((s) => s.options.name);
}

function errorChain(err) {
  const chain = [];
  let current = err;
  while (current && chain.length < 8) {
    chain.push(current);
    current = current.cause;
  }
  return chain;
}

/**
 * Whether a connection failure is worth retrying.
 *
 * Transient DNS/network failures (SRV/A/TXT lookup refusals such as
 * `querySrv ECONNREFUSED`, connection resets, server-selection timeouts)
 * are retried with backoff — a one-shot process like `db:verify` should
 * not fail permanently because a local DNS resolver momentarily refused
 * a query. Clearly non-transient failures (authentication, Atlas IP
 * allowlist rejection) fail fast instead of being retried pointlessly.
 */
function isRetryableConnectionError(err) {
  const chain = errorChain(err);
  const nonRetryablePattern =
    /authentication failed|not authorized|unauthorized|bad auth|ip.*not.*(whitelist|allow|access list)|that ip is not/i;
  const retryableNames = new Set([
    'MongoServerSelectionError',
    'MongoNetworkError',
    'MongoTimeoutError',
    'MongoConnectionClosedError',
  ]);
  const retryableCodes = new Set([
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'EAI_AGAIN',
    'ENOTFOUND',
    'EPIPE',
    'EHOSTUNREACH',
    'ENETUNREACH',
  ]);

  for (const e of chain) {
    if (e.code === 18 || e.code === 8000) return false; // auth / Atlas allowlist
    if (nonRetryablePattern.test(e.message || '')) return false;
  }
  for (const e of chain) {
    if (retryableNames.has(e.name)) return true;
    if (retryableCodes.has(e.code)) return true;
    if (/querySrv|queryA|queryTxt|server selection|connection.*closed/i.test(e.message || '')) {
      return true;
    }
  }
  return false;
}

/**
 * One-line, secret-free summary of the underlying connection error for
 * diagnostics (used by scripts/verifyDatabase.js). Strips any URI,
 * credentials, Atlas hostnames, and node IP:port pairs.
 */
function summarizeConnectionError(err) {
  const chain = errorChain(err);
  const deepest = chain[chain.length - 1] || err;
  const redact = (text) =>
    String(text || '')
      .replace(/mongodb(\+srv)?:\/\/[^\s'"`]+/gi, '[redacted-uri]')
      .replace(/([a-zA-Z0-9._%+-]+):[^@\s'"`]+@/g, '[redacted-credentials]@')
      .replace(/[a-z0-9-]+\.[a-z0-9-]+\.mongodb\.net/gi, '[atlas-host]')
      .replace(/\b\d{1,3}(?:\.\d{1,3}){3}:\d+\b/g, '[host:port]');
  const label = deepest.name || 'Error';
  const code = deepest.code ? ` (${deepest.code})` : '';
  return `${label}${code}: ${redact(deepest.message)}`;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Connect (once) and return the connected Db.
 *
 * Transient DNS/network failures are retried with exponential backoff
 * (configurable via options.connectionAttempts / options.retryBackoffMs,
 * mainly for tests); authentication and allowlist failures fail fast.
 *
 * @param {{ uri?: string, dbName?: string, serverSelectionTimeoutMS?: number,
 *           connectionAttempts?: number, retryBackoffMs?: number,
 *           dnsServers?: string[] }} [options]
 *   Overrides are used by the test suite to connect to a separate test
 *   database; normal startup relies on MONGODB_URI / MONGODB_DB_NAME.
 */
async function connectDatabase(options = {}) {
  const uri = (options.uri !== undefined ? options.uri : getMongoUri()) || null;
  const dbName = options.dbName || getMongoDbName();

  if (!uri) {
    throw new Error(
      'MongoDB is not configured: MONGODB_URI is missing. Copy server/.env.example to server/.env and set MONGODB_URI (never commit the .env file).'
    );
  }

  // Already connected to the same target: reuse the pooled client.
  if (state.client && state.db && state.uri === uri && state.dbName === dbName) {
    return state.db;
  }

  // A connection-compatible attempt is already in flight: share it.
  if (state.connecting) {
    return state.connecting;
  }

  // Switching targets (tests): close the previous client first.
  if (state.client) {
    await closeDatabase();
  }

  const maxAttempts =
    Number.isInteger(options.connectionAttempts) && options.connectionAttempts > 0
      ? options.connectionAttempts
      : 4;
  const baseBackoffMs =
    Number.isFinite(options.retryBackoffMs) && options.retryBackoffMs >= 0
      ? options.retryBackoffMs
      : 750;

  // DNS must be configured BEFORE any MongoClient is created/connected,
  // so SRV resolution for mongodb+srv:// URIs uses the configured
  // servers. Throws a clear error on invalid MONGODB_DNS_SERVERS;
  // no-op (system DNS preserved) when unset.
  configureMongoDnsServers(options.dnsServers);

  state.connecting = (async () => {
    let lastError = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const client = new MongoClient(uri, {
        maxPoolSize: 10,
        minPoolSize: 0,
        serverSelectionTimeoutMS:
          options.serverSelectionTimeoutMS || 10000,
      });
      try {
        await client.connect();
        const db = client.db(dbName);
        await db.command({ ping: 1 });
        await ensureIndexes(db);
        state.client = client;
        state.db = db;
        state.uri = uri;
        state.dbName = dbName;
        return db;
      } catch (err) {
        lastError = err;
        // Best effort: never leak a half-open client.
        try {
          await client.close(true);
        } catch {
          /* ignore close errors */
        }
        if (attempt >= maxAttempts || !isRetryableConnectionError(err)) {
          break;
        }
        await sleep(Math.min(baseBackoffMs * 2 ** (attempt - 1), 4000));
      }
    }
    const safeMessage =
      'Could not connect to MongoDB. Check MONGODB_URI, the database ' +
      'user credentials, and the IP access list in your MongoDB Atlas ' +
      'cluster settings. (Connection details are never logged.)';
    const wrapped = new Error(safeMessage);
    wrapped.cause = lastError;
    throw wrapped;
  })();

  try {
    return await state.connecting;
  } finally {
    state.connecting = null;
  }
}

/** Throwing accessor for code paths that require a live connection. */
function getDb() {
  if (!state.db) {
    throw new Error(
      'MongoDB is not connected. Call connectDatabase() first (normal server startup does this in src/index.js).'
    );
  }
  return state.db;
}

/** Non-throwing accessor: returns the Db or null. Used by createApp/health. */
function getDbIfConnected() {
  return state.db;
}

function getClient() {
  return state.client;
}

function isConnected() {
  return Boolean(state.client && state.db);
}

/** Async readiness probe used by the health endpoint. Never throws. */
async function pingDatabase() {
  if (!state.db) return false;
  try {
    await state.db.command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}

/** Gracefully close the shared client. Safe to call when not connected. */
async function closeDatabase() {
  const client = state.client;
  state.client = null;
  state.db = null;
  state.uri = null;
  state.dbName = null;
  state.connecting = null;
  if (client) {
    await client.close();
  }
}

/**
 * Register SIGINT/SIGTERM handlers that stop the HTTP server and then
 * close the MongoDB client. Installed once, by the server entry point.
 */
function registerGracefulShutdown(server, { timeoutMs = 10000 } = {}) {
  if (shutdownHandlersInstalled) return;
  shutdownHandlersInstalled = true;

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received: shutting down gracefully…`);

    const forceExit = setTimeout(() => {
      console.error('Graceful shutdown timed out; forcing exit.');
      process.exit(1);
    }, timeoutMs);
    forceExit.unref?.();

    try {
      if (server) {
        await new Promise((resolve) => {
          server.close(() => resolve());
          // Drop idle keep-alive sockets so close() can finish promptly.
          if (typeof server.closeIdleConnections === 'function') {
            server.closeIdleConnections();
          }
        });
      }
      await closeDatabase();
      // Synchronous write so the final line is not lost to pipe buffering
      // when process.exit follows immediately.
      try {
        writeSync(1, 'MongoDB connection closed.\n');
      } catch {
        console.log('MongoDB connection closed.');
      }
      process.exit(0);
    } catch (err) {
      console.error('Error during shutdown:', err.message);
      process.exit(1);
    }
  }

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

export {
  COLLECTIONS,
  INDEX_SPECS,
  connectDatabase,
  getDb,
  getDbIfConnected,
  getClient,
  isConnected,
  pingDatabase,
  closeDatabase,
  ensureIndexes,
  registerGracefulShutdown,
  isRetryableConnectionError,
  summarizeConnectionError,
  configureMongoDnsServers,
};
