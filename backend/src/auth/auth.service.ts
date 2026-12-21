import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { appConfig } from '../config/env.ts';
import type { IDataRepository } from '../database/repository.ts';
import type { AdminRecord, CustomerRecord } from '../database/types.ts';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../common/response.ts';

export interface JwtClaims {
  sub: string;
  email: string;
  name: string;
  role: 'ADMIN';
  jti: string;
  iat?: number;
  exp?: number;
}

export interface CustomerJwtClaims {
  sub: string;
  email: string;
  name: string;
  role: 'CUSTOMER';
  restaurantId: string;
  jti: string;
  iat?: number;
  exp?: number;
}

export interface SanitizedCustomer {
  id: string;
  email: string;
  name: string;
  role: 'CUSTOMER';
  restaurantId: string;
  status: 'ACTIVE' | 'DISABLED';
  lastLoginAt?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export function sanitizeCustomer(customer: CustomerRecord): SanitizedCustomer {
  return {
    id: customer.id,
    email: customer.email,
    name: customer.name,
    role: 'CUSTOMER',
    restaurantId: customer.restaurantId,
    status: customer.status,
    lastLoginAt: customer.lastLoginAt ?? null,
    createdBy: customer.createdBy,
    createdAt: customer.createdAt,
    updatedAt: customer.updatedAt,
  };
}

export interface SanitizedAdmin {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN';
  lastLoginAt?: string | null;
  createdAt: string;
}

export function sanitizeAdmin(admin: AdminRecord): SanitizedAdmin {
  return {
    id: admin.id,
    email: admin.email,
    name: admin.name,
    role: admin.role,
    lastLoginAt: admin.lastLoginAt ?? null,
    createdAt: admin.createdAt,
  };
}

export class AuthService {
  private readonly revokedJtis = new Map<string, number>();

  constructor(private readonly repo: IDataRepository) {}

  async syncEnvAdminIfConfigured(): Promise<void> {
    if (appConfig.adminEmail && appConfig.adminPassword) {
      const passwordHash = await bcrypt.hash(appConfig.adminPassword, 10);
      await this.repo.upsertEnvAdmin({
        email: appConfig.adminEmail,
        name: appConfig.adminName,
        passwordHash,
      });
    }
  }

  async getBootstrapStatus(): Promise<{ needsSetup: boolean; envConfigured: boolean }> {
    const envConfigured = Boolean(appConfig.adminEmail && appConfig.adminPassword);
    if (envConfigured) {
      return { needsSetup: false, envConfigured: true };
    }
    const adminCount = await this.repo.countAdmins();
    return { needsSetup: adminCount === 0, envConfigured: false };
  }

