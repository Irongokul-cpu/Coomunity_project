import React, { useMemo, useState } from 'react';
import {
  Camera,
  ChevronRight,
  Compass,
  FileText,
  Home,
  LogOut,
  MapPin,
  Plus,
} from 'lucide-react';
import type { AuthenticatedUser } from '../../shared/authSchema';
import { INDIAN_CITIES } from '../../shared/indiaGeography';
import {
  ISSUE_TYPE_LABELS,
  type PublicRoadReport,
} from '../../shared/schema';
import {
  formatLocalDateTime,
  formatRelativeTime,
  haversineDistanceMeters,
} from '../../shared/reportLogic';
import { SeverityBadge, StatusBadge } from '../../shared-ui/CivicBadges';
import { ReportPhoto } from '../../shared-ui/ReportPhoto';
import { IndiaInteractiveMap } from '../../shared-ui/IndiaInteractiveMap';
import { NewReportWizard } from './NewReportWizard';
import { PublicReportDetail } from './PublicReportDetail';

export type PublicTab = 'home' | 'report' | 'nearby' | 'my_reports';

interface PublicMobileAppProps {
  residentUser: AuthenticatedUser;
  authToken: string;
  reports: PublicRoadReport[];
  loading: boolean;
  error: string;
  onRetryLoad: () => void;
  onReportCreated: (report: PublicRoadReport) => void;
  onSignOut: () => void;
}

