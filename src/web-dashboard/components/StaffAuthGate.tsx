import React, { useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { DEPARTMENT_TEAMS } from '../../shared/schema';
import type { AuthSession } from '../../shared/authSchema';
import { loginStaff, setupStaffAdmin } from '../api';

interface StaffAuthGateProps {
  setupRequired: boolean;
  passcodeConfigured: boolean;
  onAuthenticated: (session: AuthSession) => void;
  onSetupComplete: () => void;
}

export function StaffAuthGate({
  setupRequired,
  passcodeConfigured,
  onAuthenticated,
  onSetupComplete,
}: StaffAuthGateProps) {
  const [displayName, setDisplayName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [departmentUnit, setDepartmentUnit] = useState<string>(DEPARTMENT_TEAMS[0]);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      if (setupRequired) {
        const session = await setupStaffAdmin({
          displayName,
          identifier,
          departmentUnit,
          password,
        });
        onSetupComplete();
        onAuthenticated(session);
      } else {
        const session = await loginStaff({
          identifier,
          password,
        });
        onAuthenticated(session);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to authenticate with department credentials.'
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
              {setupRequired
                ? 'Set up department administrator account'
                : 'Authorized department staff sign in'}
            </h1>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              {setupRequired
                ? 'Claim the initial department administrator account below. Once claimed, self-signup is permanently disabled and only staff members added by an administrator can log in.'
                : 'Access is restricted to authorized department members added by an administrator. Public users cannot create staff accounts.'}
            </p>

            <div className="mt-6 space-y-3 border-t border-slate-800 pt-5 text-xs text-slate-300">
              <div className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-4 w-4 text-blue-300 shrink-0" aria-hidden="true" />
                <p>
                  <span className="font-semibold text-white">Invite-only staff roster:</span>{' '}
                  Only department members approved by an administrator (or listed in <span className="font-mono">STAFF_ALLOWED_EMAILS</span>) can open the dashboard.
                </p>
              </div>
              {passcodeConfigured && (
                <div className="flex items-start gap-2.5">
                  <KeyRound className="mt-0.5 h-4 w-4 text-blue-300 shrink-0" aria-hidden="true" />
                  <p>
                    <span className="font-semibold text-white">Environment passcode active:</span>{' '}
                    Department access is verified against the configured server passcode.
                  </p>
                </div>
              )}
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
            {setupRequired ? 'Claim Department Admin Account' : 'Department Staff Sign In'}
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            {setupRequired
              ? 'This one-time setup locks automatically once the first staff account is created.'
              : 'Enter your official department email or officer ID and staff password.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {setupRequired && (
              <>
                <div>
                  <label
                    htmlFor="staff-setup-name"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Officer full name
                  </label>
                  <input
                    id="staff-setup-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Meera Nair"
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="staff-setup-unit"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Department division / unit
                  </label>
                  <select
                    id="staff-setup-unit"
                    value={departmentUnit}
                    onChange={(e) => setDepartmentUnit(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {DEPARTMENT_TEAMS.map((team) => (
                      <option key={team} value={team}>
                        {team}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="staff-identifier"
                className="block text-xs font-semibold text-slate-700"
              >
                Department email or officer ID
              </label>
              <input
                id="staff-identifier"
                type="text"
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
                {setupRequired ? 'Create staff password (min 8 characters)' : 'Staff password'}
              </label>
              <input
                id="staff-password"
                type="password"
                required
                minLength={setupRequired ? 8 : 1}
                autoComplete={setupRequired ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={setupRequired ? 'Minimum 8 characters' : 'Enter department staff password'}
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
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>
                {submitting
                  ? setupRequired
                    ? 'Configuring department access...'
                    : 'Verifying staff credentials...'
                  : setupRequired
                    ? 'Claim department account & sign in'
                    : 'Sign in to Department Dashboard'}
              </span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
