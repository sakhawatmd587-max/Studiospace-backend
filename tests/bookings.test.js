import request from 'supertest';
import createApp from '../src/app.js';
import {
  validStudioPayload,
  validBookingPayload,
  futureDate,
} from './helpers.js';

describe('Bookings API', () => {
  let app;
  beforeEach(() => {
    app = createApp();
  });

  async function createStudio(overrides = {}) {
    const res = await request(app)
      .post('/api/studios')
      .send(validStudioPayload(overrides));
    expect(res.status).toBe(201);
    return res.body.data;
  }

  async function createBooking(studioId, overrides = {}) {
    return request(app)
      .post('/api/bookings')
      .send(validBookingPayload(studioId, overrides));
  }

  async function createBookingOk(studioId, overrides = {}) {
    const res = await createBooking(studioId, overrides);
    expect(res.status).toBe(201);
    return res.body.data;
  }

  async function setStatus(id, status) {
    return request(app).patch(`/api/bookings/${id}/status`).send({ status });
  }

  it('creates a Pending booking with server-calculated totals', async () => {
    const studio = await createStudio({ hourlyRate: 50, securityDeposit: 100 });
    const booking = await createBookingOk(studio.id, {
      startTime: '10:00',
      endTime: '12:30',
    });

    expect(booking.status).toBe('Pending');
    expect(booking.studioTitle).toBe(studio.title);
    expect(booking.studioImage).toBe(studio.image);
    expect(booking.ownerEmail).toBe(studio.ownerEmail);
    expect(booking.totalHours).toBe(2.5);
    expect(booking.hourlyRate).toBe(50);
    expect(booking.securityDeposit).toBe(100);
    // 2.5 * 50 + 100 deposit (charged once) = 225
    expect(booking.totalAmount).toBe(225);
    expect(booking.createdAt).toBeTruthy();
  });

  it('does not trust client-supplied totals or status', async () => {
    const studio = await createStudio({ hourlyRate: 40, securityDeposit: 0 });
    const booking = await createBookingOk(studio.id, {
      startTime: '09:00',
      endTime: '10:00',
      totalHours: 999,
      hourlyRate: 1,
      totalAmount: 1,
      status: 'Confirmed',
    });
    expect(booking.totalHours).toBe(1);
    expect(booking.hourlyRate).toBe(40);
    expect(booking.totalAmount).toBe(40);
    expect(booking.status).toBe('Pending');
  });

  it('rejects bookings for a missing studio and invalid booking data', async () => {
    const studio = await createStudio();

    const missingStudio = await createBooking('no-such-studio');
    expect(missingStudio.status).toBe(404);

    const cases = [
      { customerName: '' },
      { customerEmail: 'not-an-email' },
      { bookingDate: '28-12-2026' },
      { bookingDate: '2026-02-31' },
      { bookingDate: futureDate(-1) },
      { startTime: '25:00' },
      { endTime: '9am' },
      { startTime: '12:00', endTime: '12:00' },
      { startTime: '12:00', endTime: '11:00' },
    ];
    for (const overrides of cases) {
      const res = await createBooking(studio.id, overrides);
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    }

    const noStudioId = await request(app)
      .post('/api/bookings')
      .send(validBookingPayload(''));
    expect(noStudioId.status).toBe(400);
  });

  it('gets a single booking and 404s for a missing id', async () => {
    const studio = await createStudio();
    const booking = await createBookingOk(studio.id);

    const res = await request(app).get(`/api/bookings/${booking.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(booking.id);

    const missing = await request(app).get('/api/bookings/no-such-booking');
    expect(missing.status).toBe(404);
  });

  it('lists bookings filtered by customerEmail, ownerEmail, studioId and status', async () => {
    const studio = await createStudio();
    await createBookingOk(studio.id, { customerEmail: 'filter-me@example.com' });

    const byCustomer = await request(app).get(
      '/api/bookings?customerEmail=filter-me@example.com'
    );
    expect(byCustomer.status).toBe(200);
    expect(byCustomer.body.pagination.total).toBe(1);

    const byOwner = await request(app).get(
      '/api/bookings?ownerEmail=owner@testing.example.com'
    );
    expect(byOwner.body.pagination.total).toBeGreaterThanOrEqual(1);
    expect(
      byOwner.body.data.every((b) => b.ownerEmail === 'owner@testing.example.com')
    ).toBe(true);

    const byStudio = await request(app).get(
      `/api/bookings?studioId=${studio.id}`
    );
    expect(byStudio.body.pagination.total).toBe(1);

    const byStatus = await request(app).get('/api/bookings?status=Pending');
    expect(byStatus.status).toBe(200);
    expect(byStatus.body.data.every((b) => b.status === 'Pending')).toBe(true);

    const badStatus = await request(app).get('/api/bookings?status=Banana');
    expect(badStatus.status).toBe(400);
  });

  it('includes seed bookings with different statuses', async () => {
    const res = await request(app).get('/api/bookings?limit=100');
    expect(res.status).toBe(200);
    const statuses = new Set(res.body.data.map((b) => b.status));
    expect(statuses.has('Pending')).toBe(true);
    expect(statuses.has('Confirmed')).toBe(true);
    expect(statuses.has('Completed')).toBe(true);
    expect(statuses.has('Cancelled')).toBe(true);
  });

  it('cancels only Pending bookings', async () => {
    const studio = await createStudio();

    const pending = await createBookingOk(studio.id, {
      startTime: '10:00',
      endTime: '11:00',
    });
    const cancelled = await request(app).patch(
      `/api/bookings/${pending.id}/cancel`
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('Cancelled');

    const confirmed = await createBookingOk(studio.id, {
      startTime: '13:00',
      endTime: '14:00',
    });
    await setStatus(confirmed.id, 'Confirmed');
    const cancelConfirmed = await request(app).patch(
      `/api/bookings/${confirmed.id}/cancel`
    );
    expect(cancelConfirmed.status).toBe(409);
    expect(cancelConfirmed.body.message).toMatch(/Only Pending/i);

    await setStatus(confirmed.id, 'Completed');
    const cancelCompleted = await request(app).patch(
      `/api/bookings/${confirmed.id}/cancel`
    );
    expect(cancelCompleted.status).toBe(409);

    const missing = await request(app).patch('/api/bookings/nope/cancel');
    expect(missing.status).toBe(404);
  });

  it('validates status transitions (Pending -> Confirmed -> Completed only)', async () => {
    const studio = await createStudio();
    const booking = await createBookingOk(studio.id);

    const skipConfirm = await setStatus(booking.id, 'Completed');
    expect(skipConfirm.status).toBe(409);

    const sameStatus = await setStatus(booking.id, 'Pending');
    expect(sameStatus.status).toBe(400);

    const confirmed = await setStatus(booking.id, 'Confirmed');
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.status).toBe('Confirmed');

    const backToPending = await setStatus(booking.id, 'Pending');
    expect(backToPending.status).toBe(409);

    const completed = await setStatus(booking.id, 'Completed');
    expect(completed.status).toBe(200);
    expect(completed.body.data.status).toBe('Completed');

    const afterCompleted = await setStatus(booking.id, 'Confirmed');
    expect(afterCompleted.status).toBe(409);

    // Case-insensitive input is normalised for a different booking.
    const other = await createBookingOk(studio.id, {
      startTime: '15:00',
      endTime: '16:00',
    });
    const lower = await setStatus(other.id, 'confirmed');
    expect(lower.status).toBe(200);
    expect(lower.body.data.status).toBe('Confirmed');
  });

  it('rejects invalid status payloads and missing bookings on status update', async () => {
    const studio = await createStudio();
    const booking = await createBookingOk(studio.id);

    const invalid = await setStatus(booking.id, 'Banana');
    expect(invalid.status).toBe(400);

    const missingField = await request(app)
      .patch(`/api/bookings/${booking.id}/status`)
      .send({});
    expect(missingField.status).toBe(400);

    const missingBooking = await setStatus('no-such-booking', 'Confirmed');
    expect(missingBooking.status).toBe(404);
  });

  describe('double-booking prevention', () => {
    it('rejects a new booking overlapping a Confirmed booking', async () => {
      const studio = await createStudio();
      const date = futureDate(12);

      const first = await createBookingOk(studio.id, {
        bookingDate: date,
        startTime: '10:00',
        endTime: '12:00',
      });
      await setStatus(first.id, 'Confirmed');

      const overlapping = await createBooking(studio.id, {
        bookingDate: date,
        startTime: '11:00',
        endTime: '13:00',
      });
      expect(overlapping.status).toBe(409);
      expect(overlapping.body.message).toMatch(/already booked/i);
    });

    it('allows back-to-back bookings that only touch at the boundary', async () => {
      const studio = await createStudio();
      const date = futureDate(13);

      const first = await createBookingOk(studio.id, {
        bookingDate: date,
        startTime: '10:00',
        endTime: '12:00',
      });
      await setStatus(first.id, 'Confirmed');

      const backToBack = await createBookingOk(studio.id, {
        bookingDate: date,
        startTime: '12:00',
        endTime: '14:00',
      });
      expect(backToBack.status).toBe('Pending');
    });

    it('allows overlapping times on a different date or for a different studio', async () => {
      const studio = await createStudio();
      const otherStudio = await createStudio({ title: 'Second Test Studio' });
      const date = futureDate(14);

      const first = await createBookingOk(studio.id, {
        bookingDate: date,
        startTime: '10:00',
        endTime: '12:00',
      });
      await setStatus(first.id, 'Confirmed');

      await createBookingOk(studio.id, {
        bookingDate: futureDate(15),
        startTime: '10:00',
        endTime: '12:00',
      });

      await createBookingOk(otherStudio.id, {
        bookingDate: date,
        startTime: '10:00',
        endTime: '12:00',
      });
    });

    it('allows two overlapping Pending bookings but rejects confirming the second', async () => {
      const studio = await createStudio();
      const date = futureDate(16);

      const first = await createBookingOk(studio.id, {
        bookingDate: date,
        startTime: '10:00',
        endTime: '12:00',
      });
      const second = await createBookingOk(studio.id, {
        bookingDate: date,
        startTime: '11:00',
        endTime: '13:00',
        customerEmail: 'second@example.com',
      });

      const confirmFirst = await setStatus(first.id, 'Confirmed');
      expect(confirmFirst.status).toBe(200);

      const confirmSecond = await setStatus(second.id, 'Confirmed');
      expect(confirmSecond.status).toBe(409);
      expect(confirmSecond.body.message).toMatch(/already booked/i);
    });
  });
});
