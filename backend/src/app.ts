import type { Express, Request, Response, NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import multer from 'multer';
import { ADMIN_COOKIE_NAME, type AuthenticatedRequest, createRequireAdminMiddleware } from './auth/auth.middleware.ts';
import { AuthService, sanitizeAdmin } from './auth/auth.service.ts';
import { validateMenuImageBuffer } from './common/imageValidator.ts';
import {
  BadRequestError,
  errorHandler,
  ForbiddenError,
  NotFoundError,
  sendError,
  sendSuccess,
} from './common/response.ts';
import { sanitizeMiddleware } from './common/sanitize.ts';
import {
  ChangePasswordDtoSchema,
  CreateRestaurantDtoSchema,
  InitialAdminSetupDtoSchema,
  LoginDtoSchema,
  ReplaceMenuBodySchema,
  RestaurantIdParamSchema,
  RestaurantQuerySchema,
  SubscriptionActionDtoSchema,
  UpdateRestaurantDtoSchema,
  UpdateRestaurantStatusDtoSchema,
  UpdateSettingsDtoSchema,
} from './common/validators.ts';
import { appConfig } from './config/env.ts';
import { PlatformService } from './database/platform.service.ts';
import type { IDataRepository } from './database/repository.ts';
import { registerPlatformRoutes } from './routes/platform.routes.ts';
import type { IStorageService } from './storage/storage.service.ts';

export interface BackendDependencies {
  repo: IDataRepository;
  storage: IStorageService;
  authService: AuthService;
  platform?: PlatformService;
}

export function createBackendApp(deps: BackendDependencies): Express {
  const { repo, storage, authService } = deps;
  const platform = deps.platform || new PlatformService(repo, storage);
  const app = express();

  app.set('trust proxy', 1);

  // Security headers (CSP configured to allow self, data URIs for previews, and S3 image URLs)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    }),
  );

  // Strict CORS allow-list for API routes
  const allowedOrigins = new Set(appConfig.corsOrigins);
  app.use(
    '/api',
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.has(origin) || origin.endsWith('.run.app')) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    }),
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use('/api', sanitizeMiddleware);

  // Rate limiting
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => sendError(res, 429, 'RATE_LIMIT_EXCEEDED', 'Too many authentication attempts'),
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => sendError(res, 429, 'RATE_LIMIT_EXCEEDED', 'API rate limit exceeded'),
  });

  app.use('/api/v1', apiLimiter);

  // Multer memory storage for authoritative server-side binary & S3 handling
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: appConfig.upload.maxFileSizeBytes,
      files: 1,
    },
  });

  const requireAdmin = createRequireAdminMiddleware(authService, repo);

  const v1 = express.Router();

  // ==========================================
  // SYSTEM HEALTH ENDPOINTS
  // ==========================================
  v1.get('/health', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dbOnly = req.query.scope === 'db';
      const [dbStatus, storageStatus] = await Promise.all([
        repo.checkHealth(),
        dbOnly ? Promise.resolve(null) : storage.getStatus(),
      ]);
      const dbHealthy = !dbStatus.configured || dbStatus.connected;
      const storageHealthy = !storageStatus || !storageStatus.configured || storageStatus.connected;
      const overallStatus = dbHealthy && storageHealthy ? 'ok' : 'degraded';

      return sendSuccess(res, 200, 'System health retrieved', {
        status: overallStatus,
        service: 'menucloud-api',
        version: appConfig.appVersion,
        uptimeSeconds: Math.round(process.uptime()),
        database: dbStatus,
        storage: storageStatus,
        auth: {
          jwtSecretConfigured: appConfig.jwtSecretConfigured,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  v1.get('/health/ready', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [dbStatus, storageStatus, settings] = await Promise.all([
        repo.checkHealth(),
        storage.getStatus(),
        repo.getSettings(),
      ]);

      const dbReady = !dbStatus.configured || dbStatus.connected;
      const storageReady = !storageStatus.configured || storageStatus.connected;
      const ready = dbReady && storageReady;

      if (!ready) {
        return sendError(
          res,
          503,
          'DEPENDENCY_UNAVAILABLE',
          'One or more configured cloud dependencies are unreachable',
        );
      }

      return sendSuccess(res, 200, 'Readiness check passed', {
        ready: true,
        database: dbStatus,
        storage: storageStatus,
        auth: {
          jwtSecretConfigured: appConfig.jwtSecretConfigured,
        },
        pollingIntervalMs: settings.pollingIntervalMs,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // AUTHENTICATION ENDPOINTS
  // ==========================================
  v1.get('/auth/bootstrap-status', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const status = await authService.getBootstrapStatus();
      return sendSuccess(res, 200, 'Bootstrap status retrieved', status);
    } catch (err) {
      next(err);
    }
  });

  v1.post('/auth/setup', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dto = InitialAdminSetupDtoSchema.parse(req.body);
      const result = await authService.setupInitialAdmin(dto);
      setSessionCookie(req, res, result.token);
      return sendSuccess(res, 201, 'Initial administrator account configured', result);
    } catch (err) {
      next(err);
    }
  });

  v1.post('/auth/login', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dto = LoginDtoSchema.parse(req.body);
      const result = await authService.login(dto);
      setSessionCookie(req, res, result.token);
      return sendSuccess(res, 200, 'Login successful', result);
    } catch (err) {
      next(err);
    }
  });

  v1.get('/auth/me', requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const admin = await repo.findAdminById(req.admin!.sub);
      if (!admin) {
        return sendError(res, 401, 'ACCOUNT_NOT_FOUND', 'Administrator account not found');
      }
      return sendSuccess(res, 200, 'Authenticated administrator profile', {
        admin: sanitizeAdmin(admin),
      });
    } catch (err) {
      next(err);
    }
  });

  v1.post('/auth/logout', requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (req.admin) {
        authService.revokeToken(req.admin);
        await repo.createActivityLog({
          actorEmail: req.admin.email,
          action: 'ADMIN_LOGOUT',
          entityType: 'AUTH',
          entityId: req.admin.sub,
          description: `Administrator signed out (${req.admin.email})`,
        });
      }
      clearSessionCookie(req, res);
      return sendSuccess(res, 200, 'Logged out successfully', { loggedOut: true });
    } catch (err) {
      next(err);
    }
  });

  v1.post(
    '/auth/change-password',
    authLimiter,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const dto = ChangePasswordDtoSchema.parse(req.body);
        await authService.changePassword(req.admin!.sub, dto);
        return sendSuccess(res, 200, 'Administrator password updated successfully', { updated: true });
      } catch (err) {
        next(err);
      }
    },
  );

  // ==========================================
  // ADMIN DASHBOARD OVERVIEW
  // ==========================================
  v1.get('/dashboard/overview', requireAdmin, async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      await platform.runSubscriptionExpirySweep();
      const [
        allRestaurants,
        totalMenus,
        recentUpdates,
        recentActivities,
        subscriptions,
        settings,
        subscriptionSummary,
      ] = await Promise.all([
        repo.listRestaurants({ page: 1, limit: 100 }),
        repo.countAllMenus(),
        repo.listRecentMenuUpdates(10),
        repo.listRecentActivities(12),
        repo.listSubscriptions(),
        repo.getSettings(),
        platform.getSubscriptionSummary(),
      ]);

      const totalRestaurants = allRestaurants.total;
      const activeRestaurants = allRestaurants.items.filter((r) => r.status === 'ACTIVE').length;
      const inactiveRestaurants = totalRestaurants - activeRestaurants;
      const activeSubscriptions = subscriptions.filter((s) => s.status === 'ACTIVE').length;

      const resolvedUpdates = await Promise.all(
        recentUpdates.map(async (u) => ({
          ...u,
          imageUrl:
            u.storageProvider === 'aws-s3' ? await storage.getRetrievalUrl(u.s3ObjectKey) : u.imageUrl,
        })),
      );

      return sendSuccess(res, 200, 'Dashboard overview retrieved', {
        stats: {
          totalRestaurants,
          activeRestaurants,
          inactiveRestaurants,
          totalMenuUploads: totalMenus,
          activeSubscriptions,
        },
        subscriptionSummary,
        pollingIntervalMs: settings.pollingIntervalMs,
        restaurants: allRestaurants.items.slice(0, 50),
        recentMenuUpdates: resolvedUpdates,
        recentActivities,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // RESTAURANT MANAGEMENT ENDPOINTS
  // ==========================================
  v1.post('/restaurants', requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const dto = CreateRestaurantDtoSchema.parse(req.body);
      const created = await repo.createRestaurant({
        ...dto,
        actorEmail: req.admin!.email,
      });

      await repo.createActivityLog({
        actorEmail: req.admin!.email,
        action: 'RESTAURANT_CREATED',
        entityType: 'RESTAURANT',
        entityId: created.restaurantId,
        description: `Created restaurant ${created.name} (${created.restaurantId})`,
      });

      return sendSuccess(res, 201, `Restaurant ${created.restaurantId} created`, {
        restaurant: created,
      });
    } catch (err) {
      next(err);
    }
  });

  v1.get('/restaurants', requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const query = RestaurantQuerySchema.parse(req.query);
      const result = await repo.listRestaurants(query);
      return sendSuccess(res, 200, 'Restaurants retrieved', result);
    } catch (err) {
      next(err);
    }
  });

  v1.get('/restaurants/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = RestaurantIdParamSchema.parse(req.params.id);
      const restaurant = await repo.getRestaurantById(restaurantId);
      if (!restaurant) {
        throw new NotFoundError(`Restaurant ${restaurantId} not found`, 'RESTAURANT_NOT_FOUND');
      }
      const activeMenu = await repo.getActiveMenuByRestaurant(restaurantId);
      const resolvedMenu = activeMenu
        ? {
            ...activeMenu,
            imageUrl:
              activeMenu.storageProvider === 'aws-s3'
                ? await storage.getRetrievalUrl(activeMenu.s3ObjectKey)
                : activeMenu.imageUrl,
          }
        : null;

      return sendSuccess(res, 200, 'Restaurant details retrieved', {
        restaurant,
        activeMenu: resolvedMenu,
      });
    } catch (err) {
      next(err);
    }
  });

  v1.patch('/restaurants/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = RestaurantIdParamSchema.parse(req.params.id);
      const dto = UpdateRestaurantDtoSchema.parse(req.body);
      const { status, subscriptionStatus, ...profileUpdates } = dto;

      let updated =
        Object.keys(profileUpdates).length > 0
          ? await repo.updateRestaurant(restaurantId, profileUpdates)
          : await repo.getRestaurantById(restaurantId);

      if (!updated) {
        throw new NotFoundError(`Restaurant ${restaurantId} not found`, 'RESTAURANT_NOT_FOUND');
      }

      if (status !== undefined && status !== updated.status) {
        updated = await repo.updateRestaurantStatus(restaurantId, status);
      }

      if (subscriptionStatus !== undefined && subscriptionStatus !== updated.subscriptionStatus) {
        await repo.setSubscriptionStatus(
          restaurantId,
          subscriptionStatus,
          req.admin!.email,
          `Subscription set to ${subscriptionStatus} via restaurant edit`,
        );
        const refreshed = await repo.getRestaurantById(restaurantId);
        if (refreshed) updated = refreshed;
      }

      await repo.createActivityLog({
        actorEmail: req.admin!.email,
        action: 'RESTAURANT_UPDATED',
        entityType: 'RESTAURANT',
        entityId: updated.restaurantId,
        description: `Updated details for ${updated.name} (${updated.restaurantId})`,
      });

      return sendSuccess(res, 200, 'Restaurant updated successfully', { restaurant: updated });
    } catch (err) {
      next(err);
    }
  });

  v1.patch(
    '/restaurants/:id/status',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const restaurantId = RestaurantIdParamSchema.parse(req.params.id);
        const dto = UpdateRestaurantStatusDtoSchema.parse(req.body);
        const updated = await repo.updateRestaurantStatus(restaurantId, dto.status);

        await repo.createActivityLog({
          actorEmail: req.admin!.email,
          action: dto.status === 'ACTIVE' ? 'RESTAURANT_ACTIVATED' : 'RESTAURANT_DEACTIVATED',
          entityType: 'RESTAURANT',
          entityId: updated.restaurantId,
          description: `Set ${updated.name} (${updated.restaurantId}) status to ${dto.status}`,
        });

        return sendSuccess(res, 200, `Restaurant status updated to ${dto.status}`, {
          restaurant: updated,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.delete(
    '/restaurants/:id',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const restaurantId = RestaurantIdParamSchema.parse(req.params.id);
        const deleted = await repo.deleteRestaurant(restaurantId);
        await platform.deleteRestaurantData(restaurantId);

        await repo.createActivityLog({
          actorEmail: req.admin!.email,
          action: 'RESTAURANT_DELETED',
          entityType: 'RESTAURANT',
          entityId: deleted.restaurantId,
          description: `Deleted restaurant ${deleted.name} (${deleted.restaurantId}) and associated records`,
        });

        return sendSuccess(res, 200, 'Restaurant deleted successfully', {
          deleted: true,
          restaurant: deleted,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // ==========================================
  // MENU MANAGEMENT & CLOUD STORAGE ENDPOINTS
  // ==========================================
  v1.post(
    '/restaurants/:id/menus',
    requireAdmin,
    upload.single('menuImage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const restaurantId = RestaurantIdParamSchema.parse(req.params.id);
        const restaurant = await repo.getRestaurantById(restaurantId);
        if (!restaurant) {
          throw new NotFoundError(`Restaurant ${restaurantId} not found`, 'RESTAURANT_NOT_FOUND');
        }
        if (restaurant.subscriptionStatus !== 'ACTIVE') {
          throw new ForbiddenError(
            'Active subscription is required before uploading or publishing a menu',
            'SUBSCRIPTION_INACTIVE',
          );
        }
        if (!req.file) {
          throw new BadRequestError('Menu image file (menuImage) is required', 'MISSING_FILE');
        }

        const validated = validateMenuImageBuffer(
          req.file.buffer,
          req.file.mimetype,
          appConfig.upload.maxFileSizeBytes,
        );

        const nextVersion = (restaurant.currentMenuVersion || 0) + 1;
        const stored = await storage.uploadMenuImage({
          restaurantId,
          version: nextVersion,
          fileName: req.file.originalname,
          mimeType: validated.mimeType,
          buffer: req.file.buffer,
        });

        const menu = await repo.publishMenu({
          restaurantId,
          s3ObjectKey: stored.objectKey,
          storageProvider: stored.provider,
          imageUrl: stored.retrievalUrl,
          fileName: req.file.originalname,
          fileSize: validated.sizeBytes,
          mimeType: validated.mimeType,
          uploadedBy: req.admin!.email,
          action: nextVersion > 1 ? 'REPLACE' : 'UPLOAD',
          previousVersion: nextVersion > 1 ? nextVersion - 1 : null,
        });

        await repo.createActivityLog({
          actorEmail: req.admin!.email,
          action: nextVersion > 1 ? 'MENU_REPLACED' : 'MENU_UPLOADED',
          entityType: 'MENU',
          entityId: restaurantId,
          description: `${nextVersion > 1 ? 'Replaced' : 'Uploaded'} menu v${menu.version} for ${restaurant.name} (${restaurantId})`,
        });

        return sendSuccess(res, 201, `Menu version v${menu.version} published`, { menu });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.get('/restaurants/:id/menus', requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const restaurantId = RestaurantIdParamSchema.parse(req.params.id);
      const restaurant = await repo.getRestaurantById(restaurantId);
      if (!restaurant) {
        throw new NotFoundError(`Restaurant ${restaurantId} not found`, 'RESTAURANT_NOT_FOUND');
      }
      const menus = await repo.listMenusByRestaurant(restaurantId);
      const resolved = await Promise.all(
        menus.map(async (m) => ({
          ...m,
          imageUrl: m.storageProvider === 'aws-s3' ? await storage.getRetrievalUrl(m.s3ObjectKey) : m.imageUrl,
        })),
      );
      return sendSuccess(res, 200, 'Menus retrieved', { menus: resolved });
    } catch (err) {
      next(err);
    }
  });

  v1.get(
    '/restaurants/:id/menus/current',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const restaurantId = RestaurantIdParamSchema.parse(req.params.id);
        const restaurant = await repo.getRestaurantById(restaurantId);
        if (!restaurant) {
          throw new NotFoundError(`Restaurant ${restaurantId} not found`, 'RESTAURANT_NOT_FOUND');
        }
        const activeMenu = await repo.getActiveMenuByRestaurant(restaurantId);
        const resolved = activeMenu
          ? {
              ...activeMenu,
              imageUrl:
                activeMenu.storageProvider === 'aws-s3'
                  ? await storage.getRetrievalUrl(activeMenu.s3ObjectKey)
                  : activeMenu.imageUrl,
            }
          : null;
        return sendSuccess(res, 200, 'Current active menu retrieved', { menu: resolved });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.patch(
    '/restaurants/:id/menus/:menuId/replace',
    requireAdmin,
    upload.single('menuImage'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const restaurantId = RestaurantIdParamSchema.parse(req.params.id);
        const targetMenuId = String(req.params.menuId || '').trim();
        if (!targetMenuId) {
          throw new BadRequestError('Target menuId parameter is required', 'INVALID_MENU_ID');
        }

        ReplaceMenuBodySchema.parse(req.body);

        const restaurant = await repo.getRestaurantById(restaurantId);
        if (!restaurant) {
          throw new NotFoundError(`Restaurant ${restaurantId} not found`, 'RESTAURANT_NOT_FOUND');
        }
        if (restaurant.subscriptionStatus !== 'ACTIVE') {
          throw new ForbiddenError(
            'Active subscription is required before replacing a menu',
            'SUBSCRIPTION_INACTIVE',
          );
        }

        const existingMenus = await repo.listMenusByRestaurant(restaurantId);
        const targetMenu = existingMenus.find((m) => m.id === targetMenuId);
        if (!targetMenu) {
          throw new NotFoundError('Target menu record to replace was not found', 'MENU_NOT_FOUND');
        }

        if (!req.file) {
          throw new BadRequestError('Replacement menu image file (menuImage) is required', 'MISSING_FILE');
        }

        const validated = validateMenuImageBuffer(
          req.file.buffer,
          req.file.mimetype,
          appConfig.upload.maxFileSizeBytes,
        );

        const nextVersion = (restaurant.currentMenuVersion || 0) + 1;
        const stored = await storage.uploadMenuImage({
          restaurantId,
          version: nextVersion,
          fileName: req.file.originalname,
          mimeType: validated.mimeType,
          buffer: req.file.buffer,
        });

        const menu = await repo.publishMenu({
          restaurantId,
          s3ObjectKey: stored.objectKey,
          storageProvider: stored.provider,
          imageUrl: stored.retrievalUrl,
          fileName: req.file.originalname,
          fileSize: validated.sizeBytes,
          mimeType: validated.mimeType,
          uploadedBy: req.admin!.email,
          action: 'REPLACE',
          previousVersion: targetMenu.version,
        });

        await repo.createActivityLog({
          actorEmail: req.admin!.email,
          action: 'MENU_REPLACED',
          entityType: 'MENU',
          entityId: restaurantId,
          description: `Replaced menu v${targetMenu.version} with v${menu.version} for ${restaurant.name} (${restaurantId})`,
        });

        return sendSuccess(res, 200, `Menu replaced with version v${menu.version}`, { menu });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.get(
    '/restaurants/:id/menus/history',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const restaurantId = RestaurantIdParamSchema.parse(req.params.id);
        const restaurant = await repo.getRestaurantById(restaurantId);
        if (!restaurant) {
          throw new NotFoundError(`Restaurant ${restaurantId} not found`, 'RESTAURANT_NOT_FOUND');
        }
        const history = await repo.listMenuHistoryByRestaurant(restaurantId);
        const resolved = await Promise.all(
          history.map(async (item) => ({
            ...item,
            imageUrl:
              item.storageProvider === 'aws-s3' ? await storage.getRetrievalUrl(item.s3ObjectKey) : item.imageUrl,
          })),
        );
        return sendSuccess(res, 200, 'Menu upload history retrieved', { history: resolved });
      } catch (err) {
        next(err);
      }
    },
  );

  // ==========================================
  // SUBSCRIPTION MANAGEMENT ENDPOINTS
  // ==========================================
  v1.get('/subscriptions', requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const statusParam = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : 'ALL';
      const status =
        statusParam === 'ACTIVE' || statusParam === 'INACTIVE' || statusParam === 'ALL' ? statusParam : 'ALL';
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
      const subscriptions = await repo.listSubscriptions({ status, search });
      return sendSuccess(res, 200, 'Subscriptions retrieved', { subscriptions });
    } catch (err) {
      next(err);
    }
  });

  v1.patch(
    '/subscriptions/:id/activate',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = String(req.params.id || '').trim();
        const body = SubscriptionActionDtoSchema.parse(req.body || {});
        const subscription = await repo.setSubscriptionStatus(id, 'ACTIVE', req.admin!.email, body.notes);

        await repo.createActivityLog({
          actorEmail: req.admin!.email,
          action: 'SUBSCRIPTION_ACTIVATED',
          entityType: 'SUBSCRIPTION',
          entityId: subscription.restaurantId,
          description: `Activated subscription for ${subscription.restaurantName} (${subscription.restaurantId})`,
        });

        return sendSuccess(res, 200, 'Subscription activated', { subscription });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.patch(
    '/subscriptions/:id/deactivate',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = String(req.params.id || '').trim();
        const body = SubscriptionActionDtoSchema.parse(req.body || {});
        const subscription = await repo.setSubscriptionStatus(id, 'INACTIVE', req.admin!.email, body.notes);

        await repo.createActivityLog({
          actorEmail: req.admin!.email,
          action: 'SUBSCRIPTION_DEACTIVATED',
          entityType: 'SUBSCRIPTION',
          entityId: subscription.restaurantId,
          description: `Deactivated subscription for ${subscription.restaurantName} (${subscription.restaurantId})`,
        });

        return sendSuccess(res, 200, 'Subscription deactivated', { subscription });
      } catch (err) {
        next(err);
      }
    },
  );

  // ==========================================
  // PUBLIC CUSTOMER DIGITAL DISPLAY ENDPOINTS
  // ==========================================
  v1.get('/display/:restaurantId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const restaurantId = RestaurantIdParamSchema.parse(req.params.restaurantId);
      await platform.runSubscriptionExpirySweep();
      const restaurant = await repo.getRestaurantById(restaurantId);
      if (!restaurant) {
        throw new NotFoundError(`Display not found for ${restaurantId}`, 'RESTAURANT_NOT_FOUND');
      }

      const [settings, subInfo] = await Promise.all([
        repo.getSettings(),
        platform.getEffectiveSubscriptionInfo(restaurantId),
      ]);

      // Strictly do not expose active menu URL/metadata if subscription expired or inactive
      if (
        restaurant.subscriptionStatus !== 'ACTIVE' ||
        restaurant.status !== 'ACTIVE' ||
        subInfo.isExpired
      ) {
        const reason = subInfo.isExpired
          ? 'SUBSCRIPTION_EXPIRED'
          : restaurant.subscriptionStatus !== 'ACTIVE'
            ? 'SUBSCRIPTION_INACTIVE'
            : 'RESTAURANT_INACTIVE';
        return sendSuccess(res, 200, 'Display availability status retrieved', {
          restaurantId: restaurant.restaurantId,
          restaurantName: restaurant.name,
          available: false,
          reason,
          subscriptionStatus: restaurant.subscriptionStatus,
          restaurantStatus: restaurant.status,
          pollingIntervalMs: settings.pollingIntervalMs,
          menu: null,
          profile: null,
          categories: [],
          dynamicItems: [],
          dynamicMenuVersion: 0,
        });
      }

      const [activeMenu, profile, categories, dynamicItems] = await Promise.all([
        repo.getActiveMenuByRestaurant(restaurantId),
        platform.getOrCreateProfile(restaurantId),
        platform.listCategories(restaurantId),
        platform.listItems(restaurantId, { enabledOnly: true }),
      ]);

      const resolvedUrl = activeMenu
        ? activeMenu.storageProvider === 'aws-s3'
          ? await storage.getRetrievalUrl(activeMenu.s3ObjectKey)
          : activeMenu.imageUrl
        : null;

      const activeCategories = categories.filter((c) => c.isActive);
      const hasDynamicContent = dynamicItems.length > 0;
      const reason = activeMenu || hasDynamicContent ? 'ACTIVE_MENU' : 'NO_MENU_UPLOADED';

      return sendSuccess(res, 200, 'Digital display payload retrieved', {
        restaurantId: restaurant.restaurantId,
        restaurantName: restaurant.name,
        available: true,
        reason,
        subscriptionStatus: restaurant.subscriptionStatus,
        restaurantStatus: restaurant.status,
        pollingIntervalMs: settings.pollingIntervalMs,
        menu: activeMenu
          ? {
              version: activeMenu.version,
              imageUrl: resolvedUrl,
              fileName: activeMenu.fileName,
              mimeType: activeMenu.mimeType,
              uploadedAt: activeMenu.uploadedAt,
            }
          : null,
        profile,
        categories: activeCategories,
        dynamicItems,
        dynamicMenuVersion: profile.dynamicMenuVersion,
      });
    } catch (err) {
      next(err);
    }
  });

  v1.get('/display/:restaurantId/version', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const restaurantId = RestaurantIdParamSchema.parse(req.params.restaurantId);
      await platform.runSubscriptionExpirySweep();
      const restaurant = await repo.getRestaurantById(restaurantId);
      if (!restaurant) {
        throw new NotFoundError(`Display not found for ${restaurantId}`, 'RESTAURANT_NOT_FOUND');
      }

      const [settings, subInfo, profile] = await Promise.all([
        repo.getSettings(),
        platform.getEffectiveSubscriptionInfo(restaurantId),
        platform.getOrCreateProfile(restaurantId),
      ]);
      const isActive =
        restaurant.subscriptionStatus === 'ACTIVE' &&
        restaurant.status === 'ACTIVE' &&
        !subInfo.isExpired;

      return sendSuccess(res, 200, 'Display version status retrieved', {
        restaurantId: restaurant.restaurantId,
        available: isActive,
        reason: subInfo.isExpired
          ? 'SUBSCRIPTION_EXPIRED'
          : restaurant.subscriptionStatus !== 'ACTIVE'
            ? 'SUBSCRIPTION_INACTIVE'
            : restaurant.status !== 'ACTIVE'
              ? 'RESTAURANT_INACTIVE'
              : 'ACTIVE_MENU',
        subscriptionStatus: restaurant.subscriptionStatus,
        restaurantStatus: restaurant.status,
        version: isActive ? restaurant.currentMenuVersion : 0,
        dynamicMenuVersion: isActive ? profile.dynamicMenuVersion : 0,
        lastMenuUpdatedAt: isActive ? restaurant.lastMenuUpdatedAt : null,
        pollingIntervalMs: settings.pollingIntervalMs,
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================
  // SETTINGS & DEMO RESET ENDPOINTS
  // ==========================================
  v1.get('/settings', requireAdmin, async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const [settings, dbStatus, storageStatus] = await Promise.all([
        repo.getSettings(),
        repo.checkHealth(),
        storage.getStatus(),
      ]);

      return sendSuccess(res, 200, 'System settings retrieved', {
        settings,
        system: {
          appVersion: appConfig.appVersion,
          nodeVersion: process.version,
          environment: appConfig.nodeEnv,
          maxMenuFileSizeMb: appConfig.upload.maxFileSizeMb,
          minPollingIntervalMs: appConfig.display.minPollingIntervalMs,
          maxPollingIntervalMs: appConfig.display.maxPollingIntervalMs,
          jwtSecretConfigured: appConfig.jwtSecretConfigured,
          database: dbStatus,
          storage: storageStatus,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  v1.patch('/settings', requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const dto = UpdateSettingsDtoSchema.parse(req.body);
      const updated = await repo.updateSettings(dto.pollingIntervalMs, req.admin!.email);

      await repo.createActivityLog({
        actorEmail: req.admin!.email,
        action: 'SETTINGS_UPDATED',
        entityType: 'SETTINGS',
        entityId: 'global',
        description: `Updated display polling interval to ${dto.pollingIntervalMs} ms`,
      });

      return sendSuccess(res, 200, 'System settings updated', { settings: updated });
    } catch (err) {
      next(err);
    }
  });

  v1.post('/settings/reset-demo', requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      await Promise.all([repo.resetDemoState(), platform.clearAll()]);
      await repo.createActivityLog({
        actorEmail: req.admin!.email,
        action: 'DEMO_RESET',
        entityType: 'SETTINGS',
        entityId: 'global',
        description: 'Reset restaurant sequence counter to REST001 and cleared demonstration records',
      });
      return sendSuccess(res, 200, 'Demonstration dataset reset. Next restaurant will receive REST001.', {
        reset: true,
      });
    } catch (err) {
      next(err);
    }
  });

  registerPlatformRoutes(v1, {
    repo,
    storage,
    authService,
    platform,
    upload,
    requireAdmin,
  });

  // ==========================================
  // LOCAL FALLBACK OBJECT SERVING (WHEN S3 NOT CONFIGURED)
  // ==========================================
  v1.get('/storage/objects/*', (req: Request, res: Response, next: NextFunction) => {
    try {
      const wildcard = (req.params as Record<string, string>)['0'] || '';
      const rawKey = decodeURIComponent(wildcard);
      if (!storage.readLocalObjectStream) {
        throw new NotFoundError('Local fallback storage is disabled when AWS S3 is active', 'NOT_FOUND');
      }
      const lookup = storage.readLocalObjectStream(rawKey);
      if (!lookup || !lookup.exists) {
        throw new NotFoundError('Menu image object not found', 'OBJECT_NOT_FOUND');
      }
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.sendFile(lookup.fullPath);
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/v1', v1);

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    return sendError(res, 404, 'ENDPOINT_NOT_FOUND', 'The requested API endpoint does not exist');
  });

  app.use(errorHandler);
  return app;
}

function buildCookieOptions(req: Request) {
  const forwardedProto = String(req.get('x-forwarded-proto') || '').toLowerCase();
  const isHttps = req.secure || forwardedProto.split(',')[0]?.trim() === 'https';

  if (isHttps) {
    return {
      httpOnly: true,
      secure: true,
      sameSite: 'none' as const,
      partitioned: true,
      maxAge: 8 * 60 * 60 * 1000,
      path: '/',
    };
  }

  return {
    httpOnly: true,
    secure: false,
    sameSite: 'lax' as const,
    maxAge: 8 * 60 * 60 * 1000,
    path: '/',
  };
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  res.cookie(ADMIN_COOKIE_NAME, token, buildCookieOptions(req));
}

function clearSessionCookie(req: Request, res: Response): void {
  const opts = buildCookieOptions(req);
  res.clearCookie(ADMIN_COOKIE_NAME, {
    httpOnly: opts.httpOnly,
    secure: opts.secure,
    sameSite: opts.sameSite,
    ...(opts.secure ? { partitioned: true } : {}),
    path: opts.path,
  });
}
