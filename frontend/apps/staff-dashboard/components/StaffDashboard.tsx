import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CopyCheck,
  LogOut,
  Map as MapIcon,
  List as ListIcon,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  Columns2,
  X,
} from 'lucide-react';
import type { AuthenticatedUser } from '../../../../shared/authSchema';
import {
  ISSUE_TYPE_LABELS,
  IssueTypeValues,
  REPORT_STATUS_LABELS,
  ReportStatusValues,
  SEVERITY_META,
  SeverityValues,
  type IssueType,
  type ReportStatus,
  type RoadReport,
  type Severity,
} from '../../../../shared/schema';
import {
  computeDashboardSummary,
  evaluateLocationQuality,
  filterReports,
  formatLocalDateTime,
  sortReportsByPriorityAndDate,
  type ReportFilterCriteria,
} from '../../../../shared/reportLogic';
import { SeverityBadge, StatusBadge } from '../../../shared/components/CivicBadges';
import { ReportPhoto } from '../../../shared/components/ReportPhoto';
import { IndiaInteractiveMap } from '../../../shared/components/IndiaInteractiveMap';
import {
  deleteRoadReportAsStaff,
  formatFirebaseErrorMessage,
} from '../api';
import { StaffMembersModal } from './StaffMembersModal';
import { StaffReportInspector } from './StaffReportInspector';

interface StaffDashboardProps {
  reports: RoadReport[];
  loading: boolean;
  error: string;
  staffToken: string;
  staffUser: AuthenticatedUser;
  onRetryLoad: () => void;
  onReportUpdated: (updated: RoadReport) => void;
  onReportDeleted?: (deletedId: string) => void;
  onSignOut: () => void;
}

const DEFAULT_FILTERS: ReportFilterCriteria = {
  search: '',
  status: 'all',
  severity: 'all',
  issueType: 'all',
  state: 'all',
  city: 'all',
  dateRange: 'all',
  onlyFlaggedQuality: false,
  onlyDuplicates: false,
};

