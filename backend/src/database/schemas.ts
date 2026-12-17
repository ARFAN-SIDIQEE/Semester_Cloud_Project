import mongoose, { Schema, type Document } from 'mongoose';

export interface AdminDocument extends Document {
  email: string;
  name: string;
  passwordHash: string;
  role: 'ADMIN';
  lastLoginAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const AdminSchema = new Schema<AdminDocument>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['ADMIN'], default: 'ADMIN', required: true },
    lastLoginAt: { type: Date, default: null },
  },
  { collection: 'admins', timestamps: true },
);

export interface RestaurantDocument extends Document {
  restaurantId: string;
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  status: 'ACTIVE' | 'INACTIVE';
  subscriptionStatus: 'ACTIVE' | 'INACTIVE';
  currentMenuVersion: number;
  lastMenuUpdatedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const RestaurantSchema = new Schema<RestaurantDocument>(
  {
    restaurantId: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true, minlength: 2 },
    contactPerson: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', required: true },
    subscriptionStatus: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', required: true },
    currentMenuVersion: { type: Number, default: 0, min: 0 },
    lastMenuUpdatedAt: { type: Date, default: null },
  },
  { collection: 'restaurants', timestamps: true },
);
RestaurantSchema.index({ name: 'text', restaurantId: 'text', email: 'text' });
RestaurantSchema.index({ status: 1, subscriptionStatus: 1 });

