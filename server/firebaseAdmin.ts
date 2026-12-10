import fs from 'node:fs';
import path from 'node:path';
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

export interface VerifiedFirebaseCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
}

let cachedAdminApp: App | null = null;
let hasExplicitServiceCredential = false;

export function resolveFirebaseProjectId(): string | null {
  const fromEnv =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    process.env.GCLOUD_PROJECT?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (fromEnv) return fromEnv;

  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
        projectId?: string;
      };
      if (parsed?.projectId?.trim()) {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // Ignore unreadable config file
  }
  return null;
}

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const jsonText = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf-8');
      const parsed = JSON.parse(jsonText) as {
        project_id?: string;
        projectId?: string;
        client_email?: string;
        clientEmail?: string;
        private_key?: string;
        privateKey?: string;
      };
      const projectId = parsed.project_id || parsed.projectId;
      const clientEmail = parsed.client_email || parsed.clientEmail;
      const privateKey = (parsed.private_key || parsed.privateKey)?.replace(
        /\\n/g,
        '\n'
      );
      if (projectId && clientEmail && privateKey) {
        return { projectId, clientEmail, privateKey };
      }
    } catch {
      console.error(
        'Invalid FIREBASE_SERVICE_ACCOUNT_JSON format; falling back to other credential sources.'
      );
    }
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();
  const projectId = resolveFirebaseProjectId();
  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }

  return null;
}

export function getFirebaseAdminApp(): App {
  if (cachedAdminApp) return cachedAdminApp;

  const existing = getApps();
  if (existing.length > 0) {
    cachedAdminApp = existing[0];
    return cachedAdminApp;
  }

  const projectId = resolveFirebaseProjectId();
  const serviceAccount = parseServiceAccountFromEnv();

  if (serviceAccount) {
    hasExplicitServiceCredential = true;
    cachedAdminApp = initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.projectId || projectId || undefined,
    });
    return cachedAdminApp;
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
    hasExplicitServiceCredential = true;
    cachedAdminApp = initializeApp({
      credential: applicationDefault(),
      projectId: projectId || undefined,
    });
    return cachedAdminApp;
  }

  if (!projectId) {
    throw new Error(
      'Firebase projectId is not configured. Set FIREBASE_PROJECT_ID or keep firebase-applet-config.json.'
    );
  }

  // Initializes with projectId only; verifyIdToken(token, false) still validates
  // RS256 JWT signatures against Google public keys, issuer, audience, and expiry.
  hasExplicitServiceCredential = false;
  cachedAdminApp = initializeApp({ projectId });
  return cachedAdminApp;
}

export function extractBearerTokenFromHeader(
  authHeader: string | undefined | null
): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 8192) return null;
  return token;
}

export function mapDecodedTokenToCaller(
  decoded: DecodedIdToken
): VerifiedFirebaseCaller | null {
  if (!decoded || typeof decoded.uid !== 'string' || !decoded.uid.trim()) {
    return null;
  }
  const email = (decoded.email || '').trim().toLowerCase();
  const rawName =
    typeof decoded.name === 'string' && decoded.name.trim()
      ? decoded.name.trim()
      : email
        ? email.split('@')[0]
        : 'User';

  return {
    uid: decoded.uid,
    email,
    emailVerified: Boolean(decoded.email_verified),
    displayName: rawName.slice(0, 80),
  };
}

/**
 * Verifies a Firebase Auth ID token server-side using the Firebase Admin SDK.
 * Checks revocation when Admin service-account credentials are configured.
 */
export async function verifyFirebaseIdTokenAdmin(
  idToken: string
): Promise<VerifiedFirebaseCaller | null> {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 8192) {
    return null;
  }
  if (idToken.split('.').length !== 3) {
    return null;
  }

  try {
    const app = getFirebaseAdminApp();
    const adminAuth = getAuth(app);
    const decoded = await adminAuth.verifyIdToken(
      idToken,
      hasExplicitServiceCredential
    );
    return mapDecodedTokenToCaller(decoded);
  } catch {
    return null;
  }
}

export function getFirebaseAdminStatus(): {
  projectId: string | null;
  credentialMode: 'service-account' | 'adc' | 'project-id-public-certs';
} {
  const projectId = resolveFirebaseProjectId();
  if (parseServiceAccountFromEnv()) {
    return { projectId, credentialMode: 'service-account' };
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
    return { projectId, credentialMode: 'adc' };
  }
  return { projectId, credentialMode: 'project-id-public-certs' };
}
