import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedUser } from '../../shared/authSchema';
import {
  extractBearerTokenFromHeader,
  verifyFirebaseIdTokenAdmin,
  type VerifiedFirebaseCaller,
} from '../services/firebaseAdmin';
import type { MongoAppStore } from '../services/mongoStore';
import { handleApiError } from './errorHandler';

export interface AuthenticatedRequest extends Request {
  firebaseCaller?: VerifiedFirebaseCaller;
  staffUser?: AuthenticatedUser;
}

export async function requireVerifiedFirebaseUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerTokenFromHeader(req.header('Authorization'));
  if (!token) {
    res.status(401).json({ error: 'Firebase Authentication required.' });
    return;
  }

  const caller = await verifyFirebaseIdTokenAdmin(token);
  if (!caller) {
    res.status(401).json({
      error: 'Your Firebase session is invalid or expired. Please sign in again.',
    });
    return;
  }

  if (!caller.emailVerified) {
    res.status(403).json({
      error:
        'Please verify your email address before accessing reports or uploading photos.',
    });
    return;
  }

  req.firebaseCaller = caller;
  next();
}

export function createRequireStaff(store: MongoAppStore) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const caller = req.firebaseCaller;
      if (!caller) {
        res.status(401).json({ error: 'Firebase Authentication required.' });
        return;
      }

      const staffUser = await store.authorizeStaffCaller(caller);
      if (!staffUser) {
        res.status(403).json({
          error:
            'This account is not authorized for Road Safety Department dashboard access.',
        });
        return;
      }

      req.staffUser = staffUser;
      next();
    } catch (err) {
      handleApiError(res, err, 'Unable to verify staff authorization.');
    }
  };
}

export function requireStaffAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.staffUser || !req.staffUser.isAdmin) {
    res.status(403).json({
      error: 'Department administrator privileges are required to manage staff access.',
    });
    return;
  }
  next();
}
