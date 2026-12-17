import fs from 'fs';
import jwt from 'jsonwebtoken';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBackendApp } from '../backend/src/app.ts';
import { AuthService } from '../backend/src/auth/auth.service.ts';
import { validateMenuImageBuffer } from '../backend/src/common/imageValidator.ts';
import { ErrorEnvelopeSchema, SuccessEnvelopeSchema } from '../backend/src/common/response.ts';
import { hasMongoInjectionKeys } from '../backend/src/common/sanitize.ts';
import { appConfig, loadConfig } from '../backend/src/config/env.ts';
import {
  formatRestaurantSequence,
  LocalDataRepository,
} from '../backend/src/database/repository.ts';
import { LocalFallbackStorageService } from '../backend/src/storage/storage.service.ts';

function createMinimalValidPng(): Buffer {
  // Valid minimal PNG signature + IHDR + IDAT + IEND chunks
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
    0xde, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
    0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
}

function createMinimalValidJpeg(): Buffer {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
    0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
    0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
  ]);
}

describe('Unit Validators & Helpers', () => {
  it('formats sequential restaurant IDs correctly', () => {
    expect(formatRestaurantSequence(1)).toBe('REST001');
    expect(formatRestaurantSequence(12)).toBe('REST012');
    expect(formatRestaurantSequence(105)).toBe('REST105');
  });

  it('validates authentic PNG and JPEG signatures and rejects invalid/corrupted buffers', () => {
    const png = createMinimalValidPng();
    const jpg = createMinimalValidJpeg();

    expect(validateMenuImageBuffer(png, 'image/png', 1024 * 1024).mimeType).toBe('image/png');
    expect(validateMenuImageBuffer(jpg, 'image/jpeg', 1024 * 1024).mimeType).toBe('image/jpeg');

    expect(() => validateMenuImageBuffer(Buffer.alloc(0), 'image/png', 1024)).toThrow(
      'Menu image file is empty',
    );
    expect(() => validateMenuImageBuffer(Buffer.from('not-an-image'), 'image/png', 1024)).toThrow(
      'Invalid or unsupported image signature',
    );
    expect(() => validateMenuImageBuffer(png, 'image/jpeg', 1024)).toThrow(
      'File signature does not match declared MIME type',
    );
    expect(() => validateMenuImageBuffer(png, 'image/png', 10)).toThrow(
      'exceeds maximum size',
    );
  });

  it('detects NoSQL operator injection keys recursively', () => {
    expect(hasMongoInjectionKeys({ email: { $gt: '' } })).toBe(true);
    expect(hasMongoInjectionKeys({ 'user.role': 'admin' })).toBe(true);
    expect(hasMongoInjectionKeys({ email: 'admin@example.com' })).toBe(false);
  });
});

