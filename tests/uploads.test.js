import request from 'supertest';
import createApp from '../src/app.js';
import UploadService from '../src/services/uploadService.js';
import { PNG_BUFFER } from './helpers.js';

describe('Image upload API (POST /api/uploads/image)', () => {
  const savedKey = process.env.IMGBB_API_KEY;

  beforeEach(() => {
    delete process.env.IMGBB_API_KEY;
  });

  afterAll(() => {
    if (savedKey === undefined) delete process.env.IMGBB_API_KEY;
    else process.env.IMGBB_API_KEY = savedKey;
  });

  it('rejects a request with no file', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/uploads/image')
      .field('note', 'no file here');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/no image file/i);
  });

  it('rejects malformed multipart bodies with 400 (not 500)', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/uploads/image')
      .set('Content-Type', 'multipart/form-data')
      .send('this is not a multipart body');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('rejects non-image files', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/uploads/image')
      .attach('image', Buffer.from('plain text, definitely not an image'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/invalid file type/i);
  });

  it('rejects files over the size limit with 413', async () => {
    const app = createApp();
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 1024, 1);
    const res = await request(app)
      .post('/api/uploads/image')
      .attach('image', oversized, {
        filename: 'huge.png',
        contentType: 'image/png',
      });
    expect(res.status).toBe(413);
    expect(res.body.success).toBe(false);
  });

  it('returns a clear 503 configuration error when IMGBB_API_KEY is not set (never fakes success)', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/uploads/image')
      .attach('image', PNG_BUFFER, {
        filename: 'valid.png',
        contentType: 'image/png',
      });
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/IMGBB_API_KEY/);
    expect(res.body.data).toBeUndefined();
  });

  it('uploads to ImgBB and returns the resulting URL when configured', async () => {
    const seen = {};
    const fakeUploadService = new UploadService({
      apiKeyProvider: () => 'test-key-123',
      fetchImpl: async (url, options) => {
        seen.url = url;
        seen.method = options.method;
        seen.hasBody = Boolean(options.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              url: 'https://i.ibb.co/fakeid/test-studio.jpg',
              display_url: 'https://i.ibb.co/fakeid/test-studio.jpg',
              thumb: { url: 'https://i.ibb.co/fakeid/test-studio-thumb.jpg' },
              delete_url: 'https://ibb.co/delete/fakeid',
            },
          }),
        };
      },
    });

    const app = createApp({ uploadService: fakeUploadService });
    const res = await request(app)
      .post('/api/uploads/image')
      .attach('image', PNG_BUFFER, {
        filename: 'test-studio.png',
        contentType: 'image/png',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.url).toBe('https://i.ibb.co/fakeid/test-studio.jpg');
    expect(seen.url).toContain('key=test-key-123');
    expect(seen.method).toBe('POST');
    expect(seen.hasBody).toBe(true);
  });

  it('maps ImgBB API errors to a 502 instead of faking success', async () => {
    const failingUploadService = new UploadService({
      apiKeyProvider: () => 'bad-key',
      fetchImpl: async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          success: false,
          error: { message: 'Invalid API key' },
        }),
      }),
    });

    const app = createApp({ uploadService: failingUploadService });
    const res = await request(app)
      .post('/api/uploads/image')
      .attach('image', PNG_BUFFER, {
        filename: 'test-studio.png',
        contentType: 'image/png',
      });

    expect(res.status).toBe(502);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/Image upload failed/i);
  });
});
