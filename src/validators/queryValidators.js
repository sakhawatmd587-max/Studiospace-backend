import ApiError from '../utils/ApiError.js';

const MAX_PAGE_SIZE = 100;

/** Parse a positive-integer query param or throw a clear 400. */
function parsePositiveInt(raw, fieldName, { fallback, max } = {}) {
  if (raw === undefined || raw === '') {
    if (fallback !== undefined) return fallback;
    throw ApiError.badRequest(`${fieldName} is required`);
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw ApiError.badRequest(`${fieldName} must be a positive whole number`);
  }
  if (max !== undefined && value > max) {
    throw ApiError.badRequest(`${fieldName} must be at most ${max}`);
  }
  return value;
}

/** Parse an optional non-negative number query param. */
function parseOptionalNonNegativeNumber(raw, fieldName) {
  if (raw === undefined || raw === '') return undefined;
  const value = Number(raw);
  if (Number.isNaN(value) || value < 0) {
    throw ApiError.badRequest(`${fieldName} must be a non-negative number`);
  }
  return value;
}

function parsePagination(query) {
  const page = parsePositiveInt(query.page, 'page', { fallback: 1 });
  // Accept both `limit` and `pageSize`.
  const rawLimit = query.limit ?? query.pageSize;
  const limit = parsePositiveInt(rawLimit, 'limit', {
    fallback: 10,
    max: MAX_PAGE_SIZE,
  });
  return { page, limit };
}

function paginate(items, { page, limit }) {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = (page - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    pagination: { page, limit, total, totalPages },
  };
}

export {
  MAX_PAGE_SIZE,
  parsePositiveInt,
  parseOptionalNonNegativeNumber,
  parsePagination,
  paginate,
};
