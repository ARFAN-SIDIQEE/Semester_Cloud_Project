import crypto from 'crypto';
import fs from 'fs';
import mongoose from 'mongoose';
import path from 'path';
import { appConfig } from '../config/env.ts';
import { ConflictError, NotFoundError } from '../common/response.ts';
import {
  ActivityLogModel,
  AdminModel,
  CounterModel,
  MenuModel,
  MenuUploadHistoryModel,
  RestaurantModel,
  SubscriptionModel,
  SystemSettingModel,
} from './schemas.ts';
import type {
  ActivityLogRecord,
  AdminRecord,
  MenuRecord,
  MenuUploadHistoryRecord,
  RestaurantRecord,
  RestaurantStatus,
  SubscriptionRecord,
  SubscriptionStatus,
  SystemSettingsRecord,
} from './types.ts';

export interface RestaurantFilter {
  search?: string;
  status?: RestaurantStatus | 'ALL';
  subscriptionStatus?: SubscriptionStatus | 'ALL';
  page?: number;
  limit?: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CreateRestaurantInput {
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  status?: RestaurantStatus;
  subscriptionStatus?: SubscriptionStatus;
  actorEmail: string;
}

export interface UpdateRestaurantInput {
  name?: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  address?: string;
}

export interface CreateMenuInput {
  restaurantId: string;
  s3ObjectKey: string;
  storageProvider: 'aws-s3' | 'local-fallback';
  imageUrl: string;
  fileName: string;
  fileSize: number;
  mimeType: 'image/png' | 'image/jpeg';
  uploadedBy: string;
  action: 'UPLOAD' | 'REPLACE';
  previousVersion?: number | null;
}

export interface CreateActivityInput {
  actorEmail: string;
  action: string;
  entityType: ActivityLogRecord['entityType'];
  entityId: string;
  description: string;
  metadata?: Record<string, unknown>;
}

export interface DatabaseStatusInfo {
  driver: 'mongodb-atlas' | 'local-fallback';
  connected: boolean;
  configured: boolean;
  status: 'connected' | 'unreachable' | 'not_configured';
  databaseName: string;
  latencyMs: number | null;
  error?: string | null;
}

export interface IDataRepository {
  getDriverName(): 'mongodb-atlas' | 'local-fallback';
  getStatus(): DatabaseStatusInfo;
  checkHealth(): Promise<DatabaseStatusInfo>;
  countAdmins(): Promise<number>;
  findAdminByEmail(email: string): Promise<AdminRecord | null>;
  findAdminById(id: string): Promise<AdminRecord | null>;
  createAdmin(input: { email: string; name: string; passwordHash: string }): Promise<AdminRecord>;
  upsertEnvAdmin(input: { email: string; name: string; passwordHash: string }): Promise<AdminRecord>;
  updateAdminLastLogin(id: string): Promise<void>;
  updateAdminPassword(id: string, passwordHash: string): Promise<void>;

  nextRestaurantId(): Promise<string>;
  createRestaurant(input: CreateRestaurantInput): Promise<RestaurantRecord>;
  listRestaurants(filter: RestaurantFilter): Promise<PaginatedResult<RestaurantRecord>>;
  getRestaurantById(restaurantId: string): Promise<RestaurantRecord | null>;
  updateRestaurant(restaurantId: string, input: UpdateRestaurantInput): Promise<RestaurantRecord>;
  updateRestaurantStatus(restaurantId: string, status: RestaurantStatus): Promise<RestaurantRecord>;
  deleteRestaurant(restaurantId: string): Promise<RestaurantRecord>;

  listSubscriptions(filter?: { status?: SubscriptionStatus | 'ALL'; search?: string }): Promise<SubscriptionRecord[]>;
  getSubscriptionByIdOrRestaurantId(idOrRestaurantId: string): Promise<SubscriptionRecord | null>;
  setSubscriptionStatus(
    idOrRestaurantId: string,
    status: SubscriptionStatus,
    actorEmail: string,
    notes?: string,
  ): Promise<SubscriptionRecord>;

  publishMenu(input: CreateMenuInput): Promise<MenuRecord>;
  listMenusByRestaurant(restaurantId: string): Promise<MenuRecord[]>;
  getActiveMenuByRestaurant(restaurantId: string): Promise<MenuRecord | null>;
  listMenuHistoryByRestaurant(restaurantId: string): Promise<MenuUploadHistoryRecord[]>;
  countAllMenus(): Promise<number>;

  createActivityLog(input: CreateActivityInput): Promise<ActivityLogRecord>;
  listRecentActivities(limit?: number): Promise<ActivityLogRecord[]>;
  listRecentMenuUpdates(limit?: number): Promise<MenuUploadHistoryRecord[]>;

  getSettings(): Promise<SystemSettingsRecord>;
  updateSettings(pollingIntervalMs: number, updatedBy: string): Promise<SystemSettingsRecord>;

