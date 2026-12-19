export type RestaurantStatus = 'ACTIVE' | 'INACTIVE';
export type SubscriptionStatus = 'ACTIVE' | 'INACTIVE';
export type MenuStatus = 'ACTIVE' | 'INACTIVE';
export type AdminRole = 'ADMIN';
export type UserRole = 'ADMIN' | 'CUSTOMER';
export type CustomerStatus = 'ACTIVE' | 'DISABLED';
export type PlanDurationMonths = 1 | 3 | 6 | 12;
export type PaymentStatus = 'PAID' | 'PENDING' | 'OVERDUE';
export type SubscriptionPlanStatus = 'ACTIVE' | 'EXPIRED' | 'PENDING' | 'CANCELLED';
export type DisplayTheme = 'dark' | 'warm' | 'light';

export interface AdminRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: AdminRole;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: 'CUSTOMER';
  restaurantId: string;
  status: CustomerStatus;
  lastLoginAt?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface RestaurantRecord {
  id: string;
  restaurantId: string;
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  status: RestaurantStatus;
  subscriptionStatus: SubscriptionStatus;
  currentMenuVersion: number;
  lastMenuUpdatedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RestaurantProfileRecord {
  id: string;
  restaurantId: string;
  tagline: string;
  description: string;
  backgroundImageUrl: string | null;
  backgroundObjectKey: string | null;
  backgroundStorageProvider: 'aws-s3' | 'local-fallback' | null;
  displayTheme: DisplayTheme;
  dynamicMenuVersion: number;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface DynamicCategoryRecord {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
  itemCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface DynamicMenuItemRecord {
  id: string;
  restaurantId: string;
  categoryId: string;
  categoryName?: string;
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
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionPlanRecord {
  id: string;
  restaurantId: string;
  restaurantName: string;
  durationMonths: PlanDurationMonths;
  amount: number;
  currency: string;
  paymentStatus: PaymentStatus;
  status: SubscriptionPlanStatus;
  startDate: string;
  expiryDate: string;
  action: 'CREATE' | 'RENEW' | 'EXTEND';
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionRecord {
  id: string;
  restaurantRef: string;
  restaurantId: string;
  restaurantName: string;
  status: SubscriptionStatus;
  activatedAt?: string | null;
  deactivatedAt?: string | null;
  updatedBy: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MenuRecord {
  id: string;
  restaurantRef: string;
  restaurantId: string;
  s3ObjectKey: string;
  storageProvider: 'aws-s3' | 'local-fallback';
  imageUrl: string;
  fileName: string;
  fileSize: number;
  mimeType: 'image/png' | 'image/jpeg';
  version: number;
  status: MenuStatus;
  uploadedBy: string;
  uploadedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface MenuUploadHistoryRecord {
  id: string;
  restaurantRef: string;
  restaurantId: string;
  menuRef: string;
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
  uploadedAt: string;
  createdAt: string;
}

export interface ActivityLogRecord {
  id: string;
  actorEmail: string;
  action: string;
  entityType: 'AUTH' | 'RESTAURANT' | 'MENU' | 'SUBSCRIPTION' | 'SETTINGS';
  entityId: string;
  description: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface SystemSettingsRecord {
  key: 'global';
  pollingIntervalMs: number;
  updatedBy: string;
  updatedAt: string;
}

