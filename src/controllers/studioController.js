import asyncHandler from '../middleware/asyncHandler.js';
import { sendSuccess, sendList } from '../utils/apiResponse.js';
import ApiError from '../utils/ApiError.js';
import {
  parseCreateStudioBody,
  parseUpdateStudioBody,
} from '../validators/studioValidators.js';
import {
  parsePagination,
  paginate,
  parseOptionalNonNegativeNumber,
} from '../validators/queryValidators.js';
import { STUDIO_CATEGORIES } from '../constants.js';
import { isStudioOwner } from '../middleware/authMiddleware.js';

class StudioController {
  constructor(studioService) {
    this.studioService = studioService;
  }

  createStudio = asyncHandler(async (req, res) => {
    // Identity comes from the verified session, never the client payload
    // (injected before validation so client values cannot matter).
    const body =
      req.authConfigured && req.user
        ? {
            ...req.body,
            ownerName: req.user.name || req.body?.ownerName,
            ownerEmail: req.user.email,
          }
        : req.body;
    const data = parseCreateStudioBody(body);
    if (req.authConfigured && req.user) {
      data.ownerId = req.user.id;
    }
    const studio = await this.studioService.createStudio(data);
    return sendSuccess(res, 201, 'Studio created successfully', studio);
  });

  listStudios = asyncHandler(async (req, res) => {
    const query = req.query;

    const minHourlyRate = parseOptionalNonNegativeNumber(
      query.minHourlyRate ?? query.minRate ?? query.minPrice,
      'minHourlyRate'
    );
    const maxHourlyRate = parseOptionalNonNegativeNumber(
      query.maxHourlyRate ?? query.maxRate ?? query.maxPrice,
      'maxHourlyRate'
    );
    if (
      minHourlyRate !== undefined &&
      maxHourlyRate !== undefined &&
      minHourlyRate > maxHourlyRate
    ) {
      throw ApiError.badRequest(
        'minHourlyRate cannot be greater than maxHourlyRate'
      );
    }

    if (
      query.category &&
      !STUDIO_CATEGORIES.some(
        (c) => c.toLowerCase() === String(query.category).trim().toLowerCase()
      )
    ) {
      throw ApiError.badRequest(
        `Invalid category "${query.category}". category must be one of: ${STUDIO_CATEGORIES.join(', ')}`
      );
    }

    const filters = {
      search: query.search ?? query.q ?? query.title,
      category: query.category,
      location: query.location,
      minHourlyRate,
      maxHourlyRate,
      sort: query.sort,
    };

    const all = await this.studioService.listStudios(filters);
    const { page, limit } = parsePagination(query);
    const { items, pagination } = paginate(all, { page, limit });
    return sendList(res, 'Studios retrieved successfully', items, pagination);
  });

  getFeaturedStudios = asyncHandler(async (req, res) => {
    const studios = await this.studioService.getFeaturedStudios(6);
    return sendSuccess(res, 200, 'Featured studios retrieved successfully', studios);
  });

  // Auth mode: identity comes from the verified session (any ?ownerEmail=
  // is ignored). Legacy mode (no auth configured, tests): the
  // development-only ?ownerEmail= filter is still honoured.
  getMyStudios = asyncHandler(async (req, res) => {
    if (req.authConfigured) {
      const studios = await this.studioService.getStudiosByOwnerEmail(req.user.email);
      return sendSuccess(res, 200, 'Your studio listings retrieved successfully', studios);
    }
    const ownerEmail = req.query.ownerEmail;
    if (!ownerEmail || !String(ownerEmail).trim()) {
      throw ApiError.badRequest(
        'ownerEmail query parameter is required, e.g. GET /api/studios/mine?ownerEmail=owner@example.com (development-only filter; authentication is not configured)'
      );
    }
    const studios = await this.studioService.getStudiosByOwnerEmail(ownerEmail);
    return sendSuccess(res, 200, 'Your studio listings retrieved successfully', studios);
  });

  getStudioById = asyncHandler(async (req, res) => {
    const studio = await this.studioService.getStudioById(req.params.id);
    return sendSuccess(res, 200, 'Studio retrieved successfully', studio);
  });

  updateStudio = asyncHandler(async (req, res) => {
    if (req.authConfigured) {
      const existing = await this.studioService.getStudioById(req.params.id);
      if (!isStudioOwner(req.user, existing)) {
        throw ApiError.forbidden('You can only edit your own studios');
      }
    }
    const changes = parseUpdateStudioBody(req.body);
    if (req.authConfigured) {
      // Ownership fields are never client-editable.
      delete changes.ownerName;
      delete changes.ownerEmail;
      delete changes.ownerId;
      if (Object.keys(changes).length === 0) {
        throw ApiError.badRequest('At least one editable field must be provided to update a studio');
      }
    }
    const studio = await this.studioService.updateStudio(req.params.id, changes);
    return sendSuccess(res, 200, 'Studio updated successfully', studio);
  });

  deleteStudio = asyncHandler(async (req, res) => {
    if (req.authConfigured) {
      const existing = await this.studioService.getStudioById(req.params.id);
      if (!isStudioOwner(req.user, existing)) {
        throw ApiError.forbidden('You can only delete your own studios');
      }
    }
    const { id } = await this.studioService.deleteStudio(req.params.id);
    return sendSuccess(res, 200, 'Studio deleted successfully', { id });
  });
}

export default StudioController;
