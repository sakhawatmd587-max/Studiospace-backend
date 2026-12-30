import { fromNodeHeaders } from 'better-auth/node';
import { ObjectId } from 'mongodb';
import ApiError from '../utils/ApiError.js';
import { DEFAULT_USER_ROLE } from '../constants.js';
import { getAuthSecret } from '../config/auth.js';
import { JWT_COOKIE_NAME, readCookie, verifyJwt } from '../utils/jwt.js';

/**
 * Session / authorization middleware.
 *
 * Identity is ALWAYS derived from the verified Better Auth session
 * (`auth.api.getSession` reads the signed session cookie) — client
 * supplied user ids, emails or roles in bodies/query strings are never
 * trusted for authorization.
 *
 * Legacy mode: when no auth instance is configured (in-memory test
 * suites that call createApp() bare, or a DB-less instance), the
 * middleware marks `req.authConfigured = false` and lets requests
 * through, preserving the pre-auth behaviour exactly. Production
 * startup (src/index.js) logs/exits loudly in that state, and the
 * development server is configured with BETTER_AUTH_SECRET so real
 * requests are fully enforced.
 */

export function normalizeRole(user) {
  const role = user && typeof user.role === 'string' ? user.role.trim().toUpperCase() : '';
  return role === 'HOST' ? 'HOST' : DEFAULT_USER_ROLE;
}

export function sameEmail(a, b) {
  return (
    typeof a === 'string' &&
    typeof b === 'string' &&
    a.trim().toLowerCase() === b.trim().toLowerCase()
  );
}

/** A studio belongs to the user via ownerId (new records) or ownerEmail (seeded/legacy). */
export function isStudioOwner(user, studio) {
  if (!user || !studio) return false;
  if (studio.ownerId && user.id && studio.ownerId === user.id) return true;
  return sameEmail(studio.ownerEmail, user.email);
}

/**
 * Resolve identity from the `studiospace_token` JWT cookie.
 * Signature + expiry are verified; when a Db is available the user is
 * re-read so role/email are always fresh. Returns { user, session: null }
 * or null. Never throws.
 */
async function resolveJwtSession(req, db) {
  const secret = getAuthSecret();
  if (!secret) return null;
  const token = readCookie(req.headers?.cookie, JWT_COOKIE_NAME);
  if (!token) return null;
  const payload = verifyJwt(token, secret);
  if (!payload) return null;
  if (db && typeof db.collection === 'function') {
    try {
      const idFilter =
        typeof payload.sub === 'string' && ObjectId.isValid(payload.sub)
          ? new ObjectId(payload.sub)
          : payload.sub;
      const doc =
        (await db.collection('user').findOne({ _id: idFilter })) ||
        (await db.collection('user').findOne({ _id: payload.sub }));
      if (!doc) return null;
      return {
        user: {
          id: String(doc._id),
          email: doc.email,
          name: doc.name || payload.name || '',
          image: doc.image || null,
          role: normalizeRole(doc),
        },
        session: null,
      };
    } catch {
      return null;
    }
  }
  return {
    user: {
      id: payload.sub,
      email: payload.email,
      name: payload.name || '',
      role: normalizeRole(payload),
    },
    session: null,
  };
}

/**
 * Resolve the verified session for a request.
 * Primary: Better Auth session. Fallback: JWT cookie (when the Better
 * Auth session is absent, e.g. JWT-only clients).
 * Returns { user, session } or null. Never throws for missing/invalid
 * sessions — those are simply "not signed in".
 */
async function resolveSession(auth, req, db = null) {
  if (auth && auth.api && typeof auth.api.getSession === 'function') {
    try {
      const result = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
      if (result && result.user) {
        return {
          user: { ...result.user, role: normalizeRole(result.user) },
          session: result.session || null,
        };
      }
    } catch {
      /* fall through to JWT */
    }
  }
  return resolveJwtSession(req, db);
}

/**
 * Attach req.user / req.session / req.authConfigured.
 * Must run before requireAuth/requireRole and before controllers that
 * read the session identity.
 */
function attachSession(auth, db = null) {
  return async (req, res, next) => {
    try {
      req.authConfigured = Boolean(auth);
      if (!auth) {
        req.user = null;
        req.session = null;
        return next();
      }
      const resolved = await resolveSession(auth, req, db);
      req.user = resolved ? resolved.user : null;
      req.session = resolved ? resolved.session : null;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function requireAuth(auth) {
  return async (req, res, next) => {
    if (!auth) return next(); // legacy/test mode: no auth instance configured
    if (req.user === undefined) {
      // attachSession did not run first; resolve defensively.
      const resolved = await resolveSession(auth, req);
      req.user = resolved ? resolved.user : null;
      req.session = resolved ? resolved.session : null;
    }
    req.authConfigured = true;
    if (!req.user) {
      return next(ApiError.unauthorized('You must be signed in to perform this action'));
    }
    return next();
  };
}

function requireRole(auth, role) {
  const required = String(role).toUpperCase();
  return async (req, res, next) => {
    if (!auth) return next(); // legacy/test mode
    await requireAuth(auth)(req, res, (err) => {
      if (err) return next(err);
      if (!req.user || normalizeRole(req.user) !== required) {
        return next(
          ApiError.forbidden(
            required === 'HOST'
              ? 'Only HOST accounts can perform this action. Become a host first (see Host Your Space).'
              : `This action requires the ${required} role`
          )
        );
      }
      return next();
    });
  };
}

/**
 * Password policy for email/password sign-up: at least 6 characters with
 * at least one uppercase and one lowercase letter. Runs before the
 * Better Auth handler (which reads the pre-parsed body), so weak
 * passwords are rejected server-side regardless of the client.
 */
function passwordMeetsPolicy(password) {
  return (
    typeof password === 'string' &&
    password.length >= 6 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password)
  );
}

function requirePasswordComplexity(req, res, next) {
  // Consume the raw body ourselves; Better Auth's node adapter falls
  // back to req.body when the stream is already read.
  const chunks = [];
  req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
  req.on('end', () => {
    let parsed = null;
    try {
      parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    } catch {
      parsed = null;
    }
    if (!parsed || typeof parsed !== 'object') {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters and include uppercase and lowercase letters',
      });
    }
    req.body = parsed;
    if (!passwordMeetsPolicy(parsed.password)) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters and include at least one uppercase and one lowercase letter',
      });
    }
    return next();
  });
  req.on('error', () => {
    if (!res.headersSent) {
      res.status(400).json({ success: false, message: 'Invalid request body' });
    }
  });
}

export { attachSession, requireAuth, requireRole, resolveSession, passwordMeetsPolicy, requirePasswordComplexity };
