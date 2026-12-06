import React, { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { Smartphone } from 'lucide-react';
import type { AuthSession } from '../shared/authSchema';
import type { RoadReport } from '../shared/schema';
import { fetchHealth, fetchStaffReports } from './api';
import { StaffAuthGate } from './components/StaffAuthGate';
import { StaffDashboard } from './components/StaffDashboard';

export default function WebDashboardApp() {
  const [staffSession, setStaffSession] = useState<AuthSession | null>(null);
  const [staffReports, setStaffReports] = useState<RoadReport[]>([]);
  const [staffLoading, setStaffLoading] = useState<boolean>(false);
  const [staffError, setStaffError] = useState<string>('');

  const [staffSetupRequired, setStaffSetupRequired] = useState<boolean>(false);
  const [staffPasscodeConfigured, setStaffPasscodeConfigured] = useState<boolean>(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState<boolean>(false);

  const googleMapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const refreshHealth = useCallback(() => {
    fetchHealth()
      .then((h) => {
        setStaffSetupRequired(h.staffSetupRequired);
        setStaffPasscodeConfigured(h.staffPasscodeConfigured);
      })
      .catch(() => {
        // Handled by auth / data fetch states
      });
  }, []);

  useEffect(() => {
    refreshHealth();
  }, [refreshHealth]);

  const loadStaff = useCallback(async (token: string) => {
    setStaffLoading(true);
    setStaffError('');
    try {
      const data = await fetchStaffReports(token);
      setStaffReports(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load staff reports.';
      if (msg.toLowerCase().includes('session') || msg.toLowerCase().includes('sign-in')) {
        setStaffSession(null);
      }
      setStaffError(msg);
    } finally {
      setStaffLoading(false);
    }
  }, []);

  useEffect(() => {
    if (staffSession?.token) {
      loadStaff(staffSession.token);
    }
  }, [staffSession?.token, loadStaff]);

  const handleStaffReportUpdated = (updated: RoadReport) => {
    setStaffReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  };

  const handleStaffSignOut = () => {
    setStaffSession(null);
    setStaffReports([]);
    setStaffError('');
    refreshHealth();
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
        {staffSession ? (
          <StaffDashboard
            reports={staffReports}
            loading={staffLoading}
            error={staffError}
            staffToken={staffSession.token}
            staffUser={staffSession.user}
            onRetryLoad={() => loadStaff(staffSession.token)}
            onReportUpdated={handleStaffReportUpdated}
            onSignOut={handleStaffSignOut}
          />
        ) : (
          <StaffAuthGate
            setupRequired={staffSetupRequired}
            passcodeConfigured={staffPasscodeConfigured}
            onAuthenticated={(session) => setStaffSession(session)}
            onSetupComplete={() => setStaffSetupRequired(false)}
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
