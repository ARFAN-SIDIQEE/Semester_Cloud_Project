import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import mongoose from 'mongoose';
import path from 'path';
import { ConflictError, NotFoundError, UnauthorizedError } from '../common/response.ts';
import type { IStorageService } from '../storage/storage.service.ts';
import type { IDataRepository } from './repository.ts';
import {
  CustomerModel,
  DynamicCategoryModel,
  DynamicMenuItemModel,
  RestaurantProfileModel,
  SubscriptionPlanModel,
} from './schemas.ts';
import type {
  CustomerRecord,
  CustomerStatus,
  DisplayTheme,
  DynamicCategoryRecord,
  DynamicMenuItemRecord,
  PaymentStatus,
  PlanDurationMonths,
  RestaurantProfileRecord,
  SubscriptionPlanRecord,
  SubscriptionPlanStatus,
} from './types.ts';

interface LocalPlatformSnapshot {
  customers: CustomerRecord[];
  profiles: RestaurantProfileRecord[];
  categories: DynamicCategoryRecord[];
  items: DynamicMenuItemRecord[];
  subscriptionPlans: SubscriptionPlanRecord[];
}

export interface SubscriptionSummary {
  totalRestaurants: number;
  activeSubscriptions: number;
  expiredSubscriptions: number;
  pendingPayments: number;
  expiringSoon: number;
  pausedSubscriptions: number;
}

export interface EffectiveSubscriptionInfo {
  hasTimedPlan: boolean;
  effectiveStatus: 'ACTIVE' | 'EXPIRED' | 'PENDING' | 'PAUSED';
  isExpired: boolean;
  isPending: boolean;
  isExpiringSoon: boolean;
  daysRemaining: number | null;
  latestPlan: SubscriptionPlanRecord | null;
}

export function addCalendarMonths(baseDate: Date, months: number): Date {
  const next = new Date(baseDate.getTime());
  const originalDay = next.getUTCDate();
  next.setUTCMonth(next.getUTCMonth() + months);
  if (next.getUTCDate() !== originalDay) {
    next.setUTCDate(0);
  }
  return next;
}

