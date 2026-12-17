export type RestaurantStatus = 'ACTIVE' | 'INACTIVE';
export type SubscriptionStatus = 'ACTIVE' | 'INACTIVE';
export type MenuStatus = 'ACTIVE' | 'INACTIVE';
export type AdminRole = 'ADMIN';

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
