import { Router } from 'express';
import { validateNewReportInput } from '../../shared/reportLogic';
import {
  requireVerifiedFirebaseUser,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { handleApiError } from '../middleware/errorHandler';
import type { MongoAppStore } from '../services/mongoStore';

export function normalizeReportRequestBody(
  rawBody: unknown
): Record<string, unknown> {
  const body =
    rawBody && typeof rawBody === 'object'
      ? (rawBody as Record<string, unknown>)
      : {};

  // If rawBody.location is already an object, return rawBody unchanged.
  if (body.location && typeof body.location === 'object') {
    return rawBody as Record<string, unknown>;
  }

  const lat =
    typeof body.latitude === 'number' && Number.isFinite(body.latitude)
      ? body.latitude
      : null;
  const lng =
    typeof body.longitude === 'number' && Number.isFinite(body.longitude)
      ? body.longitude
      : null;

  const address = typeof body.address === 'string' ? body.address : '';
  const landmark = typeof body.landmark === 'string' ? body.landmark : '';
  const city = typeof body.city === 'string' ? body.city : '';
  const district = typeof body.district === 'string' ? body.district : '';
  const state = typeof body.state === 'string' ? body.state : '';

  let source: 'device_gps' | 'manually_selected' | 'address_only' | 'missing';
  if (body.location_source === 'gps' && lat !== null && lng !== null) {
    source = 'device_gps';
  } else if (lat !== null && lng !== null) {
    source = 'manually_selected';
  } else if (address.trim().length >= 4 || landmark.trim().length >= 3) {
    source = 'address_only';
  } else {
    source = 'missing';
  }

  let confidence: 'high' | 'medium' | 'low' | 'uncertain';
  switch (source) {
    case 'device_gps':
      confidence = 'high';
      break;
    case 'manually_selected':
      confidence = 'medium';
      break;
    case 'address_only':
      confidence = 'low';
      break;
    case 'missing':
    default:
      confidence = 'uncertain';
      break;
  }

  return {
    ...body,
    photoUrl: body.photoUrl ?? body.photo_path,
    issueType: body.issueType ?? body.category,
    publicComments: body.publicComments ?? body.description ?? '',
    location: {
      latitude: lat,
      longitude: lng,
      accuracyMeters: null,
      address,
      landmark,
      city,
      district,
      state,
      source,
      confidence,
    },
  };
}

export function createPublicReportsRouter(store: MongoAppStore): Router {
  const router = Router();

  router.get(
    '/',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res) => {
      try {
        const reports = await store.listCitizenReports(req.firebaseCaller!.uid);
        res.json({ reports });
      } catch (err) {
        handleApiError(res, err, 'Unable to load your road reports.');
      }
    }
  );

  router.get(
    '/:id/activity',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res) => {
      try {
        const caller = req.firebaseCaller!;
        const staffUser = await store
          .authorizeStaffCaller(caller)
          .catch(() => null);
        const activity = await store.getPublicReportActivity(
          req.params.id,
          caller.uid,
          Boolean(staffUser)
        );
        res.json({ activity });
      } catch (err) {
        handleApiError(res, err, 'Unable to load report timeline.');
      }
    }
  );

  router.post(
    '/',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res) => {
      try {
        const caller = req.firebaseCaller!;
        const normalizedBody = normalizeReportRequestBody(req.body);

        // Server enforces Firebase UID ownership; never trust client reporterId
        const validation = validateNewReportInput({
          ...normalizedBody,
          reporterId: caller.uid,
          reporterLabel:
            typeof normalizedBody.reporterLabel === 'string' &&
            normalizedBody.reporterLabel.trim()
              ? normalizedBody.reporterLabel.trim()
              : caller.displayName,
        });
        if (!validation.success) {
          const failingDetails = Object.entries(validation.errors)
            .map(([field, msg]) => `${field}: ${msg}`)
            .join('; ');
          res.status(400).json({
            error: failingDetails
              ? `Validation failed: ${failingDetails}`
              : 'Validation failed. Please check highlighted fields.',
            fields: validation.errors,
          });
          return;
        }

        const result = await store.createCitizenReport(caller, validation.data);
        res.status(201).json({
          ...result,
          id: result.report.id,
          report_id: result.report.id,
          referenceNumber: result.report.id,
          status: result.report.status,
        });
      } catch (err) {
        handleApiError(res, err, 'Unable to submit road report.');
      }
    }
  );

  return router;
}