export function PublicMobileApp({
  residentUser,
  authToken,
  reports,
  loading,
  error,
  onRetryLoad,
  onReportCreated,
  onSignOut,
}: PublicMobileAppProps) {
  const reporterId = residentUser.id;
  const [activeTab, setActiveTab] = useState<PublicTab>('home');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [nearbyCity, setNearbyCity] = useState<string>('Bengaluru');
  const [nearbyGps, setNearbyGps] = useState<{ lat: number; lng: number } | null>(null);
  const [nearbyMessage, setNearbyMessage] = useState<string>('');
  const [showSampleMyReports, setShowSampleMyReports] = useState<boolean>(true);

  const myOwnReports = useMemo(
    () => reports.filter((r) => r.reporterId === reporterId),
    [reports, reporterId]
  );

  const displayedMyReports = useMemo(() => {
    if (showSampleMyReports) {
      return reports.filter(
        (r) => r.reporterId === reporterId || r.reporterId === 'demo-resident-01'
      );
    }
    return myOwnReports;
  }, [reports, reporterId, myOwnReports, showSampleMyReports]);

  const nearbyCenter = useMemo(() => {
    if (nearbyGps) return nearbyGps;
    const preset = INDIAN_CITIES.find((c) => c.city === nearbyCity) ?? INDIAN_CITIES[2];
    return { lat: preset.lat, lng: preset.lng };
  }, [nearbyGps, nearbyCity]);

  const nearbyReports = useMemo(() => {
    return reports
      .filter((r) => r.location.latitude !== null && r.location.longitude !== null)
      .map((r) => ({
        report: r,
        distanceKm:
          haversineDistanceMeters(
            nearbyCenter.lat,
            nearbyCenter.lng,
            r.location.latitude!,
            r.location.longitude!
          ) / 1000,
      }))
      .filter((item) => item.distanceKm <= 45)
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [reports, nearbyCenter]);

  const activeDetailReport = useMemo(
    () => reports.find((r) => r.id === selectedReportId) ?? null,
    [reports, selectedReportId]
  );

  const handleFindNearbyGps = () => {
    if (!('geolocation' in navigator)) {
      setNearbyMessage('GPS unavailable; showing reports near selected city.');
      return;
    }
    setNearbyMessage('Checking current location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setNearbyGps({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setNearbyMessage('Showing reports within 45 km of your current location.');
      },
      () => {
        setNearbyMessage('Location permission declined; showing reports near selected city.');
      },
      { timeout: 7000 }
    );
  };

  return (
    <div className="pb-20 md:pb-8">
      {/* Responsive container: expands cleanly on desktop, ergonomic touch layout on mobile */}
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
        {/* Sub-navigation on tablet/desktop */}
        <div className="mb-5 hidden md:flex items-center justify-between gap-4 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { id: 'home', label: 'Home' },
                { id: 'report', label: 'Report a road issue' },
                { id: 'nearby', label: 'Reports nearby' },
                { id: 'my_reports', label: `My reports (${displayedMyReports.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSelectedReportId(null);
                  setActiveTab(tab.id);
                }}
                className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id && !selectedReportId
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <p className="text-xs text-slate-600">
              Signed in as <span className="font-semibold text-slate-900">{residentUser.displayName}</span>
            </p>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>

        {/* Compact Mobile Account Bar */}
        <div className="mb-4 flex md:hidden items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
          <p className="text-xs text-slate-600 truncate">
            Resident: <span className="font-semibold text-slate-900">{residentUser.displayName}</span>
          </p>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>

        {/* Detail view takes precedence when selected */}
        {activeDetailReport ? (
          <PublicReportDetail
            report={activeDetailReport}
            onBack={() => setSelectedReportId(null)}
          />
        ) : activeTab === 'report' ? (
          <NewReportWizard
            reporterId={reporterId}
            reporterName={residentUser.displayName}
            authToken={authToken}
            onCancel={() => setActiveTab('home')}
            onSubmitted={(newReport) => {
              onReportCreated(newReport);
            }}
          />
        ) : activeTab === 'nearby' ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Reports nearby</h2>
                <p className="text-xs text-slate-600">
                  {nearbyMessage || `Showing civic road reports within 45 km of ${nearbyGps ? 'your GPS' : nearbyCity}.`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Select city for nearby reports"
                  value={nearbyCity}
                  onChange={(e) => {
                    setNearbyGps(null);
                    setNearbyCity(e.target.value);
                    setNearbyMessage('');
                  }}
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
                >
                  {INDIAN_CITIES.map((c) => (
                    <option key={c.city} value={c.city}>
                      {c.city}, {c.state}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleFindNearbyGps}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Compass className="h-4 w-4 text-blue-700" aria-hidden="true" />
                  <span>Use my GPS</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <IndiaInteractiveMap
                  reports={nearbyReports.map((i) => i.report)}
                  focusCoords={nearbyCenter}
                  onSelectReport={(id) => setSelectedReportId(id)}
                  onInspectReport={(id) => setSelectedReportId(id)}
                  heightClass="h-[360px] lg:h-[460px]"
                  emptyMessage={`No reports found within 45 km of ${nearbyCity}.`}
                />
              </div>

              <div className="space-y-3 lg:col-span-5">
                {nearbyReports.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
                    <MapPin className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
                    <p className="mt-2 text-sm font-semibold text-slate-900">
                      No nearby reports in {nearbyCity}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      Choose another city above or submit a new report if you spot a road hazard.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('report')}
                      className="mt-4 min-h-[44px] rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      Report a road issue
                    </button>
                  </div>
                ) : (
                  nearbyReports.map(({ report, distanceKm }) => (
                    <button
                      key={report.id}
                      type="button"
                      onClick={() => setSelectedReportId(report.id)}
                      className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-left hover:border-blue-300"
                    >
                      <ReportPhoto
                        src={report.photoUrl}
                        alt={ISSUE_TYPE_LABELS[report.issueType]}
                        className="h-16 w-20 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {ISSUE_TYPE_LABELS[report.issueType]}
                          </span>
                          <span className="font-mono text-xs text-slate-500 shrink-0">
                            {distanceKm.toFixed(1)} km
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600 truncate">
                          {report.location.address || report.location.landmark} · {report.location.city}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <SeverityBadge severity={report.severity} compact />
                          <StatusBadge status={report.status} />
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : activeTab === 'my_reports' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">My reports</h2>
                <p className="text-xs text-slate-600">
                  Track status updates from submission to field repair.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={showSampleMyReports}
                    onChange={(e) => setShowSampleMyReports(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Include demo resident samples</span>
                </label>
                <button
                  type="button"
                  onClick={() => setActiveTab('report')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>New report</span>
                </button>
              </div>
            </div>

            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
                ))}
              </div>
            ) : error ? (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center">
                <p className="text-sm font-semibold text-red-900">{error}</p>
                <button
                  type="button"
                  onClick={onRetryLoad}
                  className="mt-3 min-h-[44px] rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white"
                >
                  Retry loading
                </button>
              </div>
            ) : displayedMyReports.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
                <FileText className="mx-auto h-9 w-9 text-slate-400" aria-hidden="true" />
                <p className="mt-2 text-base font-semibold text-slate-900">
                  You have not submitted any reports yet
                </p>
                <p className="mt-1 text-xs text-slate-600 max-w-sm mx-auto">
                  Spotted a pothole, broken manhole, or flooded road? Submit a report in under a minute.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('report')}
                  className="mt-4 min-h-[48px] rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Report a road issue
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {displayedMyReports.map((report) => (
                  <button
                    key={report.id}
                    type="button"
                    onClick={() => setSelectedReportId(report.id)}
                    className="flex w-full items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-left hover:border-blue-300 transition-colors"
                  >
                    <ReportPhoto
                      src={report.photoUrl}
                      alt={ISSUE_TYPE_LABELS[report.issueType]}
                      className="h-20 w-24 rounded-xl object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-600">
                          {report.id}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {formatLocalDateTime(report.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-sm font-bold text-slate-900 truncate">
                        {ISSUE_TYPE_LABELS[report.issueType]}
                      </p>
                      <p className="text-xs text-slate-600 truncate">
                        {report.location.address || report.location.landmark || 'Pinned location'}
                        {report.location.city ? ` · ${report.location.city}` : ''}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <SeverityBadge severity={report.severity} compact />
                        <StatusBadge status={report.status} />
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* HOME SCREEN */
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Primary Action + How It Works */}
            <div className="space-y-5 lg:col-span-7">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
                <p className="text-xs font-semibold text-blue-700">
                  Public Road &amp; Waterlogging Reporting
                </p>
                <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 text-balance">
                  Help keep Indian roads safe and drainable
                </h1>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-xl">
                  Report potholes, waterlogging, broken manholes, or road obstructions in four quick steps so local road safety teams can inspect and schedule repairs.
                </p>

                <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => setActiveTab('report')}
                    className="flex min-h-[52px] items-center justify-center gap-2.5 rounded-xl bg-blue-700 px-6 py-3.5 text-base font-semibold text-white hover:bg-blue-800 shadow-xs"
                  >
                    <Camera className="h-5 w-5" aria-hidden="true" />
                    <span>Report a road issue</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('nearby')}
                    className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <MapPin className="h-4 w-4 text-slate-600" aria-hidden="true" />
                    <span>View reports nearby</span>
                  </button>
                </div>
              </div>

              {/* What happens after you submit */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <h2 className="text-base font-bold text-slate-900">
                  What happens after you submit
                </h2>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <p className="font-mono text-xs font-semibold text-blue-700">01</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      Logged &amp; verified
                    </p>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Your photo, severity, and confirmed road location receive a unique reference number immediately.
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-xs font-semibold text-blue-700">02</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      Triaged by safety staff
                    </p>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Engineers review high-risk hazards first and assign the nearest road or drainage squad.
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-xs font-semibold text-blue-700">03</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      Track progress live
                    </p>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Follow every stage—Submitted, Under review, Assigned, In progress, and Resolved—in My reports.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Recent Submissions & Nearby Quick Link */}
            <div className="space-y-5 lg:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">
                    Your recent submissions
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('my_reports')}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    View all
                  </button>
                </div>

                <div className="mt-3 divide-y divide-slate-100">
                  {displayedMyReports.slice(0, 3).map((report) => (
                    <button
                      key={report.id}
                      type="button"
                      onClick={() => setSelectedReportId(report.id)}
                      className="flex w-full items-center gap-3 py-3 text-left hover:bg-slate-50/70"
                    >
                      <ReportPhoto
                        src={report.photoUrl}
                        alt={ISSUE_TYPE_LABELS[report.issueType]}
                        className="h-14 w-16 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {ISSUE_TYPE_LABELS[report.issueType]}
                          </span>
                          <span className="text-[11px] text-slate-500 shrink-0">
                            {formatRelativeTime(report.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 truncate">
                          {report.location.city || report.location.address}
                        </p>
                        <div className="mt-1.5 flex items-center gap-2">
                          <StatusBadge status={report.status} />
                          {report.isDemoSeed && (
                            <span className="text-[11px] text-slate-400">Sample</span>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                    </button>
                  ))}
                  {displayedMyReports.length === 0 && (
                    <p className="py-4 text-xs text-slate-500">
                      No submissions yet. Tap &ldquo;Report a road issue&rdquo; to file your first report.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Bottom Thumb-Zone Navigation Bar (< 768px, 64px height = ~7.5% of 844px) */}
      <nav
        aria-label="Public mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-4 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
      >
        {(
          [
            { id: 'home', label: 'Home', icon: Home },
            { id: 'report', label: 'Report', icon: Camera },
            { id: 'nearby', label: 'Nearby', icon: MapPin },
            { id: 'my_reports', label: 'My Reports', icon: FileText },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id && !selectedReportId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedReportId(null);
                setActiveTab(item.id);
              }}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                isActive ? 'text-blue-700' : 'text-slate-600'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
