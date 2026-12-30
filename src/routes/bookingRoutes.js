import { Router } from 'express';
import { attachSession, requireAuth } from '../middleware/authMiddleware.js';

function createBookingRoutes(bookingController, auth = null, db = null) {
  const router = Router();
  const session = attachSession(auth, db);
  const authRequired = requireAuth(auth);
  const guard = [session, authRequired];

  router
    .route('/')
    .post(...guard, bookingController.createBooking)
    .get(...guard, bookingController.listBookings);

  router.get('/:id', ...guard, bookingController.getBookingById);
  router.patch('/:id/cancel', ...guard, bookingController.cancelBooking);
  router.patch('/:id/status', ...guard, bookingController.updateBookingStatus);

  return router;
}

export default createBookingRoutes;
