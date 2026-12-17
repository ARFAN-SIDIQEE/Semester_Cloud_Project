import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

export const SuccessEnvelopeSchema = z.object({
  success: z.literal(true),
  message: z.string().min(1),
  data: z.unknown(),
  timestamp: z.string().datetime(),
});

export const ErrorEnvelopeSchema = z.object({
  success: z.literal(false),
  message: z.string().min(1),
  errorCode: z.string().min(1),
  timestamp: z.string().datetime(),
});

export type ApiSuccessResponse<T> = {
  success: true;
  message: string;
  data: T;
  timestamp: string;
};

export type ApiErrorResponse = {
  success: false;
  message: string;
  errorCode: string;
  timestamp: string;
};

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly errorCode: string;

  constructor(statusCode: number, errorCode: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, errorCode = 'BAD_REQUEST') {
    super(400, errorCode, message);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', errorCode = 'UNAUTHORIZED') {
    super(401, errorCode, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Access denied', errorCode = 'FORBIDDEN') {
    super(403, errorCode, message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', errorCode = 'NOT_FOUND') {
    super(404, errorCode, message);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict', errorCode = 'CONFLICT') {
    super(409, errorCode, message);
  }
}

export function sendSuccess<T>(res: Response, statusCode: number, message: string, data: T): Response {
  const payload: ApiSuccessResponse<T> = {
    success: true,
    message,
    data,
    timestamp: new Date().toISOString(),
  };
  SuccessEnvelopeSchema.parse(payload);
  return res.status(statusCode).json(payload);
}

export function sendError(res: Response, statusCode: number, errorCode: string, message: string): Response {
  const payload: ApiErrorResponse = {
    success: false,
    message,
    errorCode,
    timestamp: new Date().toISOString(),
  };
  ErrorEnvelopeSchema.parse(payload);
  return res.status(statusCode).json(payload);
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): Response {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.errorCode, err.message);
  }

  if (err instanceof z.ZodError) {
    const firstIssue = err.issues[0];
    const fieldPath = firstIssue?.path?.join('.') || 'input';
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      firstIssue ? `${fieldPath}: ${firstIssue.message}` : 'Validation failed',
    );
  }

  const maybeErr = err as { code?: string | number; message?: string; name?: string; status?: number };
  if (maybeErr?.code === 'LIMIT_FILE_SIZE') {
    return sendError(res, 413, 'FILE_TOO_LARGE', 'Uploaded menu image exceeds maximum allowed size');
  }
  if (maybeErr?.code === 11000) {
    return sendError(res, 409, 'DUPLICATE_KEY', 'A record with this unique identifier already exists');
  }
  if (maybeErr?.name === 'SyntaxError' && maybeErr?.status === 400) {
    return sendError(res, 400, 'INVALID_JSON', 'Malformed JSON request body');
  }
  if (
    maybeErr?.name === 'MongooseServerSelectionError' ||
    maybeErr?.name === 'MongoServerSelectionError' ||
    maybeErr?.name === 'MongoNotConnectedError' ||
    (maybeErr?.name === 'MongooseError' &&
      maybeErr?.message &&
      (maybeErr.message.includes('before initial connection is complete') ||
        maybeErr.message.includes('buffering timed out') ||
        maybeErr.message.includes('Client must be connected'))) ||
    (maybeErr?.message && maybeErr.message.includes('Client must be connected'))
  ) {
    return sendError(
      res,
      503,
      'DATABASE_UNAVAILABLE',
      'MongoDB Atlas is currently unreachable (TLS/Network Access). Allow 0.0.0.0/0 in Atlas Network Access and verify MONGODB_URI.',
    );
  }

  return sendError(res, 500, 'INTERNAL_SERVER_ERROR', 'An unexpected server error occurred');
}
