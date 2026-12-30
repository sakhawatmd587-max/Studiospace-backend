import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import request from 'supertest';
import createApp from '../src/app.js';
import {
  connectDatabase,
  closeDatabase,
  isConnected,
  getDbIfConnected,
  isRetryableConnectionError,
  summarizeConnectionError,
} from '../src/config/database.js';

function execNode(args, options) {
  return new Promise((resolve) => {
    execFile(process.execPath, args, options, (error, stdout, stderr) => {
      resolve({
        code: error ? error.code : 0,
        stdout: stdout || '',
        stderr: stderr || '',
      });
    });
  });
}

describe('MongoDB unavailable / misconfigured behaviour', () => {
  afterEach(async () => {
    await closeDatabase();
  });

  it('connectDatabase rejects clearly when MONGODB_URI is missing', async () => {
    await expect(connectDatabase({ uri: '' })).rejects.toThrow(/MONGODB_URI is missing/);
    expect(isConnected()).toBe(false);
    expect(getDbIfConnected()).toBeNull();
  });

  it('connectDatabase rejects when MongoDB is unreachable (no silent in-memory fallback)', async () => {
    await expect(
      connectDatabase({
        uri: 'mongodb://127.0.0.1:1/studiospace-test-unavailable',
        dbName: 'studiospace-test-unavailable',
        serverSelectionTimeoutMS: 600,
        connectionAttempts: 1,
        retryBackoffMs: 0,
      })
    ).rejects.toThrow(/Could not connect to MongoDB/);
    expect(isConnected()).toBe(false);
    expect(getDbIfConnected()).toBeNull();
  });

  it('classifies transient DNS/network failures as retryable and auth failures as not', () => {
    const srvRefused = new Error('querySrv ECONNREFUSED _mongodb._tcp.example.mongodb.net');
    srvRefused.code = 'ECONNREFUSED';
    const wrappedSrv = new Error('Could not connect to MongoDB');
    wrappedSrv.cause = srvRefused;
    expect(isRetryableConnectionError(wrappedSrv)).toBe(true);

    const authFailed = new Error('Authentication failed.');
    authFailed.code = 18;
    expect(isRetryableConnectionError(authFailed)).toBe(false);

    const selection = new Error('Server selection timed out');
    selection.name = 'MongoServerSelectionError';
    expect(isRetryableConnectionError(selection)).toBe(true);
  });

  it('summarizes connection errors without leaking URIs, credentials, or Atlas hosts', () => {
    const cause = new Error(
      'querySrv ECONNREFUSED _mongodb._tcp.studiospacecluster.ab123.mongodb.net'
    );
    cause.code = 'ECONNREFUSED';
    const wrapped = new Error('Could not connect to MongoDB');
    wrapped.cause = cause;
    const summary = summarizeConnectionError(wrapped);
    expect(summary).toMatch(/ECONNREFUSED/);
    expect(summary).toMatch(/querySrv/);
    expect(summary).not.toMatch(/mongodb\.net/);
    expect(summary).not.toMatch(/mongodb(\+srv)?:\/\//i);
  });

  it('server startup exits with a clear configuration error when MONGODB_URI is missing', async () => {
    const serverRoot = path.join(__dirname, '..');
    const result = await execNode([path.join(serverRoot, 'src', 'index.js')], {
      cwd: serverRoot,
      timeout: 20000,
      env: { ...process.env, MONGODB_URI: '', PORT: '0' },
    });
    expect(result.code).toBe(1);
    expect(`${result.stdout}\n${result.stderr}`).toMatch(/MONGODB_URI is not set/);
  }, 30000);

  it('health endpoint returns 503 when MongoDB is configured but unreachable', async () => {
    const failingDb = {
      command: async () => {
        throw new Error('connection refused (simulated)');
      },
    };
    const app = createApp({ db: failingDb, mongoClient: null });
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.data.status).toBe('unavailable');
    expect(res.body.data.database).toBe('disconnected');
    // No credentials/internal details leaked.
    expect(JSON.stringify(res.body)).not.toMatch(/mongodb(\+srv)?:\/\//i);
    expect(JSON.stringify(res.body)).not.toMatch(/connection refused/i);
  });

  it('health endpoint reports mongodb when the configured database answers ping', async () => {
    const healthyDb = { command: async () => ({ ok: 1 }) };
    const app = createApp({ db: healthyDb, mongoClient: null });
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toBe('mongodb');
  });

  it('health endpoint keeps its 200 contract for in-memory test repositories', async () => {
    const app = createApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toBe('memory');
  });
});
