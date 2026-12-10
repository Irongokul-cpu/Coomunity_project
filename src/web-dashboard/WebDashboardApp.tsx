import React, { useCallback, useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';
import type { AuthSession } from '../shared/authSchema';
import type { RoadReport } from '../shared/schema';
import {
  formatFirebaseErrorMessage,
  signOutFirebaseSession,
  subscribeStaffAuth,
  subscribeToAllRoadReports,
} from './api';
import { StaffAuthGate } from './components/StaffAuthGate';
import { StaffDashboard } from './components/StaffDashboard';
import { FirebaseErrorBoundary } from '../shared-ui/FirebaseErrorBoundary';

export default function WebDashboardApp() {
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [staffSession, setStaffSession] = useState<AuthSession | null>(null);
  const [staffAuthError, setStaffAuthError] = useState<string>('');
  const [staffReports, setStaffReports] = useState<RoadReport[]>([]);
  const [staffLoading, setStaffLoading] = useState<boolean>(false);
  const [staffError, setStaffError] = useState<string>('');
  const [listenerKey, setListenerKey] = useState<number>(0);

  useEffect(() => {
    const unsubscribe = subscribeStaffAuth(
      (session) => {
        setStaffSession(session);
        setAuthReady(true);
        if (session) {
          setStaffAuthError('');
        } else {
          setStaffReports([]);
          setStaffLoading(false);
        }
      },
      (err) => {
        setStaffAuthError(
          formatFirebaseErrorMessage(err, 'Unable to verify staff authorization.')
        );
      }
    );
    return unsubscribe;
  }, []);

  const staffUid = staffSession?.user?.id ?? null;

  useEffect(() => {
    if (!authReady || !staffUid) return;

    setStaffLoading(true);
    setStaffError('');

    const unsubscribe = subscribeToAllRoadReports(
      (reports) => {
        setStaffReports(Array.isArray(reports) ? reports : []);
        setStaffLoading(false);
        setStaffError('');
      },
      (err) => {
        setStaffLoading(false);
        setStaffError(
          formatFirebaseErrorMessage(
            err,
            'Unable to sync reports from server.'
          )
        );
      }
    );

    return unsubscribe;
  }, [authReady, staffUid, listenerKey]);

  const handleStaffReportUpdated = useCallback((updated: RoadReport) => {
    if (!updated || !updated.id) return;
    setStaffReports((prev) =>
      (Array.isArray(prev) ? prev : []).map((r) =>
        r.id === updated.id ? updated : r
      )
    );
  }, []);

  const handleStaffSignOut = async () => {
    await signOutFirebaseSession().catch(() => undefined);
    setStaffSession(null);
    setStaffReports([]);
    setStaffError('');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: Brand wordmark — Concise links — 1 Primary link */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6">
          <a
            href="/dashboard"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            SadakSetu
          </a>

          <nav aria-label="Portal links" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="/" className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900">
              Portal Home
            </a>
            <a
              href="/dashboard"
              className="whitespace-nowrap shrink-0 text-blue-700 font-semibold underline underline-offset-8"
            >
              Department Dashboard
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <a
              href="/app"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Public Mobile App</span>
            </a>
          </div>
        </div>
      </header>

      <main>
        <FirebaseErrorBoundary>
          {!authReady ? (
            <div className="mx-auto max-w-5xl px-4 py-12">
              <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
            </div>
          ) : staffSession?.user ? (
            <StaffDashboard
              reports={Array.isArray(staffReports) ? staffReports : []}
              loading={staffLoading}
              error={staffError}
              staffToken={staffSession.token}
              staffUser={staffSession.user}
              onRetryLoad={() => setListenerKey((k) => k + 1)}
              onReportUpdated={handleStaffReportUpdated}
              onSignOut={handleStaffSignOut}
            />
          ) : (
            <StaffAuthGate
              initialError={staffAuthError}
              onAuthenticated={(session) => {
                if (session?.user?.id) {
                  setStaffAuthError('');
                  setStaffSession(session);
                }
              }}
            />
          )}
        </FirebaseErrorBoundary>
      </main>
    </div>
  );
}