export interface SubscriptionDocument extends Document {
  restaurantRef: mongoose.Types.ObjectId;
  restaurantId: string;
  restaurantName: string;
  status: 'ACTIVE' | 'INACTIVE';
  activatedAt?: Date | null;
  deactivatedAt?: Date | null;
  updatedBy: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const SubscriptionSchema = new Schema<SubscriptionDocument>(
  {
    restaurantRef: { type: Schema.Types.ObjectId, ref: 'Restaurant', required: true, unique: true },
    restaurantId: { type: String, required: true, unique: true, uppercase: true, trim: true },
    restaurantName: { type: String, required: true, trim: true },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', required: true },
    activatedAt: { type: Date, default: null },
    deactivatedAt: { type: Date, default: null },
    updatedBy: { type: String, required: true },
    notes: { type: String, default: '' },
  },
  { collection: 'subscriptions', timestamps: true },
);
SubscriptionSchema.index({ status: 1 });

export interface MenuDocument extends Document {
  restaurantRef: mongoose.Types.ObjectId;
  restaurantId: string;
  s3ObjectKey: string;
  storageProvider: 'aws-s3' | 'local-fallback';
  imageUrl: string;
  fileName: string;
  fileSize: number;
  mimeType: 'image/png' | 'image/jpeg';
  version: number;
  status: 'ACTIVE' | 'INACTIVE';
  uploadedBy: string;
  uploadedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const MenuSchema = new Schema<MenuDocument>(
  {
    restaurantRef: { type: Schema.Types.ObjectId, ref: 'Restaurant', required: true },
    restaurantId: { type: String, required: true, uppercase: true, trim: true },
    s3ObjectKey: { type: String, required: true },
    storageProvider: { type: String, enum: ['aws-s3', 'local-fallback'], required: true },
    imageUrl: { type: String, required: true },
    fileName: { type: String, required: true },
    fileSize: { type: Number, required: true, min: 1 },
    mimeType: { type: String, enum: ['image/png', 'image/jpeg'], required: true },
    version: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', required: true },
    uploadedBy: { type: String, required: true },
    uploadedAt: { type: Date, required: true, default: Date.now },
  },
  { collection: 'menus', timestamps: true },
);
MenuSchema.index({ restaurantId: 1, version: -1 }, { unique: true });
MenuSchema.index({ restaurantId: 1, status: 1 });

export interface MenuUploadHistoryDocument extends Document {
  restaurantRef: mongoose.Types.ObjectId;
  restaurantId: string;
  menuRef: mongoose.Types.ObjectId;
  s3ObjectKey: string;
  storageProvider: 'aws-s3' | 'local-fallback';
  imageUrl: string;
  fileName: string;
  fileSize: number;
  mimeType: 'image/png' | 'image/jpeg';
  version: number;
  action: 'UPLOAD' | 'REPLACE';
  previousVersion?: number | null;
  uploadedBy: string;
  uploadedAt: Date;
  createdAt: Date;
}

const MenuUploadHistorySchema = new Schema<MenuUploadHistoryDocument>(
  {
    restaurantRef: { type: Schema.Types.ObjectId, ref: 'Restaurant', required: true },
    restaurantId: { type: String, required: true, uppercase: true, trim: true },
    menuRef: { type: Schema.Types.ObjectId, ref: 'Menu', required: true },
    s3ObjectKey: { type: String, required: true },
    storageProvider: { type: String, enum: ['aws-s3', 'local-fallback'], required: true },
    imageUrl: { type: String, required: true },
    fileName: { type: String, required: true },
    fileSize: { type: Number, required: true, min: 1 },
    mimeType: { type: String, enum: ['image/png', 'image/jpeg'], required: true },
    version: { type: Number, required: true, min: 1 },
    action: { type: String, enum: ['UPLOAD', 'REPLACE'], required: true },
    previousVersion: { type: Number, default: null },
    uploadedBy: { type: String, required: true },
    uploadedAt: { type: Date, required: true, default: Date.now },
  },
  { collection: 'menu_upload_history', timestamps: { createdAt: true, updatedAt: false } },
);
MenuUploadHistorySchema.index({ restaurantId: 1, createdAt: -1 });

export interface ActivityLogDocument extends Document {
  actorEmail: string;
  action: string;
  entityType: 'AUTH' | 'RESTAURANT' | 'MENU' | 'SUBSCRIPTION' | 'SETTINGS';
  entityId: string;
  description: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const ActivityLogSchema = new Schema<ActivityLogDocument>(
  {
    actorEmail: { type: String, required: true },
    action: { type: String, required: true },
    entityType: {
      type: String,
      enum: ['AUTH', 'RESTAURANT', 'MENU', 'SUBSCRIPTION', 'SETTINGS'],
      required: true,
    },
    entityId: { type: String, required: true },
    description: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { collection: 'activity_logs', timestamps: { createdAt: true, updatedAt: false } },
);
ActivityLogSchema.index({ createdAt: -1 });
ActivityLogSchema.index({ entityType: 1, entityId: 1 });

export interface CounterDocument extends Document<string> {
  _id: string;
  seq: number;
}

const CounterSchema = new Schema<CounterDocument>(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { collection: 'counters' },
);

export interface SystemSettingDocument extends Document {
  key: string;
  pollingIntervalMs: number;
  updatedBy: string;
  updatedAt: Date;
}

const SystemSettingSchema = new Schema<SystemSettingDocument>(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    pollingIntervalMs: { type: Number, required: true, default: 5000, min: 3000, max: 60000 },
    updatedBy: { type: String, required: true },
  },
  { collection: 'settings', timestamps: { createdAt: false, updatedAt: true } },
);

export const AdminModel = mongoose.models.Admin || mongoose.model<AdminDocument>('Admin', AdminSchema);
export const RestaurantModel =
  mongoose.models.Restaurant || mongoose.model<RestaurantDocument>('Restaurant', RestaurantSchema);
export const SubscriptionModel =
  mongoose.models.Subscription || mongoose.model<SubscriptionDocument>('Subscription', SubscriptionSchema);
export const MenuModel = mongoose.models.Menu || mongoose.model<MenuDocument>('Menu', MenuSchema);
export const MenuUploadHistoryModel =
  mongoose.models.MenuUploadHistory ||
  mongoose.model<MenuUploadHistoryDocument>('MenuUploadHistory', MenuUploadHistorySchema);
export const ActivityLogModel =
  mongoose.models.ActivityLog || mongoose.model<ActivityLogDocument>('ActivityLog', ActivityLogSchema);
export const CounterModel =
  mongoose.models.Counter || mongoose.model<CounterDocument>('Counter', CounterSchema);
export const SystemSettingModel =
  mongoose.models.SystemSetting || mongoose.model<SystemSettingDocument>('SystemSetting', SystemSettingSchema);
