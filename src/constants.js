const STUDIO_CATEGORIES = [
  'Photo Studio',
  'Film Stage',
  'Podcast Lounge',
  'Music Suite',
  'Workshop',
];

const BOOKING_STATUSES = ['Pending', 'Confirmed', 'Completed', 'Cancelled'];

const USER_ROLES = ['USER', 'HOST'];
const DEFAULT_USER_ROLE = 'USER';

/**
 * Allowed booking status transitions.
 * - Pending   -> Confirmed (re-checked for double-booking) or Cancelled
 * - Confirmed -> Completed
 * - Completed / Cancelled are terminal.
 * Note: cancelling a Confirmed booking is intentionally NOT allowed here,
 * matching PATCH /api/bookings/:id/cancel (Pending only).
 */
const ALLOWED_STATUS_TRANSITIONS = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['Completed'],
  Completed: [],
  Cancelled: [],
};

const BOOKING_CONFLICT_MESSAGE =
  'This studio is already booked for the selected time. Please choose another available time.';

export {
  STUDIO_CATEGORIES,
  BOOKING_STATUSES,
  USER_ROLES,
  DEFAULT_USER_ROLE,
  ALLOWED_STATUS_TRANSITIONS,
  BOOKING_CONFLICT_MESSAGE,
};
