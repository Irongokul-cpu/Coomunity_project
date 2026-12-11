import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleAuthProvider } from './firebaseConfig';
import { formatFirebaseErrorMessage } from './formatError';
import type {
  AuthenticatedUser,
  AuthSession,
  PublicLoginInput,
  PublicRegisterInput,
  StaffLoginInput,
  StaffMemberSummary,
} from '../../../shared/authSchema';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'gokusngh.1234@gmail.com';

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

const inFlightCitizenProfile = new Map<string, Promise<AuthenticatedUser>>();
const inFlightStaffAuth = new Map<string, Promise<AuthSession | null>>();

export async function authorizedApiFetch<T>(
  path: string,
  options: RequestInit & { tokenOverride?: string } = {}
): Promise<T> {
  const { tokenOverride, headers, ...rest } = options;
  const user = auth.currentUser;
  const token = tokenOverride || (user ? await user.getIdToken() : '');
  if (!token) {
    throw new Error('Firebase Authentication required.');
  }

  const response = await fetch(path, {
    ...rest,
    headers: {
      ...(rest.body && !(rest.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...headers,
      Authorization: `Bearer ${token}`,
    },
  });

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (!response.ok) {
    throw new Error(
      payload?.error || `Request failed with status ${response.status}.`
    );
  }

  return payload;
}

async function syncCitizenSessionWithServer(
  user: User,
  displayNameOverride?: string,
  city?: string
): Promise<{ token: string; user: AuthenticatedUser }> {
  const uid = user.uid;
  const token = await user.getIdToken();
  const existingPromise = inFlightCitizenProfile.get(uid);
  if (existingPromise) {
    const profile = await existingPromise;
    return { token, user: profile };
  }

  const work = (async (): Promise<AuthenticatedUser> => {
    const res = await authorizedApiFetch<{ user?: AuthenticatedUser }>(
      '/api/auth/citizen/session',
      {
        method: 'POST',
        tokenOverride: token,
        body: JSON.stringify({
          displayName: displayNameOverride?.trim() || undefined,
          city: city?.trim() || undefined,
        }),
      }
    );
    if (!res?.user || typeof res.user.id !== 'string' || !res.user.id) {
      throw new Error('Unable to initialize resident profile.');
    }
    return res.user;
  })();

  inFlightCitizenProfile.set(uid, work);
  try {
    const profile = await work;
    return { token, user: profile };
  } finally {
    inFlightCitizenProfile.delete(uid);
  }
}

export async function signInCitizenWithGoogle(): Promise<AuthSession> {
  try {
    const cred = await signInWithPopup(auth, googleAuthProvider);
    return await syncCitizenSessionWithServer(cred.user);
  } catch (error) {
    throw new Error(
      formatFirebaseErrorMessage(error, 'Google sign-in failed. Please try again.')
    );
  }
}

export async function loginCitizenWithFirebase(
  input: PublicLoginInput
): Promise<AuthSession> {
  const email = normalizeEmail(input.identifier);
  if (!email.includes('@')) {
    throw new Error(
      'Firebase Authentication uses an email address. Enter your email or sign in with Google.'
    );
  }

  try {
    const cred = await signInWithEmailAndPassword(auth, email, input.password);
    if (!cred.user.emailVerified) {
      await sendEmailVerification(cred.user).catch(() => undefined);
      await signOut(auth);
      throw new Error(
        'Please verify your email address (we sent a verification link) before submitting reports, or sign in with Google.'
      );
    }
    return await syncCitizenSessionWithServer(cred.user);
  } catch (error) {
    throw new Error(
      formatFirebaseErrorMessage(error, 'Unable to sign in to resident portal.')
    );
  }
}

export async function registerCitizenWithFirebase(
  input: PublicRegisterInput
): Promise<AuthSession> {
  const email = normalizeEmail(input.identifier);
  if (!email.includes('@')) {
    throw new Error(
      'Firebase Authentication requires a valid email address. Or tap "Continue with Google" below.'
    );
  }

  try {
    const cred = await createUserWithEmailAndPassword(
      auth,
      email,
      input.password
    );
    await updateProfile(cred.user, {
      displayName: input.displayName.trim(),
    }).catch(() => undefined);

    if (!cred.user.emailVerified) {
      await sendEmailVerification(cred.user).catch(() => undefined);
      await signOut(auth);
      throw new Error(
        `Verification email sent to ${email}. Open the verification link, then sign in (or use "Continue with Google" for instant verified sign-in).`
      );
    }

    return await syncCitizenSessionWithServer(
      cred.user,
      input.displayName.trim(),
      input.city
    );
  } catch (error) {
    throw new Error(
      formatFirebaseErrorMessage(error, 'Unable to create resident account.')
    );
  }
}

export async function authorizeStaffFirebaseUser(
  firebaseUser: User
): Promise<AuthSession | null> {
  if (!firebaseUser.emailVerified || !firebaseUser.email) {
    return null;
  }

  const uid = firebaseUser.uid;
  const existingPromise = inFlightStaffAuth.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const work = (async (): Promise<AuthSession | null> => {
    const token = await firebaseUser.getIdToken();
    const response = await fetch('/api/auth/staff/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    });

    if (response.status === 403) {
      return null;
    }

    const payload = (await response.json().catch(() => ({}))) as {
      user?: AuthenticatedUser;
      error?: string;
    };

    if (response.status === 401) {
      throw new Error(
        payload.error || 'Your Firebase session is invalid or expired. Please sign in again.'
      );
    }

    if (!response.ok || !payload?.user || typeof payload.user.id !== 'string' || !payload.user.id) {
      throw new Error(payload?.error || 'Unable to verify staff authorization.');
    }

    return {
      token,
      user: payload.user,
    };
  })();

  inFlightStaffAuth.set(uid, work);
  try {
    return await work;
  } finally {
    inFlightStaffAuth.delete(uid);
  }
}

export async function signInStaffWithGoogle(): Promise<AuthSession> {
  let cred;
  try {
    cred = await signInWithPopup(auth, googleAuthProvider);
  } catch (error) {
    throw new Error(
      formatFirebaseErrorMessage(error, 'Google sign-in failed. Please try again.')
    );
  }

  const session = await authorizeStaffFirebaseUser(cred.user);
  if (!session) {
    await signOut(auth).catch(() => undefined);
    throw new Error(
      `Access denied for ${cred.user.email || 'this account'}. Only authorized government officials added in "Manage staff access" (or ${BOOTSTRAPPED_ADMIN_EMAIL}) can sign in.`
    );
  }
  return session;
}

export async function signInStaffWithEmail(
  input: StaffLoginInput
): Promise<AuthSession> {
  const email = normalizeEmail(input.identifier);
  if (!email.includes('@')) {
    throw new Error(
      'Enter your official department email address or use "Sign in with Google".'
    );
  }

  let cred;
  try {
    cred = await signInWithEmailAndPassword(auth, email, input.password);
  } catch (error) {
    throw new Error(
      formatFirebaseErrorMessage(error, 'Unable to sign in to department dashboard.')
    );
  }

  if (!cred.user.emailVerified) {
    await sendEmailVerification(cred.user).catch(() => undefined);
    await signOut(auth);
    throw new Error(
      'Your email is not verified yet. Verify via the link sent to your email or sign in with Google.'
    );
  }

  const session = await authorizeStaffFirebaseUser(cred.user);
  if (!session) {
    await signOut(auth).catch(() => undefined);
    throw new Error(
      `Access denied for ${email}. Only authorized government officials added by an administrator can access this dashboard.`
    );
  }
  return session;
}

export async function signOutFirebaseSession(): Promise<void> {
  await signOut(auth);
}

export function subscribeCitizenAuth(
  onSession: (session: AuthSession | null) => void
): () => void {
  return onAuthStateChanged(auth, async (fbUser) => {
    if (!fbUser || !fbUser.emailVerified) {
      onSession(null);
      return;
    }
    try {
      const session = await syncCitizenSessionWithServer(fbUser);
      onSession(session);
    } catch {
      // Fallback to verified Firebase Auth user info if backend DB is unreachable
      const token = await fbUser.getIdToken().catch(() => '');
      if (!token) {
        onSession(null);
        return;
      }
      onSession({
        token,
        user: {
          id: fbUser.uid,
          role: 'resident',
          identifier: fbUser.email || fbUser.uid,
          displayName:
            fbUser.displayName?.trim() ||
            fbUser.email?.split('@')[0] ||
            'Resident',
        },
      });
    }
  });
}

export function subscribeStaffAuth(
  onSession: (session: AuthSession | null) => void,
  onError?: (err: Error) => void
): () => void {
  return onAuthStateChanged(auth, async (fbUser) => {
    if (!fbUser) {
      onSession(null);
      return;
    }
    try {
      const session = await authorizeStaffFirebaseUser(fbUser);
      onSession(session);
    } catch (err) {
      onSession(null);
      if (onError) {
        onError(
          err instanceof Error
            ? err
            : new Error('Unable to verify staff authorization.')
        );
      }
    }
  });
}

/**
 * Admin-only staff directory management (MongoDB /api/staff/members)
 */
export async function fetchAuthorizedStaffList(): Promise<StaffMemberSummary[]> {
  const res = await authorizedApiFetch<{ members: StaffMemberSummary[] }>(
    '/api/staff/members'
  );
  return res.members;
}

export async function addAuthorizedStaffEmail(input: {
  displayName: string;
  identifier: string;
  departmentUnit: string;
  isAdmin: boolean;
}): Promise<StaffMemberSummary> {
  const res = await authorizedApiFetch<{ member: StaffMemberSummary }>(
    '/api/staff/members',
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  return res.member;
}

export async function updateAuthorizedStaffStatus(
  emailKey: string,
  patch: { active?: boolean; isAdmin?: boolean }
): Promise<void> {
  await authorizedApiFetch<{ member: StaffMemberSummary }>(
    `/api/staff/members/${encodeURIComponent(normalizeEmail(emailKey))}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
}

export async function removeAuthorizedStaffMember(
  emailKey: string
): Promise<void> {
  await authorizedApiFetch<{ ok: boolean }>(
    `/api/staff/members/${encodeURIComponent(normalizeEmail(emailKey))}`,
    {
      method: 'DELETE',
    }
  );
}
