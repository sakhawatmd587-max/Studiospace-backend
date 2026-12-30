import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isIP } from 'node:net';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Small live readers for environment variables.
 * Values are read at call time (not cached at require time) so tests can
 * adjust process.env and so dotenv loading order never matters.
 */

/**
 * The single, shared way every entry point loads server/.env.
 *
 * The .env path is resolved relative to this config module
 * (server/src/config/env.js -> server/.env), never relative to the
 * caller's working directory or file depth, so `npm run dev`,
 * `npm start`, and `npm run db:verify` all load exactly the same file
 * with exactly the same values. Call this before anything reads env.
 */
function loadServerEnv() {
  const serverRoot = path.join(__dirname, '..', '..');
  return dotenv.config({ path: path.join(serverRoot, '.env') });
}

function getPort() {
  const port = Number(process.env.PORT);
  return Number.isInteger(port) && port > 0 ? port : 5000;
}

/** Comma-separated CLIENT_ORIGIN, with sensible localhost defaults. */
function getClientOrigins() {
  const raw = process.env.CLIENT_ORIGIN;
  if (!raw || !raw.trim()) {
    return ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:5173'];
  }
  return raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function getUploadMaxFileSizeBytes() {
  const mb = Number(process.env.UPLOAD_MAX_FILE_SIZE_MB);
  const megabytes = Number.isFinite(mb) && mb > 0 ? mb : 5;
  return Math.floor(megabytes * 1024 * 1024);
}

/** MongoDB connection string (server-only secret; never expose to clients). */
function getMongoUri() {
  const uri = process.env.MONGODB_URI;
  return uri && uri.trim() ? uri.trim() : null;
}

/** Application database name. */
function getMongoDbName() {
  const name = process.env.MONGODB_DB_NAME;
  return name && name.trim() ? name.trim() : 'studiospace';
}

/**
 * Optional DNS servers for MongoDB SRV resolution, from
 * MONGODB_DNS_SERVERS (comma-separated IP addresses).
 *
 * Why this exists: some Windows setups report a loopback resolver
 * (127.0.0.1) to Node's c-ares resolver, which then refuses SRV/A/TXT
 * queries (`querySrv ECONNREFUSED`) even though Windows' own resolver
 * works — breaking `mongodb+srv://` connections while system tools
 * resolve fine. When the variable is unset/empty this returns [] and
 * normal system DNS behaviour is preserved (the production default).
 * For local development on such a machine set e.g.
 * MONGODB_DNS_SERVERS=8.8.8.8,8.8.4.4.
 *
 * @returns {string[]} validated, de-duplicated IP addresses
 * @throws {Error} if any entry is not a valid IPv4/IPv6 address
 */
function getMongoDnsServers() {
  const raw = process.env.MONGODB_DNS_SERVERS;
  if (!raw || !raw.trim()) return [];
  const entries = raw.split(',').map((s) => s.trim()).filter(Boolean);
  const invalid = entries.filter((entry) => isIP(entry) === 0);
  if (invalid.length > 0) {
    throw new Error(
      'Invalid MONGODB_DNS_SERVERS configuration: every entry must be an IPv4 or IPv6 address (comma-separated, e.g. "8.8.8.8,8.8.4.4").'
    );
  }
  return [...new Set(entries)];
}

/** Separate database used only by MongoDB integration tests. */
function getMongoTestUri() {
  const uri = process.env.MONGODB_TEST_URI;
  return uri && uri.trim() ? uri.trim() : null;
}

/**
 * Demo seeding is opt-in: only the exact value "true" (case-insensitive)
 * enables it. Default is disabled so a fresh production database is never
 * populated unless the operator explicitly asks for demo data.
 */
function isSeedDemoDataEnabled() {
  return String(process.env.SEED_DEMO_DATA || '').trim().toLowerCase() === 'true';
}

/**
 * Admin allowlist for HOST promotion (comma-separated emails, server-only).
 * A signed-in user whose email is listed here may promote their own account
 * to HOST via POST /api/users/promote-to-host. Empty/unset means nobody can
 * self-promote by email (an ADMIN_SECRET header is still honoured).
 */
function getAdminEmails() {
  const raw = process.env.ADMIN_EMAILS;
  if (!raw || !raw.trim()) return [];
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** Shared secret accepted in the `x-admin-token` header for HOST promotion. */
function getAdminSecret() {
  const secret = process.env.ADMIN_SECRET;
  return secret && secret.trim() ? secret.trim() : null;
}

function isProduction() {
  return String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
}

export {
  loadServerEnv,
  getPort,
  getClientOrigins,
  getUploadMaxFileSizeBytes,
  getMongoUri,
  getMongoDbName,
  getMongoDnsServers,
  getMongoTestUri,
  isSeedDemoDataEnabled,
  getAdminEmails,
  getAdminSecret,
  isProduction,
};
