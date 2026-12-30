import asyncHandler from '../middleware/asyncHandler.js';
import { sendSuccess, sendList } from '../utils/apiResponse.js';
import ApiError from '../utils/ApiError.js';
import {
  parseCreateBookingBody,
  parseUpdateBookingStatusBody,
  assertValidStatusFilter,
} from '../validators/bookingValidators.js';
import { parsePagination, paginate } from '../validators/queryValidators.js';
import { sameEmail } from '../middleware/authMiddleware.js';

class BookingController {
  constructor(bookingService) {
    this.bookingService = bookingService;
  }

  createBooking = asyncHandler(async (req, res) => {
    // Identity comes from the verified session, never the client payload
    // (injected before validation so client values cannot matter).
    const body =
      req.authConfigured && req.user
        ? {
            ...req.body,
            customerName: req.user.name || req.body?.customerName,
            customerEmail: req.user.email,
          }
        : req.body;
    const data = parseCreateBookingBody(body);
    const booking = await this.bookingService.createBooking(data);
    return sendSuccess(res, 201, 'Booking created successfully', booking);
  });

  listBookings = asyncHandler(async (req, res) => {
    let status;
    try {
      status = assertValidStatusFilter(req.query.status);
    } catch (err) {
      throw ApiError.badRequest(err.message);
    }

    const filters = {
      customerEmail: req.query.customerEmail,
      ownerEmail: req.query.ownerEmail,
      studioId: req.query.studioId,
      status,
    };

    let all = await this.bookingService.listBookings(filters);
    if (req.authConfigured && req.user) {
      // Scope to the signed-in user: bookings they made plus bookings at
      // their own studios. Query filters can only narrow this further.
      const email = req.user.email;
      all = all.filter(
        (b) => sameEmail(b.customerEmail, email) || sameEmail(b.ownerEmail, email)
      );
    }
    const { page, limit } = parsePagination(req.query);
    const { items, pagination } = paginate(all, { page, limit });
    return sendList(res, 'Bookings retrieved successfully', items, pagination);
  });

  getBookingById = asyncHandler(async (req, res) => {
    const booking = await this.bookingService.getBookingById(req.params.id);
    if (req.authConfigured && req.user) {
      const email = req.user.email;
      if (!sameEmail(booking.customerEmail, email) && !sameEmail(booking.ownerEmail, email)) {
        throw ApiError.forbidden('You can only view your own bookings');
      }
    }
    return sendSuccess(res, 200, 'Booking retrieved successfully', booking);
  });

  cancelBooking = asyncHandler(async (req, res) => {
    if (req.authConfigured && req.user) {
      const booking = await this.bookingService.getBookingById(req.params.id);
      const email = req.user.email;
      if (!sameEmail(booking.customerEmail, email) && !sameEmail(booking.ownerEmail, email)) {
        throw ApiError.forbidden('You can only cancel your own bookings');
      }
    }
    const booking = await this.bookingService.cancelBooking(req.params.id);
    return sendSuccess(res, 200, 'Booking cancelled successfully', booking);
  });

  updateBookingStatus = asyncHandler(async (req, res) => {
    if (req.authConfigured && req.user) {
      // Only the studio's host may approve/reject/complete a booking.
      const booking = await this.bookingService.getBookingById(req.params.id);
      if (!sameEmail(booking.ownerEmail, req.user.email)) {
        throw ApiError.forbidden('Only the studio host can change this booking status');
      }
    }
    const { status } = parseUpdateBookingStatusBody(req.body);
    const booking = await this.bookingService.updateBookingStatus(req.params.id, status);
    return sendSuccess(res, 200, `Booking status updated to ${booking.status}`, booking);
  });
}

export default BookingController;
