import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { MAX_PHOTO_BYTES } from '../services/imageValidation';
import { handleApiError } from './errorHandler';

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PHOTO_BYTES,
    files: 1,
  },
});

export function parseSinglePhotoUpload(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const contentType = (req.header('content-type') || '').toLowerCase();
  if (contentType.includes('multipart/form-data')) {
    const handler = uploadMiddleware.fields([
      { name: 'photo', maxCount: 1 },
      { name: 'file', maxCount: 1 },
    ]);
    handler(req, res, (err) => {
      if (err) {
        handleApiError(res, err, 'Photo upload failed.');
        return;
      }
      next();
    });
    return;
  }
  next();
}
