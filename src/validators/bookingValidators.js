import { z } from 'zod';
import { BOOKING_STATUSES } from '../constants.js';
import { TIME_PATTERN, isValidDateString, todayDateString } from '../utils/time.js';

function normalizeStatus(value) {
  if (typeof value !== 'string') return value;
  const lower = value.trim().toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

const createBookingSchema = z
  .object({
    studioId: z
      .string({ required_error: 'studioId is required' })
      .trim()
      .min(1, 'studioId is required'),
    customerName: z
      .string({ required_error: 'customerName is required' })
      .trim()
      .min(2, 'customerName must be at least 2 characters')
      .max(120),
    customerEmail: z
      .string({ required_error: 'customerEmail is required' })
      .trim()
      .email('customerEmail must be a valid email address')
      .max(254),
    bookingDate: z
      .string({ required_error: 'bookingDate is required' })
      .trim()
      .refine(isValidDateString, {
        message: 'bookingDate must be a valid date in YYYY-MM-DD format',
      })
      .refine((v) => v >= todayDateString(), {
        message: 'bookingDate cannot be in the past',
      }),
    startTime: z
      .string({ required_error: 'startTime is required' })
      .trim()
      .regex(TIME_PATTERN, 'startTime must be in HH:mm format (00:00-23:59)'),
    endTime: z
      .string({ required_error: 'endTime is required' })
      .trim()
      .regex(TIME_PATTERN, 'endTime must be in HH:mm format (00:00-23:59)'),
    // Accepted for client compatibility but ignored: totals are always
    // recomputed server-side from the studio's hourly rate / deposit.
    studioTitle: z.string().optional(),
    studioImage: z.string().optional(),
    ownerEmail: z.string().optional(),
    totalHours: z.coerce.number().optional(),
    hourlyRate: z.coerce.number().optional(),
    securityDeposit: z.coerce.number().optional(),
    totalAmount: z.coerce.number().optional(),
    status: z.string().optional(),
  })
  ;

const updateBookingStatusSchema = z.object({
  status: z
    .string({ required_error: 'status is required' })
    .trim()
    .transform(normalizeStatus)
    .pipe(
      z.enum(BOOKING_STATUSES, {
        message: `status must be one of: ${BOOKING_STATUSES.join(', ')}`,
      })
    ),
});

function parseCreateBookingBody(body) {
  const parsed = createBookingSchema.safeParse(body ?? {});
  if (!parsed.success) throw parsed.error;
  return parsed.data;
}

function parseUpdateBookingStatusBody(body) {
  const parsed = updateBookingStatusSchema.safeParse(body ?? {});
  if (!parsed.success) throw parsed.error;
  return parsed.data;
}

function assertValidStatusFilter(status) {
  if (status === undefined) return undefined;
  const normalized = normalizeStatus(status);
  if (!BOOKING_STATUSES.includes(normalized)) {
    throw new Error(
      `Invalid status filter "${status}". status must be one of: ${BOOKING_STATUSES.join(', ')}`
    );
  }
  return normalized;
}

export {
  createBookingSchema,
  updateBookingStatusSchema,
  parseCreateBookingBody,
  parseUpdateBookingStatusBody,
  normalizeStatus,
  assertValidStatusFilter,
};
