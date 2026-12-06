import React, { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { Shield } from 'lucide-react';
import type { AuthSession } from '../shared/authSchema';
import type { PublicRoadReport } from '../shared/schema';
import { fetchPublicReports } from './api';
import { PublicAuthGate } from './components/PublicAuthGate';
import { PublicMobileApp } from './components/PublicMobileApp';

export default function MobileApp() {
  const [residentSession, setResidentSession] = useState<AuthSession | null>(null);
  const [publicReports, setPublicReports] = useState<PublicRoadReport[]>([]);
  const [publicLoading, setPublicLoading] = useState<boolean>(false);
  const [publicError, setPublicError] = useState<string>('');
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState<boolean>(false);

  const googleMapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const loadPublic = useCallback(async (token: string) => {
    setPublicLoading(true);
    setPublicError('');
    try {
      const data = await fetchPublicReports(token);
      setPublicReports(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load road reports.';
      if (msg.toLowerCase().includes('session') || msg.toLowerCase().includes('sign-in')) {
        setResidentSession(null);
      }
      setPublicError(msg);
    } finally {
      setPublicLoading(false);
    }
  }, []);

  useEffect(() => {
    if (residentSession?.token) {
      loadPublic(residentSession.token);
    }
  }, [residentSession?.token, loadPublic]);

  const handleReportCreated = (newReport: PublicRoadReport) => {
    setPublicReports((prev) => [newReport, ...prev]);
  };

  const handleResidentSignOut = () => {
    setResidentSession(null);
    setPublicReports([]);
    setPublicError('');
  };

  const content = (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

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
        {residentSession ? (
          <PublicMobileApp
            residentUser={residentSession.user}
            authToken={residentSession.token}
            reports={publicReports}
            loading={publicLoading}
            error={publicError}
            onRetryLoad={() => loadPublic(residentSession.token)}
            onReportCreated={handleReportCreated}
            onSignOut={handleResidentSignOut}
          />
        ) : (
          <PublicAuthGate
            onAuthenticated={(session) => setResidentSession(session)}
          />
        )}
      </main>
    </div>
  );

  if (googleMapsApiKey) {
    return (
      <APIProvider
        apiKey={googleMapsApiKey}
        libraries={['marker']}
        language="en"
        region="IN"
      >
        {content}
      </APIProvider>
    );
  }

  return content;
}
