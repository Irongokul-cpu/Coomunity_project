import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { AuthStore, verifyAuthToken } from './server/auth';
import { ReportStore } from './server/store';
import {
  CreateStaffMemberSchema,
  PublicLoginSchema,
  PublicRegisterSchema,
  StaffLoginSchema,
  StaffSetupSchema,
  UpdateStaffMemberSchema,
  type AuthenticatedUser,
  type PortalRole,
} from './src/shared/authSchema';
import {
  haversineDistanceMeters,
  stripInternalStaffData,
  validateNewReportInput,
} from './src/shared/reportLogic';
import { UpdateStaffReportSchema } from './src/shared/schema';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

function isAllowedPhotoUrl(photoUrl: string): boolean {
  return (
    photoUrl.startsWith('/api/uploads/') ||
    photoUrl.startsWith('/src/assets/images/')
  );
}

function extractBearerToken(req: Request): string | null {
  const header = req.header('Authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function requireRole(expectedRole: PortalRole, authStore: AuthStore) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        error:
          expectedRole === 'staff'
            ? 'Department staff sign-in required.'
            : 'Public resident sign-in required.',
      });
      return;
    }

    const user = verifyAuthToken(token);
    if (!user) {
      res.status(401).json({
        error: 'Your session has expired. Please sign in again.',
      });
      return;
    }

    if (user.role !== expectedRole) {
      res.status(403).json({
        error:
          expectedRole === 'staff'
            ? 'Department staff credentials are required for this dashboard.'
            : 'Resident portal credentials are required for this action.',
      });
      return;
    }

    if (expectedRole === 'staff' && !authStore.isStaffAuthorized(user)) {
      res.status(403).json({
        error: 'Your department staff access is no longer active or authorized.',
      });
      return;
    }

    req.authUser = user;
    next();
  };
}

function requireStaffAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.authUser || req.authUser.role !== 'staff' || !req.authUser.isAdmin) {
    res.status(403).json({
      error: 'Department administrator privileges are required to manage staff access.',
    });
    return;
  }
  next();
}

function requireAnyAuthenticatedUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const user = verifyAuthToken(token);
  if (!user) {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return;
  }
  req.authUser = user;
  next();
}

