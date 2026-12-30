import request from 'supertest';
import createApp from '../src/app.js';
import { validStudioPayload, validBookingPayload, PNG_BUFFER } from './helpers.js';

/**
 * Authorization tests. A fake Better Auth instance is injected whose
 * `api.getSession` resolves the session from an `x-test-session` header
 * (JSON: { user: { id, name, email, role } }). This exercises the real
 * middleware/controllers: identity is taken from the session, never
 * from request bodies or query strings. No session header = signed out.
 */
function fakeAuth() {
  return {
    api: {
      getSession: async ({ headers }) => {
        const raw =
          headers && typeof headers.get === 'function'
            ? headers.get('x-test-session')
            : null;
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

const HOST = {
  user: { id: 'host-1', name: 'Host One', email: 'host1@example.com', role: 'HOST' },
};
const OTHER_HOST = {
  user: { id: 'host-2', name: 'Host Two', email: 'host2@example.com', role: 'HOST' },
};
const USER = {
  user: { id: 'user-1', name: 'User One', email: 'user1@example.com', role: 'USER' },
};

function asSession(value) {
  return JSON.stringify(value);
}

describe('Authorization (fake Better Auth session)', () => {
  let app;
  beforeEach(() => {
    app = createApp({ auth: fakeAuth() });
  });

  async function createStudioAsHost(overrides = {}) {
    const res = await request(app)
      .post('/api/studios')
      .set('x-test-session', asSession(HOST))
      // Deliberately wrong client-supplied identity: server must override.
      .send(
        validStudioPayload({
          ownerName: 'Spoofed Name',
          ownerEmail: 'spoofed@example.com',
          ...overrides,
        })
      );
    expect(res.status).toBe(201);
    return res.body.data;
  }

  it('rejects studio creation when signed out (401) and for USER role (403)', async () => {
    const anon = await request(app)
      .post('/api/studios')
      .send(validStudioPayload());
    expect(anon.status).toBe(401);

    const asUser = await request(app)
      .post('/api/studios')
      .set('x-test-session', asSession(USER))
      .send(validStudioPayload());
    expect(asUser.status).toBe(403);
  });

  it('HOST creates a studio owned by the session identity, ignoring client owner fields', async () => {
    const studio = await createStudioAsHost();
    expect(studio.ownerEmail).toBe('host1@example.com');
    expect(studio.ownerName).toBe('Host One');
    expect(studio.ownerId).toBe('host-1');
  });

  it('only the owning HOST can update or delete a studio', async () => {
    const studio = await createStudioAsHost();

    const otherHostPatch = await request(app)
      .patch(`/api/studios/${studio.id}`)
      .set('x-test-session', asSession(OTHER_HOST))
      .send({ hourlyRate: 999 });
    expect(otherHostPatch.status).toBe(403);

    const otherHostDelete = await request(app)
      .delete(`/api/studios/${studio.id}`)
      .set('x-test-session', asSession(OTHER_HOST));
    expect(otherHostDelete.status).toBe(403);

    const ownPatch = await request(app)
      .patch(`/api/studios/${studio.id}`)
      .set('x-test-session', asSession(HOST))
      // Ownership transfer attempt must be stripped.
      .send({ hourlyRate: 60, ownerEmail: 'host2@example.com' });
    expect(ownPatch.status).toBe(200);
    expect(ownPatch.body.data.hourlyRate).toBe(60);
    expect(ownPatch.body.data.ownerEmail).toBe('host1@example.com');

    const ownDelete = await request(app)
      .delete(`/api/studios/${studio.id}`)
      .set('x-test-session', asSession(HOST));
    expect(ownDelete.status).toBe(200);
  });

  it('GET /api/studios/mine uses the session email and ignores ?ownerEmail=', async () => {
    await createStudioAsHost();
    const res = await request(app)
      .get('/api/studios/mine?ownerEmail=maya@lumina.studio')
      .set('x-test-session', asSession(HOST));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].ownerEmail).toBe('host1@example.com');

    const anon = await request(app).get('/api/studios/mine');
    expect(anon.status).toBe(401);
  });

  it('booking creation requires a session and uses the session customer identity', async () => {
    const studio = await createStudioAsHost();

    const anon = await request(app)
      .post('/api/bookings')
      .send(validBookingPayload(studio.id));
    expect(anon.status).toBe(401);

    const created = await request(app)
      .post('/api/bookings')
      .set('x-test-session', asSession(USER))
      .send(
        validBookingPayload(studio.id, {
          customerName: 'Impersonator',
          customerEmail: 'victim@example.com',
        })
      );
    expect(created.status).toBe(201);
    expect(created.body.data.customerEmail).toBe('user1@example.com');
    expect(created.body.data.customerName).toBe('User One');
    expect(created.body.data.ownerEmail).toBe('host1@example.com');
    return studio;
  });

  it('a host cannot book their own studio', async () => {
    const studio = await createStudioAsHost();
    const res = await request(app)
      .post('/api/bookings')
      .set('x-test-session', asSession(HOST))
      .send(validBookingPayload(studio.id));
    expect(res.status).toBe(403);
  });

  it('booking list and detail are scoped to customer or studio owner', async () => {
    const studio = await createStudioAsHost();
    const created = await request(app)
      .post('/api/bookings')
      .set('x-test-session', asSession(USER))
      .send(validBookingPayload(studio.id));
    expect(created.status).toBe(201);
    const bookingId = created.body.data.id;

    const asCustomer = await request(app)
      .get(`/api/bookings/${bookingId}`)
      .set('x-test-session', asSession(USER));
    expect(asCustomer.status).toBe(200);

    const asOwner = await request(app)
      .get(`/api/bookings/${bookingId}`)
      .set('x-test-session', asSession(HOST));
    expect(asOwner.status).toBe(200);

    const asStranger = await request(app)
      .get(`/api/bookings/${bookingId}`)
      .set('x-test-session', asSession(OTHER_HOST));
    expect(asStranger.status).toBe(403);

    const listAsStranger = await request(app)
      .get('/api/bookings?limit=100')
      .set('x-test-session', asSession(OTHER_HOST));
    expect(listAsStranger.status).toBe(200);
    expect(
      listAsStranger.body.data.some((b) => b.id === bookingId)
    ).toBe(false);
  });

  it('only the studio host can approve/reject via status; customer can cancel own Pending booking', async () => {
    const studio = await createStudioAsHost();
    const created = await request(app)
      .post('/api/bookings')
      .set('x-test-session', asSession(USER))
      .send(validBookingPayload(studio.id));
    const bookingId = created.body.data.id;

    const customerApproves = await request(app)
      .patch(`/api/bookings/${bookingId}/status`)
      .set('x-test-session', asSession(USER))
      .send({ status: 'Confirmed' });
    expect(customerApproves.status).toBe(403);

    const strangerCancels = await request(app)
      .patch(`/api/bookings/${bookingId}/cancel`)
      .set('x-test-session', asSession(OTHER_HOST));
    expect(strangerCancels.status).toBe(403);

    const hostApproves = await request(app)
      .patch(`/api/bookings/${bookingId}/status`)
      .set('x-test-session', asSession(HOST))
      .send({ status: 'Confirmed' });
    expect(hostApproves.status).toBe(200);
    expect(hostApproves.body.data.status).toBe('Confirmed');

    // Fresh pending booking the customer can cancel themselves.
    const second = await request(app)
      .post('/api/bookings')
      .set('x-test-session', asSession(USER))
      .send(
        validBookingPayload(studio.id, { startTime: '14:00', endTime: '15:00' })
      );
    expect(second.status).toBe(201);
    const customerCancels = await request(app)
      .patch(`/api/bookings/${second.body.data.id}/cancel`)
      .set('x-test-session', asSession(USER));
    expect(customerCancels.status).toBe(200);
    expect(customerCancels.body.data.status).toBe('Cancelled');
  });

  it('image upload requires HOST role', async () => {
    const anon = await request(app)
      .post('/api/uploads/image')
      .attach('image', PNG_BUFFER, { filename: 'x.png', contentType: 'image/png' });
    expect(anon.status).toBe(401);

    const asUser = await request(app)
      .post('/api/uploads/image')
      .set('x-test-session', asSession(USER))
      .attach('image', PNG_BUFFER, { filename: 'x.png', contentType: 'image/png' });
    expect(asUser.status).toBe(403);

    // HOST passes the gate (ImgBB key unset on this app -> clear 503, not 401/403).
    const asHost = await request(app)
      .post('/api/uploads/image')
      .set('x-test-session', asSession(HOST))
      .attach('image', PNG_BUFFER, { filename: 'x.png', contentType: 'image/png' });
    expect(asHost.status).toBe(503);
  });
});

describe('HOST promotion (admin-gated)', () => {
  const savedEmails = process.env.ADMIN_EMAILS;
  const savedSecret = process.env.ADMIN_SECRET;

  afterEach(() => {
    if (savedEmails === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = savedEmails;
    if (savedSecret === undefined) delete process.env.ADMIN_SECRET;
    else process.env.ADMIN_SECRET = savedSecret;
  });

  function appWithFakeDb() {
    const updates = [];
    const fakeDb = {
      collection: () => ({
        updateOne: async (filter, update) => {
          updates.push({ filter, update });
          return { matchedCount: 1, modifiedCount: 1 };
        },
        createIndex: async () => {},
        findOne: async () => null,
        find: () => ({ toArray: async () => [], sort() { return this; } }),
        insertOne: async () => ({ insertedId: 'x' }),
        deleteOne: async () => ({}),
        countDocuments: async () => 0,
      }),
      command: async () => ({ ok: 1 }),
    };
    return { app: createApp({ db: fakeDb, mongoClient: null, auth: fakeAuth() }), updates };
  }

  it('refuses promotion without any admin credential, even when signed in', async () => {
    delete process.env.ADMIN_EMAILS;
    delete process.env.ADMIN_SECRET;
    const { app, updates } = appWithFakeDb();
    const res = await request(app)
      .post('/api/users/promote-to-host')
      .set('x-test-session', asSession(USER))
      .send({});
    expect(res.status).toBe(403);
    expect(updates).toHaveLength(0);
  });

  it('promotes when the session email is allowlisted in ADMIN_EMAILS', async () => {
    process.env.ADMIN_EMAILS = 'user1@example.com';
    delete process.env.ADMIN_SECRET;
    const { app, updates } = appWithFakeDb();
    const res = await request(app)
      .post('/api/users/promote-to-host')
      .set('x-test-session', asSession(USER))
      .send({});
    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('HOST');
    expect(updates).toHaveLength(1);
    expect(updates[0].update.$set.role).toBe('HOST');
  });

  it('promotes when a valid x-admin-token is presented', async () => {
    delete process.env.ADMIN_EMAILS;
    process.env.ADMIN_SECRET = 'admin-token-for-test';
    const { app } = appWithFakeDb();
    const res = await request(app)
      .post('/api/users/promote-to-host')
      .set('x-test-session', asSession(USER))
      .set('x-admin-token', 'admin-token-for-test')
      .send({});
    expect(res.status).toBe(200);
  });

  it('requires sign-in for promotion and /me', async () => {
    const { app } = appWithFakeDb();
    const promote = await request(app).post('/api/users/promote-to-host').send({});
    expect(promote.status).toBe(401);
    const me = await request(app).get('/api/users/me');
    expect(me.status).toBe(401);
  });
});
