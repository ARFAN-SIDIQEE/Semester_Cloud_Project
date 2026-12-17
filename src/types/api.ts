export type RestaurantStatus = 'ACTIVE' | 'INACTIVE';
export type SubscriptionStatus = 'ACTIVE' | 'INACTIVE';
export type MenuStatus = 'ACTIVE' | 'INACTIVE';

export interface ApiSuccessEnvelope<T> {
  success: true;
  message: string;
  data: T;
  timestamp: string;
}

export interface ApiErrorEnvelope {
  success: false;
  message: string;
  errorCode: string;
  timestamp: string;
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN';
  lastLoginAt?: string | null;
  createdAt: string;
}

export interface Restaurant {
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

export interface MenuItem {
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

export interface MenuHistoryItem {
  id: string;
  restaurantId: string;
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
}

export interface SubscriptionItem {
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

export interface ActivityLog {
  id: string;
  actorEmail: string;
  action: string;
  entityType: 'AUTH' | 'RESTAURANT' | 'MENU' | 'SUBSCRIPTION' | 'SETTINGS';
  entityId: string;
  description: string;
  createdAt: string;
}

export interface DashboardOverview {
  stats: {
    totalRestaurants: number;
    activeRestaurants: number;
    inactiveRestaurants: number;
    totalMenuUploads: number;
    activeSubscriptions: number;
  };
  pollingIntervalMs?: number;
  restaurants?: Restaurant[];
  recentMenuUpdates: MenuHistoryItem[];
  recentActivities: ActivityLog[];
}

export interface DisplayPayload {
  restaurantId: string;
  restaurantName: string;
  available: boolean;
  reason: 'ACTIVE_MENU' | 'NO_MENU_UPLOADED' | 'SUBSCRIPTION_INACTIVE' | 'RESTAURANT_INACTIVE';
  subscriptionStatus: SubscriptionStatus;
  restaurantStatus: RestaurantStatus;
  pollingIntervalMs: number;
  menu: {
    version: number;
    imageUrl: string;
    fileName: string;
    mimeType: string;
    uploadedAt: string;
  } | null;
}

export interface DisplayVersionPayload {
  restaurantId: string;
  available: boolean;
  subscriptionStatus: SubscriptionStatus;
  restaurantStatus: RestaurantStatus;
  version: number;
  lastMenuUpdatedAt: string | null;
  pollingIntervalMs: number;
}

export interface SystemSettingsPayload {
  settings: {
    key: 'global';
    pollingIntervalMs: number;
    updatedBy: string;
    updatedAt: string;
  };
  system: {
    appVersion: string;
    nodeVersion: string;
    environment: string;
    maxMenuFileSizeMb: number;
    minPollingIntervalMs: number;
    maxPollingIntervalMs: number;
    jwtSecretConfigured?: boolean;
    database: {
      driver: 'mongodb-atlas' | 'local-fallback';
      connected: boolean;
      configured: boolean;
      status: 'connected' | 'unreachable' | 'not_configured';
      databaseName: string;
      latencyMs: number | null;
    };
    storage: {
      provider: 'aws-s3' | 'local-fallback';
      configured: boolean;
      bucketName: string | null;
      region: string | null;
      connected: boolean;
      status: 'connected' | 'unreachable' | 'not_configured';
      latencyMs: number | null;
      error?: string | null;
    };
  };
}