  async setupInitialAdmin(input: {
    name: string;
    email: string;
    password: string;
  }): Promise<{ admin: SanitizedAdmin; token: string; expiresIn: string }> {
    const status = await this.getBootstrapStatus();
    if (!status.needsSetup) {
      throw new ForbiddenError(
        'Initial administrator setup is locked because an administrator already exists',
        'SETUP_LOCKED',
      );
    }

    const existing = await this.repo.findAdminByEmail(input.email);
    if (existing) {
      throw new ConflictError('Administrator account already exists', 'ADMIN_EXISTS');
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const admin = await this.repo.createAdmin({
      email: input.email,
      name: input.name,
      passwordHash,
    });

    await this.repo.createActivityLog({
      actorEmail: admin.email,
      action: 'ADMIN_INITIALIZED',
      entityType: 'AUTH',
      entityId: admin.id,
      description: `Initial administrator account provisioned (${admin.email})`,
    });

    const token = this.signToken(admin);
    return {
      admin: sanitizeAdmin(admin),
      token,
      expiresIn: appConfig.jwtExpiresIn,
    };
  }

  async login(input: {
    email: string;
    password: string;
  }): Promise<{ admin: SanitizedAdmin; token: string; expiresIn: string }> {
    const email = input.email.toLowerCase().trim();
    const admin = await this.repo.findAdminByEmail(email);

    if (!admin) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const passwordMatches = await bcrypt.compare(input.password, admin.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    await Promise.all([
      this.repo.updateAdminLastLogin(admin.id),
      this.repo.createActivityLog({
        actorEmail: admin.email,
        action: 'ADMIN_LOGIN',
        entityType: 'AUTH',
        entityId: admin.id,
        description: `Administrator signed in (${admin.email})`,
      }),
    ]);

    const token = this.signToken(admin);
    return {
      admin: sanitizeAdmin(admin),
      token,
      expiresIn: appConfig.jwtExpiresIn,
    };
  }

  async changePassword(
    adminId: string,
    input: { currentPassword: string; newPassword: string },
  ): Promise<void> {
    const admin = await this.repo.findAdminById(adminId);
    if (!admin) {
      throw new UnauthorizedError('Administrator account not found', 'ACCOUNT_NOT_FOUND');
    }

    const matches = await bcrypt.compare(input.currentPassword, admin.passwordHash);
    if (!matches) {
      throw new UnauthorizedError('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
    }

    const passwordHash = await bcrypt.hash(input.newPassword, 12);
    await this.repo.updateAdminPassword(admin.id, passwordHash);

    await this.repo.createActivityLog({
      actorEmail: admin.email,
      action: 'ADMIN_PASSWORD_CHANGED',
      entityType: 'AUTH',
      entityId: admin.id,
      description: `Administrator password updated (${admin.email})`,
    });
  }

  signToken(admin: AdminRecord): string {
    const payload: JwtClaims = {
      sub: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      jti: crypto.randomUUID(),
    };
    try {
      return jwt.sign(payload, appConfig.jwtSecret, {
        expiresIn: appConfig.jwtExpiresIn as jwt.SignOptions['expiresIn'],
        algorithm: 'HS256',
      });
    } catch {
      return jwt.sign(payload, appConfig.jwtSecret, {
        expiresIn: '8h',
        algorithm: 'HS256',
      });
    }
  }

  verifyToken(token: string): JwtClaims {
    if (!token || token.split('.').length !== 3) {
      throw new UnauthorizedError('Malformed authentication token', 'MALFORMED_TOKEN');
    }
    try {
      const decoded = jwt.verify(token, appConfig.jwtSecret, { algorithms: ['HS256'] }) as JwtClaims;
      if (!decoded || !decoded.sub || !decoded.email || decoded.role !== 'ADMIN') {
        throw new UnauthorizedError('Invalid authentication token claims', 'INVALID_TOKEN');
      }
      this.pruneRevokedTokens();
      if (decoded.jti && this.revokedJtis.has(decoded.jti)) {
        throw new UnauthorizedError('Session token has been revoked', 'TOKEN_REVOKED');
      }
      return decoded;
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
      const jwtErr = err as { name?: string };
      if (jwtErr?.name === 'TokenExpiredError') {
        throw new UnauthorizedError('Authentication token has expired', 'TOKEN_EXPIRED');
      }
      throw new UnauthorizedError('Invalid authentication token', 'INVALID_TOKEN');
    }
  }

  signCustomerToken(customer: CustomerRecord): string {
    const payload: CustomerJwtClaims = {
      sub: customer.id,
      email: customer.email,
      name: customer.name,
      role: 'CUSTOMER',
      restaurantId: customer.restaurantId,
      jti: crypto.randomUUID(),
    };
    try {
      return jwt.sign(payload, appConfig.jwtSecret, {
        expiresIn: appConfig.jwtExpiresIn as jwt.SignOptions['expiresIn'],
        algorithm: 'HS256',
      });
    } catch {
      return jwt.sign(payload, appConfig.jwtSecret, {
        expiresIn: '8h',
        algorithm: 'HS256',
      });
    }
  }

  verifyCustomerToken(token: string): CustomerJwtClaims {
    if (!token || token.split('.').length !== 3) {
      throw new UnauthorizedError('Malformed authentication token', 'MALFORMED_TOKEN');
    }
    try {
      const decoded = jwt.verify(token, appConfig.jwtSecret, {
        algorithms: ['HS256'],
      }) as CustomerJwtClaims;
      if (
        !decoded ||
        !decoded.sub ||
        !decoded.email ||
        decoded.role !== 'CUSTOMER' ||
        !decoded.restaurantId
      ) {
        throw new UnauthorizedError('Invalid customer authentication token', 'INVALID_TOKEN');
      }
      this.pruneRevokedTokens();
      if (decoded.jti && this.revokedJtis.has(decoded.jti)) {
        throw new UnauthorizedError('Session token has been revoked', 'TOKEN_REVOKED');
      }
      return decoded;
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
      const jwtErr = err as { name?: string };
      if (jwtErr?.name === 'TokenExpiredError') {
        throw new UnauthorizedError('Authentication token has expired', 'TOKEN_EXPIRED');
      }
      throw new UnauthorizedError('Invalid authentication token', 'INVALID_TOKEN');
    }
  }

  revokeToken(claims: { jti?: string; exp?: number }): void {
    if (claims.jti) {
      const expMs = claims.exp ? claims.exp * 1000 : Date.now() + 8 * 60 * 60 * 1000;
      this.revokedJtis.set(claims.jti, expMs);
    }
  }

  private pruneRevokedTokens(): void {
    const now = Date.now();
    for (const [jti, expMs] of this.revokedJtis.entries()) {
      if (expMs < now) {
        this.revokedJtis.delete(jti);
      }
    }
  }
}
