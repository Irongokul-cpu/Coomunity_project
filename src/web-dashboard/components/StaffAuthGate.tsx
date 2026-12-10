import React, { useState } from 'react';
import { ArrowLeft, Lock, ShieldCheck } from 'lucide-react';
import type { AuthSession } from '../../shared/authSchema';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  formatFirebaseErrorMessage,
  signInStaffWithEmail,
  signInStaffWithGoogle,
} from '../api';

interface StaffAuthGateProps {
  initialError?: string;
  onAuthenticated: (session: AuthSession) => void;
}

export function StaffAuthGate({
  initialError = '',
  onAuthenticated,
}: StaffAuthGateProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(initialError);

  React.useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const session = await signInStaffWithEmail({
        identifier,
        password,
      });
      onAuthenticated(session);
    } catch (err) {
      setError(
        formatFirebaseErrorMessage(
          err,
          'Unable to authenticate with department credentials.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setSubmitting(true);

    try {
      const session = await signInStaffWithGoogle();
      onAuthenticated(session);
    } catch (err) {
      setError(
        formatFirebaseErrorMessage(err, 'Unable to sign in with Google.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-stretch">
        {/* Left Institutional Context */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-900 p-6 sm:p-8 text-white lg:col-span-6">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Road Safety Department Portal</span>
            </p>
            <h1 className="mt-3 text-2xl sm:text-3xl font-bold text-white text-balance">
              Authorized department staff sign in
            </h1>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              Access is restricted to authorized government officials verified through Firebase Authentication. Citizen Android users cannot access the staff dashboard or modify report statuses.
            </p>

            <div className="mt-6 space-y-3 border-t border-slate-800 pt-5 text-xs text-slate-300">
              <div className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-4 w-4 text-blue-300 shrink-0" aria-hidden="true" />
                <p>
                  <span className="font-semibold text-white">Invite-only Firebase RBAC:</span>{' '}
                  Only the department administrator (<span className="font-mono text-slate-200">{BOOTSTRAPPED_ADMIN_EMAIL}</span>) and official emails added in <span className="font-semibold text-white">Manage staff access</span> can read and manage all citizen reports.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 border-t border-slate-800 pt-4">
            <a
              href="/app"
              className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open Public Resident App</span>
            </a>
          </div>
        </section>

        {/* Right Staff Credential Form */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-6">
          <h2 className="text-lg font-bold text-slate-900">
            Department Staff Sign In
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Sign in with your authorized Google account or department email and password.
          </p>

          <div className="mt-5">
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleSignIn}
              className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-lg bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Verifying Firebase session...' : 'Sign in with Google'}</span>
            </button>
          </div>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
            <div className="h-px flex-1 bg-slate-200" />
            <span>or sign in with official email</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <form onSubmit={handleEmailSignIn} className="space-y-4">
            <div>
              <label
                htmlFor="staff-identifier"
                className="block text-xs font-semibold text-slate-700"
              >
                Department email address
              </label>
              <input
                id="staff-identifier"
                type="email"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. engineer@pwd.gov.in"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="staff-password"
                className="block text-xs font-semibold text-slate-700"
              >
                Staff password
              </label>
              <input
                id="staff-password"
                type="password"
                required
                minLength={6}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter department staff password"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              <span>
                {submitting ? 'Verifying staff credentials...' : 'Sign in with Email & Password'}
              </span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
