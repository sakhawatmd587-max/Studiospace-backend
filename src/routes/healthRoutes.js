import { Router } from 'express';
import { sendSuccess } from '../utils/apiResponse.js';

/**
 * Health / readiness endpoint.
 *
 * Contract (backwards compatible):
 * - Healthy: 200 { success: true, message, data: { status: 'ok',
 *   database: 'mongodb' | 'memory', uptimeSeconds, timestamp, environment } }
 * - MongoDB configured but unreachable: 503 { success: false, message,
 *   data: { status: 'unavailable', database: 'disconnected', … } }
 *
 * No connection strings, credentials, or internal error details are ever
 * included. The database probe is injected by createApp(): with MongoDB
 * repositories it pings the database; with in-memory test repositories it
 * simply reports 'memory' so existing tests keep their 200 contract.
 */
function makeHealthHandler(getDatabaseStatus) {
  return async function healthHandler(req, res) {
    let databaseInfo = { database: 'memory', connected: true };
    if (typeof getDatabaseStatus === 'function') {
      try {
        databaseInfo = await getDatabaseStatus();
      } catch {
        databaseInfo = { database: 'disconnected', connected: false };
      }
    }

    const payload = {
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
    };

    if (!databaseInfo.connected) {
      return res.status(503).json({
        success: false,
        message: 'StudioSpace API database is unavailable',
        data: {
          status: 'unavailable',
          database: 'disconnected',
          ...payload,
        },
      });
    }

    return sendSuccess(res, 200, 'StudioSpace API is healthy', {
      status: 'ok',
      database: databaseInfo.database,
      ...payload,
    });
  };
}

function createHealthRoutes(getDatabaseStatus) {
  const router = Router();
  router.get('/', makeHealthHandler(getDatabaseStatus));
  return router;
}

export { createHealthRoutes, makeHealthHandler };
export const healthHandler = makeHealthHandler(null);
