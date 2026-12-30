import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import { toNodeHandler } from 'better-auth/node';
import { getClientOrigins, isProduction } from './env.js';
import { DEFAULT_USER_ROLE } from '../constants.js';

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days
const SESSION_UPDATE_AGE_SECONDS = 60 * 60 * 24; // refresh daily

/**
 * Better Auth instance (native ESM integration).
 *
 * - Uses the shared MongoDB connection's Db via `mongodbAdapter`
 *   (collections created/managed by Better Auth: user, session,
 *   account, verification).
 * - Email/password auth is enabled; the instance is mounted by
 *   src/app.js at /api/auth/* via `toNodeHandler` BEFORE Express body
 *   parsing (Better Auth reads the raw request body itself).
 * - Every user carries a `role` additional field ("USER" by default).
 *   `input: false` means clients can NEVER set it at sign-up/sign-in —
 *   role changes happen server-side only (see POST
 *   /api/users/promote-to-host, which requires an admin credential).
 * - Sessions expire after 7 days and use an httpOnly cookie
 *   (Secure when the public URL is https / in production).
 *
 * Configuration is deliberately fail-soft at the app layer: without a
 * MongoDB Db or without BETTER_AUTH_SECRET, createAuth() returns null
 * and /api/auth/* responds with a 503 envelope instead of crashing
 * the studio/booking API. Set BETTER_AUTH_SECRET (long random value)
 * and BETTER_AUTH_URL in server/.env to enable it. Secrets are never
 * logged.
 */
export function getAuthSecret() {
  const secret = process.env.BETTER_AUTH_SECRET;
  return secret && secret.trim() ? secret.trim() : null;
}

/**
 * @param {import('mongodb').Db | null} db connected application database
 * @param {import('mongodb').MongoClient | null} client shared pooled client
 * @returns {ReturnType<typeof betterAuth> | null}
 */
export function createAuth(db, client) {
  if (!db) return null;
  const secret = getAuthSecret();
  if (!secret) return null;

  const baseURL = process.env.BETTER_AUTH_URL?.trim() || undefined;
  const secureCookies =
    isProduction() || (baseURL ? baseURL.toLowerCase().startsWith('https://') : false);

  // Google OAuth is enabled only when both credentials are configured;
  // otherwise the provider is omitted and email/password still works.
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const googleEnabled = Boolean(googleClientId && googleClientSecret);

  return betterAuth({
    database: mongodbAdapter(db, client ? { client } : {}),
    secret,
    ...(baseURL ? { baseURL } : {}),
    trustedOrigins: getClientOrigins(),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      // Assignment policy (upper+lowercase) is enforced by
      // requirePasswordComplexity middleware for sign-up requests.
      minPasswordLength: 6,
      maxPasswordLength: 128,
    },
    ...(googleEnabled
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
            },
          },
        }
      : {}),
    user: {
      additionalFields: {
        role: {
          type: 'string',
          required: false,
          defaultValue: DEFAULT_USER_ROLE,
          // Clients must never supply a role: promoted server-side only.
          input: false,
        },
      },
    },
    session: {
      expiresIn: SESSION_MAX_AGE_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
    },
    advanced: {
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        secure: secureCookies,
      },
    },
  });
}

/** Adapt a Better Auth instance to an Express/Node request handler. */
export function authNodeHandler(auth) {
  return toNodeHandler(auth);
}

export default createAuth;
