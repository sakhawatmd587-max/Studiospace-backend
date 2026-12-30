import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Minimal HS256 JSON Web Tokens (no extra dependency).
 *
 * Better Auth remains the primary session system (opaque session token
 * cookie + DB sessions). In addition, successful email/password
 * sign-in/sign-up responses carry a `studiospace_token` JWT in an
 * httpOnly cookie so JWT-based clients/verifiers can authenticate too.
 * Protected endpoints accept either credential; the JWT is verified
 * (signature + expiry) server-side on every request.
 */
export const JWT_COOKIE_NAME = 'studiospace_token';
const JWT_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days, matches session lifetime

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(segment) {
  const padded = segment.replaceAll('-', '+').replaceAll('_', '/');
  return Buffer.from(padded, 'base64').toString('utf8');
}

function hmac(data, secret) {
  return base64Url(createHmac('sha256', String(secret)).update(data).digest());
}

/**
 * @param {{ sub: string, email: string, name?: string, role?: string }} claims
 * @param {string} secret HMAC secret (BETTER_AUTH_SECRET)
 * @param {{ nowSeconds?: number, ttlSeconds?: number }} [options]
 */
export function signJwt(claims, secret, options = {}) {
  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = options.ttlSeconds ?? JWT_TTL_SECONDS;
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      sub: claims.sub,
      email: claims.email,
      ...(claims.name ? { name: claims.name } : {}),
      role: claims.role || 'USER',
      iat: now,
      exp: now + ttl,
    })
  );
  const unsigned = `${header}.${payload}`;
  return `${unsigned}.${hmac(unsigned, secret)}`;
}

/**
 * Verify signature + expiry. Returns the payload or null (never throws).
 * @param {string} token
 * @param {string} secret
 * @param {{ nowSeconds?: number }} [options]
 */
export function verifyJwt(token, secret, options = {}) {
  if (!token || typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerSeg, payloadSeg, signature] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecode(headerSeg));
    payload = JSON.parse(base64UrlDecode(payloadSeg));
  } catch {
    return null;
  }
  if (!header || header.alg !== 'HS256') return null;
  const expected = hmac(`${headerSeg}.${payloadSeg}`, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= now) return null;
  if (!payload.sub || !payload.email) return null;
  return payload;
}

/** Serialise the JWT session cookie (httpOnly; Secure on HTTPS/production). */
export function serializeJwtCookie(token, { secure = false } = {}) {
  const parts = [
    `${JWT_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${JWT_TTL_SECONDS}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function serializeJwtCookieClear({ secure = false } = {}) {
  const parts = [
    `${JWT_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

/** Extract a cookie value (decoded) from a raw Cookie header. */
export function readCookie(cookieHeader, name) {
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      const raw = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}

export { JWT_TTL_SECONDS };
