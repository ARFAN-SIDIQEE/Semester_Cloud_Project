import type { NextFunction, Request, Response, Router } from 'express';
import rateLimit from 'express-rate-limit';
import type multer from 'multer';
import {
  CUSTOMER_COOKIE_NAME,
  createRequireCustomerMiddleware,
  type AuthenticatedRequest,
  type CustomerAuthenticatedRequest,
} from '../auth/auth.middleware.ts';
import { AuthService, sanitizeCustomer } from '../auth/auth.service.ts';
import { validateMenuImageBuffer } from '../common/imageValidator.ts';
import {
  BadRequestError,
  NotFoundError,
  sendError,
  sendSuccess,
} from '../common/response.ts';
import {
  ChangePasswordDtoSchema,
  CreateCustomerDtoSchema,
  CreateDynamicCategoryDtoSchema,
  CreateDynamicMenuItemDtoSchema,
  CreateSubscriptionPlanDtoSchema,
  LoginDtoSchema,
  RenewSubscriptionPlanDtoSchema,
  RestaurantIdParamSchema,
  UpdateCustomerDtoSchema,
  UpdateCustomerStatusDtoSchema,
  UpdateDynamicCategoryDtoSchema,
  UpdateDynamicMenuItemDtoSchema,
  UpdatePlanPaymentDtoSchema,
  UpdateRestaurantProfileDtoSchema,
} from '../common/validators.ts';
import { appConfig } from '../config/env.ts';
import type { PlatformService } from '../database/platform.service.ts';
import type { IDataRepository } from '../database/repository.ts';
import type { IStorageService } from '../storage/storage.service.ts';

