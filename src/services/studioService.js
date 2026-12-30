import { randomUUID } from 'crypto';
import ApiError from '../utils/ApiError.js';

const SORTS = {
  newest: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
  oldest: (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
  'price-asc': (a, b) => a.hourlyRate - b.hourlyRate,
  'price-desc': (a, b) => b.hourlyRate - a.hourlyRate,
  'hourlyRate-asc': (a, b) => a.hourlyRate - b.hourlyRate,
  'hourlyRate-desc': (a, b) => b.hourlyRate - a.hourlyRate,
  rating: (a, b) =>
    (b.rating || 0) - (a.rating || 0) ||
    new Date(b.createdAt) - new Date(a.createdAt),
  'rating-desc': (a, b) =>
    (b.rating || 0) - (a.rating || 0) ||
    new Date(b.createdAt) - new Date(a.createdAt),
};

function normalizeSort(rawSort) {
  if (rawSort === undefined || rawSort === '') return 'newest';
  const key = String(rawSort).trim().toLowerCase();
  const aliases = {
    createdAt: 'newest',
    '-createdAt': 'newest',
    price: 'price-asc',
    'price-low': 'price-asc',
    'price-low-to-high': 'price-asc',
    'price-high': 'price-desc',
    'price-high-to-low': 'price-desc',
    '-hourlyRate': 'price-desc',
    hourlyRate: 'price-asc',
    '-rating': 'rating',
    topRated: 'rating',
  };
  const normalized = aliases[key] || key;
  if (!SORTS[normalized]) {
    throw ApiError.badRequest(
      `Invalid sort value "${rawSort}". sort must be one of: newest, oldest, price-asc, price-desc, rating`
    );
  }
  return normalized;
}

function withReviewCount(studio) {
  return {
    ...studio,
    reviews: studio.reviews || [],
    reviewCount: Array.isArray(studio.reviews) ? studio.reviews.length : 0,
    rating: typeof studio.rating === 'number' ? studio.rating : 0,
  };
}

/**
 * Studio business logic. Methods are async because repositories may be
 * backed by MongoDB (promise-based driver) or by the in-memory test
 * repositories; `await` works uniformly for both.
 */
class StudioService {
  constructor(studioRepository) {
    this.studioRepository = studioRepository;
  }

  async createStudio(data) {
    const now = new Date().toISOString();
    const studio = {
      id: randomUUID(),
      title: data.title,
      category: data.category,
      hourlyRate: Number(data.hourlyRate),
      securityDeposit: Number(data.securityDeposit ?? 0),
      maxCapacity: Number(data.maxCapacity),
      location: data.location,
      address: data.address || '',
      image: data.image || '',
      gallery: data.gallery || [],
      amenities: data.amenities || [],
      overview: data.overview,
      ownerName: data.ownerName,
      ownerEmail: data.ownerEmail,
      ...(data.ownerId ? { ownerId: data.ownerId } : {}),
      rating: typeof data.rating === 'number' ? data.rating : 0,
      reviews: [],
      createdAt: now,
      updatedAt: now,
    };
    return withReviewCount(await this.studioRepository.create(studio));
  }

  /**
   * filters: { search, category, location, minHourlyRate, maxHourlyRate, sort }
   * pagination is applied by the controller via paginate().
   */
  async listStudios(filters = {}) {
    let studios = (await this.studioRepository.findAll()).map(withReviewCount);

    if (filters.search) {
      const needle = String(filters.search).trim().toLowerCase();
      if (needle) {
        studios = studios.filter((s) => s.title.toLowerCase().includes(needle));
      }
    }
    if (filters.category) {
      const needle = String(filters.category).trim().toLowerCase();
      studios = studios.filter((s) => s.category.toLowerCase() === needle);
    }
    if (filters.location) {
      const needle = String(filters.location).trim().toLowerCase();
      studios = studios.filter((s) => s.location.toLowerCase().includes(needle));
    }
    if (filters.minHourlyRate !== undefined) {
      studios = studios.filter((s) => s.hourlyRate >= filters.minHourlyRate);
    }
    if (filters.maxHourlyRate !== undefined) {
      studios = studios.filter((s) => s.hourlyRate <= filters.maxHourlyRate);
    }

    const sort = normalizeSort(filters.sort);
    studios.sort(SORTS[sort]);
    return studios;
  }

  async getFeaturedStudios(limit = 6) {
    const studios = (await this.studioRepository.findAll()).map(withReviewCount);
    studios.sort(SORTS.rating);
    return studios.slice(0, limit);
  }

  async getStudioById(id) {
    if (!id || typeof id !== 'string' || !id.trim()) {
      throw ApiError.badRequest('A valid studio id is required');
    }
    const studio = await this.studioRepository.findById(id.trim());
    if (!studio) {
      throw ApiError.notFound(`Studio not found: ${id}`);
    }
    return withReviewCount(studio);
  }

  async getStudiosByOwnerEmail(ownerEmail) {
    if (!ownerEmail || !String(ownerEmail).trim()) {
      throw ApiError.badRequest(
        'ownerEmail query parameter is required (development-only filter; authentication is not implemented)'
      );
    }
    const studios = await this.studioRepository.findByOwnerEmail(ownerEmail.trim());
    return studios.map(withReviewCount).sort(SORTS.newest);
  }

  async updateStudio(id, changes) {
    await this.getStudioById(id); // throws 404 when missing
    const normalized = { ...changes, updatedAt: new Date().toISOString() };
    if (normalized.hourlyRate !== undefined) normalized.hourlyRate = Number(normalized.hourlyRate);
    if (normalized.securityDeposit !== undefined) {
      normalized.securityDeposit = Number(normalized.securityDeposit);
    }
    if (normalized.maxCapacity !== undefined) normalized.maxCapacity = Number(normalized.maxCapacity);
    if (normalized.rating !== undefined) normalized.rating = Number(normalized.rating);
    const updated = await this.studioRepository.update(id.trim(), normalized);
    return withReviewCount(updated);
  }

  async deleteStudio(id) {
    await this.getStudioById(id); // throws 404 when missing
    await this.studioRepository.remove(id.trim());
    return { id: id.trim() };
  }
}

export default StudioService;
export { SORTS };
export { normalizeSort };
