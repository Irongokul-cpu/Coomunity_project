import { Router } from 'express';
import { z } from 'zod';
import {
  requireVerifiedFirebaseUser,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { handleApiError } from '../middleware/errorHandler';
import type { MongoAppStore } from '../services/mongoStore';

const CitizenSessionBodySchema = z
  .object({
    displayName: z.string().trim().max(80).optional(),
    city: z.string().trim().max(80).optional(),
  })
  .optional();

export function createAuthRouter(
  store: MongoAppStore,
  requireStaff: ReturnType<typeof import('../middleware/auth').createRequireStaff>
): Router {
  const router = Router();

  // Sync verified Firebase citizen profile into MongoDB
  router.post(
    '/citizen/session',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res) => {
      try {
        const parsed = CitizenSessionBodySchema.safeParse(req.body);
        const user = await store.upsertCitizenProfile(
          req.firebaseCaller!,
          parsed.success ? parsed.data : undefined
        );
        res.json({ user });
      } catch (err) {
        handleApiError(res, err, 'Unable to initialize resident profile.');
      }
    }
  );

  // Verify invite-only staff/admin authorization in MongoDB
  router.post(
    '/staff/session',
    requireVerifiedFirebaseUser,
    requireStaff,
    (req: AuthenticatedRequest, res) => {
      res.json({ user: req.staffUser! });
    }
  );

  return router;
}
