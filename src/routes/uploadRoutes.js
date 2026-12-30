import { Router } from 'express';
import { createUploadMiddleware } from '../middleware/uploadMiddleware.js';
import { getUploadMaxFileSizeBytes } from '../config/env.js';
import { attachSession, requireRole } from '../middleware/authMiddleware.js';

function createUploadRoutes(uploadController, authOrOptions = null, maybeOptions = {}) {
  // Backwards-compatible signatures:
  //   createUploadRoutes(uploadController)
  //   createUploadRoutes(uploadController, { maxFileSizeBytes })
  //   createUploadRoutes(uploadController, auth, { maxFileSizeBytes })
  let auth = null;
  let options = {};
  if (authOrOptions && typeof authOrOptions.api?.getSession === 'function') {
    auth = authOrOptions;
    options = maybeOptions || {};
  } else if (authOrOptions && typeof authOrOptions === 'object') {
    options = authOrOptions;
  }

  const router = Router();
  const maxFileSize = options.maxFileSizeBytes || getUploadMaxFileSizeBytes();

  router.post(
    '/image',
    attachSession(auth, options.db || null),
    requireRole(auth, 'HOST'),
    createUploadMiddleware(maxFileSize).any(),
    uploadController.uploadImage
  );

  return router;
}

export default createUploadRoutes;
