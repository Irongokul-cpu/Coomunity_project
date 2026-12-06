import React, { useState } from 'react';
import { ArrowRight, MapPin, Smartphone, UserPlus, LogIn } from 'lucide-react';
import { INDIAN_CITIES } from '../../shared/indiaGeography';
import type { AuthSession } from '../../shared/authSchema';
import { loginResident, registerResident } from '../api';

interface PublicAuthGateProps {
  onAuthenticated: (session: AuthSession) => void;
}

export function PublicAuthGate({
  onAuthenticated,
}: PublicAuthGateProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const session =
        mode === 'register'
          ? await registerResident({
              displayName,
              identifier,
              city,
              password,
            })
          : await loginResident({
              identifier,
              password,
            });
      onAuthenticated(session);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to authenticate with resident portal.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-stretch">
        {/* Left Informational Panel */}
        <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-6">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              <span>Public Resident App</span>
            </p>
            <h1 className="mt-3 text-2xl sm:text-3xl font-bold text-slate-900 text-balance">
              Sign in to report road &amp; waterlogging hazards
            </h1>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Resident accounts let you attach road photos, confirm GPS or map locations, and track repairs from submission through completion in My Reports.
            </p>

            <div className="mt-6 space-y-4 border-t border-slate-100 pt-5 text-xs text-slate-700">
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-slate-900">Your submissions stay linked to you</p>
                  <p className="mt-0.5 text-slate-600">
                    Sign in with your personal email or mobile number and password to view status updates on hazards you reported.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <LogIn className="mt-0.5 h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-slate-900">Separate from department staff credentials</p>
                  <p className="mt-0.5 text-slate-600">
                    Resident logins only access public reporting and nearby hazards. Road safety staff use separate department credentials.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 border-t border-slate-100 pt-4">
            <a
              href="/dashboard"
              className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-blue-700"
            >
              <span>Are you road safety department staff? Open Department Web Dashboard</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </section>

        {/* Right Auth Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-6">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`min-h-[42px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Resident sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`min-h-[42px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="resident-name"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Full name
                </label>
                <input
                  id="resident-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Aarav Mehta"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="resident-identifier"
                className="block text-xs font-semibold text-slate-700"
              >
                Email address or mobile number
              </label>
              <input
                id="resident-identifier"
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. aarav@example.in or 9876543210"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="resident-city"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Home city (optional)
                </label>
                <select
                  id="resident-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {INDIAN_CITIES.map((c) => (
                    <option key={c.city} value={c.city}>
                      {c.city}, {c.state}
                    </option>
                  ))}
                  <option value="">Other Indian city / town</option>
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="resident-password"
                className="block text-xs font-semibold text-slate-700"
              >
                {mode === 'register' ? 'Create password (min 6 characters)' : 'Password'}
              </label>
              <input
                id="resident-password"
                type="password"
                required
                minLength={mode === 'register' ? 6 : 1}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your resident password"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {mode === 'register' ? (
                <>
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>{submitting ? 'Creating resident account...' : 'Create resident account'}</span>
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>{submitting ? 'Signing in...' : 'Sign in to Public App'}</span>
                </>
              )}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
