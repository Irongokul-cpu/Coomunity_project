import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { AuthSession } from '../../../shared/authSchema';
import type { RoadReport } from '../../../shared/schema';
import {
  formatFirebaseErrorMessage,
  signOutFirebaseSession,
  subscribeStaffAuth,
  subscribeToAllRoadReports,
} from './api';
import { StaffAuthGate } from './components/StaffAuthGate';
import { StaffDashboard } from './components/StaffDashboard';
import { FirebaseErrorBoundary } from '../../shared/components/FirebaseErrorBoundary';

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

  const handleStaffReportDeleted = useCallback((deletedId: string) => {
    if (!deletedId) return;
    setStaffReports((prev) =>
      (Array.isArray(prev) ? prev : []).filter((r) => r.id !== deletedId)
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
      {/* Top Bar: Brand wordmark & Institutional Context */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white shadow-xs">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-blue-700 transition-colors"
            >
              SadakSetu
            </a>
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              <ShieldCheck className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
              Road Safety Department
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
              <span className="hidden sm:inline">Operations Live ·</span> India
            </span>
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
              onReportDeleted={handleStaffReportDeleted}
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