describe('MenuCloud End-to-End API Integration & Contract Tests', () => {
  let tempDir: string;
  let app: ReturnType<typeof createBackendApp>;
  let authToken = '';
  let firstMenuId = '';

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'menucloud-test-'));
    const repo = new LocalDataRepository(path.join(tempDir, 'db.json'));
    const storage = new LocalFallbackStorageService(path.join(tempDir, 'uploads'));
    const authService = new AuthService(repo);
    app = createBackendApp({ repo, storage, authService });
  });

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('returns valid health and readiness contract envelopes', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(() => SuccessEnvelopeSchema.parse(res.body)).not.toThrow();
    expect(res.body.data.status).toBe('ok');

    const ready = await request(app).get('/api/v1/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.data.ready).toBe(true);
  });

  it('blocks unauthorized access to protected admin routes and rejects malformed/expired JWTs', async () => {
    const unauth = await request(app).get('/api/v1/restaurants');
    expect(unauth.status).toBe(401);
    expect(() => ErrorEnvelopeSchema.parse(unauth.body)).not.toThrow();

    const malformed = await request(app)
      .get('/api/v1/restaurants')
      .set('Authorization', 'Bearer malformed-token');
    expect(malformed.status).toBe(401);

    const expiredToken = jwt.sign(
      { sub: '1', email: 'a@b.com', name: 'Admin', role: 'ADMIN', jti: 'exp-1' },
      appConfig.jwtSecret,
      { expiresIn: -10 },
    );
    const expired = await request(app)
      .get('/api/v1/restaurants')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expired.status).toBe(401);
    expect(expired.body.errorCode).toBe('TOKEN_EXPIRED');
  });

  it('supports one-time admin bootstrap, locks setup, authenticates, and enforces NoSQL injection protection', async () => {
    const bootBefore = await request(app).get('/api/v1/auth/bootstrap-status');
    expect(bootBefore.status).toBe(200);
    expect(bootBefore.body.data.needsSetup).toBe(true);

    const setupRes = await request(app).post('/api/v1/auth/setup').send({
      name: 'Cloud Admin',
      email: 'admin@menucloud.test',
      password: 'Password123',
    });
    expect(setupRes.status).toBe(201);
    expect(() => SuccessEnvelopeSchema.parse(setupRes.body)).not.toThrow();
    expect(setupRes.body.data.admin.passwordHash).toBeUndefined();

    const lockedSetup = await request(app).post('/api/v1/auth/setup').send({
      name: 'Attacker',
      email: 'attacker@menucloud.test',
      password: 'Password123',
    });
    expect(lockedSetup.status).toBe(403);

    const injectionRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: { $gt: '' }, password: 'Password123' });
    expect(injectionRes.status).toBe(400);
    expect(injectionRes.body.errorCode).toBe('INVALID_INPUT_OPERATORS');

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@menucloud.test',
      password: 'Password123',
    });
    expect(loginRes.status).toBe(200);
    authToken = loginRes.body.data.token;
    expect(typeof authToken).toBe('string');

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${authToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.admin.email).toBe('admin@menucloud.test');
  });

  it('generates atomic sequential IDs (REST001, REST002, REST003) under concurrent requests', async () => {
    const createPayloads = [
      {
        name: 'ABC Restaurant',
        contactPerson: 'Alice Johnson',
        email: 'abc@example.com',
        phone: '+1 555 010 0001',
        address: '101 Main Street',
      },
      {
        name: 'Bistro Two',
        contactPerson: 'Bob Smith',
        email: 'bistro@example.com',
        phone: '+1 555 010 0002',
        address: '202 Oak Avenue',
      },
      {
        name: 'Cafe Three',
        contactPerson: 'Carol Lee',
        email: 'cafe@example.com',
        phone: '+1 555 010 0003',
        address: '303 Pine Road',
      },
    ];

    const responses = await Promise.all(
      createPayloads.map((body) =>
        request(app)
          .post('/api/v1/restaurants')
          .set('Authorization', `Bearer ${authToken}`)
          .send(body),
      ),
    );

    const ids = responses.map((r) => {
      expect(r.status).toBe(201);
      return r.body.data.restaurant.restaurantId;
    });
    expect(new Set(ids)).toEqual(new Set(['REST001', 'REST002', 'REST003']));
  });

  it('uploads menu v1, replaces with v2, tracks history, and isolates REST001 from REST002', async () => {
    const png1 = createMinimalValidPng();
    const png2 = createMinimalValidPng();

    // Reject invalid non-image file
    const badUpload = await request(app)
      .post('/api/v1/restaurants/REST001/menus')
      .set('Authorization', `Bearer ${authToken}`)
      .attach('menuImage', Buffer.from('not-png'), {
        filename: 'evil.png',
        contentType: 'image/png',
      });
    expect(badUpload.status).toBe(400);

    // Upload v1 for REST001
    const uploadV1 = await request(app)
      .post('/api/v1/restaurants/REST001/menus')
      .set('Authorization', `Bearer ${authToken}`)
      .attach('menuImage', png1, {
        filename: 'menu-v1.png',
        contentType: 'image/png',
      });
    expect(uploadV1.status).toBe(201);
    expect(uploadV1.body.data.menu.version).toBe(1);
    firstMenuId = uploadV1.body.data.menu.id;

    // Verify display REST001 shows v1 while REST002 stays v0
    const disp1V1 = await request(app).get('/api/v1/display/REST001');
    expect(disp1V1.status).toBe(200);
    expect(disp1V1.body.data.available).toBe(true);
    expect(disp1V1.body.data.menu.version).toBe(1);

    const disp2Before = await request(app).get('/api/v1/display/REST002/version');
    expect(disp2Before.status).toBe(200);
    expect(disp2Before.body.data.version).toBe(0);

    // Reject replacement without confirmReplace=true
    const unconfirmedReplace = await request(app)
      .patch(`/api/v1/restaurants/REST001/menus/${firstMenuId}/replace`)
      .set('Authorization', `Bearer ${authToken}`)
      .attach('menuImage', png2, {
        filename: 'menu-v2.png',
        contentType: 'image/png',
      });
    expect(unconfirmedReplace.status).toBe(400);

    // Confirm replacement -> v2
    const confirmedReplace = await request(app)
      .patch(`/api/v1/restaurants/REST001/menus/${firstMenuId}/replace`)
      .set('Authorization', `Bearer ${authToken}`)
      .field('confirmReplace', 'true')
      .attach('menuImage', png2, {
        filename: 'menu-v2.png',
        contentType: 'image/png',
      });
    expect(confirmedReplace.status).toBe(200);
    expect(confirmedReplace.body.data.menu.version).toBe(2);

    // Isolation check: REST001 is v2, REST002 is unchanged at v0
    const disp1Ver = await request(app).get('/api/v1/display/REST001/version');
    const disp2Ver = await request(app).get('/api/v1/display/REST002/version');
    expect(disp1Ver.body.data.version).toBe(2);
    expect(disp2Ver.body.data.version).toBe(0);

    // Verify upload history records both UPLOAD and REPLACE
    const histRes = await request(app)
      .get('/api/v1/restaurants/REST001/menus/history')
      .set('Authorization', `Bearer ${authToken}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.history).toHaveLength(2);
    expect(histRes.body.data.history[0].action).toBe('REPLACE');
    expect(histRes.body.data.history[1].action).toBe('UPLOAD');
  });

  it('blocks menu uploads and hides public display menus when subscription is deactivated', async () => {
    const deact = await request(app)
      .patch('/api/v1/subscriptions/REST001/deactivate')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ notes: 'Non-payment pause' });
    expect(deact.status).toBe(200);
    expect(deact.body.data.subscription.status).toBe('INACTIVE');

    // Public display must NOT expose active menu URL
    const blockedDisplay = await request(app).get('/api/v1/display/REST001');
    expect(blockedDisplay.status).toBe(200);
    expect(blockedDisplay.body.data.available).toBe(false);
    expect(blockedDisplay.body.data.menu).toBeNull();
    expect(blockedDisplay.body.data.reason).toBe('SUBSCRIPTION_INACTIVE');

    // Menu upload blocked while subscription inactive
    const blockedUpload = await request(app)
      .post('/api/v1/restaurants/REST001/menus')
      .set('Authorization', `Bearer ${authToken}`)
      .attach('menuImage', createMinimalValidPng(), {
        filename: 'blocked.png',
        contentType: 'image/png',
      });
    expect(blockedUpload.status).toBe(403);
    expect(blockedUpload.body.errorCode).toBe('SUBSCRIPTION_INACTIVE');

    // Reactivate subscription
    const react = await request(app)
      .patch('/api/v1/subscriptions/REST001/activate')
      .set('Authorization', `Bearer ${authToken}`)
      .send({});
    expect(react.status).toBe(200);

    const restoredDisplay = await request(app).get('/api/v1/display/REST001');
    expect(restoredDisplay.status).toBe(200);
    expect(restoredDisplay.body.data.available).toBe(true);
    expect(restoredDisplay.body.data.menu.version).toBe(2);
  });

  it('validates polling interval bounds and revokes JWT on logout', async () => {
    const invalidSettings = await request(app)
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ pollingIntervalMs: 500 });
    expect(invalidSettings.status).toBe(400);

    const validSettings = await request(app)
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ pollingIntervalMs: 5000 });
    expect(validSettings.status).toBe(200);

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${authToken}`);
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${authToken}`);
    expect(afterLogout.status).toBe(401);
    expect(afterLogout.body.errorCode).toBe('TOKEN_REVOKED');
  });

  it('reads cloud env vars securely, excludes secrets from health output, and flags unreachable configured deps', async () => {
    const prevEnv = {
      MONGODB_URI: process.env.MONGODB_URI,
      AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID,
      AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY,
      AWS_REGION: process.env.AWS_REGION,
      AWS_S3_BUCKET: process.env.AWS_S3_BUCKET,
      JWT_SECRET: process.env.JWT_SECRET,
    };

    try {
      process.env.MONGODB_URI = 'mongodb+srv://user:supersecret@cluster.example.net/menucloud';
      process.env.AWS_ACCESS_KEY_ID = 'AKIA_TEST_KEY';
      process.env.AWS_SECRET_ACCESS_KEY = 'SUPER_SECRET_AWS_KEY';
      process.env.AWS_REGION = 'ap-southeast-1';
      process.env.AWS_S3_BUCKET = 'menucloud-prod-menus';
      process.env.JWT_SECRET = 'jwt-test-signing-key-value';

      const cfg = loadConfig();
      expect(cfg.mongodbUri).toBe(process.env.MONGODB_URI);
      expect(cfg.aws.isConfigured).toBe(true);
      expect(cfg.aws.region).toBe('ap-southeast-1');
      expect(cfg.aws.bucket).toBe('menucloud-prod-menus');
      expect(cfg.jwtSecretConfigured).toBe(true);
      expect(cfg.jwtSecret).toBe('jwt-test-signing-key-value');

      const healthRes = await request(app).get('/api/v1/health');
      expect(healthRes.status).toBe(200);
      const serialized = JSON.stringify(healthRes.body);
      expect(serialized).not.toContain('supersecret');
      expect(serialized).not.toContain('AKIA_TEST_KEY');
      expect(serialized).not.toContain('SUPER_SECRET_AWS_KEY');
      expect(serialized).not.toContain('jwt-test-signing-key-value');
      expect(healthRes.body.data.auth).toHaveProperty('jwtSecretConfigured');
    } finally {
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }

    // Verify /health/ready returns 503 when a configured service reports unreachable
    const mockRepo = new LocalDataRepository(path.join(tempDir, 'db2.json'));
    mockRepo.checkHealth = async () => ({
      driver: 'mongodb-atlas',
      configured: true,
      connected: false,
      status: 'unreachable',
      databaseName: 'menucloud',
      latencyMs: null,
    });
    const degradedApp = createBackendApp({
      repo: mockRepo,
      storage: new LocalFallbackStorageService(path.join(tempDir, 'uploads2')),
      authService: new AuthService(mockRepo),
    });

    const readyFail = await request(degradedApp).get('/api/v1/health/ready');
    expect(readyFail.status).toBe(503);
    expect(readyFail.body.errorCode).toBe('DEPENDENCY_UNAVAILABLE');

    const healthDegraded = await request(degradedApp).get('/api/v1/health');
    expect(healthDegraded.status).toBe(200);
    expect(healthDegraded.body.data.status).toBe('degraded');
  });

  it('maps Mongoose disconnected/buffering errors to 503 DATABASE_UNAVAILABLE instead of 500', async () => {
    const disconnectedRepo = new LocalDataRepository(path.join(tempDir, 'db3.json'));
    disconnectedRepo.findAdminByEmail = async () => {
      const err = new Error(
        'Cannot call `admins.findOne()` before initial connection is complete if `bufferCommands = false`.',
      );
      err.name = 'MongooseError';
      throw err;
    };
    const unavailableApp = createBackendApp({
      repo: disconnectedRepo,
      storage: new LocalFallbackStorageService(path.join(tempDir, 'uploads3')),
      authService: new AuthService(disconnectedRepo),
    });

    const res = await request(unavailableApp)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@menucloud.test', password: 'Password123' });
    expect(res.status).toBe(503);
    expect(() => ErrorEnvelopeSchema.parse(res.body)).not.toThrow();
    expect(res.body.errorCode).toBe('DATABASE_UNAVAILABLE');
  });

  it('safely falls back to 8h when JWT_EXPIRES_IN is set to a non-timespan value', () => {
    const prev = process.env.JWT_EXPIRES_IN;
    try {
      process.env.JWT_EXPIRES_IN = 'not-a-valid-timespan-secret';
      const cfg = loadConfig();
      expect(cfg.jwtExpiresIn).toBe('8h');

      process.env.JWT_EXPIRES_IN = '12h';
      expect(loadConfig().jwtExpiresIn).toBe('12h');
    } finally {
      if (prev === undefined) delete process.env.JWT_EXPIRES_IN;
      else process.env.JWT_EXPIRES_IN = prev;
    }
  });

  it('allows an authenticated admin to securely update their password after verifying current password', async () => {
    const pwRepo = new LocalDataRepository(path.join(tempDir, 'db-pw.json'));
    const pwApp = createBackendApp({
      repo: pwRepo,
      storage: new LocalFallbackStorageService(path.join(tempDir, 'uploads-pw')),
      authService: new AuthService(pwRepo),
    });

    const setup = await request(pwApp).post('/api/v1/auth/setup').send({
      name: 'Admin User',
      email: 'pwadmin@menucloud.test',
      password: 'OldPassword123',
    });
    expect(setup.status).toBe(201);
    const token = setup.body.data.token as string;

    const wrongCurr = await request(pwApp)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'WrongPassword1', newPassword: 'NewPassword123' });
    expect(wrongCurr.status).toBe(401);
    expect(wrongCurr.body.errorCode).toBe('INVALID_CURRENT_PASSWORD');

    const okUpdate = await request(pwApp)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'OldPassword123', newPassword: 'NewPassword123' });
    expect(okUpdate.status).toBe(200);
    expect(okUpdate.body.data.updated).toBe(true);

    const oldLogin = await request(pwApp)
      .post('/api/v1/auth/login')
      .send({ email: 'pwadmin@menucloud.test', password: 'OldPassword123' });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(pwApp)
      .post('/api/v1/auth/login')
      .send({ email: 'pwadmin@menucloud.test', password: 'NewPassword123' });
    expect(newLogin.status).toBe(200);
    expect(typeof newLogin.body.data.token).toBe('string');
  });

  it('allows MENUCLOUD_ADMIN_PASSWORD to override a stale ADMIN_PASSWORD env var', () => {
    const prevAdmin = process.env.ADMIN_PASSWORD;
    const prevOverride = process.env.MENUCLOUD_ADMIN_PASSWORD;
    try {
      process.env.ADMIN_PASSWORD = 'OldStalePassword1';
      process.env.MENUCLOUD_ADMIN_PASSWORD = 'FreshOverridePass2';
      expect(loadConfig().adminPassword).toBe('FreshOverridePass2');
    } finally {
      if (prevAdmin === undefined) delete process.env.ADMIN_PASSWORD;
      else process.env.ADMIN_PASSWORD = prevAdmin;
      if (prevOverride === undefined) delete process.env.MENUCLOUD_ADMIN_PASSWORD;
      else process.env.MENUCLOUD_ADMIN_PASSWORD = prevOverride;
    }
  });
});
