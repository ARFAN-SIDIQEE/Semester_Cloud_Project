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

export interface CustomerDocument extends Document {
  email: string;
  name: string;
  passwordHash: string;
  role: 'CUSTOMER';
  restaurantId: string;
  status: 'ACTIVE' | 'DISABLED';
  lastLoginAt?: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const CustomerSchema = new Schema<CustomerDocument>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['CUSTOMER'], default: 'CUSTOMER', required: true },
    restaurantId: { type: String, required: true, uppercase: true, trim: true },
    status: { type: String, enum: ['ACTIVE', 'DISABLED'], default: 'ACTIVE', required: true },
    lastLoginAt: { type: Date, default: null },
    createdBy: { type: String, required: true },
  },
  { collection: 'customers', timestamps: true },
);
CustomerSchema.index({ restaurantId: 1 });
CustomerSchema.index({ status: 1 });

export interface RestaurantProfileDocument extends Document {
  restaurantId: string;
  tagline: string;
  description: string;
  backgroundImageUrl: string | null;
  backgroundObjectKey: string | null;
  backgroundStorageProvider: 'aws-s3' | 'local-fallback' | null;
  displayTheme: 'dark' | 'warm' | 'light';
  dynamicMenuVersion: number;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const RestaurantProfileSchema = new Schema<RestaurantProfileDocument>(
  {
    restaurantId: { type: String, required: true, unique: true, uppercase: true, trim: true },
    tagline: { type: String, default: '', trim: true, maxlength: 160 },
    description: { type: String, default: '', trim: true, maxlength: 500 },
    backgroundImageUrl: { type: String, default: null },
    backgroundObjectKey: { type: String, default: null },
    backgroundStorageProvider: {
      type: String,
      enum: ['aws-s3', 'local-fallback', null],
      default: null,
    },
    displayTheme: { type: String, enum: ['dark', 'warm', 'light'], default: 'dark', required: true },
    dynamicMenuVersion: { type: Number, default: 1, min: 1 },
    updatedBy: { type: String, default: 'system' },
  },
  { collection: 'restaurant_profiles', timestamps: true },
);

export interface DynamicCategoryDocument extends Document {
  restaurantId: string;
  name: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const DynamicCategorySchema = new Schema<DynamicCategoryDocument>(
  {
    restaurantId: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: '', trim: true, maxlength: 240 },
    sortOrder: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true },
  },
  { collection: 'menu_categories', timestamps: true },
);
DynamicCategorySchema.index({ restaurantId: 1, sortOrder: 1, name: 1 });

export interface DynamicMenuItemDocument extends Document {
  restaurantId: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  imageUrl: string | null;
  imageObjectKey: string | null;
  imageStorageProvider: 'aws-s3' | 'local-fallback' | null;
  enabled: boolean;
  featured: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const DynamicMenuItemSchema = new Schema<DynamicMenuItemDocument>(
  {
    restaurantId: { type: String, required: true, uppercase: true, trim: true },
    categoryId: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, default: '', trim: true, maxlength: 400 },
    price: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'USD', uppercase: true, trim: true, maxlength: 3 },
    imageUrl: { type: String, default: null },
    imageObjectKey: { type: String, default: null },
    imageStorageProvider: {
      type: String,
      enum: ['aws-s3', 'local-fallback', null],
      default: null,
    },
    enabled: { type: Boolean, default: true },
    featured: { type: Boolean, default: false },
    sortOrder: { type: Number, default: 0, min: 0 },
  },
  { collection: 'dynamic_menu_items', timestamps: true },
);
DynamicMenuItemSchema.index({ restaurantId: 1, categoryId: 1, sortOrder: 1, name: 1 });
DynamicMenuItemSchema.index({ restaurantId: 1, enabled: 1 });

export interface SubscriptionPlanDocument extends Document {
  restaurantId: string;
  restaurantName: string;
  durationMonths: 1 | 3 | 6 | 12;
  amount: number;
  currency: string;
  paymentStatus: 'PAID' | 'PENDING' | 'OVERDUE';
  status: 'ACTIVE' | 'EXPIRED' | 'PENDING' | 'CANCELLED';
  startDate: Date;
  expiryDate: Date;
  action: 'CREATE' | 'RENEW' | 'EXTEND';
  notes: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const SubscriptionPlanSchema = new Schema<SubscriptionPlanDocument>(
  {
    restaurantId: { type: String, required: true, uppercase: true, trim: true },
    restaurantName: { type: String, required: true, trim: true },
    durationMonths: { type: Number, enum: [1, 3, 6, 12], required: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'USD', uppercase: true, trim: true, maxlength: 3 },
    paymentStatus: { type: String, enum: ['PAID', 'PENDING', 'OVERDUE'], default: 'PAID', required: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'EXPIRED', 'PENDING', 'CANCELLED'],
      default: 'ACTIVE',
      required: true,
    },
    startDate: { type: Date, required: true },
    expiryDate: { type: Date, required: true },
    action: { type: String, enum: ['CREATE', 'RENEW', 'EXTEND'], default: 'CREATE', required: true },
    notes: { type: String, default: '', trim: true, maxlength: 300 },
    createdBy: { type: String, required: true },
  },
  { collection: 'subscription_plans', timestamps: true },
);
SubscriptionPlanSchema.index({ restaurantId: 1, createdAt: -1 });
SubscriptionPlanSchema.index({ status: 1, expiryDate: 1 });

export const CustomerModel =
  mongoose.models.Customer || mongoose.model<CustomerDocument>('Customer', CustomerSchema);
export const RestaurantProfileModel =
  mongoose.models.RestaurantProfile ||
  mongoose.model<RestaurantProfileDocument>('RestaurantProfile', RestaurantProfileSchema);
export const DynamicCategoryModel =
  mongoose.models.DynamicCategory ||
  mongoose.model<DynamicCategoryDocument>('DynamicCategory', DynamicCategorySchema);
export const DynamicMenuItemModel =
  mongoose.models.DynamicMenuItem ||
  mongoose.model<DynamicMenuItemDocument>('DynamicMenuItem', DynamicMenuItemSchema);
export const SubscriptionPlanModel =
  mongoose.models.SubscriptionPlan ||
  mongoose.model<SubscriptionPlanDocument>('SubscriptionPlan', SubscriptionPlanSchema);

