import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { ObjectId } from 'mongodb';
import asyncHandler from '../middleware/asyncHandler.js';
import { attachSession, requireAuth, sameEmail } from '../middleware/authMiddleware.js';
import { getAdminEmails, getAdminSecret } from '../config/env.js';
import { sendSuccess } from '../utils/apiResponse.js';
import ApiError from '../utils/ApiError.js';

function tokenMatches(candidate, expected) {
  if (!candidate || !expected) return false;
  const a = Buffer.from(String(candidate));
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * User/role endpoints.
 *
 * POST /api/users/promote-to-host — deliberately NOT self-service:
 * the signed-in user may only promote themselves when an administrator
 * has pre-authorised them, either by listing their email in the
 * server-side ADMIN_EMAILS allowlist or by presenting the ADMIN_SECRET
 * in the `x-admin-token` header. With neither configured the endpoint
 * always refuses, so a client request alone can never mint a HOST.
 */
function createUserRoutes(auth, db) {
  const router = Router();
  const guard = [attachSession(auth, db), requireAuth(auth)];

  router.get(
    '/me',
    ...guard,
    asyncHandler(async (req, res) => {
      if (!req.authConfigured) {
        throw ApiError.serviceUnavailable('Authentication is not configured on this server');
      }
      const { id, name, email, role } = req.user;
      return sendSuccess(res, 200, 'Current user retrieved successfully', { id, name, email, role });
    })
  );

  router.post(
    '/promote-to-host',
    ...guard,
    asyncHandler(async (req, res) => {
      if (!req.authConfigured) {
        throw ApiError.serviceUnavailable('Authentication is not configured on this server');
      }
      if (!db) {
        throw ApiError.serviceUnavailable('User store is unavailable on this server');
      }
      const allowlisted = getAdminEmails().some((email) => sameEmail(email, req.user.email));
      const adminTokenOk = tokenMatches(req.get('x-admin-token'), getAdminSecret());
      if (!allowlisted && !adminTokenOk) {
        throw ApiError.forbidden(
          'HOST activation requires administrator approval. Ask an administrator to add your email to ADMIN_EMAILS (server .env) or to promote you with the admin token.'
        );
      }
      // Better Auth's Mongo adapter stores _id as an ObjectId while the
      // session exposes it as a string — match on the ObjectId form.
      const userId =
        typeof req.user.id === 'string' && ObjectId.isValid(req.user.id)
          ? new ObjectId(req.user.id)
          : req.user.id;
      const result = await db.collection('user').updateOne(
        { _id: userId },
        { $set: { role: 'HOST' } }
      );
      if (!result || result.matchedCount === 0) {
        throw ApiError.notFound('User not found');
      }
      return sendSuccess(res, 200, 'HOST role granted', {
        id: req.user.id,
        email: req.user.email,
        role: 'HOST',
      });
    })
  );

  return router;
}

export default createUserRoutes;
