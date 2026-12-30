import request from 'supertest';
import createApp from '../src/app.js';
import { createAuth, getAuthSecret } from '../src/config/auth.js';

const TEST_SECRET = 'test-secret-that-is-long-enough-for-tests-0123456789';

function stubCollection() {
  return {
    createIndex: async () => {},
    findOne: async () => null,
    find: () => ({
      toArray: async () => [],
      sort() {
        return this;
      },
    }),
    insertOne: async () => ({ insertedId: 'stub-id' }),
    updateOne: async () => ({}),
    deleteOne: async () => ({}),
    countDocuments: async () => 0,
  };
}

describe('Better Auth integration', () => {
  const savedSecret = process.env.BETTER_AUTH_SECRET;

  afterEach(() => {
    if (savedSecret === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = savedSecret;
  });

  it('createAuth returns null without a Db or without BETTER_AUTH_SECRET', () => {
    delete process.env.BETTER_AUTH_SECRET;
    expect(getAuthSecret()).toBeNull();
    expect(createAuth(null, null)).toBeNull();
    expect(createAuth({ collection: () => stubCollection() }, null)).toBeNull();

    process.env.BETTER_AUTH_SECRET = TEST_SECRET;
    expect(getAuthSecret()).toBe(TEST_SECRET);
    expect(createAuth(null, null)).toBeNull();
  });

  it('serves a consistent 503 envelope under /api/auth/* when auth is not configured', async () => {
    delete process.env.BETTER_AUTH_SECRET;
    const app = createApp();
    const res = await request(app).get('/api/auth/ok');
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/not configured/i);
  });

  it('mounts the Better Auth handler when a Db and secret are configured', async () => {
    process.env.BETTER_AUTH_SECRET = TEST_SECRET;
    const fakeDb = {
      collection: () => stubCollection(),
      command: async () => ({ ok: 1 }),
    };
    const app = createApp({ db: fakeDb, mongoClient: null });

    const ok = await request(app).get('/api/auth/ok');
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ ok: true });

    // Existing API behaviour is unaffected by the auth mount.
    const studios = await request(app).get('/api/studios');
    // Fake Db repositories cannot list real documents; any structured
    // response (even an error envelope from the fake driver surface)
    // proves routing survived. The authoritative behaviour is covered
    // by the in-memory and Mongo integration suites.
    expect(studios.body).toBeDefined();
    expect(typeof studios.body.success).toBe('boolean');
  });
});
