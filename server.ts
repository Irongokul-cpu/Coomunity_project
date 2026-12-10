import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import type { AuthenticatedUser } from './src/shared/authSchema';
import { UpdateStaffMemberSchema } from './src/shared/authSchema';
import { validateNewReportInput } from './src/shared/reportLogic';
import { UpdateStaffReportSchema } from './src/shared/schema';
import {
  extractBearerTokenFromHeader,
  getFirebaseAdminStatus,
  verifyFirebaseIdTokenAdmin,
  type VerifiedFirebaseCaller,
} from './server/firebaseAdmin';
import {
  MAX_PHOTO_BYTES,
  parseAndValidateImageDataUrl,
  validateImageUploadBuffer,
} from './server/imageValidation';
import { classifyApiError } from './server/errorHandler';
import { checkMongoHealth, isMongoConfigured } from './server/mongoDb';
import {
  HttpStatusError,
  MongoAppStore,
  getBootstrappedAdminEmail,
} from './server/mongoStore';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface AuthenticatedRequest extends Request {
  firebaseCaller?: VerifiedFirebaseCaller;
  staffUser?: AuthenticatedUser;
}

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

const CitizenSessionBodySchema = z
  .object({
    displayName: z.string().trim().max(80).optional(),
    city: z.string().trim().max(80).optional(),
  })
  .optional();

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PHOTO_BYTES,
    files: 1,
  },
});

function handleApiError(res: Response, err: unknown, fallbackMessage: string): void {
  const classified = classifyApiError(err, fallbackMessage);
  if (classified.isDatabaseError) {
    console.error('MongoDB error:', classified.logSummary);
  } else if (classified.status >= 500) {
    console.error('API error:', classified.logSummary);
  }
  res.status(classified.status).json({ error: classified.message });
}

