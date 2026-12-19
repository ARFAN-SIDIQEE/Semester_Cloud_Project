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

export type DisplayTheme = 'dark' | 'warm' | 'light';
export type CustomerStatus = 'ACTIVE' | 'DISABLED';
export type PlanDurationMonths = 1 | 3 | 6 | 12;
export type PaymentStatus = 'PAID' | 'PENDING' | 'OVERDUE';
export type SubscriptionPlanStatus = 'ACTIVE' | 'EXPIRED' | 'PENDING' | 'CANCELLED';

export interface CustomerUser {
  id: string;
  email: string;
  name: string;
  role: 'CUSTOMER';
  restaurantId: string;
  restaurantName?: string;
  status: CustomerStatus;
  lastLoginAt?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface RestaurantProfile {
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

export interface DynamicCategory {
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

export interface DynamicMenuItem {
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

export interface SubscriptionPlan {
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
  latestPlan: SubscriptionPlan | null;
}

export interface CustomerDashboardPayload {
  customer: CustomerUser;
  restaurant: Restaurant;
  profile: RestaurantProfile;
  stats: {
    totalCategories: number;
    totalItems: number;
    enabledItems: number;
    disabledItems: number;
  };
  subscription: EffectiveSubscriptionInfo;
  subscriptionHistory: SubscriptionPlan[];
  displayAvailable: boolean;
  displayUrl: string;
  hasUploadedBoard: boolean;
  pollingIntervalMs: number;
}

export interface DashboardOverview {
  stats: {
    totalRestaurants: number;
    activeRestaurants: number;
    inactiveRestaurants: number;
    totalMenuUploads: number;
    activeSubscriptions: number;
  };
  subscriptionSummary?: SubscriptionSummary;
  pollingIntervalMs?: number;
  restaurants?: Restaurant[];
  recentMenuUpdates: MenuHistoryItem[];
  recentActivities: ActivityLog[];
}

export interface DisplayPayload {
  restaurantId: string;
  restaurantName: string;
  available: boolean;
  reason:
    | 'ACTIVE_MENU'
    | 'NO_MENU_UPLOADED'
    | 'SUBSCRIPTION_EXPIRED'
    | 'SUBSCRIPTION_INACTIVE'
    | 'RESTAURANT_INACTIVE';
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
  profile?: RestaurantProfile | null;
  categories?: DynamicCategory[];
  dynamicItems?: DynamicMenuItem[];
  dynamicMenuVersion?: number;
}

export interface DisplayVersionPayload {
  restaurantId: string;
  available: boolean;
  reason?:
    | 'ACTIVE_MENU'
    | 'SUBSCRIPTION_EXPIRED'
    | 'SUBSCRIPTION_INACTIVE'
    | 'RESTAURANT_INACTIVE';
  subscriptionStatus: SubscriptionStatus;
  restaurantStatus: RestaurantStatus;
  version: number;
  dynamicMenuVersion?: number;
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