  resetDemoState(): Promise<void>;
}

export function formatRestaurantSequence(seq: number): string {
  return `REST${String(seq).padStart(3, '0')}`;
}

function toIso(value: Date | string | null | undefined): string {
  if (!value) return new Date().toISOString();
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNullableIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function sanitizeDbErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown database error');
  return raw.replace(/mongodb(\+srv)?:\/\/[^\s'"]+/gi, '[REDACTED_URI]');
}

export class MongoDataRepository implements IDataRepository {
  private lastError: string | null;
  private reconnectInFlight: Promise<boolean> | null = null;
  private lastReconnectAttemptAt = 0;

  constructor(initialError: string | null = null) {
    this.lastError = initialError;
  }

  setLastError(err: string | null): void {
    this.lastError = err;
  }

  getDriverName(): 'mongodb-atlas' {
    return 'mongodb-atlas';
  }

  getStatus(): DatabaseStatusInfo {
    const connected = mongoose.connection.readyState === 1;
    return {
      driver: 'mongodb-atlas',
      connected,
      configured: Boolean(appConfig.mongodbUri),
      status: connected ? 'connected' : 'unreachable',
      databaseName: mongoose.connection.name || 'menucloud',
      latencyMs: null,
      error: connected ? null : this.lastError,
    };
  }

  async tryReconnect(timeoutMs = 3000): Promise<boolean> {
    if (mongoose.connection.readyState === 1) {
      this.lastError = null;
      return true;
    }
    if (!appConfig.mongodbUri) return false;
    if (this.reconnectInFlight) {
      return this.reconnectInFlight;
    }
    const now = Date.now();
    if (now - this.lastReconnectAttemptAt < 5000) {
      return false;
    }
    this.lastReconnectAttemptAt = now;
    this.reconnectInFlight = (async () => {
      try {
        await mongoose.connect(appConfig.mongodbUri, {
          serverSelectionTimeoutMS: timeoutMs,
          family: 4,
        });
        this.lastError = null;
        return true;
      } catch (err) {
        this.lastError = sanitizeDbErrorMessage(err);
        return false;
      } finally {
        this.reconnectInFlight = null;
      }
    })();
    return this.reconnectInFlight;
  }

  async checkHealth(): Promise<DatabaseStatusInfo> {
    const started = Date.now();
    if (mongoose.connection.readyState !== 1) {
      await this.tryReconnect(2500);
    }
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      return {
        driver: 'mongodb-atlas',
        connected: false,
        configured: Boolean(appConfig.mongodbUri),
        status: 'unreachable',
        databaseName: mongoose.connection.name || 'menucloud',
        latencyMs: null,
        error: this.lastError,
      };
    }
    try {
      await mongoose.connection.db.admin().ping();
      this.lastError = null;
      return {
        driver: 'mongodb-atlas',
        connected: true,
        configured: Boolean(appConfig.mongodbUri),
        status: 'connected',
        databaseName: mongoose.connection.name || 'menucloud',
        latencyMs: Date.now() - started,
        error: null,
      };
    } catch (err) {
      this.lastError = sanitizeDbErrorMessage(err);
      return {
        driver: 'mongodb-atlas',
        connected: false,
        configured: Boolean(appConfig.mongodbUri),
        status: 'unreachable',
        databaseName: mongoose.connection.name || 'menucloud',
        latencyMs: null,
        error: this.lastError,
      };
    }
  }

  private mapAdmin(doc: any): AdminRecord {
    return {
      id: doc._id.toString(),
      email: doc.email,
      name: doc.name,
      passwordHash: doc.passwordHash,
      role: doc.role,
      lastLoginAt: toNullableIso(doc.lastLoginAt),
      createdAt: toIso(doc.createdAt),
      updatedAt: toIso(doc.updatedAt),
    };
  }

  private mapRestaurant(doc: any): RestaurantRecord {
    return {
      id: doc._id.toString(),
      restaurantId: doc.restaurantId,
      name: doc.name,
      contactPerson: doc.contactPerson,
      email: doc.email,
      phone: doc.phone,
      address: doc.address,
      status: doc.status,
      subscriptionStatus: doc.subscriptionStatus,
      currentMenuVersion: doc.currentMenuVersion ?? 0,
      lastMenuUpdatedAt: toNullableIso(doc.lastMenuUpdatedAt),
      createdAt: toIso(doc.createdAt),
      updatedAt: toIso(doc.updatedAt),
    };
  }

  private mapSubscription(doc: any): SubscriptionRecord {
    return {
      id: doc._id.toString(),
      restaurantRef: doc.restaurantRef.toString(),
      restaurantId: doc.restaurantId,
      restaurantName: doc.restaurantName,
      status: doc.status,
      activatedAt: toNullableIso(doc.activatedAt),
      deactivatedAt: toNullableIso(doc.deactivatedAt),
      updatedBy: doc.updatedBy,
      notes: doc.notes || '',
      createdAt: toIso(doc.createdAt),
      updatedAt: toIso(doc.updatedAt),
    };
  }

  private mapMenu(doc: any): MenuRecord {
    return {
      id: doc._id.toString(),
      restaurantRef: doc.restaurantRef.toString(),
      restaurantId: doc.restaurantId,
      s3ObjectKey: doc.s3ObjectKey,
      storageProvider: doc.storageProvider,
      imageUrl: doc.imageUrl,
      fileName: doc.fileName,
      fileSize: doc.fileSize,
      mimeType: doc.mimeType,
      version: doc.version,
      status: doc.status,
      uploadedBy: doc.uploadedBy,
      uploadedAt: toIso(doc.uploadedAt),
      createdAt: toIso(doc.createdAt),
      updatedAt: toIso(doc.updatedAt),
    };
  }

  private mapHistory(doc: any): MenuUploadHistoryRecord {
    return {
      id: doc._id.toString(),
      restaurantRef: doc.restaurantRef.toString(),
      restaurantId: doc.restaurantId,
      menuRef: doc.menuRef.toString(),
      s3ObjectKey: doc.s3ObjectKey,
      storageProvider: doc.storageProvider,
      imageUrl: doc.imageUrl,
      fileName: doc.fileName,
      fileSize: doc.fileSize,
      mimeType: doc.mimeType,
      version: doc.version,
      action: doc.action,
      previousVersion: doc.previousVersion ?? null,
      uploadedBy: doc.uploadedBy,
      uploadedAt: toIso(doc.uploadedAt),
      createdAt: toIso(doc.createdAt),
    };
  }

  async countAdmins(): Promise<number> {
    return AdminModel.countDocuments();
  }

  async findAdminByEmail(email: string): Promise<AdminRecord | null> {
    const doc = await AdminModel.findOne({ email: email.toLowerCase().trim() }).lean();
    return doc ? this.mapAdmin(doc) : null;
  }

  async findAdminById(id: string): Promise<AdminRecord | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const doc = await AdminModel.findById(id).lean();
    return doc ? this.mapAdmin(doc) : null;
  }

  async createAdmin(input: { email: string; name: string; passwordHash: string }): Promise<AdminRecord> {
    const doc = await AdminModel.create({
      email: input.email.toLowerCase().trim(),
      name: input.name.trim(),
      passwordHash: input.passwordHash,
      role: 'ADMIN',
    });
    return this.mapAdmin(doc);
  }

  async upsertEnvAdmin(input: { email: string; name: string; passwordHash: string }): Promise<AdminRecord> {
    const doc = await AdminModel.findOneAndUpdate(
      { email: input.email.toLowerCase().trim() },
      { $set: { name: input.name.trim(), passwordHash: input.passwordHash, role: 'ADMIN' } },
      { upsert: true, returnDocument: 'after' },
    );
    return this.mapAdmin(doc);
  }

  async updateAdminLastLogin(id: string): Promise<void> {
    await AdminModel.findByIdAndUpdate(id, { $set: { lastLoginAt: new Date() } });
  }

  async updateAdminPassword(id: string, passwordHash: string): Promise<void> {
    const updated = await AdminModel.findByIdAndUpdate(id, { $set: { passwordHash } });
    if (!updated) throw new NotFoundError('Administrator account not found', 'ACCOUNT_NOT_FOUND');
  }

  async nextRestaurantId(): Promise<string> {
    const counter = await CounterModel.findOneAndUpdate(
      { _id: 'restaurant_id' },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
    return formatRestaurantSequence(counter.seq);
  }

  async createRestaurant(input: CreateRestaurantInput): Promise<RestaurantRecord> {
    const restaurantId = await this.nextRestaurantId();
    const status = input.status ?? 'ACTIVE';
    const subscriptionStatus = input.subscriptionStatus ?? 'ACTIVE';
    const doc = await RestaurantModel.create({
      restaurantId,
      name: input.name.trim(),
      contactPerson: input.contactPerson.trim(),
      email: input.email.toLowerCase().trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      status,
      subscriptionStatus,
      currentMenuVersion: 0,
      lastMenuUpdatedAt: null,
    });

    await SubscriptionModel.create({
      restaurantRef: doc._id,
      restaurantId: doc.restaurantId,
      restaurantName: doc.name,
      status: subscriptionStatus,
      activatedAt: subscriptionStatus === 'ACTIVE' ? new Date() : null,
      deactivatedAt: subscriptionStatus === 'INACTIVE' ? new Date() : null,
      updatedBy: input.actorEmail,
      notes: 'Initial subscription record',
    });

    return this.mapRestaurant(doc);
  }

  async listRestaurants(filter: RestaurantFilter): Promise<PaginatedResult<RestaurantRecord>> {
    const page = Math.max(1, filter.page || 1);
    const limit = Math.max(1, Math.min(100, filter.limit || 20));
    const query: Record<string, unknown> = {};

    if (filter.status && filter.status !== 'ALL') {
      query.status = filter.status;
    }
    if (filter.subscriptionStatus && filter.subscriptionStatus !== 'ALL') {
      query.subscriptionStatus = filter.subscriptionStatus;
    }
    if (filter.search && filter.search.trim()) {
      const escaped = filter.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      query.$or = [{ name: regex }, { restaurantId: regex }, { contactPerson: regex }, { email: regex }];
    }

    const [docs, total] = await Promise.all([
      RestaurantModel.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      RestaurantModel.countDocuments(query),
    ]);

    return {
      items: docs.map((d) => this.mapRestaurant(d)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getRestaurantById(restaurantId: string): Promise<RestaurantRecord | null> {
    const normalized = restaurantId.toUpperCase().trim();
    const doc = await RestaurantModel.findOne({ restaurantId: normalized }).lean();
    return doc ? this.mapRestaurant(doc) : null;
  }

  async updateRestaurant(restaurantId: string, input: UpdateRestaurantInput): Promise<RestaurantRecord> {
    const normalized = restaurantId.toUpperCase().trim();
    const updateData: Record<string, unknown> = {};
    if (input.name !== undefined) updateData.name = input.name.trim();
    if (input.contactPerson !== undefined) updateData.contactPerson = input.contactPerson.trim();
    if (input.email !== undefined) updateData.email = input.email.toLowerCase().trim();
    if (input.phone !== undefined) updateData.phone = input.phone.trim();
    if (input.address !== undefined) updateData.address = input.address.trim();

    const doc = await RestaurantModel.findOneAndUpdate(
      { restaurantId: normalized },
      { $set: updateData },
      { returnDocument: 'after' },
    ).lean();
    if (!doc) throw new NotFoundError(`Restaurant ${normalized} not found`, 'RESTAURANT_NOT_FOUND');

    if (input.name !== undefined) {
      await SubscriptionModel.updateOne({ restaurantId: normalized }, { $set: { restaurantName: doc.name } });
    }
    return this.mapRestaurant(doc);
  }

  async updateRestaurantStatus(restaurantId: string, status: RestaurantStatus): Promise<RestaurantRecord> {
    const normalized = restaurantId.toUpperCase().trim();
    const doc = await RestaurantModel.findOneAndUpdate(
      { restaurantId: normalized },
      { $set: { status } },
      { returnDocument: 'after' },
    ).lean();
    if (!doc) throw new NotFoundError(`Restaurant ${normalized} not found`, 'RESTAURANT_NOT_FOUND');
    return this.mapRestaurant(doc);
  }

  async deleteRestaurant(restaurantId: string): Promise<RestaurantRecord> {
    const normalized = restaurantId.toUpperCase().trim();
    const doc = await RestaurantModel.findOneAndDelete({ restaurantId: normalized }).lean();
    if (!doc) throw new NotFoundError(`Restaurant ${normalized} not found`, 'RESTAURANT_NOT_FOUND');
    await Promise.all([
      SubscriptionModel.deleteMany({ restaurantId: normalized }),
      MenuModel.deleteMany({ restaurantId: normalized }),
      MenuUploadHistoryModel.deleteMany({ restaurantId: normalized }),
    ]);
    return this.mapRestaurant(doc);
  }

  async listSubscriptions(filter?: {
    status?: SubscriptionStatus | 'ALL';
    search?: string;
  }): Promise<SubscriptionRecord[]> {
    const query: Record<string, unknown> = {};
    if (filter?.status && filter.status !== 'ALL') {
      query.status = filter.status;
    }
    if (filter?.search && filter.search.trim()) {
      const escaped = filter.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      query.$or = [{ restaurantId: regex }, { restaurantName: regex }];
    }
    const docs = await SubscriptionModel.find(query).sort({ updatedAt: -1 }).lean();
    return docs.map((d) => this.mapSubscription(d));
  }

  async getSubscriptionByIdOrRestaurantId(idOrRestaurantId: string): Promise<SubscriptionRecord | null> {
    const trimmed = idOrRestaurantId.trim();
    const query = mongoose.Types.ObjectId.isValid(trimmed)
      ? { $or: [{ _id: trimmed }, { restaurantId: trimmed.toUpperCase() }] }
      : { restaurantId: trimmed.toUpperCase() };
    const doc = await SubscriptionModel.findOne(query).lean();
    return doc ? this.mapSubscription(doc) : null;
  }

  async setSubscriptionStatus(
    idOrRestaurantId: string,
    status: SubscriptionStatus,
    actorEmail: string,
    notes?: string,
  ): Promise<SubscriptionRecord> {
    const existing = await this.getSubscriptionByIdOrRestaurantId(idOrRestaurantId);
    if (!existing) throw new NotFoundError('Subscription record not found', 'SUBSCRIPTION_NOT_FOUND');

    const now = new Date();
    const updateFields: Record<string, unknown> = {
      status,
      updatedBy: actorEmail,
    };
    if (status === 'ACTIVE') updateFields.activatedAt = now;
    if (status === 'INACTIVE') updateFields.deactivatedAt = now;
    if (notes !== undefined) updateFields.notes = notes;

    const updated = await SubscriptionModel.findByIdAndUpdate(
      existing.id,
      { $set: updateFields },
      { returnDocument: 'after' },
    ).lean();

    await RestaurantModel.updateOne(
      { restaurantId: existing.restaurantId },
      { $set: { subscriptionStatus: status } },
    );

    return this.mapSubscription(updated);
  }

  async publishMenu(input: CreateMenuInput): Promise<MenuRecord> {
    const normalized = input.restaurantId.toUpperCase().trim();
    const restaurant = await RestaurantModel.findOne({ restaurantId: normalized });
    if (!restaurant) throw new NotFoundError(`Restaurant ${normalized} not found`, 'RESTAURANT_NOT_FOUND');

    const nextVersion = (restaurant.currentMenuVersion || 0) + 1;
    const now = new Date();

    await MenuModel.updateMany(
      { restaurantId: normalized, status: 'ACTIVE' },
      { $set: { status: 'INACTIVE' } },
    );

    const createdMenu = await MenuModel.create({
      restaurantRef: restaurant._id,
      restaurantId: normalized,
      s3ObjectKey: input.s3ObjectKey,
      storageProvider: input.storageProvider,
      imageUrl: input.imageUrl,
      fileName: input.fileName,
      fileSize: input.fileSize,
      mimeType: input.mimeType,
      version: nextVersion,
      status: 'ACTIVE',
      uploadedBy: input.uploadedBy,
      uploadedAt: now,
    });

    await MenuUploadHistoryModel.create({
      restaurantRef: restaurant._id,
      restaurantId: normalized,
      menuRef: createdMenu._id,
      s3ObjectKey: input.s3ObjectKey,
      storageProvider: input.storageProvider,
      imageUrl: input.imageUrl,
      fileName: input.fileName,
      fileSize: input.fileSize,
      mimeType: input.mimeType,
      version: nextVersion,
      action: input.action,
      previousVersion: input.previousVersion ?? (nextVersion > 1 ? nextVersion - 1 : null),
      uploadedBy: input.uploadedBy,
      uploadedAt: now,
    });

    restaurant.currentMenuVersion = nextVersion;
    restaurant.lastMenuUpdatedAt = now;
    await restaurant.save();

    return this.mapMenu(createdMenu);
  }

  async listMenusByRestaurant(restaurantId: string): Promise<MenuRecord[]> {
    const docs = await MenuModel.find({ restaurantId: restaurantId.toUpperCase().trim() })
      .sort({ version: -1 })
      .lean();
    return docs.map((d) => this.mapMenu(d));
  }

  async getActiveMenuByRestaurant(restaurantId: string): Promise<MenuRecord | null> {
    const doc = await MenuModel.findOne({
      restaurantId: restaurantId.toUpperCase().trim(),
      status: 'ACTIVE',
    })
      .sort({ version: -1 })
      .lean();
    return doc ? this.mapMenu(doc) : null;
  }

  async listMenuHistoryByRestaurant(restaurantId: string): Promise<MenuUploadHistoryRecord[]> {
    const docs = await MenuUploadHistoryModel.find({
      restaurantId: restaurantId.toUpperCase().trim(),
    })
      .sort({ version: -1 })
      .lean();
    return docs.map((d) => this.mapHistory(d));
  }

  async countAllMenus(): Promise<number> {
    return MenuUploadHistoryModel.countDocuments();
  }

  async createActivityLog(input: CreateActivityInput): Promise<ActivityLogRecord> {
    const doc = await ActivityLogModel.create({
      actorEmail: input.actorEmail,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      description: input.description,
      metadata: input.metadata || {},
    });
    return {
      id: doc._id.toString(),
      actorEmail: doc.actorEmail,
      action: doc.action,
      entityType: doc.entityType,
      entityId: doc.entityId,
      description: doc.description,
      metadata: doc.metadata,
      createdAt: toIso(doc.createdAt),
    };
  }

  async listRecentActivities(limit = 12): Promise<ActivityLogRecord[]> {
    const docs = await ActivityLogModel.find().sort({ createdAt: -1 }).limit(limit).lean();
    return docs.map((d: any) => ({
      id: d._id.toString(),
      actorEmail: d.actorEmail,
      action: d.action,
      entityType: d.entityType,
      entityId: d.entityId,
      description: d.description,
      metadata: d.metadata,
      createdAt: toIso(d.createdAt),
    }));
  }

  async listRecentMenuUpdates(limit = 8): Promise<MenuUploadHistoryRecord[]> {
    const docs = await MenuUploadHistoryModel.find().sort({ createdAt: -1 }).limit(limit).lean();
    return docs.map((d) => this.mapHistory(d));
  }

  async getSettings(): Promise<SystemSettingsRecord> {
    const doc = await SystemSettingModel.findOneAndUpdate(
      { key: 'global' },
      {
        $setOnInsert: {
          key: 'global',
          pollingIntervalMs: appConfig.display.defaultPollingIntervalMs,
          updatedBy: 'system',
        },
      },
      { upsert: true, returnDocument: 'after' },
    ).lean();
    return {
      key: 'global',
      pollingIntervalMs: doc.pollingIntervalMs,
      updatedBy: doc.updatedBy,
      updatedAt: toIso(doc.updatedAt),
    };
  }

  async updateSettings(pollingIntervalMs: number, updatedBy: string): Promise<SystemSettingsRecord> {
    const doc = await SystemSettingModel.findOneAndUpdate(
      { key: 'global' },
      { $set: { pollingIntervalMs, updatedBy } },
      { upsert: true, returnDocument: 'after' },
    ).lean();
    return {
      key: 'global',
      pollingIntervalMs: doc.pollingIntervalMs,
      updatedBy: doc.updatedBy,
      updatedAt: toIso(doc.updatedAt),
    };
  }

  async resetDemoState(): Promise<void> {
    await Promise.all([
      RestaurantModel.deleteMany({}),
      SubscriptionModel.deleteMany({}),
      MenuModel.deleteMany({}),
      MenuUploadHistoryModel.deleteMany({}),
      ActivityLogModel.deleteMany({}),
      CounterModel.findOneAndUpdate({ _id: 'restaurant_id' }, { $set: { seq: 0 } }, { upsert: true }),
    ]);
  }
}

interface LocalDbSnapshot {
  restaurantSeq: number;
  admins: AdminRecord[];
  restaurants: RestaurantRecord[];
  subscriptions: SubscriptionRecord[];
  menus: MenuRecord[];
  menuHistory: MenuUploadHistoryRecord[];
  activities: ActivityLogRecord[];
  settings: SystemSettingsRecord;
}

export class LocalDataRepository implements IDataRepository {
  private readonly filePath: string;
  private state: LocalDbSnapshot;
  private mutex: Promise<void> = Promise.resolve();

  constructor(filePath?: string) {
    this.filePath = filePath || path.resolve(process.cwd(), '.data', 'db.json');
    this.state = this.loadFromDisk();
  }

  private withLock<T>(fn: () => Promise<T> | T): Promise<T> {
    const next = this.mutex.then(() => fn());
    this.mutex = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private createInitialSnapshot(): LocalDbSnapshot {
    return {
      restaurantSeq: 0,
      admins: [],
      restaurants: [],
      subscriptions: [],
      menus: [],
      menuHistory: [],
      activities: [],
      settings: {
        key: 'global',
        pollingIntervalMs: appConfig.display.defaultPollingIntervalMs,
        updatedBy: 'system',
        updatedAt: new Date().toISOString(),
      },
    };
  }

  private loadFromDisk(): LocalDbSnapshot {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<LocalDbSnapshot>;
        return {
          ...this.createInitialSnapshot(),
          ...parsed,
        };
      }
    } catch {
      // Fallback to clean state if unreadable
    }
    return this.createInitialSnapshot();
  }

  private saveToDisk(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tempPath, this.filePath);
  }

  getDriverName(): 'local-fallback' {
    return 'local-fallback';
  }

  getStatus(): DatabaseStatusInfo {
    return {
      driver: 'local-fallback',
      connected: false,
      configured: Boolean(appConfig.mongodbUri),
      status: appConfig.mongodbUri ? 'unreachable' : 'not_configured',
      databaseName: 'local-json-fallback',
      latencyMs: null,
    };
  }

  async checkHealth(): Promise<DatabaseStatusInfo> {
    return this.getStatus();
  }

  async countAdmins(): Promise<number> {
    return this.state.admins.length;
  }

  async findAdminByEmail(email: string): Promise<AdminRecord | null> {
    const normalized = email.toLowerCase().trim();
    return this.state.admins.find((a) => a.email === normalized) || null;
  }

  async findAdminById(id: string): Promise<AdminRecord | null> {
    return this.state.admins.find((a) => a.id === id) || null;
  }

  async createAdmin(input: { email: string; name: string; passwordHash: string }): Promise<AdminRecord> {
    return this.withLock(() => {
      const normalized = input.email.toLowerCase().trim();
      if (this.state.admins.some((a) => a.email === normalized)) {
        throw new ConflictError('Administrator email already exists', 'DUPLICATE_ADMIN');
      }
      const now = new Date().toISOString();
      const record: AdminRecord = {
        id: crypto.randomUUID(),
        email: normalized,
        name: input.name.trim(),
        passwordHash: input.passwordHash,
        role: 'ADMIN',
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
      };
      this.state.admins.push(record);
      this.saveToDisk();
      return record;
    });
  }

  async upsertEnvAdmin(input: { email: string; name: string; passwordHash: string }): Promise<AdminRecord> {
    return this.withLock(() => {
      const normalized = input.email.toLowerCase().trim();
      const now = new Date().toISOString();
      const existing = this.state.admins.find((a) => a.email === normalized);
      if (existing) {
        existing.name = input.name.trim();
        existing.passwordHash = input.passwordHash;
        existing.updatedAt = now;
        this.saveToDisk();
        return existing;
      }
      const record: AdminRecord = {
        id: crypto.randomUUID(),
        email: normalized,
        name: input.name.trim(),
        passwordHash: input.passwordHash,
        role: 'ADMIN',
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
      };
      this.state.admins.push(record);
      this.saveToDisk();
      return record;
    });
  }

  async updateAdminLastLogin(id: string): Promise<void> {
    return this.withLock(() => {
      const admin = this.state.admins.find((a) => a.id === id);
      if (admin) {
        admin.lastLoginAt = new Date().toISOString();
        admin.updatedAt = new Date().toISOString();
        this.saveToDisk();
      }
    });
  }

  async updateAdminPassword(id: string, passwordHash: string): Promise<void> {
    return this.withLock(() => {
      const admin = this.state.admins.find((a) => a.id === id);
      if (!admin) throw new NotFoundError('Administrator account not found', 'ACCOUNT_NOT_FOUND');
      admin.passwordHash = passwordHash;
      admin.updatedAt = new Date().toISOString();
      this.saveToDisk();
    });
  }

  async nextRestaurantId(): Promise<string> {
    return this.withLock(() => {
      this.state.restaurantSeq += 1;
      const nextId = formatRestaurantSequence(this.state.restaurantSeq);
      this.saveToDisk();
      return nextId;
    });
  }

  async createRestaurant(input: CreateRestaurantInput): Promise<RestaurantRecord> {
    return this.withLock(() => {
      this.state.restaurantSeq += 1;
      const restaurantId = formatRestaurantSequence(this.state.restaurantSeq);
      if (this.state.restaurants.some((r) => r.restaurantId === restaurantId)) {
        throw new ConflictError(`Duplicate restaurant ID ${restaurantId}`, 'DUPLICATE_RESTAURANT_ID');
      }

      const now = new Date().toISOString();
      const status = input.status ?? 'ACTIVE';
      const subscriptionStatus = input.subscriptionStatus ?? 'ACTIVE';
      const id = crypto.randomUUID();

      const restaurant: RestaurantRecord = {
        id,
        restaurantId,
        name: input.name.trim(),
        contactPerson: input.contactPerson.trim(),
        email: input.email.toLowerCase().trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        status,
        subscriptionStatus,
        currentMenuVersion: 0,
        lastMenuUpdatedAt: null,
        createdAt: now,
        updatedAt: now,
      };

      const subscription: SubscriptionRecord = {
        id: crypto.randomUUID(),
        restaurantRef: id,
        restaurantId,
        restaurantName: restaurant.name,
        status: subscriptionStatus,
        activatedAt: subscriptionStatus === 'ACTIVE' ? now : null,
        deactivatedAt: subscriptionStatus === 'INACTIVE' ? now : null,
        updatedBy: input.actorEmail,
        notes: 'Initial subscription record',
        createdAt: now,
        updatedAt: now,
      };

      this.state.restaurants.push(restaurant);
      this.state.subscriptions.push(subscription);
      this.saveToDisk();
      return restaurant;
    });
  }

  async listRestaurants(filter: RestaurantFilter): Promise<PaginatedResult<RestaurantRecord>> {
    const page = Math.max(1, filter.page || 1);
    const limit = Math.max(1, Math.min(100, filter.limit || 20));
    let items = [...this.state.restaurants];

    if (filter.status && filter.status !== 'ALL') {
      items = items.filter((r) => r.status === filter.status);
    }
    if (filter.subscriptionStatus && filter.subscriptionStatus !== 'ALL') {
      items = items.filter((r) => r.subscriptionStatus === filter.subscriptionStatus);
    }
    if (filter.search && filter.search.trim()) {
      const q = filter.search.trim().toLowerCase();
      items = items.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.restaurantId.toLowerCase().includes(q) ||
          r.contactPerson.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q),
      );
    }

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const total = items.length;
    const start = (page - 1) * limit;
    return {
      items: items.slice(start, start + limit),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getRestaurantById(restaurantId: string): Promise<RestaurantRecord | null> {
    const normalized = restaurantId.toUpperCase().trim();
    return this.state.restaurants.find((r) => r.restaurantId === normalized) || null;
  }

  async updateRestaurant(restaurantId: string, input: UpdateRestaurantInput): Promise<RestaurantRecord> {
    return this.withLock(() => {
      const normalized = restaurantId.toUpperCase().trim();
      const restaurant = this.state.restaurants.find((r) => r.restaurantId === normalized);
      if (!restaurant) {
        throw new NotFoundError(`Restaurant ${normalized} not found`, 'RESTAURANT_NOT_FOUND');
      }
      if (input.name !== undefined) restaurant.name = input.name.trim();
      if (input.contactPerson !== undefined) restaurant.contactPerson = input.contactPerson.trim();
      if (input.email !== undefined) restaurant.email = input.email.toLowerCase().trim();
      if (input.phone !== undefined) restaurant.phone = input.phone.trim();
      if (input.address !== undefined) restaurant.address = input.address.trim();
      restaurant.updatedAt = new Date().toISOString();

      const sub = this.state.subscriptions.find((s) => s.restaurantId === normalized);
      if (sub && input.name !== undefined) {
        sub.restaurantName = restaurant.name;
        sub.updatedAt = restaurant.updatedAt;
      }

      this.saveToDisk();
      return { ...restaurant };
    });
  }

  async updateRestaurantStatus(restaurantId: string, status: RestaurantStatus): Promise<RestaurantRecord> {
    return this.withLock(() => {
      const normalized = restaurantId.toUpperCase().trim();
      const restaurant = this.state.restaurants.find((r) => r.restaurantId === normalized);
      if (!restaurant) {
        throw new NotFoundError(`Restaurant ${normalized} not found`, 'RESTAURANT_NOT_FOUND');
      }
      restaurant.status = status;
      restaurant.updatedAt = new Date().toISOString();
      this.saveToDisk();
      return { ...restaurant };
    });
  }

  async deleteRestaurant(restaurantId: string): Promise<RestaurantRecord> {
    return this.withLock(() => {
      const normalized = restaurantId.toUpperCase().trim();
      const idx = this.state.restaurants.findIndex((r) => r.restaurantId === normalized);
      if (idx === -1) {
        throw new NotFoundError(`Restaurant ${normalized} not found`, 'RESTAURANT_NOT_FOUND');
      }
      const [removed] = this.state.restaurants.splice(idx, 1);
      this.state.subscriptions = this.state.subscriptions.filter(
        (s) => s.restaurantId !== normalized,
      );
      this.state.menus = this.state.menus.filter((m) => m.restaurantId !== normalized);
      this.state.menuHistory = this.state.menuHistory.filter(
        (h) => h.restaurantId !== normalized,
      );
      this.saveToDisk();
      return { ...removed };
    });
  }

  async listSubscriptions(filter?: {
    status?: SubscriptionStatus | 'ALL';
    search?: string;
  }): Promise<SubscriptionRecord[]> {
    let items = [...this.state.subscriptions];
    if (filter?.status && filter.status !== 'ALL') {
      items = items.filter((s) => s.status === filter.status);
    }
    if (filter?.search && filter.search.trim()) {
      const q = filter.search.trim().toLowerCase();
      items = items.filter(
        (s) => s.restaurantId.toLowerCase().includes(q) || s.restaurantName.toLowerCase().includes(q),
      );
    }
    return items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  async getSubscriptionByIdOrRestaurantId(idOrRestaurantId: string): Promise<SubscriptionRecord | null> {
    const trimmed = idOrRestaurantId.trim();
    const upper = trimmed.toUpperCase();
    return this.state.subscriptions.find((s) => s.id === trimmed || s.restaurantId === upper) || null;
  }

  async setSubscriptionStatus(
    idOrRestaurantId: string,
    status: SubscriptionStatus,
    actorEmail: string,
    notes?: string,
  ): Promise<SubscriptionRecord> {
    return this.withLock(() => {
      const trimmed = idOrRestaurantId.trim();
      const upper = trimmed.toUpperCase();
      const sub = this.state.subscriptions.find((s) => s.id === trimmed || s.restaurantId === upper);
      if (!sub) throw new NotFoundError('Subscription record not found', 'SUBSCRIPTION_NOT_FOUND');

      const now = new Date().toISOString();
      sub.status = status;
      sub.updatedBy = actorEmail;
      sub.updatedAt = now;
      if (status === 'ACTIVE') sub.activatedAt = now;
      if (status === 'INACTIVE') sub.deactivatedAt = now;
      if (notes !== undefined) sub.notes = notes;

      const rest = this.state.restaurants.find((r) => r.restaurantId === sub.restaurantId);
      if (rest) {
        rest.subscriptionStatus = status;
        rest.updatedAt = now;
      }

      this.saveToDisk();
      return { ...sub };
    });
  }

  async publishMenu(input: CreateMenuInput): Promise<MenuRecord> {
    return this.withLock(() => {
      const normalized = input.restaurantId.toUpperCase().trim();
      const restaurant = this.state.restaurants.find((r) => r.restaurantId === normalized);
      if (!restaurant) {
        throw new NotFoundError(`Restaurant ${normalized} not found`, 'RESTAURANT_NOT_FOUND');
      }

      const nextVersion = (restaurant.currentMenuVersion || 0) + 1;
      const now = new Date().toISOString();

      for (const m of this.state.menus) {
        if (m.restaurantId === normalized && m.status === 'ACTIVE') {
          m.status = 'INACTIVE';
          m.updatedAt = now;
        }
      }

      const menu: MenuRecord = {
        id: crypto.randomUUID(),
        restaurantRef: restaurant.id,
        restaurantId: normalized,
        s3ObjectKey: input.s3ObjectKey,
        storageProvider: input.storageProvider,
        imageUrl: input.imageUrl,
        fileName: input.fileName,
        fileSize: input.fileSize,
        mimeType: input.mimeType,
        version: nextVersion,
        status: 'ACTIVE',
        uploadedBy: input.uploadedBy,
        uploadedAt: now,
        createdAt: now,
        updatedAt: now,
      };

      const historyEntry: MenuUploadHistoryRecord = {
        id: crypto.randomUUID(),
        restaurantRef: restaurant.id,
        restaurantId: normalized,
        menuRef: menu.id,
        s3ObjectKey: input.s3ObjectKey,
        storageProvider: input.storageProvider,
        imageUrl: input.imageUrl,
        fileName: input.fileName,
        fileSize: input.fileSize,
        mimeType: input.mimeType,
        version: nextVersion,
        action: input.action,
        previousVersion: input.previousVersion ?? (nextVersion > 1 ? nextVersion - 1 : null),
        uploadedBy: input.uploadedBy,
        uploadedAt: now,
        createdAt: now,
      };

      this.state.menus.push(menu);
      this.state.menuHistory.push(historyEntry);
      restaurant.currentMenuVersion = nextVersion;
      restaurant.lastMenuUpdatedAt = now;
      restaurant.updatedAt = now;

      this.saveToDisk();
      return { ...menu };
    });
  }

  async listMenusByRestaurant(restaurantId: string): Promise<MenuRecord[]> {
    const normalized = restaurantId.toUpperCase().trim();
    return this.state.menus
      .filter((m) => m.restaurantId === normalized)
      .sort((a, b) => b.version - a.version);
  }

  async getActiveMenuByRestaurant(restaurantId: string): Promise<MenuRecord | null> {
    const normalized = restaurantId.toUpperCase().trim();
    const active = this.state.menus
      .filter((m) => m.restaurantId === normalized && m.status === 'ACTIVE')
      .sort((a, b) => b.version - a.version);
    return active[0] || null;
  }

  async listMenuHistoryByRestaurant(restaurantId: string): Promise<MenuUploadHistoryRecord[]> {
    const normalized = restaurantId.toUpperCase().trim();
    return this.state.menuHistory
      .filter((h) => h.restaurantId === normalized)
      .sort((a, b) => b.version - a.version);
  }

  async countAllMenus(): Promise<number> {
    return this.state.menuHistory.length;
  }

  async createActivityLog(input: CreateActivityInput): Promise<ActivityLogRecord> {
    return this.withLock(() => {
      const entry: ActivityLogRecord = {
        id: crypto.randomUUID(),
        actorEmail: input.actorEmail,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        description: input.description,
        metadata: input.metadata || {},
        createdAt: new Date().toISOString(),
      };
      this.state.activities.unshift(entry);
      if (this.state.activities.length > 200) {
        this.state.activities = this.state.activities.slice(0, 200);
      }
      this.saveToDisk();
      return entry;
    });
  }

  async listRecentActivities(limit = 12): Promise<ActivityLogRecord[]> {
    return this.state.activities.slice(0, limit);
  }

  async listRecentMenuUpdates(limit = 8): Promise<MenuUploadHistoryRecord[]> {
    return [...this.state.menuHistory]
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())
      .slice(0, limit);
  }

  async getSettings(): Promise<SystemSettingsRecord> {
    return { ...this.state.settings };
  }

  async updateSettings(pollingIntervalMs: number, updatedBy: string): Promise<SystemSettingsRecord> {
    return this.withLock(() => {
      this.state.settings = {
        key: 'global',
        pollingIntervalMs,
        updatedBy,
        updatedAt: new Date().toISOString(),
      };
      this.saveToDisk();
      return { ...this.state.settings };
    });
  }

  async resetDemoState(): Promise<void> {
    return this.withLock(() => {
      this.state.restaurantSeq = 0;
      this.state.restaurants = [];
      this.state.subscriptions = [];
      this.state.menus = [];
      this.state.menuHistory = [];
      this.state.activities = [];
      this.saveToDisk();
    });
  }
}

export async function initializeDatabaseRepository(options?: {
  forceLocal?: boolean;
  localFilePath?: string;
}): Promise<IDataRepository> {
  if (!options?.forceLocal && appConfig.mongodbUri) {
    mongoose.set('bufferCommands', false);
    const mongoRepo = new MongoDataRepository();
    mongoose.connection.on('connected', () => {
      mongoRepo.setLastError(null);
      console.log('[Database] Connected to MongoDB Atlas');
    });
    mongoose.connection.on('error', (err) => {
      const safeMsg = sanitizeDbErrorMessage(err);
      mongoRepo.setLastError(safeMsg);
    });
    try {
      await mongoose.connect(appConfig.mongodbUri, {
        serverSelectionTimeoutMS: 5000,
        family: 4,
      });
      return mongoRepo;
    } catch (err) {
      const safeMsg = sanitizeDbErrorMessage(err);
      mongoRepo.setLastError(safeMsg);
      console.warn('[Database] MongoDB Atlas unavailable at startup:', safeMsg);

      const retryTimer = setInterval(async () => {
        if (mongoose.connection.readyState === 1) {
          clearInterval(retryTimer);
          return;
        }
        const ok = await mongoRepo.tryReconnect(4000);
        if (ok) {
          clearInterval(retryTimer);
        }
      }, 10000);
      retryTimer.unref();

      return mongoRepo;
    }
  }
  return new LocalDataRepository(options?.localFilePath);
}

export async function shutdownDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
