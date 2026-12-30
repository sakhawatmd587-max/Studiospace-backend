import request from 'supertest';
import createApp from '../src/app.js';

describe('Health and general behaviour', () => {
  let app;
  beforeEach(() => {
    app = createApp();
  });

  it('GET /api/health returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  it('GET / returns API info noting the in-memory limitation', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.body.data.endpoints.studios).toBe('/api/studios');
    expect(res.body.data.note).toMatch(/not implemented yet/i);
  });

  it('unknown routes return a consistent 404 envelope', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/not found/i);
  });

  it('malformed JSON returns 400, not a 500', async () => {
    const res = await request(app)
      .post('/api/studios')
      .set('Content-Type', 'application/json')
      .send('{ this is not json');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/invalid json/i);
  });
});