async function requireVerifiedFirebaseUser(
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

function createRequireStaff(store: MongoAppStore) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const caller = req.firebaseCaller;
      if (!caller) {
        res.status(401).json({ error: 'Department staff authentication required.' });
        return;
      }

      const staffUser = await store.authorizeStaffCaller(caller);
      if (!staffUser) {
        res.status(403).json({
          error: `Access denied for ${caller.email || 'this account'}. Only authorized government officials added in "Manage staff access" (or ${getBootstrappedAdminEmail()}) can access the Department Dashboard.`,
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

function requireStaffAdmin(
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

function parseSinglePhotoUpload(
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

async function startServer() {
  const app = express();
  const store = new MongoAppStore();
  const requireStaff = createRequireStaff(store);

  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', async (_req, res) => {
    const mongo = await checkMongoHealth();
    res.json({
      ok: true,
      storageMode: 'mongodb',
      mongoConfigured: isMongoConfigured(),
      mongoConnected: mongo.ok,
      ...(mongo.error ? { mongoError: mongo.error } : {}),
      firebaseAdmin: getFirebaseAdminStatus(),
      mapProvider: process.env.VITE_MAP_PROVIDER || 'openfreemap',
    });
  });

  // Sync verified Firebase citizen profile into MongoDB
  app.post(
    '/api/auth/citizen/session',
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
  app.post(
    '/api/auth/staff/session',
    requireVerifiedFirebaseUser,
    requireStaff,
    (req: AuthenticatedRequest, res) => {
      res.json({ user: req.staffUser! });
    }
  );

  // Protected Photo Upload to MongoDB GridFS (supports multipart/form-data or JSON dataUrl)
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

  app.post(
    '/api/photos',
    requireVerifiedFirebaseUser,
    parseSinglePhotoUpload,
    handlePhotoUpload
  );
  app.post(
    '/api/uploads',
    requireVerifiedFirebaseUser,
    parseSinglePhotoUpload,
    handlePhotoUpload
  );

  // Protected Photo Retrieval from MongoDB GridFS (authorized owner or active staff only)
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

  app.get('/api/photos/:id', requireVerifiedFirebaseUser, handlePhotoGet);
  app.get('/api/uploads/:id', requireVerifiedFirebaseUser, handlePhotoGet);

  // Clean up unsubmitted GridFS photo when replaced/removed by uploader
  app.delete(
    '/api/photos/:id',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res) => {
      try {
        await store.deletePendingPhoto(req.params.id, req.firebaseCaller!.uid);
        res.json({ ok: true });
      } catch (err) {
        handleApiError(res, err, 'Unable to remove pending photograph.');
      }
    }
  );

  // Public Citizen Reports API (strictly scoped to caller's Firebase UID; strips internalNotes)
  app.get(
    '/api/public/reports',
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

  app.get(
    '/api/public/reports/:id/activity',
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

  app.post(
    '/api/public/reports',
    requireVerifiedFirebaseUser,
    async (req: AuthenticatedRequest, res) => {
      try {
        const caller = req.firebaseCaller!;
        // Server enforces Firebase UID ownership; never trust client reporterId
        const validation = validateNewReportInput({
          ...req.body,
          reporterId: caller.uid,
          reporterLabel:
            typeof req.body?.reporterLabel === 'string' &&
            req.body.reporterLabel.trim()
              ? req.body.reporterLabel.trim()
              : caller.displayName,
        });
        if (!validation.success) {
          res.status(400).json({
            error: 'Validation failed. Please check highlighted fields.',
            fields: validation.errors,
          });
          return;
        }

        const result = await store.createCitizenReport(caller, validation.data);
        res.status(201).json(result);
      } catch (err) {
        handleApiError(res, err, 'Unable to submit road report.');
      }
    }
  );

  // Staff Dashboard API (active authorized staff/admin only)
  app.get(
    '/api/staff/reports',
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

  app.get(
    '/api/staff/reports/:id',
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

  app.patch(
    '/api/staff/reports/:id',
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

  // Admin-only Invite-Only Staff Roster Management
  app.get(
    '/api/staff/members',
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

  app.post(
    '/api/staff/members',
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

  app.patch(
    '/api/staff/members/:email',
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

  app.delete(
    '/api/staff/members/:email',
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

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const resolveHtmlEntry = (
    pathname: string
  ): 'index.html' | 'app.html' | 'dashboard.html' => {
    if (
      pathname === '/app' ||
      pathname === '/app.html' ||
      pathname.startsWith('/app/')
    ) {
      return 'app.html';
    }
    if (
      pathname === '/dashboard' ||
      pathname === '/dashboard.html' ||
      pathname.startsWith('/dashboard/')
    ) {
      return 'dashboard.html';
    }
    return 'index.html';
  };

  app.get('/', (req, res, next) => {
    const mode = typeof req.query.mode === 'string' ? req.query.mode.trim() : '';
    if (mode === 'public') {
      res.redirect(302, '/app');
      return;
    }
    if (mode === 'staff' || mode === 'dashboard') {
      res.redirect(302, '/dashboard');
      return;
    }
    next();
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      try {
        const pathname = req.path;
        if (
          pathname.startsWith('/api/') ||
          (path.extname(pathname) && !pathname.endsWith('.html'))
        ) {
          next();
          return;
        }
        const entryFile = resolveHtmlEntry(pathname);
        const templatePath = path.resolve(process.cwd(), entryFile);
        const rawHtml = fs.readFileSync(templatePath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (
        req.path.startsWith('/api/') ||
        (path.extname(req.path) && !req.path.endsWith('.html'))
      ) {
        next();
        return;
      }
      const entryFile = resolveHtmlEntry(req.path);
      res.sendFile(path.join(distDir, entryFile));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SadakSetu server listening on http://localhost:${PORT}`);
    if (isMongoConfigured()) {
      void checkMongoHealth().then((status) => {
        if (status.ok) {
          console.log('MongoDB connection verified.');
        } else if (status.error) {
          console.error(
            `MongoDB connection check failed (${status.error.name}): ${status.error.message}`
          );
        }
      });
    } else {
      console.warn(
        'MONGODB_URI is not set; database-backed endpoints will return 503 until configured.'
      );
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
