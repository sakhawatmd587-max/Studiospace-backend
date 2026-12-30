import request from 'supertest';
import createApp from '../src/app.js';
import { validStudioPayload } from './helpers.js';

describe('Studios API', () => {
  let app;
  beforeEach(() => {
    app = createApp();
  });

  async function createStudio(payload = validStudioPayload()) {
    const res = await request(app).post('/api/studios').send(payload);
    expect(res.status).toBe(201);
    return res.body.data;
  }

  it('creates a studio with defaults for rating/reviews', async () => {
    const studio = await createStudio();
    expect(studio.id).toBeTruthy();
    expect(studio.title).toBe('Test Creative Studio');
    expect(studio.hourlyRate).toBe(50);
    expect(studio.rating).toBe(0);
    expect(studio.reviews).toEqual([]);
    expect(studio.reviewCount).toBe(0);
    expect(studio.createdAt).toBeTruthy();
  });

  it('rejects a studio missing required fields with field-level errors', async () => {
    const payload = validStudioPayload();
    delete payload.title;
    delete payload.ownerEmail;
    const res = await request(app).post('/api/studios').send(payload);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    const fields = res.body.errors.map((e) => e.field);
    expect(fields).toContain('title');
    expect(fields).toContain('ownerEmail');
  });

  it('rejects invalid category, email and hourlyRate', async () => {
    for (const bad of [
      { category: 'Castle' },
      { ownerEmail: 'not-an-email' },
      { hourlyRate: -5 },
      { hourlyRate: 0 },
      { maxCapacity: 0 },
      { maxCapacity: 2.5 },
    ]) {
      const res = await request(app)
        .post('/api/studios')
        .send(validStudioPayload(bad));
      expect(res.status).toBe(400);
    }
  });

  it('returns seeded studios with pagination meta and total count', async () => {
    const res = await request(app).get('/api/studios?limit=3&page=1');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(3);
    expect(res.body.pagination.total).toBeGreaterThanOrEqual(8);
    expect(res.body.pagination.totalPages).toBe(
      Math.ceil(res.body.pagination.total / 3)
    );
    expect(res.body.total).toBe(res.body.pagination.total);
  });

  it('supports configurable page size via pageSize alias', async () => {
    const res = await request(app).get('/api/studios?pageSize=4&page=2');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(4);
    expect(res.body.pagination.limit).toBe(4);
    expect(res.body.pagination.page).toBe(2);
  });

  it('searches by title', async () => {
    const res = await request(app).get('/api/studios?search=lumina');
    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBe(1);
    expect(res.body.data[0].title).toMatch(/Lumina/i);
  });

  it('filters by category and location', async () => {
    const byCategory = await request(app).get(
      '/api/studios?category=Photo%20Studio&limit=100'
    );
    expect(byCategory.status).toBe(200);
    expect(
      byCategory.body.data.every((s) => s.category === 'Photo Studio')
    ).toBe(true);
    expect(byCategory.body.pagination.total).toBeGreaterThanOrEqual(2);

    const byLocation = await request(app).get('/api/studios?location=austin');
    expect(byLocation.status).toBe(200);
    expect(byLocation.body.data).toHaveLength(1);
    expect(byLocation.body.data[0].location).toBe('Austin, TX');
  });

  it('filters by minimum and maximum hourly rate', async () => {
    const res = await request(app).get(
      '/api/studios?minHourlyRate=60&maxHourlyRate=70&limit=100'
    );
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    expect(
      res.body.data.every((s) => s.hourlyRate >= 60 && s.hourlyRate <= 70)
    ).toBe(true);
  });

  it('sorts by price ascending/descending and by rating', async () => {
    const asc = await request(app).get('/api/studios?sort=price-asc&limit=100');
    const rates = asc.body.data.map((s) => s.hourlyRate);
    expect(rates).toEqual([...rates].sort((a, b) => a - b));

    const desc = await request(app).get('/api/studios?sort=price-desc&limit=100');
    const descRates = desc.body.data.map((s) => s.hourlyRate);
    expect(descRates).toEqual([...descRates].sort((a, b) => b - a));

    const rated = await request(app).get('/api/studios?sort=rating&limit=100');
    const ratings = rated.body.data.map((s) => s.rating);
    expect(ratings).toEqual([...ratings].sort((a, b) => b - a));
  });

  it('rejects invalid query parameters', async () => {
    for (const url of [
      '/api/studios?sort=banana',
      '/api/studios?page=0',
      '/api/studios?page=abc',
      '/api/studios?limit=0',
      '/api/studios?limit=1000',
      '/api/studios?minHourlyRate=100&maxHourlyRate=10',
      '/api/studios?minHourlyRate=-1',
      '/api/studios?category=Castle',
    ]) {
      const res = await request(app).get(url);
      expect(res.status).toBe(400);
    }
  });

  it('GET /api/studios/featured returns six top-rated/newest studios (not treated as an id)', async () => {
    const res = await request(app).get('/api/studios/featured');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(6);
    const ratings = res.body.data.map((s) => s.rating);
    expect(ratings).toEqual([...ratings].sort((a, b) => b - a));
  });

  it('GET /api/studios/mine filters by development-only ownerEmail and requires it', async () => {
    const missing = await request(app).get('/api/studios/mine');
    expect(missing.status).toBe(400);
    expect(missing.body.message).toMatch(/ownerEmail/);

    const res = await request(app).get(
      '/api/studios/mine?ownerEmail=maya@lumina.studio'
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(
      res.body.data.every((s) => s.ownerEmail === 'maya@lumina.studio')
    ).toBe(true);
  });

  it('gets a single studio including gallery, amenities, owner info and reviews', async () => {
    const res = await request(app).get('/api/studios/seed-studio-1');
    expect(res.status).toBe(200);
    const studio = res.body.data;
    expect(Array.isArray(studio.gallery)).toBe(true);
    expect(studio.gallery.length).toBeGreaterThan(0);
    expect(Array.isArray(studio.amenities)).toBe(true);
    expect(studio.ownerName).toBeTruthy();
    expect(studio.ownerEmail).toBeTruthy();
    expect(Array.isArray(studio.reviews)).toBe(true);
    expect(studio.reviewCount).toBe(studio.reviews.length);
  });

  it('returns 404 for a missing studio id', async () => {
    const res = await request(app).get('/api/studios/no-such-studio');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('updates a studio partially and persists the change', async () => {
    const studio = await createStudio();
    const res = await request(app)
      .patch(`/api/studios/${studio.id}`)
      .send({ hourlyRate: 75, title: 'Renamed Test Studio' });
    expect(res.status).toBe(200);
    expect(res.body.data.hourlyRate).toBe(75);
    expect(res.body.data.title).toBe('Renamed Test Studio');
    // Untouched fields are preserved (PATCH must not reset omitted fields).
    expect(res.body.data.securityDeposit).toBe(100);
    expect(res.body.data.gallery).toHaveLength(1);

    const fetched = await request(app).get(`/api/studios/${studio.id}`);
    expect(fetched.body.data.title).toBe('Renamed Test Studio');
  });

  it('rejects empty and invalid updates, and 404s when updating a missing studio', async () => {
    const studio = await createStudio();

    const empty = await request(app)
      .patch(`/api/studios/${studio.id}`)
      .send({});
    expect(empty.status).toBe(400);

    const invalid = await request(app)
      .patch(`/api/studios/${studio.id}`)
      .send({ category: 'Castle' });
    expect(invalid.status).toBe(400);

    const missing = await request(app)
      .patch('/api/studios/no-such-studio')
      .send({ title: 'Whatever Studio' });
    expect(missing.status).toBe(404);
  });

  it('deletes a studio and then 404s on fetch/delete', async () => {
    const studio = await createStudio();
    const removed = await request(app).delete(`/api/studios/${studio.id}`);
    expect(removed.status).toBe(200);
    expect(removed.body.success).toBe(true);
    expect(removed.body.data.id).toBe(studio.id);

    const fetched = await request(app).get(`/api/studios/${studio.id}`);
    expect(fetched.status).toBe(404);

    const again = await request(app).delete(`/api/studios/${studio.id}`);
    expect(again.status).toBe(404);
  });
});
