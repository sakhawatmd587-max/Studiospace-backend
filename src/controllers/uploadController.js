import asyncHandler from '../middleware/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import ApiError from '../utils/ApiError.js';
import { ALLOWED_IMAGE_MIME_TYPES } from '../middleware/uploadMiddleware.js';

class UploadController {
  constructor(uploadService) {
    this.uploadService = uploadService;
  }

  uploadImage = asyncHandler(async (req, res) => {
    const file = req.file || (Array.isArray(req.files) && req.files[0]);

    if (!file) {
      throw ApiError.badRequest(
        'No image file was provided. Send multipart/form-data with an "image" field.'
      );
    }

    // Multer's fileFilter normally rejects these first; keep a defensive
    // check so a misconfigured parser can never forward junk to ImgBB.
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
      throw ApiError.badRequest(
        'Invalid file type. Only JPEG, PNG, WebP, GIF or AVIF images are allowed.'
      );
    }

    const uploaded = await this.uploadService.uploadImage({
      buffer: file.buffer,
      mimetype: file.mimetype,
      originalname: file.originalname,
    });

    return sendSuccess(res, 201, 'Image uploaded successfully', uploaded);
  });
}

export default UploadController;
