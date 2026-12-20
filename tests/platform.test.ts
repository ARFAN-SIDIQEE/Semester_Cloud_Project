import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBackendApp } from '../backend/src/app.ts';
import { AuthService } from '../backend/src/auth/auth.service.ts';
import { PlatformService, addCalendarMonths } from '../backend/src/database/platform.service.ts';
import { LocalDataRepository } from '../backend/src/database/repository.ts';
import { LocalFallbackStorageService } from '../backend/src/storage/storage.service.ts';

function createMinimalValidPng(): Buffer {
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
    0xde, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
    0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
}

describe('Dynamic Menus, Customer Portal RBAC & Subscription Expiry Suite', () => {
  let tempDir: string;
  let repo: LocalDataRepository;
  let storage: LocalFallbackStorageService;
  let platform: PlatformService;
  let app: ReturnType<typeof createBackendApp>;

  let adminToken = '';
  let restAId = '';
  let restBId = '';
  let customerAToken = '';
  let customerBToken = '';
  let customerBId = '';
  let catAId = '';
  let catBId = '';
  let itemA1Id = '';
  let itemA2Id = '';
  let itemBId = '';
  let expiredPlanId = '';

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'menucast-platform-test-'));
    repo = new LocalDataRepository(path.join(tempDir, 'db.json'));
    storage = new LocalFallbackStorageService(path.join(tempDir, 'uploads'));
    const authService = new AuthService(repo);
    platform = new PlatformService(repo, storage, path.join(tempDir, 'platform.json'));
    app = createBackendApp({ repo, storage, authService, platform });

    // Setup admin
    const adminSetup = await request(app).post('/api/v1/auth/setup').send({
      name: 'Super Admin',
      email: 'admin@menucast.test',
      password: 'Password123',
    });
    expect(adminSetup.status).toBe(201);
    adminToken = adminSetup.body.data.token;

    // Create two restaurants
    const rA = await request(app)
      .post('/api/v1/restaurants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Alpine Bistro',
        contactPerson: 'Ali',
        email: 'alpine@test.com',
        phone: '+1-555-0101',
        address: '1 Mountain Rd',
      });
    expect(rA.status).toBe(201);
    restAId = rA.body.data.restaurant.restaurantId;

    const rB = await request(app)
      .post('/api/v1/restaurants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Harbor Grill',
        contactPerson: 'Sara',
        email: 'harbor@test.com',
        phone: '+1-555-0102',
        address: '2 Bay Ave',
      });
    expect(rB.status).toBe(201);
    restBId = rB.body.data.restaurant.restaurantId;
  });

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates isolated customer accounts and allows login only for active accounts', async () => {
    const createA = await request(app)
      .post('/api/v1/admin/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Owner A',
        email: 'ownera@alpine.test',
        password: 'OwnerPass1',
        restaurantId: restAId,
        status: 'ACTIVE',
      });
    expect(createA.status).toBe(201);

    const createB = await request(app)
      .post('/api/v1/admin/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Owner B',
        email: 'ownerb@harbor.test',
        password: 'OwnerPass2',
        restaurantId: restBId,
        status: 'ACTIVE',
      });
    expect(createB.status).toBe(201);
    customerBId = createB.body.data.customer.id;

    const loginA = await request(app).post('/api/v1/customer/auth/login').send({
      email: 'ownera@alpine.test',
      password: 'OwnerPass1',
    });
    expect(loginA.status).toBe(200);
    customerAToken = loginA.body.data.token;

    const loginB = await request(app).post('/api/v1/customer/auth/login').send({
      email: 'ownerb@harbor.test',
      password: 'OwnerPass2',
    });
    expect(loginB.status).toBe(200);
    customerBToken = loginB.body.data.token;

    // Customer A cannot access admin routes
    const adminAttempt1 = await request(app)
      .get('/api/v1/restaurants')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect([401, 403]).toContain(adminAttempt1.status);

    const adminAttempt2 = await request(app)
      .get('/api/v1/admin/customers')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect([401, 403]).toContain(adminAttempt2.status);

    const adminAttempt3 = await request(app)
      .get('/api/v1/subscription-plans')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect([401, 403]).toContain(adminAttempt3.status);

    const adminAttempt4 = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect([401, 403]).toContain(adminAttempt4.status);
  });

  it('enforces strict tenant isolation and blocks disabled customer accounts', async () => {
    // Customer A creates category & items for Restaurant A
    const cA = await request(app)
      .post('/api/v1/customer/categories')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ name: 'Starters', description: 'Warm appetizers', sortOrder: 0, isActive: true });
    expect(cA.status).toBe(201);
    catAId = cA.body.data.category.id;

    // Customer B creates category & item for Restaurant B
    const cB = await request(app)
      .post('/api/v1/customer/categories')
      .set('Authorization', `Bearer ${customerBToken}`)
      .send({ name: 'Seafood', description: 'Fresh catch', sortOrder: 0, isActive: true });
    expect(cB.status).toBe(201);
    catBId = cB.body.data.category.id;

    const iB = await request(app)
      .post('/api/v1/customer/items')
      .set('Authorization', `Bearer ${customerBToken}`)
      .send({
        categoryId: catBId,
        name: 'Grilled Salmon',
        description: 'Lemon butter fillet',
        price: 22.5,
        currency: 'USD',
        enabled: true,
        featured: true,
      });
    expect(iB.status).toBe(201);
    itemBId = iB.body.data.item.id;

    // Customer A tries to update/delete Customer B's category and item -> MUST fail
    const crossCatPatch = await request(app)
      .patch(`/api/v1/customer/categories/${catBId}`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ name: 'Hacked Category' });
    expect(crossCatPatch.status).toBe(404);

    const crossItemDelete = await request(app)
      .delete(`/api/v1/customer/items/${itemBId}`)
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(crossItemDelete.status).toBe(404);

    // Customer A's items list must NOT include Customer B's item
    const listA = await request(app)
      .get('/api/v1/customer/items')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(listA.status).toBe(200);
    expect(listA.body.data.items.some((i: { id: string }) => i.id === itemBId)).toBe(false);

    // Disable Customer B -> blocked from /customer/dashboard and login
    const disableRes = await request(app)
      .patch(`/api/v1/admin/customers/${customerBId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'DISABLED' });
    expect(disableRes.status).toBe(200);

    const blockedMe = await request(app)
      .get('/api/v1/customer/dashboard')
      .set('Authorization', `Bearer ${customerBToken}`);
    expect([401, 403]).toContain(blockedMe.status);

    const blockedLogin = await request(app).post('/api/v1/customer/auth/login').send({
      email: 'ownerb@harbor.test',
      password: 'OwnerPass2',
    });
    expect([401, 403]).toContain(blockedLogin.status);
  });

  it('propagates dynamic menu edits, pricing, dish photos, and background image to display screen', async () => {
    // Update profile & upload background
    const profRes = await request(app)
      .patch('/api/v1/customer/restaurant')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        name: 'Alpine Bistro Updated',
        tagline: 'Wood-fired mountain kitchen',
        displayTheme: 'warm',
      });
    expect(profRes.status).toBe(200);

    const bgRes = await request(app)
      .post('/api/v1/customer/restaurant/background')
      .set('Authorization', `Bearer ${customerAToken}`)
      .attach('image', createMinimalValidPng(), { filename: 'bg.png', contentType: 'image/png' });
    expect(bgRes.status).toBe(200);
    expect(bgRes.body.data.profile.backgroundImageUrl).toBeTruthy();

    // Add 2 menu items (1 enabled, 1 disabled)
    const i1 = await request(app)
      .post('/api/v1/customer/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        categoryId: catAId,
        name: 'Cheese Fondue',
        description: 'Aged alpine cheese pot',
        price: 18,
        currency: 'USD',
        enabled: true,
        featured: true,
      });
    expect(i1.status).toBe(201);
    itemA1Id = i1.body.data.item.id;

    // Upload item photo
    const imgRes = await request(app)
      .post(`/api/v1/customer/items/${itemA1Id}/image`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .attach('image', createMinimalValidPng(), {
        filename: 'fondue.png',
        contentType: 'image/png',
      });
    expect(imgRes.status).toBe(200);
    expect(imgRes.body.data.item.imageUrl).toBeTruthy();

    const i2 = await request(app)
      .post('/api/v1/customer/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        categoryId: catAId,
        name: 'Seasonal Soup',
        price: 9.5,
        currency: 'USD',
        enabled: false,
      });
    expect(i2.status).toBe(201);
    itemA2Id = i2.body.data.item.id;

    // Update price of item 1
    const priceRes = await request(app)
      .patch(`/api/v1/customer/items/${itemA1Id}`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ price: 19.99 });
    expect(priceRes.status).toBe(200);

    // Public display shows updated name, tagline, background, enabled item with new price & image, NOT disabled item
    const displayRes = await request(app).get(`/api/v1/display/${restAId}`);
    expect(displayRes.status).toBe(200);
    expect(displayRes.body.data.available).toBe(true);
    expect(displayRes.body.data.restaurantName).toBe('Alpine Bistro Updated');
    expect(displayRes.body.data.profile.tagline).toBe('Wood-fired mountain kitchen');
    expect(displayRes.body.data.profile.backgroundImageUrl).toBeTruthy();
    expect(displayRes.body.data.dynamicItems.length).toBe(1);
    expect(displayRes.body.data.dynamicItems[0].id).toBe(itemA1Id);
    expect(displayRes.body.data.dynamicItems[0].price).toBe(19.99);
    expect(displayRes.body.data.dynamicItems[0].imageUrl).toBeTruthy();
    expect(
      displayRes.body.data.dynamicItems.some((i: { id: string }) => i.id === itemA2Id),
    ).toBe(false);
  });

  it('supports 1, 3, 6, and 12-month plans with accurate expiry dates', async () => {
    const start = '2026-01-15T00:00:00.000Z';
    const startDate = new Date(start);
    expect(addCalendarMonths(startDate, 1).toISOString()).toBe('2026-02-15T00:00:00.000Z');
    expect(addCalendarMonths(startDate, 3).toISOString()).toBe('2026-04-15T00:00:00.000Z');
    expect(addCalendarMonths(startDate, 6).toISOString()).toBe('2026-07-15T00:00:00.000Z');
    expect(addCalendarMonths(startDate, 12).toISOString()).toBe('2027-01-15T00:00:00.000Z');

    for (const months of [1, 3, 6, 12] as const) {
      const res = await request(app)
        .post('/api/v1/subscription-plans')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          restaurantId: restBId,
          durationMonths: months,
          amount: months * 25,
          currency: 'USD',
          paymentStatus: 'PAID',
          startDate: new Date().toISOString(),
          notes: `${months} month test plan`,
        });
      expect(res.status).toBe(201);
      expect(res.body.data.plan.durationMonths).toBe(months);
    }
  });

  it('automatically expires overdue subscriptions, blocks display, preserves data, and reactivates on renewal', async () => {
    // Create a plan starting 2 months ago for 1 month -> already expired
    const pastStart = new Date();
    pastStart.setUTCMonth(pastStart.getUTCMonth() - 2);

    const createExp = await request(app)
      .post('/api/v1/subscription-plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        restaurantId: restAId,
        durationMonths: 1,
        amount: 30,
        currency: 'USD',
        paymentStatus: 'PAID',
        startDate: pastStart.toISOString(),
        notes: 'Overdue plan test',
      });
    expect(createExp.status).toBe(201);
    expiredPlanId = createExp.body.data.plan.id;

    // Trigger backend expiry sweep (runs automatically even when nobody logs in)
    const sweepRes = await request(app)
      .post('/api/v1/subscription-plans/run-expiry')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(sweepRes.status).toBe(200);

    // Public display MUST be blocked with reason SUBSCRIPTION_EXPIRED
    const blockedDisplay = await request(app).get(`/api/v1/display/${restAId}`);
    expect(blockedDisplay.status).toBe(200);
    expect(blockedDisplay.body.data.available).toBe(false);
    expect(blockedDisplay.body.data.reason).toBe('SUBSCRIPTION_EXPIRED');
    expect(blockedDisplay.body.data.dynamicItems).toEqual([]);

    // Customer dashboard MUST reflect expired subscription AND preserve all data
    const custDash = await request(app)
      .get('/api/v1/customer/dashboard')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(custDash.status).toBe(200);
    expect(custDash.body.data.subscription.isExpired).toBe(true);
    expect(custDash.body.data.displayAvailable).toBe(false);
    expect(custDash.body.data.stats.totalCategories).toBe(1);
    expect(custDash.body.data.stats.totalItems).toBe(2);

    // Admin overview summary MUST count the expired subscription
    const overview = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(overview.status).toBe(200);
    expect(overview.body.data.subscriptionSummary.expiredSubscriptions).toBeGreaterThanOrEqual(1);

    // Renew the expired subscription for 3 months -> reactivates display with ALL preserved menu items
    const renewRes = await request(app)
      .post(`/api/v1/subscription-plans/${expiredPlanId}/renew`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        durationMonths: 3,
        amount: 85,
        currency: 'USD',
        paymentStatus: 'PAID',
        notes: 'Renewed after expiry',
      });
    expect(renewRes.status).toBe(201);
    expect(renewRes.body.data.plan.status).toBe('ACTIVE');

    const restoredDisplay = await request(app).get(`/api/v1/display/${restAId}`);
    expect(restoredDisplay.status).toBe(200);
    expect(restoredDisplay.body.data.available).toBe(true);
    expect(restoredDisplay.body.data.dynamicItems.length).toBe(1);
    expect(restoredDisplay.body.data.dynamicItems[0].price).toBe(19.99);
    expect(restoredDisplay.body.data.restaurantName).toBe('Alpine Bistro Updated');
  });

  it('supports full admin CRUD on restaurants including cascading delete cleanup', async () => {
    // CREATE
    const created = await request(app)
      .post('/api/v1/restaurants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Temp Cafe',
        contactPerson: 'Zain',
        email: 'zain@tempcafe.test',
        phone: '+1-555-0199',
        address: '99 Side Street',
      });
    expect(created.status).toBe(201);
    const tempId = created.body.data.restaurant.restaurantId;

    // Attach a category and customer account to verify cascading delete
    const cat = await request(app)
      .post(`/api/v1/restaurants/${tempId}/categories`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Coffee' });
    expect(cat.status).toBe(201);

    const cust = await request(app)
      .post('/api/v1/admin/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Temp Owner',
        email: 'owner@tempcafe.test',
        password: 'TempPassword1',
        restaurantId: tempId,
      });
    expect(cust.status).toBe(201);

    // READ
    const read = await request(app)
      .get(`/api/v1/restaurants/${tempId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(read.status).toBe(200);
    expect(read.body.data.restaurant.name).toBe('Temp Cafe');

    // UPDATE (including status & subscriptionStatus)
    const updated = await request(app)
      .patch(`/api/v1/restaurants/${tempId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Temp Cafe Renamed',
        status: 'INACTIVE',
        subscriptionStatus: 'INACTIVE',
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data.restaurant.name).toBe('Temp Cafe Renamed');
    expect(updated.body.data.restaurant.status).toBe('INACTIVE');
    expect(updated.body.data.restaurant.subscriptionStatus).toBe('INACTIVE');

    // Non-admin (customer) must NOT be able to delete restaurants
    const forbiddenDel = await request(app)
      .delete(`/api/v1/restaurants/${tempId}`)
      .set('Authorization', `Bearer ${customerAToken}`);
    expect([401, 403]).toContain(forbiddenDel.status);

    // DELETE (admin)
    const deleted = await request(app)
      .delete(`/api/v1/restaurants/${tempId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.data.deleted).toBe(true);

    // Confirm restaurant & public display return 404 after deletion
    const readAfter = await request(app)
      .get(`/api/v1/restaurants/${tempId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(readAfter.status).toBe(404);

    const displayAfter = await request(app).get(`/api/v1/display/${tempId}`);
    expect(displayAfter.status).toBe(404);

    // Confirm linked customer account was removed
    const customersList = await request(app)
      .get('/api/v1/admin/customers')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(
      customersList.body.data.customers.some(
        (c: { email: string }) => c.email === 'owner@tempcafe.test',
      ),
    ).toBe(false);

    // Confirm other restaurants remain intact
    const restAStillExists = await request(app)
      .get(`/api/v1/restaurants/${restAId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(restAStillExists.status).toBe(200);
  });
});
