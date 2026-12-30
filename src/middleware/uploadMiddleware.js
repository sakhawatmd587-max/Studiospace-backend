import multer from 'multer';
import { getUploadMaxFileSizeBytes } from '../config/env.js';

const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
];

function imageFileFilter(req, file, callback) {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
    const err = new Error(
      'Invalid file type. Only JPEG, PNG, WebP, GIF or AVIF images are allowed.'
    );
    err.statusCode = 400;
    return callback(err);
  }
  return callback(null, true);
}

/**
 * Memory storage (the buffer is forwarded to ImgBB, never written to disk).
 * `.any()` is used so clients may send the file as `image` or `file`;
 * the controller validates that exactly the first file is an image.
 */
function createUploadMiddleware(maxFileSizeBytes) {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxFileSizeBytes || getUploadMaxFileSizeBytes(),
      files: 1,
    },
    fileFilter: imageFileFilter,
  });
}

export { createUploadMiddleware, ALLOWED_IMAGE_MIME_TYPES };
export const uploadImage = createUploadMiddleware();