async function startServer() {
  const app = express();
  const store = new ReportStore();
  const authStore = new AuthStore();

  const requireResident = requireRole('resident', authStore);
  const requireStaff = requireRole('staff', authStore);

  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      storageMode: 'local_file_demo',
      staffSetupRequired: authStore.isStaffSetupRequired(),
      staffPasscodeConfigured: authStore.isEnvStaffPasscodeConfigured(),
      mapProvider: process.env.VITE_MAP_PROVIDER || 'vector',
    });
  });

  // Public Resident Authentication
  app.post('/api/auth/public/register', (req, res) => {
    const parsed = PublicRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please check your registration details.',
      });
      return;
    }

    const result = authStore.registerResident(parsed.data);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.status(201).json({
      token: result.token,
      user: result.user,
    });
  });

  app.post('/api/auth/public/login', (req, res) => {
    const parsed = PublicLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Enter your resident email/phone and password.',
      });
      return;
    }

    const result = authStore.loginResident(parsed.data);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({
      token: result.token,
      user: result.user,
    });
  });

  // Department Staff Authentication (strictly separate from Public Resident accounts)
  app.post('/api/auth/staff/setup', (req, res) => {
    const parsed = StaffSetupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please check all department administrator fields.',
      });
      return;
    }

    const result = authStore.setupFirstStaffAdmin(parsed.data);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.status(201).json({
      token: result.token,
      user: result.user,
    });
  });

  app.post('/api/auth/staff/login', (req, res) => {
    const parsed = StaffLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Enter your department ID and staff password.',
      });
      return;
    }

    const result = authStore.loginStaff(parsed.data);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({
      token: result.token,
      user: result.user,
    });
  });

  // Upload photo (authenticated users only)
  app.post('/api/uploads', requireAnyAuthenticatedUser, (req, res) => {
    try {
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
      if (!dataUrl) {
        res.status(400).json({ error: 'Missing image data payload.' });
        return;
      }
      const saved = store.saveUploadedImage(dataUrl);
      res.status(201).json(saved);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Photo upload failed.';
      res.status(400).json({ error: message });
    }
  });

  // Serve uploaded photos safely
  app.get('/api/uploads/:filename', (req, res) => {
    const resolved = store.resolveUploadFile(req.params.filename);
    if (!resolved) {
      res.status(404).json({ error: 'Uploaded image not found.' });
      return;
    }
    res.setHeader('Content-Type', resolved.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved.filePath);
  });

  // Public Mobile App API: requires authenticated resident token and strips internalNotes
  app.get('/api/public/reports', requireResident, (req: AuthenticatedRequest, res) => {
    const reporterId = typeof req.query.reporterId === 'string' ? req.query.reporterId.trim() : '';
    const lat = req.query.lat ? Number(req.query.lat) : null;
    const lng = req.query.lng ? Number(req.query.lng) : null;
    const radiusKm = req.query.radiusKm ? Number(req.query.radiusKm) : 25;

    let reports = store.getAllReports();

    if (reporterId) {
      const targetId = reporterId === 'me' && req.authUser ? req.authUser.id : reporterId;
      reports = reports.filter((r) => r.reporterId === targetId);
    } else if (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
      const maxMeters = (Number.isFinite(radiusKm) ? radiusKm : 25) * 1000;
      reports = reports.filter((r) => {
        if (r.location.latitude === null || r.location.longitude === null) return false;
        return haversineDistanceMeters(lat, lng, r.location.latitude, r.location.longitude) <= maxMeters;
      });
    }

    res.json({
      reports: reports.map(stripInternalStaffData),
    });
  });

  app.get('/api/public/reports/:id', requireResident, (req, res) => {
    const report = store.getReportById(req.params.id);
    if (!report) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ report: stripInternalStaffData(report) });
  });

  app.post('/api/public/reports', requireResident, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    // Enforce authenticated resident identity on the server
    const validation = validateNewReportInput({
      ...req.body,
      reporterId: authUser.id,
      reporterLabel: authUser.displayName,
    });
    if (!validation.success) {
      res.status(400).json({
        error: 'Validation failed. Please check highlighted fields.',
        fields: validation.errors,
      });
      return;
    }

    if (!isAllowedPhotoUrl(validation.data.photoUrl)) {
      res.status(400).json({
        error: 'Invalid photo reference. Please re-upload your photo.',
      });
      return;
    }

    const { report, duplicateMatches } = store.createReport(validation.data);
    res.status(201).json({
      report: stripInternalStaffData(report),
      duplicateCount: duplicateMatches.length,
    });
  });

  // Staff Dashboard API: requires authenticated, active department staff token
  app.get('/api/staff/reports', requireStaff, (_req, res) => {
    res.json({
      reports: store.getAllReports(),
    });
  });

  app.patch('/api/staff/reports/:id', requireStaff, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const parsed = UpdateStaffReportSchema.safeParse({
      ...req.body,
      staffName: req.body?.staffName?.trim() || authUser.displayName,
    });
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid staff update payload.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    const updated = store.updateStaffReport(req.params.id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ report: updated });
  });

  // Admin-only Department Member Roster Management
  app.get('/api/staff/members', requireStaff, requireStaffAdmin, (_req, res) => {
    res.json({
      members: authStore.listStaffMembers(),
    });
  });

  app.post('/api/staff/members', requireStaff, requireStaffAdmin, (req, res) => {
    const parsed = CreateStaffMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please check member details.',
      });
      return;
    }

    const result = authStore.createStaffMember(parsed.data);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.status(201).json({ member: result.member });
  });

  app.patch('/api/staff/members/:id', requireStaff, requireStaffAdmin, (req: AuthenticatedRequest, res) => {
    const parsed = UpdateStaffMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid member update request.' });
      return;
    }

    const result = authStore.updateStaffMember(
      req.params.id,
      parsed.data,
      req.authUser!.id
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ member: result.member });
  });

  app.delete('/api/staff/members/:id', requireStaff, requireStaffAdmin, (req: AuthenticatedRequest, res) => {
    const result = authStore.deleteStaffMember(req.params.id, req.authUser!.id);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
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
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
