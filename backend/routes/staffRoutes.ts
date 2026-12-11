import { Router } from 'express';
import { z } from 'zod';
import { UpdateStaffMemberSchema } from '../../shared/authSchema';
import { UpdateStaffReportSchema } from '../../shared/schema';
import {
  createRequireStaff,
  requireStaffAdmin,
  requireVerifiedFirebaseUser,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { handleApiError } from '../middleware/errorHandler';
import type { MongoAppStore } from '../services/mongoStore';

const AddStaffEmailBodySchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Enter officer full name (at least 2 characters).')
    .max(80),
  identifier: z
    .string()
    .trim()
    .min(4, 'Enter the authorized department email address.')
    .max(120),
  departmentUnit: z
    .string()
    .trim()
    .min(2, 'Select a department division.')
    .max(120),
  isAdmin: z.boolean().optional().default(false),
});

export function createStaffRouter(
  store: MongoAppStore,
  requireStaff: ReturnType<typeof createRequireStaff>
): Router {
  const router = Router();

  router.get(
    '/reports',
    requireVerifiedFirebaseUser,
    requireStaff,
    async (_req, res) => {
      try {
        const reports = await store.listAllStaffReports();
        res.json({ reports });
      } catch (err) {
        handleApiError(res, err, 'Unable to load department report queue.');
      }
    }
  );

  router.get(
    '/reports/:id',
    requireVerifiedFirebaseUser,
    requireStaff,
    async (req, res) => {
      try {
        const details = await store.getStaffReportDetails(req.params.id);
        res.json(details);
      } catch (err) {
        handleApiError(res, err, 'Unable to load report inspection details.');
      }
    }
  );

  router.patch(
    '/reports/:id',
    requireVerifiedFirebaseUser,
    requireStaff,
    async (req: AuthenticatedRequest, res) => {
      try {
        const staffUser = req.staffUser!;
        const parsed = UpdateStaffReportSchema.safeParse({
          ...req.body,
          staffName: req.body?.staffName?.trim() || staffUser.displayName,
        });
        if (!parsed.success) {
          res.status(400).json({
            error:
              parsed.error.issues[0]?.message || 'Invalid staff update payload.',
          });
          return;
        }

        const updated = await store.updateReportAsStaff(
          req.params.id,
          staffUser,
          parsed.data
        );
        res.json({ report: updated });
      } catch (err) {
        handleApiError(res, err, 'Unable to save staff update.');
      }
    }
  );

  router.delete(
    '/reports/:id',
    requireVerifiedFirebaseUser,
    requireStaff,
    async (req: AuthenticatedRequest, res) => {
      try {
        const staffUser = req.staffUser!;
        const result = await store.deleteReportAsStaff(req.params.id, staffUser);
        res.json(result);
      } catch (err) {
        handleApiError(res, err, 'Unable to delete report.');
      }
    }
  );

  router.get(
    '/members',
    requireVerifiedFirebaseUser,
    requireStaff,
    requireStaffAdmin,
    async (_req, res) => {
      try {
        const members = await store.listAuthorizedStaff();
        res.json({ members });
      } catch (err) {
        handleApiError(res, err, 'Unable to load authorized staff members.');
      }
    }
  );

  router.post(
    '/members',
    requireVerifiedFirebaseUser,
    requireStaff,
    requireStaffAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const parsed = AddStaffEmailBodySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error:
              parsed.error.issues[0]?.message || 'Please check member details.',
          });
          return;
        }
        const member = await store.addAuthorizedStaffEmail(
          req.staffUser!,
          parsed.data
        );
        res.status(201).json({ member });
      } catch (err) {
        handleApiError(res, err, 'Unable to authorize department email.');
      }
    }
  );

  router.patch(
    '/members/:email',
    requireVerifiedFirebaseUser,
    requireStaff,
    requireStaffAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const parsed = UpdateStaffMemberSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid member update request.' });
          return;
        }
        const member = await store.updateAuthorizedStaffStatus(
          req.staffUser!,
          decodeURIComponent(req.params.email),
          parsed.data
        );
        res.json({ member });
      } catch (err) {
        handleApiError(res, err, 'Unable to update staff member access.');
      }
    }
  );

  router.delete(
    '/members/:email',
    requireVerifiedFirebaseUser,
    requireStaff,
    requireStaffAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        await store.removeAuthorizedStaffMember(
          req.staffUser!,
          decodeURIComponent(req.params.email)
        );
        res.json({ ok: true });
      } catch (err) {
        handleApiError(res, err, 'Unable to remove staff member.');
      }
    }
  );

  return router;
}