function setCustomerSessionCookie(res: Response, token: string): void {
  res.cookie(CUSTOMER_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 8 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearCustomerSessionCookie(res: Response): void {
  res.clearCookie(CUSTOMER_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

async function handleImageUpload(
  req: Request,
  storage: IStorageService,
  folder: 'backgrounds' | 'items',
  restaurantId: string,
) {
  const file = req.file;
  if (!file || !file.buffer) {
    throw new BadRequestError('An image file (PNG or JPEG) is required', 'MISSING_FILE');
  }
  const validated = validateMenuImageBuffer(
    file.buffer,
    file.mimetype,
    appConfig.upload.maxFileSizeBytes,
  );
  const baseName = (file.originalname || `${folder}-image`)
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const safeName = `${baseName || folder}.${validated.extension}`;
  return storage.uploadImage({
    folder,
    restaurantId,
    fileName: safeName,
    mimeType: validated.mimeType,
    buffer: file.buffer,
  });
}

export interface PlatformRouteDeps {
  repo: IDataRepository;
  storage: IStorageService;
  authService: AuthService;
  platform: PlatformService;
  upload: multer.Multer;
  requireAdmin: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
}

export function registerPlatformRoutes(v1: Router, deps: PlatformRouteDeps): void {
  const { repo, storage, authService, platform, upload, requireAdmin } = deps;

  const requireCustomer = createRequireCustomerMiddleware(authService, (id) =>
    platform.findCustomerById(id),
  );

  const customerAuthLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: appConfig.nodeEnv === 'test' ? 1000 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) =>
      sendError(
        res,
        429,
        'RATE_LIMIT_EXCEEDED',
        'Too many login attempts. Please try again in 15 minutes.',
      ),
  });

  // ==========================================
  // CUSTOMER AUTHENTICATION (RESTAURANT OWNERS)
  // ==========================================
  v1.post(
    '/customer/auth/login',
    customerAuthLimiter,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const dto = LoginDtoSchema.parse(req.body);
        const customer = await platform.authenticateCustomer(dto.email, dto.password);
        const token = authService.signCustomerToken(customer);
        setCustomerSessionCookie(res, token);

        await repo.createActivityLog({
          actorEmail: customer.email,
          action: 'CUSTOMER_LOGIN',
          entityType: 'AUTH',
          entityId: customer.restaurantId,
          description: `Customer signed in (${customer.email}) for ${customer.restaurantId}`,
        });

        return sendSuccess(res, 200, 'Customer login successful', {
          customer: sanitizeCustomer(customer),
          token,
          expiresIn: appConfig.jwtExpiresIn,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/customer/auth/logout',
    async (req: CustomerAuthenticatedRequest, res: Response) => {
      const authHeader = req.get('Authorization');
      const token =
        authHeader?.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : req.cookies?.[CUSTOMER_COOKIE_NAME];
      if (token) {
        try {
          const claims = authService.verifyCustomerToken(token);
          authService.revokeToken(claims);
        } catch {
          // Already expired/invalid
        }
      }
      clearCustomerSessionCookie(res);
      return sendSuccess(res, 200, 'Customer logged out', { loggedOut: true });
    },
  );

  v1.get(
    '/customer/auth/me',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const customer = req.customerRecord!;
        const [restaurant, subscriptionInfo] = await Promise.all([
          repo.getRestaurantById(customer.restaurantId),
          platform.getEffectiveSubscriptionInfo(customer.restaurantId),
        ]);
        return sendSuccess(res, 200, 'Customer session active', {
          customer: sanitizeCustomer(customer),
          restaurant,
          subscription: subscriptionInfo,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/customer/auth/change-password',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const dto = ChangePasswordDtoSchema.parse(req.body);
        await platform.changeCustomerPassword(
          req.customer!.sub,
          dto.currentPassword,
          dto.newPassword,
        );
        return sendSuccess(res, 200, 'Password updated successfully', { updated: true });
      } catch (err) {
        next(err);
      }
    },
  );

  // ==========================================
  // CUSTOMER PORTAL (STRICTLY SCOPED TO ASSIGNED RESTAURANT)
  // ==========================================
  v1.get(
    '/customer/dashboard',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = req.customer!.restaurantId;
        const [restaurant, profile, categories, items, subInfo, history, activeMenu, settings] =
          await Promise.all([
            repo.getRestaurantById(rid),
            platform.getOrCreateProfile(rid),
            platform.listCategories(rid),
            platform.listItems(rid),
            platform.getEffectiveSubscriptionInfo(rid),
            platform.listSubscriptionPlans({ restaurantId: rid }),
            repo.getActiveMenuByRestaurant(rid),
            repo.getSettings(),
          ]);

        if (!restaurant) {
          throw new NotFoundError('Assigned restaurant not found', 'RESTAURANT_NOT_FOUND');
        }

        const displayAvailable =
          restaurant.status === 'ACTIVE' &&
          restaurant.subscriptionStatus === 'ACTIVE' &&
          !subInfo.isExpired;

        return sendSuccess(res, 200, 'Customer dashboard retrieved', {
          customer: sanitizeCustomer(req.customerRecord!),
          restaurant,
          profile,
          stats: {
            totalCategories: categories.length,
            totalItems: items.length,
            enabledItems: items.filter((i) => i.enabled).length,
            disabledItems: items.filter((i) => !i.enabled).length,
          },
          subscription: subInfo,
          subscriptionHistory: history,
          displayAvailable,
          displayUrl: `/display/${rid}`,
          hasUploadedBoard: Boolean(activeMenu),
          pollingIntervalMs: settings.pollingIntervalMs,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.get(
    '/customer/restaurant',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = req.customer!.restaurantId;
        const [restaurant, profile] = await Promise.all([
          repo.getRestaurantById(rid),
          platform.getOrCreateProfile(rid),
        ]);
        if (!restaurant) {
          throw new NotFoundError('Assigned restaurant not found', 'RESTAURANT_NOT_FOUND');
        }
        return sendSuccess(res, 200, 'Restaurant details retrieved', { restaurant, profile });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.patch(
    '/customer/restaurant',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = req.customer!.restaurantId;
        const dto = UpdateRestaurantProfileDtoSchema.parse(req.body);

        const coreUpdates: Record<string, string> = {};
        if (dto.name !== undefined) coreUpdates.name = dto.name;
        if (dto.contactPerson !== undefined) coreUpdates.contactPerson = dto.contactPerson;
        if (dto.email !== undefined) coreUpdates.email = dto.email;
        if (dto.phone !== undefined) coreUpdates.phone = dto.phone;
        if (dto.address !== undefined) coreUpdates.address = dto.address;

        const restaurant =
          Object.keys(coreUpdates).length > 0
            ? await repo.updateRestaurant(rid, coreUpdates)
            : await repo.getRestaurantById(rid);

        const profile = await platform.updateProfile(rid, {
          tagline: dto.tagline,
          description: dto.description,
          displayTheme: dto.displayTheme,
          backgroundImageUrl: dto.backgroundImageUrl,
          updatedBy: req.customer!.email,
        });

        await repo.createActivityLog({
          actorEmail: req.customer!.email,
          action: 'RESTAURANT_PROFILE_UPDATED',
          entityType: 'RESTAURANT',
          entityId: rid,
          description: `Customer updated restaurant profile for ${rid}`,
        });

        return sendSuccess(res, 200, 'Restaurant details updated', { restaurant, profile });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/customer/restaurant/background',
    requireCustomer,
    upload.single('image'),
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = req.customer!.restaurantId;
        const stored = await handleImageUpload(req, storage, 'backgrounds', rid);
        const profile = await platform.updateProfile(rid, {
          backgroundImageUrl: stored.retrievalUrl,
          backgroundObjectKey: stored.objectKey,
          backgroundStorageProvider: stored.provider,
          updatedBy: req.customer!.email,
        });
        return sendSuccess(res, 200, 'Background image uploaded', { profile });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.get(
    '/customer/categories',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const categories = await platform.listCategories(req.customer!.restaurantId);
        return sendSuccess(res, 200, 'Categories retrieved', { categories });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/customer/categories',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const dto = CreateDynamicCategoryDtoSchema.parse(req.body);
        const category = await platform.createCategory(
          req.customer!.restaurantId,
          dto,
          req.customer!.email,
        );
        return sendSuccess(res, 201, 'Category created', { category });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.patch(
    '/customer/categories/:categoryId',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const categoryId = String(req.params.categoryId || '').trim();
        const dto = UpdateDynamicCategoryDtoSchema.parse(req.body);
        const category = await platform.updateCategory(
          req.customer!.restaurantId,
          categoryId,
          dto,
          req.customer!.email,
        );
        return sendSuccess(res, 200, 'Category updated', { category });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.delete(
    '/customer/categories/:categoryId',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const categoryId = String(req.params.categoryId || '').trim();
        const result = await platform.deleteCategory(
          req.customer!.restaurantId,
          categoryId,
          req.customer!.email,
        );
        return sendSuccess(res, 200, 'Category deleted', result);
      } catch (err) {
        next(err);
      }
    },
  );

  v1.get(
    '/customer/items',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const categoryId =
          typeof req.query.categoryId === 'string' && req.query.categoryId
            ? req.query.categoryId
            : undefined;
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const items = await platform.listItems(req.customer!.restaurantId, { categoryId, search });
        return sendSuccess(res, 200, 'Menu items retrieved', { items });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/customer/items',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const dto = CreateDynamicMenuItemDtoSchema.parse(req.body);
        const item = await platform.createItem(
          req.customer!.restaurantId,
          dto,
          req.customer!.email,
        );
        return sendSuccess(res, 201, 'Menu item created', { item });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.patch(
    '/customer/items/:itemId',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const itemId = String(req.params.itemId || '').trim();
        const dto = UpdateDynamicMenuItemDtoSchema.parse(req.body);
        const item = await platform.updateItem(
          req.customer!.restaurantId,
          itemId,
          dto,
          req.customer!.email,
        );
        return sendSuccess(res, 200, 'Menu item updated', { item });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.delete(
    '/customer/items/:itemId',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const itemId = String(req.params.itemId || '').trim();
        await platform.deleteItem(req.customer!.restaurantId, itemId, req.customer!.email);
        return sendSuccess(res, 200, 'Menu item deleted', { deleted: true });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/customer/items/:itemId/image',
    requireCustomer,
    upload.single('image'),
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = req.customer!.restaurantId;
        const itemId = String(req.params.itemId || '').trim();
        const stored = await handleImageUpload(req, storage, 'items', rid);
        const item = await platform.updateItem(
          rid,
          itemId,
          {
            imageUrl: stored.retrievalUrl,
            imageObjectKey: stored.objectKey,
            imageStorageProvider: stored.provider,
          },
          req.customer!.email,
        );
        return sendSuccess(res, 200, 'Menu item image uploaded', { item });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.get(
    '/customer/subscriptions',
    requireCustomer,
    async (req: CustomerAuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = req.customer!.restaurantId;
        const [summary, plans] = await Promise.all([
          platform.getEffectiveSubscriptionInfo(rid),
          platform.listSubscriptionPlans({ restaurantId: rid }),
        ]);
        return sendSuccess(res, 200, 'Customer subscription retrieved', { summary, plans });
      } catch (err) {
        next(err);
      }
    },
  );

  // ==========================================
  // ADMIN: CUSTOMER ACCOUNT MANAGEMENT
  // ==========================================
  v1.get(
    '/admin/customers',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const restaurantId =
          typeof req.query.restaurantId === 'string' && req.query.restaurantId !== 'ALL'
            ? req.query.restaurantId
            : undefined;
        const statusRaw = String(req.query.status || 'ALL').toUpperCase();
        const status = statusRaw === 'ACTIVE' || statusRaw === 'DISABLED' ? statusRaw : 'ALL';

        const [customers, allRest] = await Promise.all([
          platform.listCustomers({ search, restaurantId, status }),
          repo.listRestaurants({ page: 1, limit: 100 }),
        ]);
        const restNames = new Map(allRest.items.map((r) => [r.restaurantId, r.name]));

        return sendSuccess(res, 200, 'Customer accounts retrieved', {
          customers: customers.map((c) => ({
            ...sanitizeCustomer(c),
            restaurantName: restNames.get(c.restaurantId) || c.restaurantId,
          })),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/admin/customers',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const dto = CreateCustomerDtoSchema.parse(req.body);
        const created = await platform.createCustomer({
          ...dto,
          createdBy: req.admin!.email,
        });
        await repo.createActivityLog({
          actorEmail: req.admin!.email,
          action: 'CUSTOMER_CREATED',
          entityType: 'AUTH',
          entityId: created.restaurantId,
          description: `Created customer account ${created.email} for ${created.restaurantId}`,
        });
        return sendSuccess(res, 201, 'Customer account created', {
          customer: sanitizeCustomer(created),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.patch(
    '/admin/customers/:id',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = String(req.params.id || '').trim();
        const dto = UpdateCustomerDtoSchema.parse(req.body);
        const updated = await platform.updateCustomer(id, dto);
        return sendSuccess(res, 200, 'Customer account updated', {
          customer: sanitizeCustomer(updated),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.patch(
    '/admin/customers/:id/status',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = String(req.params.id || '').trim();
        const dto = UpdateCustomerStatusDtoSchema.parse(req.body);
        const updated = await platform.updateCustomer(id, { status: dto.status });
        await repo.createActivityLog({
          actorEmail: req.admin!.email,
          action: dto.status === 'ACTIVE' ? 'CUSTOMER_ENABLED' : 'CUSTOMER_DISABLED',
          entityType: 'AUTH',
          entityId: updated.restaurantId,
          description: `${dto.status === 'ACTIVE' ? 'Enabled' : 'Disabled'} customer account ${updated.email}`,
        });
        return sendSuccess(res, 200, 'Customer status updated', {
          customer: sanitizeCustomer(updated),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.delete(
    '/admin/customers/:id',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const id = String(req.params.id || '').trim();
        await platform.deleteCustomer(id);
        return sendSuccess(res, 200, 'Customer account deleted', { deleted: true });
      } catch (err) {
        next(err);
      }
    },
  );

  // ==========================================
  // ADMIN: DYNAMIC RESTAURANT MENU & BACKGROUND
  // ==========================================
  v1.get(
    '/restaurants/:id/profile',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = RestaurantIdParamSchema.parse(req.params.id);
        const restaurant = await repo.getRestaurantById(rid);
        if (!restaurant) {
          throw new NotFoundError(`Restaurant ${rid} not found`, 'RESTAURANT_NOT_FOUND');
        }
        const profile = await platform.getOrCreateProfile(rid);
        return sendSuccess(res, 200, 'Restaurant profile retrieved', { restaurant, profile });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.patch(
    '/restaurants/:id/profile',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = RestaurantIdParamSchema.parse(req.params.id);
        const existing = await repo.getRestaurantById(rid);
        if (!existing) {
          throw new NotFoundError(`Restaurant ${rid} not found`, 'RESTAURANT_NOT_FOUND');
        }
        const dto = UpdateRestaurantProfileDtoSchema.parse(req.body);
        const coreUpdates: Record<string, string> = {};
        if (dto.name !== undefined) coreUpdates.name = dto.name;
        if (dto.contactPerson !== undefined) coreUpdates.contactPerson = dto.contactPerson;
        if (dto.email !== undefined) coreUpdates.email = dto.email;
        if (dto.phone !== undefined) coreUpdates.phone = dto.phone;
        if (dto.address !== undefined) coreUpdates.address = dto.address;

        const restaurant =
          Object.keys(coreUpdates).length > 0
            ? await repo.updateRestaurant(rid, coreUpdates)
            : existing;

        const profile = await platform.updateProfile(rid, {
          tagline: dto.tagline,
          description: dto.description,
          displayTheme: dto.displayTheme,
          backgroundImageUrl: dto.backgroundImageUrl,
          updatedBy: req.admin!.email,
        });
        return sendSuccess(res, 200, 'Restaurant profile updated', { restaurant, profile });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/restaurants/:id/profile/background',
    requireAdmin,
    upload.single('image'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = RestaurantIdParamSchema.parse(req.params.id);
        const restaurant = await repo.getRestaurantById(rid);
        if (!restaurant) {
          throw new NotFoundError(`Restaurant ${rid} not found`, 'RESTAURANT_NOT_FOUND');
        }
        const stored = await handleImageUpload(req, storage, 'backgrounds', rid);
        const profile = await platform.updateProfile(rid, {
          backgroundImageUrl: stored.retrievalUrl,
          backgroundObjectKey: stored.objectKey,
          backgroundStorageProvider: stored.provider,
          updatedBy: req.admin!.email,
        });
        return sendSuccess(res, 200, 'Background image uploaded', { profile });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.get(
    '/restaurants/:id/categories',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = RestaurantIdParamSchema.parse(req.params.id);
        const restaurant = await repo.getRestaurantById(rid);
        if (!restaurant) {
          throw new NotFoundError(`Restaurant ${rid} not found`, 'RESTAURANT_NOT_FOUND');
        }
        const categories = await platform.listCategories(rid);
        return sendSuccess(res, 200, 'Menu categories retrieved', { categories });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/restaurants/:id/categories',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = RestaurantIdParamSchema.parse(req.params.id);
        const restaurant = await repo.getRestaurantById(rid);
        if (!restaurant) {
          throw new NotFoundError(`Restaurant ${rid} not found`, 'RESTAURANT_NOT_FOUND');
        }
        const dto = CreateDynamicCategoryDtoSchema.parse(req.body);
        const category = await platform.createCategory(rid, dto, req.admin!.email);
        return sendSuccess(res, 201, 'Category created', { category });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.patch(
    '/restaurants/:id/categories/:categoryId',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = RestaurantIdParamSchema.parse(req.params.id);
        const categoryId = String(req.params.categoryId || '').trim();
        const dto = UpdateDynamicCategoryDtoSchema.parse(req.body);
        const category = await platform.updateCategory(rid, categoryId, dto, req.admin!.email);
        return sendSuccess(res, 200, 'Category updated', { category });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.delete(
    '/restaurants/:id/categories/:categoryId',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = RestaurantIdParamSchema.parse(req.params.id);
        const categoryId = String(req.params.categoryId || '').trim();
        const result = await platform.deleteCategory(rid, categoryId, req.admin!.email);
        return sendSuccess(res, 200, 'Category deleted', result);
      } catch (err) {
        next(err);
      }
    },
  );

  v1.get(
    '/restaurants/:id/items',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = RestaurantIdParamSchema.parse(req.params.id);
        const restaurant = await repo.getRestaurantById(rid);
        if (!restaurant) {
          throw new NotFoundError(`Restaurant ${rid} not found`, 'RESTAURANT_NOT_FOUND');
        }
        const categoryId =
          typeof req.query.categoryId === 'string' && req.query.categoryId
            ? req.query.categoryId
            : undefined;
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const items = await platform.listItems(rid, { categoryId, search });
        return sendSuccess(res, 200, 'Menu items retrieved', { items });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/restaurants/:id/items',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = RestaurantIdParamSchema.parse(req.params.id);
        const restaurant = await repo.getRestaurantById(rid);
        if (!restaurant) {
          throw new NotFoundError(`Restaurant ${rid} not found`, 'RESTAURANT_NOT_FOUND');
        }
        const dto = CreateDynamicMenuItemDtoSchema.parse(req.body);
        const item = await platform.createItem(rid, dto, req.admin!.email);
        return sendSuccess(res, 201, 'Menu item created', { item });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.patch(
    '/restaurants/:id/items/:itemId',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = RestaurantIdParamSchema.parse(req.params.id);
        const itemId = String(req.params.itemId || '').trim();
        const dto = UpdateDynamicMenuItemDtoSchema.parse(req.body);
        const item = await platform.updateItem(rid, itemId, dto, req.admin!.email);
        return sendSuccess(res, 200, 'Menu item updated', { item });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.delete(
    '/restaurants/:id/items/:itemId',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = RestaurantIdParamSchema.parse(req.params.id);
        const itemId = String(req.params.itemId || '').trim();
        await platform.deleteItem(rid, itemId, req.admin!.email);
        return sendSuccess(res, 200, 'Menu item deleted', { deleted: true });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/restaurants/:id/items/:itemId/image',
    requireAdmin,
    upload.single('image'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = RestaurantIdParamSchema.parse(req.params.id);
        const itemId = String(req.params.itemId || '').trim();
        const stored = await handleImageUpload(req, storage, 'items', rid);
        const item = await platform.updateItem(
          rid,
          itemId,
          {
            imageUrl: stored.retrievalUrl,
            imageObjectKey: stored.objectKey,
            imageStorageProvider: stored.provider,
          },
          req.admin!.email,
        );
        return sendSuccess(res, 200, 'Menu item image uploaded', { item });
      } catch (err) {
        next(err);
      }
    },
  );

  // ==========================================
  // ADMIN: SUBSCRIPTION PLANS, PAYMENTS & EXPIRY
  // ==========================================
  v1.get(
    '/subscription-plans/summary',
    requireAdmin,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const summary = await platform.getSubscriptionSummary();
        return sendSuccess(res, 200, 'Subscription summary retrieved', summary);
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/subscription-plans/run-expiry',
    requireAdmin,
    async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const result = await platform.runSubscriptionExpirySweep(true);
        return sendSuccess(res, 200, 'Subscription expiry check completed', result);
      } catch (err) {
        next(err);
      }
    },
  );

  v1.get(
    '/subscription-plans',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        await platform.runSubscriptionExpirySweep();
        const statusRaw = String(req.query.status || 'ALL').toUpperCase();
        const status =
          statusRaw === 'ACTIVE' ||
          statusRaw === 'EXPIRED' ||
          statusRaw === 'PENDING' ||
          statusRaw === 'CANCELLED'
            ? statusRaw
            : 'ALL';
        const payRaw = String(req.query.paymentStatus || 'ALL').toUpperCase();
        const paymentStatus =
          payRaw === 'PAID' || payRaw === 'PENDING' || payRaw === 'OVERDUE' ? payRaw : 'ALL';
        const restaurantId =
          typeof req.query.restaurantId === 'string' && req.query.restaurantId !== 'ALL'
            ? req.query.restaurantId
            : undefined;
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;

        const [plans, summary] = await Promise.all([
          platform.listSubscriptionPlans({ restaurantId, status, paymentStatus, search }),
          platform.getSubscriptionSummary(),
        ]);

        return sendSuccess(res, 200, 'Subscription plans retrieved', { plans, summary });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/subscription-plans',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const dto = CreateSubscriptionPlanDtoSchema.parse(req.body);
        const plan = await platform.createSubscriptionPlan({
          ...dto,
          createdBy: req.admin!.email,
        });
        return sendSuccess(res, 201, 'Subscription plan created', { plan });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.get(
    '/restaurants/:id/subscription-plans',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const rid = RestaurantIdParamSchema.parse(req.params.id);
        const [plans, current] = await Promise.all([
          platform.listSubscriptionPlans({ restaurantId: rid }),
          platform.getEffectiveSubscriptionInfo(rid),
        ]);
        return sendSuccess(res, 200, 'Restaurant subscription history retrieved', {
          plans,
          current,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.post(
    '/subscription-plans/:planId/renew',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const planId = String(req.params.planId || '').trim();
        const dto = RenewSubscriptionPlanDtoSchema.parse(req.body);
        const plan = await platform.renewSubscriptionPlan(planId, {
          ...dto,
          createdBy: req.admin!.email,
        });
        return sendSuccess(res, 201, 'Subscription renewed', { plan });
      } catch (err) {
        next(err);
      }
    },
  );

  v1.patch(
    '/subscription-plans/:planId/payment',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const planId = String(req.params.planId || '').trim();
        const dto = UpdatePlanPaymentDtoSchema.parse(req.body);
        const plan = await platform.updatePlanPaymentStatus(planId, {
          ...dto,
          updatedBy: req.admin!.email,
        });
        return sendSuccess(res, 200, 'Payment status updated', { plan });
      } catch (err) {
        next(err);
      }
    },
  );
}