function toIso(value: Date | string | null | undefined): string {
  if (!value) return new Date().toISOString();
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNullableIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapCustomer(doc: any): CustomerRecord {
  return {
    id: String(doc._id),
    email: doc.email,
    name: doc.name,
    passwordHash: doc.passwordHash,
    role: 'CUSTOMER',
    restaurantId: doc.restaurantId,
    status: doc.status,
    lastLoginAt: toNullableIso(doc.lastLoginAt),
    createdBy: doc.createdBy,
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
}

function mapProfile(doc: any): RestaurantProfileRecord {
  return {
    id: String(doc._id),
    restaurantId: doc.restaurantId,
    tagline: doc.tagline || '',
    description: doc.description || '',
    backgroundImageUrl: doc.backgroundImageUrl || null,
    backgroundObjectKey: doc.backgroundObjectKey || null,
    backgroundStorageProvider: doc.backgroundStorageProvider || null,
    displayTheme: (doc.displayTheme as DisplayTheme) || 'dark',
    dynamicMenuVersion: Number(doc.dynamicMenuVersion || 1),
    updatedBy: doc.updatedBy || 'system',
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
}

function mapCategory(doc: any, itemCount = 0): DynamicCategoryRecord {
  return {
    id: String(doc._id),
    restaurantId: doc.restaurantId,
    name: doc.name,
    description: doc.description || '',
    sortOrder: Number(doc.sortOrder || 0),
    isActive: doc.isActive !== false,
    itemCount,
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
}

function mapItem(doc: any, categoryName?: string): DynamicMenuItemRecord {
  return {
    id: String(doc._id),
    restaurantId: doc.restaurantId,
    categoryId: doc.categoryId,
    categoryName,
    name: doc.name,
    description: doc.description || '',
    price: Number(doc.price ?? 0),
    currency: doc.currency || 'USD',
    imageUrl: doc.imageUrl || null,
    imageObjectKey: doc.imageObjectKey || null,
    imageStorageProvider: doc.imageStorageProvider || null,
    enabled: doc.enabled !== false,
    featured: Boolean(doc.featured),
    sortOrder: Number(doc.sortOrder || 0),
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
}

function mapPlan(doc: any): SubscriptionPlanRecord {
  return {
    id: String(doc._id),
    restaurantId: doc.restaurantId,
    restaurantName: doc.restaurantName,
    durationMonths: doc.durationMonths as PlanDurationMonths,
    amount: Number(doc.amount ?? 0),
    currency: doc.currency || 'USD',
    paymentStatus: doc.paymentStatus as PaymentStatus,
    status: doc.status as SubscriptionPlanStatus,
    startDate: toIso(doc.startDate),
    expiryDate: toIso(doc.expiryDate),
    action: doc.action as 'CREATE' | 'RENEW' | 'EXTEND',
    notes: doc.notes || '',
    createdBy: doc.createdBy,
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
}

export class PlatformService {
  private readonly localPath: string;
  private localCache: LocalPlatformSnapshot | null = null;
  private lastSweepAt = 0;

  constructor(
    private readonly repo: IDataRepository,
    private readonly storage: IStorageService,
    localFilePath?: string,
  ) {
    this.localPath = localFilePath || path.resolve(process.cwd(), '.data', 'platform.json');
  }

  private useMongo(): boolean {
    return this.repo.getDriverName() === 'mongodb-atlas' && mongoose.connection.readyState === 1;
  }

  private readLocal(): LocalPlatformSnapshot {
    if (this.localCache) return this.localCache;
    try {
      if (fs.existsSync(this.localPath)) {
        const raw = fs.readFileSync(this.localPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<LocalPlatformSnapshot>;
        this.localCache = {
          customers: Array.isArray(parsed.customers) ? parsed.customers : [],
          profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
          categories: Array.isArray(parsed.categories) ? parsed.categories : [],
          items: Array.isArray(parsed.items) ? parsed.items : [],
          subscriptionPlans: Array.isArray(parsed.subscriptionPlans)
            ? parsed.subscriptionPlans
            : [],
        };
        return this.localCache;
      }
    } catch {
      // Fall through to empty state
    }
    this.localCache = {
      customers: [],
      profiles: [],
      categories: [],
      items: [],
      subscriptionPlans: [],
    };
    return this.localCache;
  }

  private writeLocal(snapshot: LocalPlatformSnapshot): void {
    this.localCache = snapshot;
    const dir = path.dirname(this.localPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.localPath, JSON.stringify(snapshot, null, 2), 'utf8');
  }

  private async resolveImageUrl(
    objectKey: string | null | undefined,
    provider: 'aws-s3' | 'local-fallback' | null | undefined,
    fallbackUrl: string | null | undefined,
  ): Promise<string | null> {
    if (objectKey && provider === 'aws-s3') {
      try {
        return await this.storage.getRetrievalUrl(objectKey);
      } catch {
        return fallbackUrl || null;
      }
    }
    return fallbackUrl || null;
  }

  // ==========================================
  // CUSTOMERS (RESTAURANT OWNERS)
  // ==========================================
  async listCustomers(filter?: {
    search?: string;
    restaurantId?: string;
    status?: CustomerStatus | 'ALL';
  }): Promise<CustomerRecord[]> {
    const rid = filter?.restaurantId?.toUpperCase().trim();
    const statusFilter = filter?.status && filter.status !== 'ALL' ? filter.status : undefined;
    const search = filter?.search?.trim().toLowerCase();

    let records: CustomerRecord[];
    if (this.useMongo()) {
      const query: Record<string, unknown> = {};
      if (rid) query.restaurantId = rid;
      if (statusFilter) query.status = statusFilter;
      const docs = await CustomerModel.find(query).sort({ createdAt: -1 }).lean();
      records = docs.map(mapCustomer);
    } else {
      const snap = this.readLocal();
      records = [...snap.customers]
        .filter((c) => (!rid || c.restaurantId === rid) && (!statusFilter || c.status === statusFilter))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    if (search) {
      records = records.filter(
        (c) =>
          c.name.toLowerCase().includes(search) ||
          c.email.toLowerCase().includes(search) ||
          c.restaurantId.toLowerCase().includes(search),
      );
    }
    return records;
  }

  async findCustomerByEmail(email: string): Promise<CustomerRecord | null> {
    const normalized = email.toLowerCase().trim();
    if (this.useMongo()) {
      const doc = await CustomerModel.findOne({ email: normalized }).lean();
      return doc ? mapCustomer(doc) : null;
    }
    const found = this.readLocal().customers.find((c) => c.email === normalized);
    return found ? { ...found } : null;
  }

  async findCustomerById(id: string): Promise<CustomerRecord | null> {
    if (!id) return null;
    if (this.useMongo()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await CustomerModel.findById(id).lean();
      return doc ? mapCustomer(doc) : null;
    }
    const found = this.readLocal().customers.find((c) => c.id === id);
    return found ? { ...found } : null;
  }

  async createCustomer(input: {
    name: string;
    email: string;
    password: string;
    restaurantId: string;
    status?: CustomerStatus;
    createdBy: string;
  }): Promise<CustomerRecord> {
    const email = input.email.toLowerCase().trim();
    const restaurantId = input.restaurantId.toUpperCase().trim();
    const restaurant = await this.repo.getRestaurantById(restaurantId);
    if (!restaurant) {
      throw new NotFoundError(`Restaurant ${restaurantId} not found`, 'RESTAURANT_NOT_FOUND');
    }

    const existing = await this.findCustomerByEmail(email);
    if (existing) {
      throw new ConflictError('A customer account with this email already exists', 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const status: CustomerStatus = input.status || 'ACTIVE';

    if (this.useMongo()) {
      const doc = await CustomerModel.create({
        name: input.name.trim(),
        email,
        passwordHash,
        role: 'CUSTOMER',
        restaurantId,
        status,
        createdBy: input.createdBy,
      });
      return mapCustomer(doc);
    }

    const snap = this.readLocal();
    const now = new Date().toISOString();
    const created: CustomerRecord = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      email,
      passwordHash,
      role: 'CUSTOMER',
      restaurantId,
      status,
      lastLoginAt: null,
      createdBy: input.createdBy,
      createdAt: now,
      updatedAt: now,
    };
    snap.customers.push(created);
    this.writeLocal(snap);
    return created;
  }

  async updateCustomer(
    id: string,
    input: {
      name?: string;
      email?: string;
      password?: string;
      restaurantId?: string;
      status?: CustomerStatus;
    },
  ): Promise<CustomerRecord> {
    const existing = await this.findCustomerById(id);
    if (!existing) {
      throw new NotFoundError('Customer account not found', 'CUSTOMER_NOT_FOUND');
    }

    const updates: Record<string, unknown> = {};
    if (input.name !== undefined) updates.name = input.name.trim();
    if (input.email !== undefined) {
      const normalized = input.email.toLowerCase().trim();
      if (normalized !== existing.email) {
        const dup = await this.findCustomerByEmail(normalized);
        if (dup) {
          throw new ConflictError('A customer account with this email already exists', 'EMAIL_EXISTS');
        }
      }
      updates.email = normalized;
    }
    if (input.restaurantId !== undefined) {
      const rid = input.restaurantId.toUpperCase().trim();
      const restaurant = await this.repo.getRestaurantById(rid);
      if (!restaurant) {
        throw new NotFoundError(`Restaurant ${rid} not found`, 'RESTAURANT_NOT_FOUND');
      }
      updates.restaurantId = rid;
    }
    if (input.status !== undefined) updates.status = input.status;
    if (input.password) {
      updates.passwordHash = await bcrypt.hash(input.password, 12);
    }

    if (this.useMongo()) {
      const doc = await CustomerModel.findByIdAndUpdate(id, { $set: updates }, { new: true }).lean();
      if (!doc) throw new NotFoundError('Customer account not found', 'CUSTOMER_NOT_FOUND');
      return mapCustomer(doc);
    }

    const snap = this.readLocal();
    const idx = snap.customers.findIndex((c) => c.id === id);
    if (idx === -1) throw new NotFoundError('Customer account not found', 'CUSTOMER_NOT_FOUND');
    const updated: CustomerRecord = {
      ...snap.customers[idx],
      ...(updates as Partial<CustomerRecord>),
      updatedAt: new Date().toISOString(),
    };
    snap.customers[idx] = updated;
    this.writeLocal(snap);
    return updated;
  }

  async deleteCustomer(id: string): Promise<void> {
    if (this.useMongo()) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        throw new NotFoundError('Customer account not found', 'CUSTOMER_NOT_FOUND');
      }
      const deleted = await CustomerModel.findByIdAndDelete(id).lean();
      if (!deleted) throw new NotFoundError('Customer account not found', 'CUSTOMER_NOT_FOUND');
      return;
    }
    const snap = this.readLocal();
    const idx = snap.customers.findIndex((c) => c.id === id);
    if (idx === -1) throw new NotFoundError('Customer account not found', 'CUSTOMER_NOT_FOUND');
    snap.customers.splice(idx, 1);
    this.writeLocal(snap);
  }

  async authenticateCustomer(email: string, password: string): Promise<CustomerRecord> {
    const customer = await this.findCustomerByEmail(email);
    if (!customer) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }
    const matches = await bcrypt.compare(password, customer.passwordHash);
    if (!matches) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }
    if (customer.status !== 'ACTIVE') {
      throw new UnauthorizedError(
        'Your customer account has been disabled. Please contact the administrator.',
        'ACCOUNT_DISABLED',
      );
    }
    await this.updateCustomerLastLogin(customer.id);
    return customer;
  }

  async updateCustomerLastLogin(id: string): Promise<void> {
    const now = new Date();
    if (this.useMongo()) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        await CustomerModel.findByIdAndUpdate(id, { $set: { lastLoginAt: now } });
      }
      return;
    }
    const snap = this.readLocal();
    const idx = snap.customers.findIndex((c) => c.id === id);
    if (idx !== -1) {
      snap.customers[idx].lastLoginAt = now.toISOString();
      this.writeLocal(snap);
    }
  }

  async changeCustomerPassword(
    id: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const customer = await this.findCustomerById(id);
    if (!customer) {
      throw new UnauthorizedError('Customer account not found', 'ACCOUNT_NOT_FOUND');
    }
    const matches = await bcrypt.compare(currentPassword, customer.passwordHash);
    if (!matches) {
      throw new UnauthorizedError('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
    }
    await this.updateCustomer(id, { password: newPassword });
  }

  // ==========================================
  // RESTAURANT PROFILES & BACKGROUND IMAGES
  // ==========================================
  async getOrCreateProfile(restaurantId: string): Promise<RestaurantProfileRecord> {
    const rid = restaurantId.toUpperCase().trim();
    let profile: RestaurantProfileRecord;

    if (this.useMongo()) {
      let doc = await RestaurantProfileModel.findOne({ restaurantId: rid }).lean();
      if (!doc) {
        const created = await RestaurantProfileModel.create({
          restaurantId: rid,
          tagline: '',
          description: '',
          displayTheme: 'dark',
          dynamicMenuVersion: 1,
          updatedBy: 'system',
        });
        doc = created.toObject();
      }
      profile = mapProfile(doc);
    } else {
      const snap = this.readLocal();
      let found = snap.profiles.find((p) => p.restaurantId === rid);
      if (!found) {
        const now = new Date().toISOString();
        found = {
          id: crypto.randomUUID(),
          restaurantId: rid,
          tagline: '',
          description: '',
          backgroundImageUrl: null,
          backgroundObjectKey: null,
          backgroundStorageProvider: null,
          displayTheme: 'dark',
          dynamicMenuVersion: 1,
          updatedBy: 'system',
          createdAt: now,
          updatedAt: now,
        };
        snap.profiles.push(found);
        this.writeLocal(snap);
      }
      profile = { ...found };
    }

    profile.backgroundImageUrl = await this.resolveImageUrl(
      profile.backgroundObjectKey,
      profile.backgroundStorageProvider,
      profile.backgroundImageUrl,
    );
    return profile;
  }

  async bumpDynamicMenuVersion(restaurantId: string, updatedBy = 'system'): Promise<number> {
    const rid = restaurantId.toUpperCase().trim();
    if (this.useMongo()) {
      const doc = await RestaurantProfileModel.findOneAndUpdate(
        { restaurantId: rid },
        {
          $inc: { dynamicMenuVersion: 1 },
          $set: { updatedBy },
          $setOnInsert: {
            tagline: '',
            description: '',
            displayTheme: 'dark',
          },
        },
        { upsert: true, new: true },
      ).lean();
      return Number(doc?.dynamicMenuVersion || 1);
    }
    const snap = this.readLocal();
    const idx = snap.profiles.findIndex((p) => p.restaurantId === rid);
    if (idx === -1) {
      const now = new Date().toISOString();
      snap.profiles.push({
        id: crypto.randomUUID(),
        restaurantId: rid,
        tagline: '',
        description: '',
        backgroundImageUrl: null,
        backgroundObjectKey: null,
        backgroundStorageProvider: null,
        displayTheme: 'dark',
        dynamicMenuVersion: 2,
        updatedBy,
        createdAt: now,
        updatedAt: now,
      });
      this.writeLocal(snap);
      return 2;
    }
    snap.profiles[idx].dynamicMenuVersion = (snap.profiles[idx].dynamicMenuVersion || 1) + 1;
    snap.profiles[idx].updatedBy = updatedBy;
    snap.profiles[idx].updatedAt = new Date().toISOString();
    this.writeLocal(snap);
    return snap.profiles[idx].dynamicMenuVersion;
  }

  async updateProfile(
    restaurantId: string,
    input: {
      tagline?: string;
      description?: string;
      displayTheme?: DisplayTheme;
      backgroundImageUrl?: string | null;
      backgroundObjectKey?: string | null;
      backgroundStorageProvider?: 'aws-s3' | 'local-fallback' | null;
      updatedBy: string;
    },
  ): Promise<RestaurantProfileRecord> {
    const rid = restaurantId.toUpperCase().trim();
    await this.getOrCreateProfile(rid);

    const setFields: Record<string, unknown> = { updatedBy: input.updatedBy };
    if (input.tagline !== undefined) setFields.tagline = input.tagline.trim();
    if (input.description !== undefined) setFields.description = input.description.trim();
    if (input.displayTheme !== undefined) setFields.displayTheme = input.displayTheme;
    if (input.backgroundImageUrl !== undefined) {
      setFields.backgroundImageUrl = input.backgroundImageUrl || null;
      if (input.backgroundObjectKey === undefined) {
        // Explicit URL override or clear clears managed object key
        setFields.backgroundObjectKey = null;
        setFields.backgroundStorageProvider = null;
      }
    }
    if (input.backgroundObjectKey !== undefined) {
      setFields.backgroundObjectKey = input.backgroundObjectKey;
    }
    if (input.backgroundStorageProvider !== undefined) {
      setFields.backgroundStorageProvider = input.backgroundStorageProvider;
    }

    let updated: RestaurantProfileRecord;
    if (this.useMongo()) {
      const doc = await RestaurantProfileModel.findOneAndUpdate(
        { restaurantId: rid },
        { $set: setFields, $inc: { dynamicMenuVersion: 1 } },
        { new: true },
      ).lean();
      if (!doc) throw new NotFoundError('Restaurant profile not found', 'PROFILE_NOT_FOUND');
      updated = mapProfile(doc);
    } else {
      const snap = this.readLocal();
      const idx = snap.profiles.findIndex((p) => p.restaurantId === rid);
      const next: RestaurantProfileRecord = {
        ...snap.profiles[idx],
        ...(setFields as Partial<RestaurantProfileRecord>),
        dynamicMenuVersion: (snap.profiles[idx].dynamicMenuVersion || 1) + 1,
        updatedAt: new Date().toISOString(),
      };
      snap.profiles[idx] = next;
      this.writeLocal(snap);
      updated = { ...next };
    }

    updated.backgroundImageUrl = await this.resolveImageUrl(
      updated.backgroundObjectKey,
      updated.backgroundStorageProvider,
      updated.backgroundImageUrl,
    );
    return updated;
  }

  // ==========================================
  // DYNAMIC MENU CATEGORIES
  // ==========================================
  async listCategories(restaurantId: string): Promise<DynamicCategoryRecord[]> {
    const rid = restaurantId.toUpperCase().trim();
    if (this.useMongo()) {
      const [docs, counts] = await Promise.all([
        DynamicCategoryModel.find({ restaurantId: rid }).sort({ sortOrder: 1, name: 1 }).lean(),
        DynamicMenuItemModel.aggregate<{ _id: string; count: number }>([
          { $match: { restaurantId: rid } },
          { $group: { _id: '$categoryId', count: { $sum: 1 } } },
        ]),
      ]);
      const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
      return docs.map((d) => mapCategory(d, countMap.get(String(d._id)) || 0));
    }

    const snap = this.readLocal();
    const counts = new Map<string, number>();
    for (const item of snap.items) {
      if (item.restaurantId === rid) {
        counts.set(item.categoryId, (counts.get(item.categoryId) || 0) + 1);
      }
    }
    return snap.categories
      .filter((c) => c.restaurantId === rid)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      .map((c) => ({ ...c, itemCount: counts.get(c.id) || 0 }));
  }

  async createCategory(
    restaurantId: string,
    input: { name: string; description?: string; sortOrder?: number; isActive?: boolean },
    updatedBy: string,
  ): Promise<DynamicCategoryRecord> {
    const rid = restaurantId.toUpperCase().trim();
    let created: DynamicCategoryRecord;

    if (this.useMongo()) {
      const doc = await DynamicCategoryModel.create({
        restaurantId: rid,
        name: input.name.trim(),
        description: (input.description || '').trim(),
        sortOrder: input.sortOrder ?? 0,
        isActive: input.isActive !== false,
      });
      created = mapCategory(doc, 0);
    } else {
      const snap = this.readLocal();
      const now = new Date().toISOString();
      created = {
        id: crypto.randomUUID(),
        restaurantId: rid,
        name: input.name.trim(),
        description: (input.description || '').trim(),
        sortOrder: input.sortOrder ?? 0,
        isActive: input.isActive !== false,
        itemCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      snap.categories.push(created);
      this.writeLocal(snap);
    }

    await this.bumpDynamicMenuVersion(rid, updatedBy);
    return created;
  }

  async updateCategory(
    restaurantId: string,
    categoryId: string,
    input: { name?: string; description?: string; sortOrder?: number; isActive?: boolean },
    updatedBy: string,
  ): Promise<DynamicCategoryRecord> {
    const rid = restaurantId.toUpperCase().trim();
    const setFields: Record<string, unknown> = {};
    if (input.name !== undefined) setFields.name = input.name.trim();
    if (input.description !== undefined) setFields.description = input.description.trim();
    if (input.sortOrder !== undefined) setFields.sortOrder = input.sortOrder;
    if (input.isActive !== undefined) setFields.isActive = input.isActive;

    let updated: DynamicCategoryRecord;
    if (this.useMongo()) {
      if (!mongoose.Types.ObjectId.isValid(categoryId)) {
        throw new NotFoundError('Category not found', 'CATEGORY_NOT_FOUND');
      }
      const doc = await DynamicCategoryModel.findOneAndUpdate(
        { _id: categoryId, restaurantId: rid },
        { $set: setFields },
        { new: true },
      ).lean();
      if (!doc) throw new NotFoundError('Category not found', 'CATEGORY_NOT_FOUND');
      const count = await DynamicMenuItemModel.countDocuments({
        restaurantId: rid,
        categoryId: String(doc._id),
      });
      updated = mapCategory(doc, count);
    } else {
      const snap = this.readLocal();
      const idx = snap.categories.findIndex((c) => c.id === categoryId && c.restaurantId === rid);
      if (idx === -1) throw new NotFoundError('Category not found', 'CATEGORY_NOT_FOUND');
      updated = {
        ...snap.categories[idx],
        ...(setFields as Partial<DynamicCategoryRecord>),
        updatedAt: new Date().toISOString(),
      };
      snap.categories[idx] = updated;
      this.writeLocal(snap);
      updated.itemCount = snap.items.filter(
        (i) => i.restaurantId === rid && i.categoryId === categoryId,
      ).length;
    }

    await this.bumpDynamicMenuVersion(rid, updatedBy);
    return updated;
  }

  async deleteCategory(
    restaurantId: string,
    categoryId: string,
    updatedBy: string,
  ): Promise<{ deletedItems: number }> {
    const rid = restaurantId.toUpperCase().trim();
    let deletedItems = 0;

    if (this.useMongo()) {
      if (!mongoose.Types.ObjectId.isValid(categoryId)) {
        throw new NotFoundError('Category not found', 'CATEGORY_NOT_FOUND');
      }
      const deleted = await DynamicCategoryModel.findOneAndDelete({
        _id: categoryId,
        restaurantId: rid,
      }).lean();
      if (!deleted) throw new NotFoundError('Category not found', 'CATEGORY_NOT_FOUND');
      const res = await DynamicMenuItemModel.deleteMany({ restaurantId: rid, categoryId });
      deletedItems = res.deletedCount || 0;
    } else {
      const snap = this.readLocal();
      const idx = snap.categories.findIndex((c) => c.id === categoryId && c.restaurantId === rid);
      if (idx === -1) throw new NotFoundError('Category not found', 'CATEGORY_NOT_FOUND');
      snap.categories.splice(idx, 1);
      const before = snap.items.length;
      snap.items = snap.items.filter(
        (i) => !(i.restaurantId === rid && i.categoryId === categoryId),
      );
      deletedItems = before - snap.items.length;
      this.writeLocal(snap);
    }

    await this.bumpDynamicMenuVersion(rid, updatedBy);
    return { deletedItems };
  }

  // ==========================================
  // DYNAMIC MENU ITEMS
  // ==========================================
  async listItems(
    restaurantId: string,
    filter?: { categoryId?: string; search?: string; enabledOnly?: boolean },
  ): Promise<DynamicMenuItemRecord[]> {
    const rid = restaurantId.toUpperCase().trim();
    const cats = await this.listCategories(rid);
    const catNames = new Map(cats.map((c) => [c.id, c.name]));

    let items: DynamicMenuItemRecord[];
    if (this.useMongo()) {
      const query: Record<string, unknown> = { restaurantId: rid };
      if (filter?.categoryId) query.categoryId = filter.categoryId;
      if (filter?.enabledOnly) query.enabled = true;
      const docs = await DynamicMenuItemModel.find(query)
        .sort({ sortOrder: 1, name: 1 })
        .lean();
      items = docs.map((d) => mapItem(d, catNames.get(d.categoryId)));
    } else {
      const snap = this.readLocal();
      items = snap.items
        .filter(
          (i) =>
            i.restaurantId === rid &&
            (!filter?.categoryId || i.categoryId === filter.categoryId) &&
            (!filter?.enabledOnly || i.enabled),
        )
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
        .map((i) => ({ ...i, categoryName: catNames.get(i.categoryId) }));
    }

    if (filter?.search?.trim()) {
      const q = filter.search.trim().toLowerCase();
      items = items.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q) ||
          (i.categoryName || '').toLowerCase().includes(q),
      );
    }

    return Promise.all(
      items.map(async (item) => ({
        ...item,
        imageUrl: await this.resolveImageUrl(
          item.imageObjectKey,
          item.imageStorageProvider,
          item.imageUrl,
        ),
      })),
    );
  }

  async createItem(
    restaurantId: string,
    input: {
      categoryId: string;
      name: string;
      description?: string;
      price: number;
      currency?: string;
      imageUrl?: string | null;
      enabled?: boolean;
      featured?: boolean;
      sortOrder?: number;
    },
    updatedBy: string,
  ): Promise<DynamicMenuItemRecord> {
    const rid = restaurantId.toUpperCase().trim();
    const cats = await this.listCategories(rid);
    const category = cats.find((c) => c.id === input.categoryId);
    if (!category) {
      throw new NotFoundError('Selected category not found for this restaurant', 'CATEGORY_NOT_FOUND');
    }

    let created: DynamicMenuItemRecord;
    if (this.useMongo()) {
      const doc = await DynamicMenuItemModel.create({
        restaurantId: rid,
        categoryId: input.categoryId,
        name: input.name.trim(),
        description: (input.description || '').trim(),
        price: Number(input.price),
        currency: (input.currency || 'USD').toUpperCase(),
        imageUrl: input.imageUrl || null,
        imageObjectKey: null,
        imageStorageProvider: null,
        enabled: input.enabled !== false,
        featured: Boolean(input.featured),
        sortOrder: input.sortOrder ?? 0,
      });
      created = mapItem(doc, category.name);
    } else {
      const snap = this.readLocal();
      const now = new Date().toISOString();
      created = {
        id: crypto.randomUUID(),
        restaurantId: rid,
        categoryId: input.categoryId,
        categoryName: category.name,
        name: input.name.trim(),
        description: (input.description || '').trim(),
        price: Number(input.price),
        currency: (input.currency || 'USD').toUpperCase(),
        imageUrl: input.imageUrl || null,
        imageObjectKey: null,
        imageStorageProvider: null,
        enabled: input.enabled !== false,
        featured: Boolean(input.featured),
        sortOrder: input.sortOrder ?? 0,
        createdAt: now,
        updatedAt: now,
      };
      snap.items.push(created);
      this.writeLocal(snap);
    }

    await this.bumpDynamicMenuVersion(rid, updatedBy);
    return created;
  }

  async updateItem(
    restaurantId: string,
    itemId: string,
    input: {
      categoryId?: string;
      name?: string;
      description?: string;
      price?: number;
      currency?: string;
      imageUrl?: string | null;
      imageObjectKey?: string | null;
      imageStorageProvider?: 'aws-s3' | 'local-fallback' | null;
      enabled?: boolean;
      featured?: boolean;
      sortOrder?: number;
    },
    updatedBy: string,
  ): Promise<DynamicMenuItemRecord> {
    const rid = restaurantId.toUpperCase().trim();
    const cats = await this.listCategories(rid);
    const catNames = new Map(cats.map((c) => [c.id, c.name]));

    if (input.categoryId !== undefined && !catNames.has(input.categoryId)) {
      throw new NotFoundError('Selected category not found for this restaurant', 'CATEGORY_NOT_FOUND');
    }

    const setFields: Record<string, unknown> = {};
    if (input.categoryId !== undefined) setFields.categoryId = input.categoryId;
    if (input.name !== undefined) setFields.name = input.name.trim();
    if (input.description !== undefined) setFields.description = input.description.trim();
    if (input.price !== undefined) setFields.price = Number(input.price);
    if (input.currency !== undefined) setFields.currency = input.currency.toUpperCase();
    if (input.imageUrl !== undefined) {
      setFields.imageUrl = input.imageUrl || null;
      if (input.imageObjectKey === undefined) {
        setFields.imageObjectKey = null;
        setFields.imageStorageProvider = null;
      }
    }
    if (input.imageObjectKey !== undefined) setFields.imageObjectKey = input.imageObjectKey;
    if (input.imageStorageProvider !== undefined) {
      setFields.imageStorageProvider = input.imageStorageProvider;
    }
    if (input.enabled !== undefined) setFields.enabled = input.enabled;
    if (input.featured !== undefined) setFields.featured = input.featured;
    if (input.sortOrder !== undefined) setFields.sortOrder = input.sortOrder;

    let updated: DynamicMenuItemRecord;
    if (this.useMongo()) {
      if (!mongoose.Types.ObjectId.isValid(itemId)) {
        throw new NotFoundError('Menu item not found', 'ITEM_NOT_FOUND');
      }
      const doc = await DynamicMenuItemModel.findOneAndUpdate(
        { _id: itemId, restaurantId: rid },
        { $set: setFields },
        { new: true },
      ).lean();
      if (!doc) throw new NotFoundError('Menu item not found', 'ITEM_NOT_FOUND');
      updated = mapItem(doc, catNames.get(doc.categoryId));
    } else {
      const snap = this.readLocal();
      const idx = snap.items.findIndex((i) => i.id === itemId && i.restaurantId === rid);
      if (idx === -1) throw new NotFoundError('Menu item not found', 'ITEM_NOT_FOUND');
      updated = {
        ...snap.items[idx],
        ...(setFields as Partial<DynamicMenuItemRecord>),
        updatedAt: new Date().toISOString(),
      };
      updated.categoryName = catNames.get(updated.categoryId);
      snap.items[idx] = updated;
      this.writeLocal(snap);
    }

    await this.bumpDynamicMenuVersion(rid, updatedBy);
    updated.imageUrl = await this.resolveImageUrl(
      updated.imageObjectKey,
      updated.imageStorageProvider,
      updated.imageUrl,
    );
    return updated;
  }

  async deleteItem(restaurantId: string, itemId: string, updatedBy: string): Promise<void> {
    const rid = restaurantId.toUpperCase().trim();
    if (this.useMongo()) {
      if (!mongoose.Types.ObjectId.isValid(itemId)) {
        throw new NotFoundError('Menu item not found', 'ITEM_NOT_FOUND');
      }
      const deleted = await DynamicMenuItemModel.findOneAndDelete({
        _id: itemId,
        restaurantId: rid,
      }).lean();
      if (!deleted) throw new NotFoundError('Menu item not found', 'ITEM_NOT_FOUND');
    } else {
      const snap = this.readLocal();
      const idx = snap.items.findIndex((i) => i.id === itemId && i.restaurantId === rid);
      if (idx === -1) throw new NotFoundError('Menu item not found', 'ITEM_NOT_FOUND');
      snap.items.splice(idx, 1);
      this.writeLocal(snap);
    }
    await this.bumpDynamicMenuVersion(rid, updatedBy);
  }

  // ==========================================
  // SUBSCRIPTION PLANS, RENEWALS & AUTO-EXPIRY
  // ==========================================
  async listSubscriptionPlans(filter?: {
    restaurantId?: string;
    status?: SubscriptionPlanStatus | 'ALL';
    paymentStatus?: PaymentStatus | 'ALL';
    search?: string;
  }): Promise<SubscriptionPlanRecord[]> {
    const rid = filter?.restaurantId?.toUpperCase().trim();
    const statusFilter = filter?.status && filter.status !== 'ALL' ? filter.status : undefined;
    const payFilter =
      filter?.paymentStatus && filter.paymentStatus !== 'ALL' ? filter.paymentStatus : undefined;
    const search = filter?.search?.trim().toLowerCase();

    let plans: SubscriptionPlanRecord[];
    if (this.useMongo()) {
      const query: Record<string, unknown> = {};
      if (rid) query.restaurantId = rid;
      if (statusFilter) query.status = statusFilter;
      if (payFilter) query.paymentStatus = payFilter;
      const docs = await SubscriptionPlanModel.find(query).sort({ createdAt: -1 }).lean();
      plans = docs.map(mapPlan);
    } else {
      const snap = this.readLocal();
      plans = [...snap.subscriptionPlans]
        .filter(
          (p) =>
            (!rid || p.restaurantId === rid) &&
            (!statusFilter || p.status === statusFilter) &&
            (!payFilter || p.paymentStatus === payFilter),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    if (search) {
      plans = plans.filter(
        (p) =>
          p.restaurantId.toLowerCase().includes(search) ||
          p.restaurantName.toLowerCase().includes(search) ||
          p.notes.toLowerCase().includes(search),
      );
    }
    return plans;
  }

  async getLatestPlanByRestaurant(restaurantId: string): Promise<SubscriptionPlanRecord | null> {
    const plans = await this.listSubscriptionPlans({ restaurantId });
    return plans[0] || null;
  }

  async createSubscriptionPlan(input: {
    restaurantId: string;
    durationMonths: PlanDurationMonths;
    amount: number;
    currency?: string;
    paymentStatus: PaymentStatus;
    startDate?: string;
    notes?: string;
    action?: 'CREATE' | 'RENEW' | 'EXTEND';
    createdBy: string;
  }): Promise<SubscriptionPlanRecord> {
    const rid = input.restaurantId.toUpperCase().trim();
    const restaurant = await this.repo.getRestaurantById(rid);
    if (!restaurant) {
      throw new NotFoundError(`Restaurant ${rid} not found`, 'RESTAURANT_NOT_FOUND');
    }

    const start = input.startDate ? new Date(input.startDate) : new Date();
    const safeStart = Number.isNaN(start.getTime()) ? new Date() : start;
    const expiry = addCalendarMonths(safeStart, input.durationMonths);
    const now = new Date();

    let status: SubscriptionPlanStatus;
    if (expiry.getTime() <= now.getTime()) {
      status = 'EXPIRED';
    } else if (input.paymentStatus === 'PAID') {
      status = 'ACTIVE';
    } else {
      status = 'PENDING';
    }

    let created: SubscriptionPlanRecord;
    if (this.useMongo()) {
      // Cancel older active plans for this restaurant only if superseded by a new ACTIVE plan
      if (status === 'ACTIVE') {
        await SubscriptionPlanModel.updateMany(
          { restaurantId: rid, status: { $in: ['ACTIVE', 'PENDING'] } },
          { $set: { status: 'CANCELLED' } },
        );
      }
      const doc = await SubscriptionPlanModel.create({
        restaurantId: rid,
        restaurantName: restaurant.name,
        durationMonths: input.durationMonths,
        amount: Number(input.amount),
        currency: (input.currency || 'USD').toUpperCase(),
        paymentStatus: input.paymentStatus,
        status,
        startDate: safeStart,
        expiryDate: expiry,
        action: input.action || 'CREATE',
        notes: (input.notes || '').trim(),
        createdBy: input.createdBy,
      });
      created = mapPlan(doc);
    } else {
      const snap = this.readLocal();
      if (status === 'ACTIVE') {
        snap.subscriptionPlans = snap.subscriptionPlans.map((p) =>
          p.restaurantId === rid && (p.status === 'ACTIVE' || p.status === 'PENDING')
            ? { ...p, status: 'CANCELLED', updatedAt: now.toISOString() }
            : p,
        );
      }
      const nowIso = now.toISOString();
      created = {
        id: crypto.randomUUID(),
        restaurantId: rid,
        restaurantName: restaurant.name,
        durationMonths: input.durationMonths,
        amount: Number(input.amount),
        currency: (input.currency || 'USD').toUpperCase(),
        paymentStatus: input.paymentStatus,
        status,
        startDate: safeStart.toISOString(),
        expiryDate: expiry.toISOString(),
        action: input.action || 'CREATE',
        notes: (input.notes || '').trim(),
        createdBy: input.createdBy,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      snap.subscriptionPlans.push(created);
      this.writeLocal(snap);
    }

    // Automatically synchronize restaurant's live display & subscription state
    if (status === 'ACTIVE') {
      await this.repo.setSubscriptionStatus(
        rid,
        'ACTIVE',
        input.createdBy,
        `Plan ${input.action || 'CREATE'} (${input.durationMonths}mo, expires ${expiry.toISOString().slice(0, 10)})`,
      );
    } else if (status === 'EXPIRED') {
      await this.repo.setSubscriptionStatus(
        rid,
        'INACTIVE',
        input.createdBy,
        'Subscription Expired',
      );
    }

    await this.repo.createActivityLog({
      actorEmail: input.createdBy,
      action: `SUBSCRIPTION_PLAN_${input.action || 'CREATED'}`,
      entityType: 'SUBSCRIPTION',
      entityId: rid,
      description: `${input.action === 'RENEW' ? 'Renewed' : 'Created'} ${input.durationMonths}-month subscription for ${restaurant.name} (${created.currency} ${created.amount.toFixed(2)}, ${created.paymentStatus})`,
    });

    return created;
  }

  async renewSubscriptionPlan(
    planId: string,
    input: {
      durationMonths: PlanDurationMonths;
      amount: number;
      currency?: string;
      paymentStatus: PaymentStatus;
      notes?: string;
      createdBy: string;
    },
  ): Promise<SubscriptionPlanRecord> {
    let existing: SubscriptionPlanRecord | null = null;
    if (this.useMongo()) {
      if (mongoose.Types.ObjectId.isValid(planId)) {
        const doc = await SubscriptionPlanModel.findById(planId).lean();
        if (doc) existing = mapPlan(doc);
      }
    } else {
      const found = this.readLocal().subscriptionPlans.find((p) => p.id === planId);
      if (found) existing = { ...found };
    }

    if (!existing) {
      throw new NotFoundError('Subscription plan not found', 'PLAN_NOT_FOUND');
    }

    const now = new Date();
    const prevExpiry = new Date(existing.expiryDate);
    // If still active & expiring in future, extend seamlessly from current expiry date
    const startFrom =
      existing.status === 'ACTIVE' && prevExpiry.getTime() > now.getTime() ? prevExpiry : now;

    return this.createSubscriptionPlan({
      restaurantId: existing.restaurantId,
      durationMonths: input.durationMonths,
      amount: input.amount,
      currency: input.currency || existing.currency,
      paymentStatus: input.paymentStatus,
      startDate: startFrom.toISOString(),
      notes: input.notes || `Renewed for ${input.durationMonths} months`,
      action: existing.status === 'ACTIVE' ? 'EXTEND' : 'RENEW',
      createdBy: input.createdBy,
    });
  }

  async updatePlanPaymentStatus(
    planId: string,
    input: { paymentStatus: PaymentStatus; notes?: string; updatedBy: string },
  ): Promise<SubscriptionPlanRecord> {
    let updated: SubscriptionPlanRecord | null = null;
    const now = new Date();

    if (this.useMongo()) {
      if (!mongoose.Types.ObjectId.isValid(planId)) {
        throw new NotFoundError('Subscription plan not found', 'PLAN_NOT_FOUND');
      }
      const doc = await SubscriptionPlanModel.findById(planId);
      if (!doc) throw new NotFoundError('Subscription plan not found', 'PLAN_NOT_FOUND');
      doc.paymentStatus = input.paymentStatus;
      if (input.notes !== undefined) doc.notes = input.notes.trim();
      if (input.paymentStatus === 'PAID' && doc.expiryDate.getTime() > now.getTime()) {
        doc.status = 'ACTIVE';
      } else if (doc.expiryDate.getTime() <= now.getTime()) {
        doc.status = 'EXPIRED';
      } else if (input.paymentStatus !== 'PAID' && doc.status === 'ACTIVE') {
        doc.status = 'PENDING';
      }
      await doc.save();
      updated = mapPlan(doc);
    } else {
      const snap = this.readLocal();
      const idx = snap.subscriptionPlans.findIndex((p) => p.id === planId);
      if (idx === -1) throw new NotFoundError('Subscription plan not found', 'PLAN_NOT_FOUND');
      const current = snap.subscriptionPlans[idx];
      const expired = new Date(current.expiryDate).getTime() <= now.getTime();
      let nextStatus = current.status;
      if (expired) {
        nextStatus = 'EXPIRED';
      } else if (input.paymentStatus === 'PAID') {
        nextStatus = 'ACTIVE';
      } else if (current.status === 'ACTIVE') {
        nextStatus = 'PENDING';
      }
      updated = {
        ...current,
        paymentStatus: input.paymentStatus,
        status: nextStatus,
        notes: input.notes !== undefined ? input.notes.trim() : current.notes,
        updatedAt: now.toISOString(),
      };
      snap.subscriptionPlans[idx] = updated;
      this.writeLocal(snap);
    }

    if (updated.status === 'ACTIVE') {
      await this.repo.setSubscriptionStatus(
        updated.restaurantId,
        'ACTIVE',
        input.updatedBy,
        'Payment confirmed — display reactivated',
      );
    } else if (updated.status === 'EXPIRED') {
      await this.repo.setSubscriptionStatus(
        updated.restaurantId,
        'INACTIVE',
        input.updatedBy,
        'Subscription Expired',
      );
    }

    return updated;
  }

  async runSubscriptionExpirySweep(force = false): Promise<{
    checked: number;
    expiredCount: number;
    expiredRestaurantIds: string[];
  }> {
    const now = Date.now();
    // Avoid redundant sweeps within 5 seconds unless forced (e.g. scheduled job / test / admin button)
    if (!force && now - this.lastSweepAt < 5000) {
      return { checked: 0, expiredCount: 0, expiredRestaurantIds: [] };
    }
    this.lastSweepAt = now;
    const nowDate = new Date(now);
    const expiredRestaurantIds: string[] = [];

    if (this.useMongo()) {
      const expiringDocs = await SubscriptionPlanModel.find({
        status: 'ACTIVE',
        expiryDate: { $lte: nowDate },
      }).lean();

      for (const doc of expiringDocs) {
        await SubscriptionPlanModel.findByIdAndUpdate(doc._id, {
          $set: { status: 'EXPIRED' },
        });
        // Check if another active non-expired plan exists before disabling display
        const otherActive = await SubscriptionPlanModel.findOne({
          restaurantId: doc.restaurantId,
          status: 'ACTIVE',
          expiryDate: { $gt: nowDate },
        }).lean();

        if (!otherActive) {
          expiredRestaurantIds.push(doc.restaurantId);
          try {
            await this.repo.setSubscriptionStatus(
              doc.restaurantId,
              'INACTIVE',
              'system-expiry-scheduler',
              'Subscription Expired automatically',
            );
            await this.repo.createActivityLog({
              actorEmail: 'system-expiry-scheduler',
              action: 'SUBSCRIPTION_EXPIRED',
              entityType: 'SUBSCRIPTION',
              entityId: doc.restaurantId,
              description: `Subscription Expired automatically for ${doc.restaurantName} (${doc.restaurantId}); display disabled while preserving all data`,
            });
          } catch {
            // Restaurant may have been deleted in reset-demo
          }
        }
      }
      return {
        checked: expiringDocs.length,
        expiredCount: expiredRestaurantIds.length,
        expiredRestaurantIds,
      };
    }

    const snap = this.readLocal();
    let changed = false;
    const activeExpired = snap.subscriptionPlans.filter(
      (p) => p.status === 'ACTIVE' && new Date(p.expiryDate).getTime() <= now,
    );

    for (const plan of activeExpired) {
      plan.status = 'EXPIRED';
      plan.updatedAt = nowDate.toISOString();
      changed = true;

      const hasOtherActive = snap.subscriptionPlans.some(
        (p) =>
          p.restaurantId === plan.restaurantId &&
          p.status === 'ACTIVE' &&
          new Date(p.expiryDate).getTime() > now,
      );

      if (!hasOtherActive) {
        expiredRestaurantIds.push(plan.restaurantId);
        try {
          await this.repo.setSubscriptionStatus(
            plan.restaurantId,
            'INACTIVE',
            'system-expiry-scheduler',
            'Subscription Expired automatically',
          );
          await this.repo.createActivityLog({
            actorEmail: 'system-expiry-scheduler',
            action: 'SUBSCRIPTION_EXPIRED',
            entityType: 'SUBSCRIPTION',
            entityId: plan.restaurantId,
            description: `Subscription Expired automatically for ${plan.restaurantName} (${plan.restaurantId}); display disabled while preserving all data`,
          });
        } catch {
          // Ignore if restaurant was deleted
        }
      }
    }

    if (changed) {
      this.writeLocal(snap);
    }

    return {
      checked: activeExpired.length,
      expiredCount: expiredRestaurantIds.length,
      expiredRestaurantIds,
    };
  }

  async getEffectiveSubscriptionInfo(restaurantId: string): Promise<EffectiveSubscriptionInfo> {
    await this.runSubscriptionExpirySweep();
    const rid = restaurantId.toUpperCase().trim();
    const restaurant = await this.repo.getRestaurantById(rid);
    const plans = await this.listSubscriptionPlans({ restaurantId: rid });

    // Prefer latest non-cancelled plan
    const latestPlan = plans.find((p) => p.status !== 'CANCELLED') || plans[0] || null;
    if (!latestPlan) {
      const legacyActive = restaurant?.subscriptionStatus === 'ACTIVE';
      return {
        hasTimedPlan: false,
        effectiveStatus: legacyActive ? 'ACTIVE' : 'PAUSED',
        isExpired: false,
        isPending: false,
        isExpiringSoon: false,
        daysRemaining: null,
        latestPlan: null,
      };
    }

    const now = Date.now();
    const expiryMs = new Date(latestPlan.expiryDate).getTime();
    const daysRemaining = Math.ceil((expiryMs - now) / (1000 * 60 * 60 * 24));

    if (latestPlan.status === 'EXPIRED' || (latestPlan.status === 'ACTIVE' && expiryMs <= now)) {
      return {
        hasTimedPlan: true,
        effectiveStatus: 'EXPIRED',
        isExpired: true,
        isPending: false,
        isExpiringSoon: false,
        daysRemaining: Math.min(0, daysRemaining),
        latestPlan,
      };
    }

    if (latestPlan.status === 'PENDING') {
      return {
        hasTimedPlan: true,
        effectiveStatus: 'PENDING',
        isExpired: false,
        isPending: true,
        isExpiringSoon: false,
        daysRemaining,
        latestPlan,
      };
    }

    const activeAndValid =
      latestPlan.status === 'ACTIVE' && restaurant?.subscriptionStatus === 'ACTIVE';

    return {
      hasTimedPlan: true,
      effectiveStatus: activeAndValid ? 'ACTIVE' : 'PAUSED',
      isExpired: false,
      isPending: false,
      isExpiringSoon: activeAndValid && daysRemaining <= 7 && daysRemaining >= 0,
      daysRemaining,
      latestPlan,
    };
  }

  async getSubscriptionSummary(): Promise<SubscriptionSummary> {
    await this.runSubscriptionExpirySweep();
    const [allRestaurants, allPlans] = await Promise.all([
      this.repo.listRestaurants({ page: 1, limit: 100 }),
      this.listSubscriptionPlans(),
    ]);

    const now = Date.now();
    let expiredSubscriptions = 0;
    let pendingPayments = 0;
    let expiringSoon = 0;
    let activeSubscriptions = 0;
    let pausedSubscriptions = 0;

    // Group latest non-cancelled plan per restaurant
    const latestByRest = new Map<string, SubscriptionPlanRecord>();
    for (const plan of allPlans) {
      if (plan.status === 'CANCELLED') continue;
      if (!latestByRest.has(plan.restaurantId)) {
        latestByRest.set(plan.restaurantId, plan);
      }
      if (plan.paymentStatus === 'PENDING' || plan.paymentStatus === 'OVERDUE') {
        pendingPayments += 1;
      }
    }

    for (const rest of allRestaurants.items) {
      const plan = latestByRest.get(rest.restaurantId);
      if (plan) {
        const daysLeft = Math.ceil((new Date(plan.expiryDate).getTime() - now) / (1000 * 60 * 60 * 24));
        if (plan.status === 'EXPIRED') {
          expiredSubscriptions += 1;
        } else if (plan.status === 'ACTIVE' && rest.subscriptionStatus === 'ACTIVE') {
          activeSubscriptions += 1;
          if (daysLeft <= 7 && daysLeft >= 0) expiringSoon += 1;
        } else if (plan.status === 'PENDING') {
          pausedSubscriptions += 1;
        } else {
          pausedSubscriptions += 1;
        }
      } else if (rest.subscriptionStatus === 'ACTIVE') {
        activeSubscriptions += 1;
      } else {
        pausedSubscriptions += 1;
      }
    }

    return {
      totalRestaurants: allRestaurants.total,
      activeSubscriptions,
      expiredSubscriptions,
      pendingPayments,
      expiringSoon,
      pausedSubscriptions,
    };
  }

  async deleteRestaurantData(restaurantId: string): Promise<void> {
    const rid = restaurantId.toUpperCase().trim();
    if (this.useMongo()) {
      await Promise.all([
        CustomerModel.deleteMany({ restaurantId: rid }),
        RestaurantProfileModel.deleteMany({ restaurantId: rid }),
        DynamicCategoryModel.deleteMany({ restaurantId: rid }),
        DynamicMenuItemModel.deleteMany({ restaurantId: rid }),
        SubscriptionPlanModel.deleteMany({ restaurantId: rid }),
      ]);
      return;
    }
    const db = this.readLocal();
    this.writeLocal({
      customers: db.customers.filter((c) => c.restaurantId !== rid),
      profiles: db.profiles.filter((p) => p.restaurantId !== rid),
      categories: db.categories.filter((c) => c.restaurantId !== rid),
      items: db.items.filter((i) => i.restaurantId !== rid),
      subscriptionPlans: db.subscriptionPlans.filter((p) => p.restaurantId !== rid),
    });
  }

  async clearAll(): Promise<void> {
    if (this.useMongo()) {
      await Promise.all([
        CustomerModel.deleteMany({}),
        RestaurantProfileModel.deleteMany({}),
        DynamicCategoryModel.deleteMany({}),
        DynamicMenuItemModel.deleteMany({}),
        SubscriptionPlanModel.deleteMany({}),
      ]);
      return;
    }
    this.writeLocal({
      customers: [],
      profiles: [],
      categories: [],
      items: [],
      subscriptionPlans: [],
    });
  }
}
