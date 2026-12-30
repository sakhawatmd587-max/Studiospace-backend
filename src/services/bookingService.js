import { randomUUID } from 'crypto';
import ApiError from '../utils/ApiError.js';
import {
  ALLOWED_STATUS_TRANSITIONS,
  BOOKING_CONFLICT_MESSAGE,
} from '../constants.js';
import {
  parseTimeToMinutes,
  normalizeTime,
  rangesOverlap,
  durationHours,
} from '../utils/time.js';

function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

function conflictError(conflict) {
  return ApiError.conflict(BOOKING_CONFLICT_MESSAGE, {
    conflictingBookingId: conflict.id,
    conflictingTime: `${conflict.startTime}-${conflict.endTime}`,
  });
}

/**
 * Booking business logic, including double-booking prevention.
 *
 * Availability rule: a new / newly-confirmed booking conflicts only with
 * existing CONFIRMED bookings for the same studio on the same date.
 * Pending bookings do not block creation (they are requests, not
 * reservations); the conflict is re-checked at confirmation time.
 * Overlap test: newStart < existingEnd && newEnd > existingStart.
 *
 * Methods are async because repositories may be MongoDB-backed
 * (promise-based driver) or in-memory (tests); `await` works for both.
 * When the booking repository offers an atomic confirm operation
 * (MongoDB, transactional where supported), confirmation uses it so
 * concurrent confirmations cannot both win the same slot.
 */
class BookingService {
  constructor(bookingRepository, studioRepository) {
    this.bookingRepository = bookingRepository;
    this.studioRepository = studioRepository;
  }

  async findConfirmedConflict({ studioId, bookingDate, startTime, endTime, excludeBookingId }) {
    const newStart = parseTimeToMinutes(startTime);
    const newEnd = parseTimeToMinutes(endTime);
    if (Number.isNaN(newStart) || Number.isNaN(newEnd)) return null;

    // MongoDB repository: indexed candidate lookup + overlap filter.
    if (typeof this.bookingRepository.findConfirmedBookingsForStudioDate === 'function') {
      const conflicts = await this.bookingRepository.findConfirmedBookingsForStudioDate({
        studioId,
        bookingDate,
        startTime,
        endTime,
        excludeBookingId,
      });
      return conflicts[0] || null;
    }

    // In-memory repository (tests): scan and filter with the same rule.
    const all = await this.bookingRepository.findAll();
    return (
      all.find((existing) => {
        if (existing.id === excludeBookingId) return false;
        if (existing.status !== 'Confirmed') return false;
        if (existing.studioId !== studioId) return false;
        if (existing.bookingDate !== bookingDate) return false;
        const existingStart = parseTimeToMinutes(existing.startTime);
        const existingEnd = parseTimeToMinutes(existing.endTime);
        return rangesOverlap(newStart, newEnd, existingStart, existingEnd);
      }) || null
    );
  }

  async assertNoConfirmedConflict(params) {
    const conflict = await this.findConfirmedConflict(params);
    if (conflict) {
      throw conflictError(conflict);
    }
  }

  async createBooking(data) {
    const studio = await this.studioRepository.findById(data.studioId);
    if (!studio) {
      throw ApiError.notFound(`Studio not found: ${data.studioId}`);
    }
    if (
      studio.ownerEmail &&
      data.customerEmail &&
      String(studio.ownerEmail).trim().toLowerCase() ===
        String(data.customerEmail).trim().toLowerCase()
    ) {
      throw ApiError.forbidden('You cannot book your own studio');
    }

    const startTime = normalizeTime(data.startTime);
    const endTime = normalizeTime(data.endTime);
    if (!startTime || !endTime) {
      throw ApiError.badRequest('startTime and endTime must be in HH:mm format');
    }
    if (parseTimeToMinutes(endTime) <= parseTimeToMinutes(startTime)) {
      throw ApiError.badRequest('endTime must be later than startTime');
    }

    await this.assertNoConfirmedConflict({
      studioId: studio.id,
      bookingDate: data.bookingDate,
      startTime,
      endTime,
    });

    const totalHours = durationHours(startTime, endTime);
    const hourlyRate = Number(studio.hourlyRate);
    const securityDeposit = Number(studio.securityDeposit || 0);

    const booking = {
      id: randomUUID(),
      studioId: studio.id,
      studioTitle: studio.title,
      studioImage: studio.image || '',
      customerName: data.customerName,
      customerEmail: data.customerEmail,
      ownerEmail: studio.ownerEmail,
      bookingDate: data.bookingDate,
      startTime,
      endTime,
      totalHours,
      hourlyRate,
      securityDeposit,
      // Deposit is held once per booking, not per hour.
      // Totals are always computed server-side; client-sent values are ignored.
      totalAmount: roundMoney(totalHours * hourlyRate + securityDeposit),
      status: 'Pending',
      createdAt: new Date().toISOString(),
    };

    return this.bookingRepository.create(booking);
  }