export function StaffDashboard({
  reports = [],
  loading,
  error,
  staffToken,
  staffUser,
  onRetryLoad,
  onReportUpdated,
  onReportDeleted,
  onSignOut,
}: StaffDashboardProps) {
  const safeReports = useMemo(
    () => (Array.isArray(reports) ? reports : []),
    [reports]
  );
  const [filters, setFilters] = useState<ReportFilterCriteria>(DEFAULT_FILTERS);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [layoutView, setLayoutView] = useState<'split' | 'list' | 'map'>('split');
  const [manageMembersOpen, setManageMembersOpen] = useState<boolean>(false);
  const [reportPendingDelete, setReportPendingDelete] = useState<RoadReport | null>(null);
  const [deletingReport, setDeletingReport] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string>('');

  const handleConfirmDelete = async () => {
    if (!reportPendingDelete) return;
    setDeleteError('');
    setDeletingReport(true);
    try {
      await deleteRoadReportAsStaff(reportPendingDelete.id);
      if (onReportDeleted) {
        onReportDeleted(reportPendingDelete.id);
      }
      if (selectedReportId === reportPendingDelete.id) {
        setSelectedReportId(null);
      }
      setReportPendingDelete(null);
    } catch (err) {
      setDeleteError(
        formatFirebaseErrorMessage(err, 'Unable to delete report from queue.')
      );
    } finally {
      setDeletingReport(false);
    }
  };

  const summary = useMemo(() => computeDashboardSummary(safeReports), [safeReports]);

  const availableStates = useMemo(() => {
    const set = new Set(safeReports.map((r) => r.location.state).filter(Boolean));
    return Array.from(set).sort();
  }, [safeReports]);

  const availableCities = useMemo(() => {
    const set = new Set(
      safeReports
        .filter((r) => !filters.state || filters.state === 'all' || r.location.state === filters.state)
        .map((r) => r.location.city)
        .filter(Boolean)
    );
    return Array.from(set).sort();
  }, [safeReports, filters.state]);

  const filteredReports = useMemo(() => {
    const matched = filterReports(safeReports, filters);
    return sortReportsByPriorityAndDate(matched);
  }, [safeReports, filters]);

  const activeInspectorReport = useMemo(
    () => safeReports.find((r) => r.id === selectedReportId) ?? null,
    [safeReports, selectedReportId]
  );

  const hasActiveFilters =
    Boolean(filters.search) ||
    filters.status !== 'all' ||
    filters.severity !== 'all' ||
    filters.issueType !== 'all' ||
    filters.state !== 'all' ||
    filters.city !== 'all' ||
    filters.dateRange !== 'all' ||
    Boolean(filters.onlyFlaggedQuality) ||
    Boolean(filters.onlyDuplicates);

  const resetFilters = () => setFilters(DEFAULT_FILTERS);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 space-y-5">
      {/* Staff Identity & Session Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <ShieldCheck className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
          <span>
            Signed in as <span className="font-semibold text-slate-900">{staffUser.displayName}</span>
          </span>
          {staffUser.departmentUnit && (
            <>
              <span aria-hidden="true">·</span>
              <span>{staffUser.departmentUnit}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-mono text-slate-500">{staffUser.identifier}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {staffUser.isAdmin && (
            <button
              type="button"
              onClick={() => setManageMembersOpen(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap shrink-0"
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Manage staff access</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out of staff portal</span>
          </button>
        </div>
      </div>

      {manageMembersOpen && (
        <StaffMembersModal
          staffToken={staffToken}
          currentStaffId={staffUser.id}
          onClose={() => setManageMembersOpen(false)}
        />
      )}

      {/* Operational KPI Strip */}
      <section aria-label="Operational summary">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Total reports</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {summary.total}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {summary.needsAttentionLocation} location checks
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setFilters((f) => ({
                ...DEFAULT_FILTERS,
                status: f.status === 'submitted' ? 'all' : 'submitted',
              }))
            }
            className={`rounded-xl border p-4 text-left transition-colors ${
              filters.status === 'submitted'
                ? 'border-blue-600 bg-blue-50/50'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <p className="text-xs font-medium text-slate-500">New / unreviewed</p>
            <p className="mt-1 font-mono text-2xl font-bold text-blue-700 tabular-nums">
              {summary.newUnreviewed}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">Awaiting triage</p>
          </button>

          <button
            type="button"
            onClick={() =>
              setFilters((f) => ({
                ...DEFAULT_FILTERS,
                severity: f.severity === 'critical' ? 'all' : 'critical',
              }))
            }
            className={`rounded-xl border p-4 text-left transition-colors ${
              filters.severity === 'critical'
                ? 'border-red-600 bg-red-50/50'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <p className="text-xs font-medium text-slate-500">High &amp; critical</p>
            <p className="mt-1 font-mono text-2xl font-bold text-red-700 tabular-nums">
              {summary.highAndCritical}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {summary.bySeverity.critical} critical · {summary.bySeverity.high} high
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setFilters((f) => ({
                ...DEFAULT_FILTERS,
                status: f.status === 'in_progress' ? 'all' : 'in_progress',
              }))
            }
            className={`rounded-xl border p-4 text-left transition-colors ${
              filters.status === 'in_progress'
                ? 'border-amber-600 bg-amber-50/50'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <p className="text-xs font-medium text-slate-500">Assigned / active</p>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
              {summary.inProgress}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {summary.byStatus.assigned} assigned · {summary.byStatus.in_progress} in progress
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setFilters((f) => ({
                ...DEFAULT_FILTERS,
                status: f.status === 'resolved' ? 'all' : 'resolved',
              }))
            }
            className={`col-span-2 sm:col-span-1 rounded-xl border p-4 text-left transition-colors ${
              filters.status === 'resolved'
                ? 'border-emerald-600 bg-emerald-50/50'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <p className="text-xs font-medium text-slate-500">Resolved &amp; closed</p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
              {summary.resolved}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {summary.duplicateFlagged} duplicate-flagged
            </p>
          </button>
        </div>

        {/* Purposeful Workload Distribution Strip */}
        {summary.total > 0 && (
          <div className="mt-3 flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                Severity workload
              </span>
              <div
                className="flex h-2.5 w-48 sm:w-64 overflow-hidden rounded-sm bg-slate-100"
                role="img"
                aria-label={`Severity distribution: ${summary.bySeverity.critical} critical, ${summary.bySeverity.high} high, ${summary.bySeverity.moderate} moderate, ${summary.bySeverity.low} low`}
              >
                {summary.bySeverity.critical > 0 && (
                  <div
                    className="bg-red-700"
                    style={{ width: `${(summary.bySeverity.critical / summary.total) * 100}%` }}
                  />
                )}
                {summary.bySeverity.high > 0 && (
                  <div
                    className="bg-orange-600"
                    style={{ width: `${(summary.bySeverity.high / summary.total) * 100}%` }}
                  />
                )}
                {summary.bySeverity.moderate > 0 && (
                  <div
                    className="bg-amber-500"
                    style={{ width: `${(summary.bySeverity.moderate / summary.total) * 100}%` }}
                  />
                )}
                {summary.bySeverity.low > 0 && (
                  <div
                    className="bg-slate-400"
                    style={{ width: `${(summary.bySeverity.low / summary.total) * 100}%` }}
                  />
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
              <span>Potholes: {summary.byIssueType.pothole}</span>
              <span>Damaged road: {summary.byIssueType.damaged_road}</span>
              <span>Waterlogging: {summary.byIssueType.waterlogging}</span>
              <span>Manholes: {summary.byIssueType.broken_manhole}</span>
              <span>Obstructions: {summary.byIssueType.road_obstruction}</span>
            </div>
          </div>
        )}
      </section>

      {/* Search & Filter Toolbar */}
      <section aria-label="Filter reports" className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search reports by ID, road, landmark, city, or comment"
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              placeholder="Search ID, street, landmark, city, or team..."
              className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by status"
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value as ReportStatus | 'all' }))}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
          >
            <option value="all">All statuses</option>
            {ReportStatusValues.map((st) => (
              <option key={st} value={st}>
                {REPORT_STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by severity"
            value={filters.severity}
            onChange={(e) => setFilters((f) => ({ ...f, severity: e.target.value as Severity | 'all' }))}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
          >
            <option value="all">All severities</option>
            {SeverityValues.map((sev) => (
              <option key={sev} value={sev}>
                {SEVERITY_META[sev].label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by issue type"
            value={filters.issueType}
            onChange={(e) => setFilters((f) => ({ ...f, issueType: e.target.value as IssueType | 'all' }))}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
          >
            <option value="all">All issue types</option>
            {IssueTypeValues.map((type) => (
              <option key={type} value={type}>
                {ISSUE_TYPE_LABELS[type]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by state"
            value={filters.state}
            onChange={(e) => setFilters((f) => ({ ...f, state: e.target.value, city: 'all' }))}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
          >
            <option value="all">All states</option>
            {availableStates.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by city"
            value={filters.city}
            onChange={(e) => setFilters((f) => ({ ...f, city: e.target.value }))}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
          >
            <option value="all">All cities</option>
            {availableCities.map((ct) => (
              <option key={ct} value={ct}>
                {ct}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by date range"
            value={filters.dateRange}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                dateRange: e.target.value as ReportFilterCriteria['dateRange'],
              }))
            }
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
          >
            <option value="all">Any time</option>
            <option value="24h">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setFilters((f) => ({ ...f, onlyFlaggedQuality: !f.onlyFlaggedQuality }))
              }
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                filters.onlyFlaggedQuality
                  ? 'border-orange-400 bg-orange-50 text-orange-900'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Uncertain / missing location ({summary.needsAttentionLocation})</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setFilters((f) => ({ ...f, onlyDuplicates: !f.onlyDuplicates }))
              }
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                filters.onlyDuplicates
                  ? 'border-amber-400 bg-amber-50 text-amber-900'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <CopyCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Potential duplicates ({summary.duplicateFlagged})</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear filters</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              Showing {filteredReports.length} of {reports.length}
            </span>
            <div className="flex items-center rounded-lg bg-slate-100 p-0.5">
              {(
                [
                  { id: 'split', label: 'Split', icon: Columns2 },
                  { id: 'list', label: 'List', icon: ListIcon },
                  { id: 'map', label: 'Map', icon: MapIcon },
                ] as const
              ).map((mode) => {
                const Icon = mode.icon;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setLayoutView(mode.id)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      layoutView === mode.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Main Workspace: Reports List + Coordinated India Map + Inspector */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-6 h-[480px] animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="lg:col-span-6 h-[480px] animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-semibold text-red-900">{error}</p>
          <button
            type="button"
            onClick={onRetryLoad}
            className="mt-3 rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white"
          >
            Retry loading department queue
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
          {/* Reports List Column */}
          {layoutView !== 'map' && (
            <div
              className={`${
                activeInspectorReport
                  ? 'lg:col-span-5'
                  : layoutView === 'list'
                    ? 'lg:col-span-12'
                    : 'lg:col-span-6'
              } rounded-xl border border-slate-200 bg-white overflow-hidden`}
            >
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Reports queue</h2>
                <span className="text-xs text-slate-500">Sorted by severity &amp; recency</span>
              </div>

              {filteredReports.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-sm font-semibold text-slate-900">
                    No reports match these filters
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Try clearing one or more filters or broadening your search term.
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="mt-3 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Reset all filters
                    </button>
                  )}
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
                  {filteredReports.map((report) => {
                    const isSelected = report.id === selectedReportId;
                    const q = evaluateLocationQuality(report.location);
                    return (
                      <li
                        key={report.id}
                        className={`group relative flex items-center justify-between transition-colors ${
                          isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedReportId(report.id)}
                          className="flex min-w-0 flex-1 items-start gap-3 p-3.5 text-left"
                        >
                          <ReportPhoto
                            src={report.photoUrl}
                            alt={`${ISSUE_TYPE_LABELS[report.issueType]} ${report.id}`}
                            className="h-16 w-20 rounded-md border border-slate-200 object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-xs font-semibold text-slate-700">
                                {report.id}
                              </span>
                              <span className="text-[11px] text-slate-500 tabular-nums">
                                {formatLocalDateTime(report.createdAt)}
                              </span>
                            </div>

                            <p className="mt-0.5 text-sm font-bold text-slate-900 truncate">
                              {ISSUE_TYPE_LABELS[report.issueType]}
                            </p>

                            <p className="text-xs text-slate-600 truncate">
                              {report.location.address || report.location.landmark || 'Address unavailable'}
                              {report.location.city ? ` · ${report.location.city}` : ''}
                              {report.location.state ? `, ${report.location.state}` : ''}
                            </p>

                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <SeverityBadge severity={report.severity} compact />
                              <StatusBadge status={report.status} />
                              {report.duplicateCandidateIds.length > 0 && (
                                <span
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800"
                                  title="Potential duplicate nearby"
                                >
                                  <CopyCheck className="h-3 w-3" aria-hidden="true" />
                                  Duplicate check
                                </span>
                              )}
                              {(q.isMissing || q.isUncertain) && (
                                <span
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-orange-800"
                                  title="Missing or uncertain location"
                                >
                                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                  Location check
                                </span>
                              )}
                            </div>
                          </div>
                        </button>

                        <div className="pr-3 pl-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReportPendingDelete(report);
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700 transition-colors"
                            title={`Delete report ${report.id}`}
                            aria-label={`Delete report ${report.id}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* India Map Column */}
          {layoutView !== 'list' && !activeInspectorReport && (
            <div className={layoutView === 'map' ? 'lg:col-span-12' : 'lg:col-span-6'}>
              <IndiaInteractiveMap
                reports={filteredReports}
                selectedReportId={selectedReportId}
                onSelectReport={(id) => setSelectedReportId(id)}
                onInspectReport={(id) => setSelectedReportId(id)}
                heightClass="h-[560px]"
                onResetFilters={hasActiveFilters ? resetFilters : undefined}
              />
            </div>
          )}

          {/* Active Inspector Column alongside List */}
          {activeInspectorReport && (
            <div className={layoutView === 'map' ? 'lg:col-span-12' : 'lg:col-span-7'}>
              <StaffReportInspector
                key={activeInspectorReport.id}
                report={activeInspectorReport}
                allReports={reports}
                staffToken={staffToken}
                staffUser={staffUser}
                onClose={() => setSelectedReportId(null)}
                onUpdated={onReportUpdated}
                onDeleted={(deletedId) => {
                  onReportDeleted?.(deletedId);
                  setSelectedReportId(null);
                }}
                onSelectCandidate={(dupId) => setSelectedReportId(dupId)}
              />
            </div>
          )}
        </div>
      )}

      {/* Delete Report Confirmation Modal */}
      {reportPendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-report-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <div className="relative w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100 text-red-700 shrink-0">
                  <Trash2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="delete-report-modal-title" className="text-base font-bold text-slate-900">
                    Delete report from queue?
                  </h3>
                  <p className="font-mono text-xs font-semibold text-slate-600">
                    {reportPendingDelete.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReportPendingDelete(null);
                  setDeleteError('');
                }}
                disabled={deletingReport}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close dialog"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs space-y-1">
              <p className="font-semibold text-slate-900">
                {ISSUE_TYPE_LABELS[reportPendingDelete.issueType]} · {reportPendingDelete.severity.toUpperCase()}
              </p>
              <p className="text-slate-600">
                {reportPendingDelete.location.address || reportPendingDelete.location.landmark || 'Location not specified'}
                {reportPendingDelete.location.city ? `, ${reportPendingDelete.location.city}` : ''}
              </p>
              <p className="text-[11px] text-slate-500">
                Submitted {formatLocalDateTime(reportPendingDelete.createdAt)}
              </p>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to permanently delete this report from the operations queue? This removes the report record, attached photographs, internal staff notes, and audit activity.
            </p>

            {deleteError && (
              <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-2.5 text-xs font-medium text-red-800">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={deletingReport}
                onClick={() => {
                  setReportPendingDelete(null);
                  setDeleteError('');
                }}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingReport}
                onClick={handleConfirmDelete}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60 shadow-xs"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{deletingReport ? 'Deleting report...' : 'Delete report'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
