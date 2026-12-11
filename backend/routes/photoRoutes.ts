import { Router, type Response } from 'express';
import {
  requireVerifiedFirebaseUser,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { handleApiError } from '../middleware/errorHandler';
import { parseSinglePhotoUpload } from '../middleware/upload';
import {
  parseAndValidateImageDataUrl,
  validateImageUploadBuffer,
} from '../services/imageValidation';
import { HttpStatusError, type MongoAppStore } from '../services/mongoStore';

export function createPhotoRouter(store: MongoAppStore): Router {
  const router = Router();

  const handlePhotoUpload = async (
    req: AuthenticatedRequest,
    res: Response
  ): Promise<void> => {
    try {
      const caller = req.firebaseCaller!;
      const filesMap = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
      const uploadedFile = filesMap.photo?.[0] ?? filesMap.file?.[0];

      const validated = uploadedFile
        ? validateImageUploadBuffer(uploadedFile.buffer, uploadedFile.mimetype)
        : typeof req.body?.dataUrl === 'string' && req.body.dataUrl.trim()
          ? parseAndValidateImageDataUrl(req.body.dataUrl)
          : null;

      if (!validated) {
        res.status(400).json({
          error: 'Missing photo file. Upload a JPEG, PNG, or WebP photograph.',
        });
        return;
      }

      const saved = await store.savePhotoToGridFS(caller.uid, validated);
      res.status(201).json(saved);
    } catch (err) {
      if (
        err instanceof Error &&
        !err.message.toLowerCase().includes('mongodb') &&
        !(err instanceof HttpStatusError)
      ) {
        res.status(400).json({ error: err.message });
        return;
      }
      handleApiError(res, err, 'Unable to upload road-damage photograph.');
    }
  };

  const handlePhotoGet = async (
    req: AuthenticatedRequest,
    res: Response
  ): Promise<void> => {
    try {
      const caller = req.firebaseCaller!;
      const staffUser = await store
        .authorizeStaffCaller(caller)
        .catch(() => null);
      const { contentType, length, stream } =
        await store.getAuthorizedPhotoStream(
          req.params.id,
          caller.uid,
          Boolean(staffUser)
        );

      res.setHeader('Content-Type', contentType);
      if (length > 0) {
        res.setHeader('Content-Length', String(length));
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader('Content-Security-Policy', "default-src 'none'");

      stream.on('error', () => {
        if (!res.headersSent) {
          res.status(404).json({ error: 'Photograph unavailable.' });
        } else {
          res.end();
        }
      });
      stream.pipe(res);
    } catch (err) {
      handleApiError(res, err, 'Unable to retrieve road-damage photograph.');
    }
  };

  const handlePhotoDelete = async (
    req: AuthenticatedRequest,
    res: Response
  ): Promise<void> => {
    try {
      await store.deletePendingPhoto(req.params.id, req.firebaseCaller!.uid);
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, 'Unable to remove pending photograph.');
    }
  };

  router.post('/photos', requireVerifiedFirebaseUser, parseSinglePhotoUpload, handlePhotoUpload);
  router.post('/uploads', requireVerifiedFirebaseUser, parseSinglePhotoUpload, handlePhotoUpload);
  router.get('/photos/:id', requireVerifiedFirebaseUser, handlePhotoGet);
  router.get('/uploads/:id', requireVerifiedFirebaseUser, handlePhotoGet);
  router.delete('/photos/:id', requireVerifiedFirebaseUser, handlePhotoDelete);

  return router;
}
