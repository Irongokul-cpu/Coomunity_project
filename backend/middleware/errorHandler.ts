import type { Response } from 'express';
import multer from 'multer';
import { isMongoConfigured, sanitizeMongoErrorMessage } from '../services/mongoDb';
import { HttpStatusError } from '../services/mongoStore';

export interface ClassifiedApiError {
  status: number;
  message: string;
  isDatabaseError: boolean;
  logSummary: string;
}

export function classifyApiError(
  err: unknown,
  fallbackMessage: string,
  mongoConfigured: boolean = isMongoConfigured()
): ClassifiedApiError {
  if (err instanceof HttpStatusError) {
    return {
      status: err.status,
      message: err.message,
      isDatabaseError: false,
      logSummary: `HTTP ${err.status}: ${err.message}`,
    };
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Photo must be 5 MB or smaller.'
        : 'Invalid photo upload request.';
    return {
      status: 400,
      message,
      isDatabaseError: false,
      logSummary: `MulterError (${err.code}): ${message}`,
    };
  }

  const errName = err instanceof Error ? err.name : '';
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = `${errName} ${rawMessage}`.toLowerCase();

  const isMongoFailure =
    /^mongo/i.test(errName) ||
    lower.includes('mongodb is not configured') ||
    lower.includes('mongoserverselectionerror') ||
    lower.includes('mongonetworkerror') ||
    lower.includes('mongoparseerror') ||
    lower.includes('tlsv1 alert internal error') ||
    lower.includes('ssl alert number 80') ||
    lower.includes('server selection timed out') ||
    lower.includes('querysrv') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('etimedout') ||
    lower.includes('bad auth') ||
    lower.includes('authentication failed');

  if (isMongoFailure) {
    const sanitized = sanitizeMongoErrorMessage(err);
    const logSummary = `${sanitized.name}${
      sanitized.code !== undefined ? ` (${sanitized.code})` : ''
    }: ${sanitized.message}`;

    if (!mongoConfigured || lower.includes('mongodb is not configured')) {
      return {
        status: 503,
        message:
          'MongoDB is not configured on the server. Set MONGODB_URI and DB_NAME in server environment variables.',
        isDatabaseError: true,
        logSummary,
      };
    }

    if (
      lower.includes('tlsv1 alert internal error') ||
      lower.includes('ssl alert number 80')
    ) {
      return {
        status: 503,
        message:
          'Database TLS handshake was rejected by MongoDB (SSL alert 80). In MongoDB Atlas -> Network Access, add your server outbound IP (or 0.0.0.0/0) to the IP Access List and confirm the cluster is active.',
        isDatabaseError: true,
        logSummary,
      };
    }

    if (lower.includes('bad auth') || lower.includes('authentication failed')) {
      return {
        status: 503,
        message:
          'MongoDB authentication failed. Verify the database username and password in MONGODB_URI.',
        isDatabaseError: true,
        logSummary,
      };
    }

    return {
      status: 503,
      message:
        'Database service is temporarily unreachable. Check MONGODB_URI, Atlas Network Access allowlist, and cluster status.',
      isDatabaseError: true,
      logSummary,
    };
  }

  return {
    status: 500,
    message: fallbackMessage,
    isDatabaseError: false,
    logSummary: `${errName || 'Error'}: ${rawMessage}`,
  };
}

export function handleApiError(
  res: Response,
  err: unknown,
  fallbackMessage: string
): void {
  const classified = classifyApiError(err, fallbackMessage);
  if (classified.isDatabaseError) {
    console.error('MongoDB error:', classified.logSummary);
  } else if (classified.status >= 500) {
    console.error('API error:', classified.logSummary);
  }
  res.status(classified.status).json({ error: classified.message });
}
