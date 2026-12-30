import request from 'supertest';
import createApp from '../src/app.js';
import { signJwt, verifyJwt, JWT_COOKIE_NAME } from '../src/utils/jwt.js';
import { validStudioPayload } from './helpers.js';

const SECRET = 'jwt-test-secret-at-least-32-characters-long';

function fakeAuth() {
  return {
    api: {
      getSession: async ({ headers }) => {
        const raw =
          headers && typeof headers.get === 'function' ? headers.get('x-test-session') : null;
        if (!raw) return null;
        try {
          const parsed = JSON.parse(raw);
          return parsed && parsed.user ? parsed : null;
        } catch {
          return null;
        }
      },
    },
  };
}

describe('JWT utils (HS256)', () => {
  it('signs and verifies a token round-trip', () => {
    const token = signJwt({ sub: 'u1', email: 'a@b.com', name: 'A B', role: 'HOST' }, SECRET);
    expect(token.split('.')).toHaveLength(3);
    const payload = verifyJwt(token, SECRET);
    expect(payload).toMatchObject({ sub: 'u1', email: 'a@b.com', role: 'HOST' });
    expect(payload.exp).toBeGreaterThan(payload.iat);
  });

  it('rejects tampered, wrong-secret, malformed and expired tokens', () => {
    const token = signJwt({ sub: 'u1', email: 'a@b.com' }, SECRET);
    const [h, p, s] = token.split('.');
    expect(verifyJwt(`${h}.${p}.${s}x`, SECRET)).toBeNull();
    expect(verifyJwt(token, 'another-secret')).toBeNull();
    expect(verifyJwt('not-a-jwt', SECRET)).toBeNull();
    const expired = signJwt({ sub: 'u1', email: 'a@b.com' }, SECRET, {
      nowSeconds: 1000,
      ttlSeconds: 10,
    });
    expect(verifyJwt(expired, SECRET, { nowSeconds: 2000 })).toBeNull();
  });
});

describe('JWT cookie authentication on protected endpoints', () => {
  const savedSecret = process.env.BETTER_AUTH_SECRET;
  beforeAll(() => {
    process.env.BETTER_AUTH_SECRET = SECRET;
  });
  afterAll(() => {
    if (savedSecret === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = savedSecret;
  });

  function jwtCookie(claims, options) {
    return `${JWT_COOKIE_NAME}=${signJwt(claims, SECRET, options)}`;
  }

  it('accepts a valid JWT cookie instead of a Better Auth session', async () => {
    const app = createApp({ auth: fakeAuth() });
    const res = await request(app)
      .post('/api/studios')
      .set('Cookie', jwtCookie({ sub: 'host-9', email: 'host9@example.com', name: 'Host Nine', role: 'HOST' }))
      .send(validStudioPayload({ ownerName: 'Spoof', ownerEmail: 'spoof@example.com' }));
    expect(res.status).toBe(201);
    expect(res.body.data.ownerEmail).toBe('host9@example.com');
    expect(res.body.data.ownerId).toBe('host-9');
  });

  it('enforces role from JWT claims (USER cannot create studios)', async () => {
    const app = createApp({ auth: fakeAuth() });
    const res = await request(app)
      .post('/api/studios')
      .set('Cookie', jwtCookie({ sub: 'u-1', email: 'u1@example.com', role: 'USER' }))
      .send(validStudioPayload());
    expect(res.status).toBe(403);
  });

  it('rejects tampered JWT cookies with 401', async () => {
    const app = createApp({ auth: fakeAuth() });
    const good = signJwt({ sub: 'host-9', email: 'host9@example.com', role: 'HOST' }, SECRET);
    const tampered = `${good.slice(0, -2)}aa`;
    const res = await request(app)
      .post('/api/studios')
      .set('Cookie', `${JWT_COOKIE_NAME}=${tampered}`)
      .send(validStudioPayload());
    expect(res.status).toBe(401);
  });
});

describe('Password complexity on sign-up', () => {
  it('rejects passwords without uppercase/lowercase or under 6 chars before Better Auth', async () => {
    const app = createApp({ auth: fakeAuth() });
    for (const password of ['abcdef', 'ABCDEF1', 'Ab1', '123456']) {
      const res = await request(app)
        .post('/api/auth/sign-up/email')
        .set('Origin', 'http://localhost:3000')
        .send({ name: 'Test User', email: 'pw@example.com', password });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/uppercase.*lowercase/i);
    }
  });
});
