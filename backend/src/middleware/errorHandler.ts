import { Request, Response, NextFunction } from 'express';
import { config } from '../config';

/**
 * Global error handler middleware.
 * Catches unhandled errors and returns consistent JSON responses.
 * Never leaks stack traces to watchman role.
 */
export function errorHandler(
  err: Error & { statusCode?: number; isOperational?: boolean; code?: number; name?: string },
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
): void {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'An error occurred';

  // Normalize Mongoose / MongoDB / Multer errors into clean 4xx or 503 responses
  if (err.code === 11000) {
    statusCode = 409;
    message = 'Duplicate record already exists for this entry.';
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = 'Invalid ID format.';
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    message = err.message || 'Validation failed.';
  } else if (err.name === 'MulterError') {
    statusCode = 400;
    message = err.message || 'Invalid file upload.';
  } else if (
    err.name === 'MongoNetworkError' ||
    err.name === 'MongoNetworkTimeoutError' ||
    err.name === 'MongoServerSelectionError' ||
    err.name === 'MongoWaitQueueTimeoutError'
  ) {
    statusCode = 503;
    message = 'Service temporarily busy. Please try again in a moment.';
  }

  const isWatchman = req.user?.role === 'watchman';

  if (statusCode >= 500) {
    console.error('❌ Error:', err);
  }

  if (isWatchman && statusCode >= 500) {
    res.status(statusCode).json({
      success: false,
      message: 'Something went wrong. Please try again.',
    });
    return;
  }

  if (statusCode >= 500) {
    res.status(statusCode).json({
      success: false,
      message:
        statusCode === 503
          ? message
          : config.isDev
            ? `Server Error: ${message}`
            : 'Internal server error. Please try again.',
    });
    return;
  }

  res.status(statusCode).json({
    success: false,
    message,
  });
}

/**
 * Helper to create operational errors with HTTP status codes
 */
export class AppError extends Error {
  statusCode: number;
  isOperational: boolean;

  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Async route handler wrapper — catches async errors and passes to next()
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

import { AuditLog } from '../models/AuditLog';

/**
 * Audit log helper — records important actions
 */
export async function logAudit(
  _pool: any, // kept for backward compatibility if needed, though we passed null as any
  {
    agencyId,
    userId,
    action,
    entityType,
    entityId,
    oldValues,
    newValues,
    req,
  }: {
    agencyId: string | null;
    userId: string;
    action: string;
    entityType: string;
    entityId?: string;
    oldValues?: any;
    newValues?: any;
    req?: Request;
  }
) {
  try {
    await AuditLog.create({
      agency_id: agencyId || undefined,
      user_id: userId,
      action,
      entity_type: entityType,
      entity_id: entityId,
      old_values: oldValues,
      new_values: newValues,
      ip_address: req?.ip,
      user_agent: req?.headers['user-agent'],
    });
  } catch (err) {
    // Never let audit log failure break the main flow
    console.error('Audit log failed:', err);
  }
}
