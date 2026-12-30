import { z } from 'zod';
import { STUDIO_CATEGORIES } from '../constants.js';
import ApiError from '../utils/ApiError.js';

const optionalUrlString = z
  .string({ message: 'Must be a string' })
  .trim()
  .max(2048, 'URL is too long')
  .optional();

const studioFields = {
  title: z
    .string({ required_error: 'title is required' })
    .trim()
    .min(3, 'title must be at least 3 characters')
    .max(120, 'title must be at most 120 characters'),
  category: z.enum(STUDIO_CATEGORIES, {
    required_error: 'category is required',
    message: `category must be one of: ${STUDIO_CATEGORIES.join(', ')}`,
  }),
  hourlyRate: z.coerce
    .number({ required_error: 'hourlyRate is required' })
    .positive('hourlyRate must be greater than 0')
    .max(100000, 'hourlyRate is unrealistically high'),
  securityDeposit: z.coerce
    .number()
    .min(0, 'securityDeposit cannot be negative')
    .max(1000000, 'securityDeposit is unrealistically high')
    .optional()
    .default(0),
  maxCapacity: z.coerce
    .number({ required_error: 'maxCapacity is required' })
    .int('maxCapacity must be a whole number')
    .min(1, 'maxCapacity must be at least 1')
    .max(1000, 'maxCapacity must be at most 1000'),
  location: z
    .string({ required_error: 'location is required' })
    .trim()
    .min(2, 'location is required')
    .max(120, 'location must be at most 120 characters'),
  address: z.string().trim().max(255).optional().default(''),
  image: optionalUrlString,
  gallery: z
    .array(z.string().trim().min(1).max(2048))
    .max(20, 'gallery may contain at most 20 images')
    .optional()
    .default([]),
  amenities: z
    .array(z.string().trim().min(1).max(80))
    .max(30, 'amenities may contain at most 30 items')
    .optional()
    .default([]),
  overview: z
    .string({ required_error: 'overview is required' })
    .trim()
    .min(10, 'overview must be at least 10 characters')
    .max(5000, 'overview must be at most 5000 characters'),
  ownerName: z
    .string({ required_error: 'ownerName is required' })
    .trim()
    .min(2, 'ownerName is required')
    .max(120, 'ownerName must be at most 120 characters'),
  ownerEmail: z
    .string({ required_error: 'ownerEmail is required' })
    .trim()
    .email('ownerEmail must be a valid email address')
    .max(254),
  // Optional on creation; normally populated by seed data / reviews later.
  rating: z.coerce
    .number()
    .min(0, 'rating cannot be below 0')
    .max(5, 'rating cannot exceed 5')
    .optional(),
};

const createStudioSchema = z.object(studioFields);

// Every field optional for PATCH (no zod defaults, so a partial update
// never overwrites omitted fields), but at least one field must be
// supplied (enforced in parseUpdateStudioBody below).
const updateStudioSchema = z
  .object({
    title: studioFields.title.optional(),
    category: studioFields.category.optional(),
    hourlyRate: studioFields.hourlyRate.optional(),
    securityDeposit: z.coerce
      .number()
      .min(0, 'securityDeposit cannot be negative')
      .max(1000000, 'securityDeposit is unrealistically high')
      .optional(),
    maxCapacity: studioFields.maxCapacity.optional(),
    location: studioFields.location.optional(),
    address: z.string().trim().max(255).optional(),
    image: optionalUrlString,
    gallery: z
      .array(z.string().trim().min(1).max(2048))
      .max(20, 'gallery may contain at most 20 images')
      .optional(),
    amenities: z
      .array(z.string().trim().min(1).max(80))
      .max(30, 'amenities may contain at most 30 items')
      .optional(),
    overview: studioFields.overview.optional(),
    ownerName: studioFields.ownerName.optional(),
    ownerEmail: studioFields.ownerEmail.optional(),
    rating: studioFields.rating.optional(),
  })
  ;

function parseCreateStudioBody(body) {
  const parsed = createStudioSchema.safeParse(body ?? {});
  if (!parsed.success) throw parsed.error;
  const data = parsed.data;
  return {
    ...data,
    image: data.image || '',
    gallery: data.gallery ?? [],
    amenities: data.amenities ?? [],
    address: data.address ?? '',
    securityDeposit: data.securityDeposit ?? 0,
  };
}

function parseUpdateStudioBody(body) {
  if (!body || typeof body !== 'object' || Object.keys(body).length === 0) {
    throw ApiError.badRequest('At least one field must be provided to update a studio');
  }
  const parsed = updateStudioSchema.safeParse(body);
  if (!parsed.success) throw parsed.error;
  // Drop undefined values so we never overwrite a field with undefined.
  return Object.fromEntries(
    Object.entries(parsed.data).filter(([, v]) => v !== undefined)
  );
}

export {
  createStudioSchema,
  updateStudioSchema,
  parseCreateStudioBody,
  parseUpdateStudioBody,
};
