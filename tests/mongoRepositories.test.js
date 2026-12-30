import request from 'supertest';
import createApp from '../src/app.js';
import {
  connectDatabase,
  closeDatabase,
  getClient,
  ensureIndexes,
  pingDatabase,
  INDEX_SPECS,
} from '../src/config/database.js';
import MongoStudioRepository from '../src/repositories/mongoStudioRepository.js';
import MongoBookingRepository from '../src/repositories/mongoBookingRepository.js';
import { seedDemoDataIfEmpty } from '../src/services/seedService.js';
import { validStudioPayload, validBookingPayload, futureDate } from './helpers.js';

/**
 * MongoDB integration tests.
 *
 * Run ONLY when MONGODB_TEST_URI is set, against a dedicated test
 * database (default name "studiospace-test" — never the application
 * database). They are safely skipped otherwise, while all in-memory
 * tests keep running. Example local run:
 *   MONGODB_TEST_URI=mongodb://127.0.0.1:27017/studiospace-test npm test
 */
const TEST_URI = process.env.MONGODB_TEST_URI;
const TEST_DB_NAME = process.env.MONGODB_TEST_DB_NAME || 'studiospace-test';
const APP_DB_NAME = process.env.MONGODB_DB_NAME || 'studiospace';
const describeMongo = TEST_URI ? describe : describe.skip;

