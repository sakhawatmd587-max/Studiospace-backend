import { Router } from 'express';
import { attachSession, requireAuth, requireRole } from '../middleware/authMiddleware.js';

function createStudioRoutes(studioController, auth = null, db = null) {
  const router = Router();
  const session = attachSession(auth, db);
  const hostOnly = requireRole(auth, 'HOST');

  // Static routes MUST be registered before "/:id" so that
  // /featured and /mine are not mistaken for a studio id.
  router.get('/featured', studioController.getFeaturedStudios);
  router.get('/mine', session, requireAuth(auth), studioController.getMyStudios);

  router
    .route('/')
    .post(session, hostOnly, studioController.createStudio)
    .get(studioController.listStudios);

  router
    .route('/:id')
    .get(studioController.getStudioById)
    .patch(session, hostOnly, studioController.updateStudio)
    .delete(session, hostOnly, studioController.deleteStudio);

  return router;
}

export default createStudioRoutes;
