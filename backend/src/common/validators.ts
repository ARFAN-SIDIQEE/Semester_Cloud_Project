import { z } from 'zod';

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Valid email address is required')
  .max(160, 'Email must be under 160 characters');

export const PasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must be under 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export const LoginDtoSchema = z
  .object({
    email: EmailSchema,
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();

export const InitialAdminSetupDtoSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    email: EmailSchema,
    password: PasswordSchema,
  })
  .strict();

export const ChangePasswordDtoSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: PasswordSchema,
  })
  .strict()
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password must be different from your current password',
    path: ['newPassword'],
  });

export const PhoneRegex = /^\+?[0-9\s\-().]{7,20}$/;

export const CreateRestaurantDtoSchema = z
  .object({
    name: z.string().trim().min(2, 'Restaurant name must be at least 2 characters').max(120),
    contactPerson: z.string().trim().min(2, 'Contact person is required').max(100),
    email: EmailSchema,
    phone: z.string().trim().regex(PhoneRegex, 'Valid phone number is required (7-20 digits)'),
    address: z.string().trim().min(5, 'Address is required').max(240),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional().default('ACTIVE'),
    subscriptionStatus: z.enum(['ACTIVE', 'INACTIVE']).optional().default('ACTIVE'),
  })
  .strict();

export const UpdateRestaurantDtoSchema = z
  .object({
    name: z.string().trim().min(2, 'Restaurant name must be at least 2 characters').max(120).optional(),
    contactPerson: z.string().trim().min(2, 'Contact person must be at least 2 characters').max(100).optional(),
    email: EmailSchema.optional(),
    phone: z.string().trim().regex(PhoneRegex, 'Valid phone number is required').optional(),
    address: z.string().trim().min(5, 'Address must be at least 5 characters').max(240).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update',
  });

export const UpdateRestaurantStatusDtoSchema = z
  .object({
    status: z.enum(['ACTIVE', 'INACTIVE']),
  })
  .strict();

export const RestaurantIdParamSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^REST\d{3,}$/, 'Restaurant ID must follow REST001 format');

export const RestaurantQuerySchema = z
  .object({
    search: z.string().trim().max(100).optional(),
    status: z.enum(['ALL', 'ACTIVE', 'INACTIVE']).optional().default('ALL'),
    subscriptionStatus: z.enum(['ALL', 'ACTIVE', 'INACTIVE']).optional().default('ALL'),
    page: z.coerce.number().int().min(1).max(1000).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  })
  .strict();

export const ReplaceMenuBodySchema = z
  .object({
    confirmReplace: z.union([z.literal('true'), z.literal(true)]),
  })
  .strict();

export const SubscriptionActionDtoSchema = z
  .object({
    notes: z.string().trim().max(240).optional(),
  })
  .strict();

export const UpdateSettingsDtoSchema = z
  .object({
    pollingIntervalMs: z.coerce
      .number()
      .int('Polling interval must be an integer')
      .min(3000, 'Polling interval cannot be less than 3000 ms')
      .max(60000, 'Polling interval cannot exceed 60000 ms'),
  })
  .strict();
