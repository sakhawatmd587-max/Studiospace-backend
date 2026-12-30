import multer from 'multer';
import { ZodError } from 'zod';
import ApiError from '../utils/ApiError.js';

function sendError(res, statusCode, message, details) {
  const body = { success: false, message };
  if (details !== undefined) body.errors = details;
  return res.status(statusCode).json(body);
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof ApiError) {
    return sendError(res, err.statusCode, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.length ? issue.path.join('.') : '(body)',
      message: issue.message,
    }));
    const first = details[0] ? details[0].message : 'Validation failed';
    return sendError(res, 400, `Validation failed: ${first}`, details);
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return sendError(
        res,
        413,
        'Image file is too large. Please upload a smaller image.'
      );
    }
    return sendError(res, 400, `Upload error: ${err.message}`);
  }

  // express.json() body-parser SyntaxError for malformed JSON.
  // (Checked before the generic statusCode branch because body-parser
  // errors also carry a statusCode.)
  if (err instanceof SyntaxError && 'body' in err) {
    return sendError(res, 400, 'Invalid JSON in request body');
  }

  // Malformed multipart bodies (e.g. missing boundary) from busboy/multer
  // are client errors, not server errors.
  if (err && /multipart|boundary/i.test(err.message || '')) {
    return sendError(res, 400, 'Invalid multipart form-data in upload request');
  }

  // Errors thrown by the upload file-filter carry their own statusCode.
  if (err && typeof err.statusCode === 'number') {
    return sendError(res, err.statusCode, err.message, err.details);
  }

  console.error(err);
  return sendError(res, 500, 'Internal server error');
}

function notFoundHandler(req, res) {
  return sendError(res, 404, `Route not found: ${req.method} ${req.originalUrl}`);
}

export { errorHandler, notFoundHandler };
