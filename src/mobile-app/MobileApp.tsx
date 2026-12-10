import React, { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import type { AuthSession } from '../shared/authSchema';
import type { PublicRoadReport } from '../shared/schema';
import {
  formatFirebaseErrorMessage,
  signOutFirebaseSession,
  subscribeCitizenAuth,
  subscribeToCitizenReports,
} from './api';
import { PublicAuthGate } from './components/PublicAuthGate';
import { PublicMobileApp } from './components/PublicMobileApp';
import { FirebaseErrorBoundary } from '../shared-ui/FirebaseErrorBoundary';

export default function MobileApp() {
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [residentSession, setResidentSession] = useState<AuthSession | null>(null);
  const [publicReports, setPublicReports] = useState<PublicRoadReport[]>([]);
  const [publicLoading, setPublicLoading] = useState<boolean>(false);
  const [publicError, setPublicError] = useState<string>('');
  const [listenerKey, setListenerKey] = useState<number>(0);

  useEffect(() => {
    const unsubscribe = subscribeCitizenAuth((session) => {
      setResidentSession(session);
      setAuthReady(true);
      if (!session) {
        setPublicReports([]);
        setPublicLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  const residentUid = residentSession?.user?.id ?? null;

  useEffect(() => {
    if (!authReady || !residentUid) return;

    setPublicLoading(true);
    setPublicError('');

    const unsubscribe = subscribeToCitizenReports(
      residentUid,
      (reports) => {
        setPublicReports(Array.isArray(reports) ? reports : []);
        setPublicLoading(false);
        setPublicError('');
      },
      (err) => {
        setPublicLoading(false);
        setPublicError(
          formatFirebaseErrorMessage(
            err,
            'Unable to sync road reports from server.'
          )
        );
      }
    );

    return unsubscribe;
  }, [authReady, residentUid, listenerKey]);

  const handleReportCreated = (newReport: PublicRoadReport) => {
    if (!newReport || !newReport.id) return;
    setPublicReports((prev) => {
      const safePrev = Array.isArray(prev) ? prev : [];
      return safePrev.some((r) => r.id === newReport.id)
        ? safePrev
        : [newReport, ...safePrev];
    });
  };

  const handleResidentSignOut = async () => {
    await signOutFirebaseSession().catch(() => undefined);
    setResidentSession(null);
    setPublicReports([]);
    setPublicError('');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: Brand wordmark — Concise links — 1 Primary portal link */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <a
            href="/app"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            SadakSetu
          </a>

          <nav aria-label="Portal links" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="/" className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900">
              Portal Home
            </a>
            <a
              href="/app"
              className="whitespace-nowrap shrink-0 text-blue-700 font-semibold underline underline-offset-8"
            >
              Public App
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <a
              href="/dashboard"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Department Web</span>
            </a>
          </div>
        </div>
      </header>

      <main>
        <FirebaseErrorBoundary>
          {!authReady ? (
            <div className="mx-auto max-w-5xl px-4 py-12">
              <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            </div>
          ) : residentSession?.user ? (
            <PublicMobileApp
              residentUser={residentSession.user}
              authToken={residentSession.token}
              reports={Array.isArray(publicReports) ? publicReports : []}
              loading={publicLoading}
              error={publicError}
              onRetryLoad={() => setListenerKey((k) => k + 1)}
              onReportCreated={handleReportCreated}
              onSignOut={handleResidentSignOut}
            />
          ) : (
            <PublicAuthGate
              onAuthenticated={(session) => {
                if (session?.user?.id) {
                  setResidentSession(session);
                }
              }}
            />
          )}
        </FirebaseErrorBoundary>
      </main>
    </div>
  );
}