  async listBookings(filters = {}) {
    let bookings = await this.bookingRepository.findAll();

    if (filters.customerEmail) {
      const needle = String(filters.customerEmail).toLowerCase();
      bookings = bookings.filter(
        (b) => b.customerEmail && b.customerEmail.toLowerCase() === needle
      );
    }
    if (filters.ownerEmail) {
      const needle = String(filters.ownerEmail).toLowerCase();
      bookings = bookings.filter(
        (b) => b.ownerEmail && b.ownerEmail.toLowerCase() === needle
      );
    }
    if (filters.studioId) {
      bookings = bookings.filter((b) => b.studioId === String(filters.studioId));
    }
    if (filters.status) {
      bookings = bookings.filter((b) => b.status === filters.status);
    }

    bookings.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return bookings;
  }

  async getBookingById(id) {
    if (!id || typeof id !== 'string' || !id.trim()) {
      throw ApiError.badRequest('A valid booking id is required');
    }
    const booking = await this.bookingRepository.findById(id.trim());
    if (!booking) {
      throw ApiError.notFound(`Booking not found: ${id}`);
    }
    return booking;
  }

  async cancelBooking(id) {
    const booking = await this.getBookingById(id);
    if (booking.status !== 'Pending') {
      throw ApiError.conflict(
        `Only Pending bookings can be cancelled. This booking is ${booking.status}.`
      );
    }
    return this.bookingRepository.update(booking.id, { status: 'Cancelled' });
  }

  async updateBookingStatus(id, nextStatus) {
    const booking = await this.getBookingById(id);

    if (booking.status === nextStatus) {
      throw ApiError.badRequest(
        `Booking is already ${nextStatus}; no status change was applied`
      );
    }

    const allowed = ALLOWED_STATUS_TRANSITIONS[booking.status] || [];
    if (!allowed.includes(nextStatus)) {
      throw ApiError.conflict(
        `Invalid status transition from ${booking.status} to ${nextStatus}. ` +
          `Allowed transitions from ${booking.status}: ${
            allowed.length ? allowed.join(', ') : 'none (terminal status)'
          }.`
      );
    }

    if (nextStatus === 'Confirmed') {
      // Re-check availability at confirmation time: another booking may
      // have been confirmed for an overlapping slot in the meantime.
      if (typeof this.bookingRepository.confirmBookingAtomically === 'function') {
        // MongoDB path: conflict re-check + status flip happen atomically
        // (in a transaction where the deployment supports it).
        const result = await this.bookingRepository.confirmBookingAtomically(booking);
        if (result.notFound) {
          throw ApiError.notFound(`Booking not found: ${id}`);
        }
        if (result.conflict) {
          throw conflictError(result.conflict);
        }
        return result.booking;
      }
      await this.assertNoConfirmedConflict({
        studioId: booking.studioId,
        bookingDate: booking.bookingDate,
        startTime: booking.startTime,
        endTime: booking.endTime,
        excludeBookingId: booking.id,
      });
    }

    return this.bookingRepository.update(booking.id, { status: nextStatus });
  }
}

export default BookingService;
