import BookingService from '../src/services/bookingService.js';
import InMemoryBookingRepository from '../src/repositories/inMemoryBookingRepository.js';
import InMemoryStudioRepository from '../src/repositories/inMemoryStudioRepository.js';
import { rangesOverlap, parseTimeToMinutes } from '../src/utils/time.js';
import { futureDate, validStudioPayload } from './helpers.js';

describe('rangesOverlap (newStart < existingEnd && newEnd > existingStart)', () => {
  const t = parseTimeToMinutes;

  it('detects partial overlap', () => {
    expect(rangesOverlap(t('10:00'), t('12:00'), t('11:00'), t('13:00'))).toBe(true);
    expect(rangesOverlap(t('11:00'), t('13:00'), t('10:00'), t('12:00'))).toBe(true);
  });

  it('detects containment in both directions', () => {
    expect(rangesOverlap(t('10:00'), t('14:00'), t('11:00'), t('12:00'))).toBe(true);
    expect(rangesOverlap(t('11:00'), t('12:00'), t('10:00'), t('14:00'))).toBe(true);
  });

  it('detects identical ranges', () => {
    expect(rangesOverlap(t('10:00'), t('12:00'), t('10:00'), t('12:00'))).toBe(true);
  });

  it('does NOT flag back-to-back ranges that only touch', () => {
    expect(rangesOverlap(t('10:00'), t('12:00'), t('12:00'), t('14:00'))).toBe(false);
    expect(rangesOverlap(t('12:00'), t('14:00'), t('10:00'), t('12:00'))).toBe(false);
  });

  it('does NOT flag disjoint ranges', () => {
    expect(rangesOverlap(t('08:00'), t('09:00'), t('10:00'), t('11:00'))).toBe(false);
    expect(rangesOverlap(t('13:00'), t('14:00'), t('10:00'), t('11:00'))).toBe(false);
  });
});

// NOTE: BookingService methods became async when the MongoDB repositories
// were introduced (the official driver is promise-based). Assertions and
// scenarios below are unchanged from the previous synchronous suite.
describe('BookingService double-booking checks (service level)', () => {
  function buildServiceWithConfirmedBooking() {
    const studioRepository = new InMemoryStudioRepository([]);
    const studio = {
      id: 'studio-unit-1',
      ...validStudioPayload(),
      rating: 0,
      reviews: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    studioRepository.create(studio);

    const bookingRepository = new InMemoryBookingRepository([]);
    bookingRepository.create({
      id: 'confirmed-1',
      studioId: studio.id,
      studioTitle: studio.title,
      studioImage: studio.image,
      customerName: 'Existing Customer',
      customerEmail: 'existing@example.com',
      ownerEmail: studio.ownerEmail,
      bookingDate: futureDate(20),
      startTime: '10:00',
      endTime: '12:00',
      totalHours: 2,
      hourlyRate: studio.hourlyRate,
      securityDeposit: studio.securityDeposit,
      totalAmount: 200,
      status: 'Confirmed',
      createdAt: new Date().toISOString(),
    });

    const service = new BookingService(bookingRepository, studioRepository);
    return { service, studio, bookingRepository };
  }

  const payload = (overrides = {}) => ({
    studioId: 'studio-unit-1',
    customerName: 'Unit Customer',
    customerEmail: 'unit@example.com',
    bookingDate: futureDate(20),
    startTime: '11:00',
    endTime: '13:00',
    ...overrides,
  });

  it('throws a 409 ApiError for an overlapping request', async () => {
    const { service } = buildServiceWithConfirmedBooking();
    await expect(service.createBooking(payload())).rejects.toThrow(/already booked/i);
    await expect(service.createBooking(payload())).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('accepts a non-overlapping request for the same studio/date', async () => {
    const { service } = buildServiceWithConfirmedBooking();
    const created = await service.createBooking(
      payload({ startTime: '12:00', endTime: '13:00' })
    );
    expect(created.status).toBe('Pending');
  });

  it('accepts an overlapping request on a different date', async () => {
    const { service } = buildServiceWithConfirmedBooking();
    const created = await service.createBooking(
      payload({ bookingDate: futureDate(21) })
    );
    expect(created.status).toBe('Pending');
  });

  it('rejects confirming a second overlapping Pending booking', async () => {
    const { service } = buildServiceWithConfirmedBooking();
    const date = futureDate(22);
    const first = await service.createBooking(
      payload({ bookingDate: date, startTime: '09:00', endTime: '10:00' })
    );
    const second = await service.createBooking(
      payload({
        bookingDate: date,
        startTime: '09:30',
        endTime: '10:30',
        customerEmail: 'second@example.com',
      })
    );
    await service.updateBookingStatus(first.id, 'Confirmed');
    await expect(service.updateBookingStatus(second.id, 'Confirmed')).rejects.toThrow(
      /already booked/i
    );
  });
});