describeMongo('MongoDB repositories & API integration (test database)', () => {
  let db;

  beforeAll(async () => {
    // Safety rails: refuse to run against anything that looks like the
    // real application database.
    if (TEST_DB_NAME === APP_DB_NAME) {
      throw new Error(
        `Refusing to run MongoDB tests: test DB "${TEST_DB_NAME}" equals the application DB. Use a separate *_test database via MONGODB_TEST_URI / MONGODB_TEST_DB_NAME.`
      );
    }
    if (!/test/i.test(TEST_DB_NAME)) {
      throw new Error(
        `Refusing to run MongoDB tests: test DB name "${TEST_DB_NAME}" must contain "test".`
      );
    }
    db = await connectDatabase({ uri: TEST_URI, dbName: TEST_DB_NAME });
    // Clean ONLY this dedicated test database, then recreate indexes.
    await db.dropDatabase();
    await ensureIndexes(db);
  }, 60000);

  afterAll(async () => {
    if (db) {
      await db.dropDatabase().catch(() => undefined);
    }
    await closeDatabase();
  }, 60000);

  beforeEach(async () => {
    await db.collection('studios').deleteMany({});
    await db.collection('bookings').deleteMany({});
  });

  function appWithMongo() {
    return createApp({ db, mongoClient: getClient() });
  }

  it('connects, pings, and reports the selected test database', async () => {
    expect(db.databaseName).toBe(TEST_DB_NAME);
    await expect(pingDatabase()).resolves.toBe(true);
  });

  it('creates the expected indexes on studios and bookings', async () => {
    const studiosIndexes = (await db.collection('studios').indexes()).map((i) => i.name);
    const bookingsIndexes = (await db.collection('bookings').indexes()).map((i) => i.name);
    for (const spec of INDEX_SPECS.filter((s) => s.collection === 'studios')) {
      expect(studiosIndexes).toContain(spec.options.name);
    }
    for (const spec of INDEX_SPECS.filter((s) => s.collection === 'bookings')) {
      expect(bookingsIndexes).toContain(spec.options.name);
    }
  });

  it('studio repository: create/read/update/delete without leaking _id', async () => {
    const repo = new MongoStudioRepository(db);
    const created = await repo.create({
      id: 'mongo-studio-1',
      ...validStudioPayload({ title: 'Mongo Studio' }),
      rating: 4.2,
      reviews: [{ id: 'r1', author: 'A', rating: 5, comment: 'Great', createdAt: new Date().toISOString() }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    expect(created.id).toBe('mongo-studio-1');
    expect(created._id).toBeUndefined();

    const fetched = await repo.findById('mongo-studio-1');
    expect(fetched.title).toBe('Mongo Studio');
    expect(fetched.reviews).toHaveLength(1);

    expect(await repo.findById('missing-id')).toBeNull();
    expect((await repo.findByOwnerEmail('OWNER@TESTING.EXAMPLE.COM')).length).toBe(1);

    const updated = await repo.update('mongo-studio-1', { hourlyRate: 99 });
    expect(updated.hourlyRate).toBe(99);
    expect(updated._id).toBeUndefined();

    expect(await repo.remove('mongo-studio-1')).toBe(true);
    expect(await repo.findById('mongo-studio-1')).toBeNull();
    expect(await repo.remove('mongo-studio-1')).toBe(false);
  });

  it('booking repository: overlap-aware confirmed lookup', async () => {
    const bookings = new MongoBookingRepository(db, getClient());
    const date = futureDate(30);
    await bookings.create({
      id: 'mongo-booking-1',
      studioId: 's1',
      studioTitle: 'S1',
      studioImage: '',
      customerName: 'C',
      customerEmail: 'c@example.com',
      ownerEmail: 'o@example.com',
      bookingDate: date,
      startTime: '10:00',
      endTime: '12:00',
      totalHours: 2,
      hourlyRate: 50,
      securityDeposit: 100,
      totalAmount: 200,
      status: 'Confirmed',
      createdAt: new Date().toISOString(),
    });

    const overlapping = await bookings.findConfirmedBookingsForStudioDate({
      studioId: 's1',
      bookingDate: date,
      startTime: '11:00',
      endTime: '13:00',
    });
    expect(overlapping.map((b) => b.id)).toEqual(['mongo-booking-1']);

    const touching = await bookings.findConfirmedBookingsForStudioDate({
      studioId: 's1',
      bookingDate: date,
      startTime: '12:00',
      endTime: '13:00',
    });
    expect(touching).toEqual([]);
  });

  it('HTTP API compatibility over MongoDB: studio CRUD, filtering, sorting', async () => {
    const app = appWithMongo();

    const created = await request(app)
      .post('/api/studios')
      .send(validStudioPayload({ title: 'Mongo HTTP Studio', hourlyRate: 42 }));
    expect(created.status).toBe(201);
    expect(created.body.success).toBe(true);
    expect(created.body.data.title).toBe('Mongo HTTP Studio');
    expect(created.body.data._id).toBeUndefined();
    const studioId = created.body.data.id;

    const one = await request(app).get(`/api/studios/${studioId}`);
    expect(one.status).toBe(200);
    expect(one.body.data.id).toBe(studioId);
    expect(one.body.data._id).toBeUndefined();

    await request(app)
      .post('/api/studios')
      .send(validStudioPayload({ title: 'Cheap Mongo Studio', hourlyRate: 10, location: 'Denver, CO' }));

    const filtered = await request(app).get('/api/studios?location=Denver&sort=price-asc');
    expect(filtered.status).toBe(200);
    expect(filtered.body.pagination.total).toBe(1);
    expect(filtered.body.data[0].title).toBe('Cheap Mongo Studio');

    const sorted = await request(app).get('/api/studios?sort=price-asc&limit=100');
    expect(sorted.body.data.map((s) => s.hourlyRate)).toEqual([10, 42]);

    const patched = await request(app)
      .patch(`/api/studios/${studioId}`)
      .send({ hourlyRate: 77 });
    expect(patched.status).toBe(200);
    expect(patched.body.data.hourlyRate).toBe(77);
    // Untouched fields preserved through MongoDB update.
    expect(patched.body.data.securityDeposit).toBe(100);

    const removed = await request(app).delete(`/api/studios/${studioId}`);
    expect(removed.status).toBe(200);
    const gone = await request(app).get(`/api/studios/${studioId}`);
    expect(gone.status).toBe(404);
  });

  it('HTTP bookings over MongoDB: totals, transitions, cancellation, double-booking', async () => {
    const app = appWithMongo();
    const studioRes = await request(app)
      .post('/api/studios')
      .send(validStudioPayload({ hourlyRate: 50, securityDeposit: 100 }));
    const studioId = studioRes.body.data.id;
    const date = futureDate(31);

    const first = await request(app)
      .post('/api/bookings')
      .send(validBookingPayload(studioId, { bookingDate: date, startTime: '10:00', endTime: '12:00' }));
    expect(first.status).toBe(201);
    expect(first.body.data.status).toBe('Pending');
    expect(first.body.data.totalAmount).toBe(200); // 2h*50 + 100 deposit
    expect(first.body.data._id).toBeUndefined();

    const confirmed = await request(app)
      .patch(`/api/bookings/${first.body.data.id}/status`)
      .send({ status: 'Confirmed' });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.status).toBe('Confirmed');

    // Overlapping a Confirmed booking is rejected.
    const overlapping = await request(app)
      .post('/api/bookings')
      .send(validBookingPayload(studioId, { bookingDate: date, startTime: '11:00', endTime: '13:00' }));
    expect(overlapping.status).toBe(409);
    expect(overlapping.body.message).toMatch(/already booked/i);

    // Two overlapping Pending bookings: confirming the second is rejected.
    const p1 = await request(app)
      .post('/api/bookings')
      .send(validBookingPayload(studioId, { bookingDate: futureDate(32), startTime: '09:00', endTime: '10:00' }));
    const p2 = await request(app)
      .post('/api/bookings')
      .send(
        validBookingPayload(studioId, {
          bookingDate: futureDate(32),
          startTime: '09:30',
          endTime: '10:30',
          customerEmail: 'second@example.com',
        })
      );
    await request(app)
      .patch(`/api/bookings/${p1.body.data.id}/status`)
      .send({ status: 'Confirmed' });
    const confirmSecond = await request(app)
      .patch(`/api/bookings/${p2.body.data.id}/status`)
      .send({ status: 'Confirmed' });
    expect(confirmSecond.status).toBe(409);

    // Cancel works for Pending, not for Confirmed.
    const cancelled = await request(app).patch(`/api/bookings/${p2.body.data.id}/cancel`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('Cancelled');
    const cancelConfirmed = await request(app).patch(`/api/bookings/${first.body.data.id}/cancel`);
    expect(cancelConfirmed.status).toBe(409);

    // Invalid transition still rejected.
    const skip = await request(app)
      .patch(`/api/bookings/${p2.body.data.id}/status`)
      .send({ status: 'Completed' });
    expect(skip.status).toBe(409);

    // Health reports MongoDB.
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.data.database).toBe('mongodb');
  });

  it('seeding is idempotent and data persists across disconnect/reconnect', async () => {
    const studioRepository = new MongoStudioRepository(db);
    const bookingRepository = new MongoBookingRepository(db, getClient());

    const first = await seedDemoDataIfEmpty({ studioRepository, bookingRepository });
    expect(first.studiosSeeded).toBe(10);
    expect(first.bookingsSeeded).toBe(5);
    expect(await studioRepository.count()).toBe(10);
    expect(await bookingRepository.count()).toBe(5);
    // Seed ids preserved as string _ids.
    expect((await studioRepository.findById('seed-studio-1'))?.title).toMatch(/Lumina/);

    // A customer-created record must survive later seeding runs.
    await studioRepository.create({
      id: 'customer-created-1',
      ...validStudioPayload({ title: 'Keep Me Studio' }),
      rating: 0,
      reviews: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const second = await seedDemoDataIfEmpty({ studioRepository, bookingRepository });
    expect(second.studiosSeeded).toBe(0);
    expect(second.bookingsSeeded).toBe(0);
    expect(await studioRepository.count()).toBe(11);
    expect(await bookingRepository.count()).toBe(5);
    expect((await studioRepository.findById('customer-created-1'))?.title).toBe('Keep Me Studio');

    // Persistence: disconnect and reconnect to the same test database.
    await closeDatabase();
    db = await connectDatabase({ uri: TEST_URI, dbName: TEST_DB_NAME });
    const reconnectedStudios = new MongoStudioRepository(db);
    expect(await reconnectedStudios.count()).toBe(11);
    expect((await reconnectedStudios.findById('seed-studio-1'))?.title).toMatch(/Lumina/);
  }, 60000);
});
