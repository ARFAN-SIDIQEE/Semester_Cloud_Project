import type { NextFunction, Request, Response } from 'express';
import path from 'path';

export function stripMongoOperators(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripMongoOperators);
  }
  if (value !== null && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key.startsWith('$') || key.includes('.')) {
        continue;
      }
      clean[key] = stripMongoOperators(val);
    }
    return clean;
  }
  return value;
}

export function hasMongoInjectionKeys(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some(hasMongoInjectionKeys);
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key.startsWith('$') || key.includes('.')) {
        return true;
      }
      if (hasMongoInjectionKeys(val)) {
        return true;
      }
    }
  }
  return false;
}

export function sanitizeMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (hasMongoInjectionKeys(req.body) || hasMongoInjectionKeys(req.query) || hasMongoInjectionKeys(req.params)) {
    res.status(400).json({
      success: false,
      message: 'Request contains disallowed query operators',
      errorCode: 'INVALID_INPUT_OPERATORS',
      timestamp: new Date().toISOString(),
    });
    return;
  }
  if (req.body && typeof req.body === 'object') {
    req.body = stripMongoOperators(req.body);
  }
  next();
}

export function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName || 'menu-image');
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^\.+/, '');
  return cleaned.slice(0, 120) || 'menu-image.png';
}

export function resolveSafeSubpath(baseDir: string, unsafeRelative: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, unsafeRelative);
  if (resolvedTarget === resolvedBase) {
    return null;
  }
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}
