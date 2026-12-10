export function formatFirebaseErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const raw = err.message;

  if (raw.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication -> Sign-in method). Use "Continue with Google" or enable Email/Password in Firebase Console.';
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password')) {
    return 'Invalid email or password. Please verify your credentials and try again.';
  }
  if (raw.includes('auth/user-not-found')) {
    return 'No Firebase account was found for that email address.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completing authentication.';
  }
  if (raw.includes('MONGODB_URI') || raw.includes('MongoDB is not configured')) {
    return 'MongoDB is not configured on the server yet. Set MONGODB_URI and DB_NAME in server environment variables.';
  }
  return raw || fallback;
}
