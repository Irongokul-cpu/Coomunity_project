import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { createRequireStaff } from './middleware/auth';
import { createAuthRouter } from './routes/authRoutes';
import { createPhotoRouter } from './routes/photoRoutes';
import { createPublicReportsRouter } from './routes/publicReportsRoutes';
import { createStaffRouter } from './routes/staffRoutes';
import { getFirebaseAdminStatus } from './services/firebaseAdmin';
import { checkMongoHealth, isMongoConfigured } from './services/mongoDb';
import { MongoAppStore } from './services/mongoStore';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

export async function startServer(): Promise<void> {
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

  app.use('/api/auth', createAuthRouter(store, requireStaff));
  app.use('/api', createPhotoRouter(store));
  app.use('/api/public/reports', createPublicReportsRouter(store));
  app.use('/api/staff', createStaffRouter(store, requireStaff));

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Backward-compatible static serving for demo images stored under legacy /src/assets/images/* URLs
  const frontendAssetsImages = path.resolve(
    process.cwd(),
    'frontend/assets/images'
  );
  if (fs.existsSync(frontendAssetsImages)) {
    app.use('/src/assets/images', express.static(frontendAssetsImages));
    app.use('/frontend/assets/images', express.static(frontendAssetsImages));
  }

  const resolveHtmlEntry = (
    pathname: string
  ): 'index.html' | 'dashboard.html' => {
    if (
      pathname === '/dashboard' ||
      pathname === '/dashboard.html' ||
      pathname.startsWith('/dashboard/')
    ) {
      return 'dashboard.html';
    }
    return 'index.html';
  };

  app.get(['/app', '/app/*'], (_req, res) => {
    res.redirect(302, '/');
  });

  app.get('/', (req, res, next) => {
    const mode = typeof req.query.mode === 'string' ? req.query.mode.trim() : '';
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
