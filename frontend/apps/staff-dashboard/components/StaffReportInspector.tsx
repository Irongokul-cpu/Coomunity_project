import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CopyCheck,
  Lock,
  MapPin,
  MessageSquare,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEPARTMENT_TEAMS,
  ISSUE_TYPE_LABELS,
  LOCATION_SOURCE_LABELS,
  REPORT_STATUS_LABELS,
  ReportStatusValues,
  type ActivityEntry,
  type InternalNote,
  type ReportStatus,
  type RoadReport,
} from '../../../../shared/schema';
import type { AuthenticatedUser } from '../../../../shared/authSchema';
import {
  evaluateLocationQuality,
  formatLocalDateTime,
} from '../../../../shared/reportLogic';
import {
  deleteRoadReportAsStaff,
  fetchReportDetailsForStaff,
  formatFirebaseErrorMessage,
  updateRoadReportAsStaff,
} from '../api';
import { SeverityBadge, StatusBadge } from '../../../shared/components/CivicBadges';
import { ReportPhoto } from '../../../shared/components/ReportPhoto';
import { IndiaInteractiveMap } from '../../../shared/components/IndiaInteractiveMap';

interface StaffReportInspectorProps {
  report: RoadReport;
  allReports: RoadReport[];
  staffToken: string;
  staffUser: AuthenticatedUser;
  onClose: () => void;
  onUpdated: (updated: RoadReport) => void;
  onDeleted?: (reportId: string) => void;
  onSelectCandidate: (reportId: string) => void;
}

export function StaffReportInspector({
  report,
  allReports,
  staffUser,
  onClose,
  onUpdated,
  onDeleted,
  onSelectCandidate,
}: StaffReportInspectorProps) {
  const [status, setStatus] = useState<ReportStatus>(report.status);
  const [assignedTeam, setAssignedTeam] = useState<string>(report.assignedTeam ?? '');
  const [staffName, setStaffName] = useState<string>(staffUser.displayName);
  const [internalNote, setInternalNote] = useState<string>('');
  const [internalNotes, setInternalNotes] = useState<InternalNote[]>(report.internalNotes);
  const [activityHistory, setActivityHistory] = useState<ActivityEntry[]>(report.activityHistory);
  const [loadingSubcollections, setLoadingSubcollections] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const handleDeleteReport = async () => {
    setDeleteError('');
    setDeleting(true);
    try {
      await deleteRoadReportAsStaff(report.id);
      if (onDeleted) {
        onDeleted(report.id);
      }
      onClose();
    } catch (err) {
      setDeleteError(
        formatFirebaseErrorMessage(err, 'Unable to delete report.')
      );
      setDeleting(false);
    }
  };

  useEffect(() => {
    setStatus(report.status);
    setAssignedTeam(report.assignedTeam ?? '');
  }, [report.status, report.assignedTeam]);

  useEffect(() => {
    let active = true;
    setLoadingSubcollections(true);
    fetchReportDetailsForStaff(report.id)
      .then((details) => {
        if (!active) return;
        setInternalNotes(details.internalNotes);
        if (details.activityHistory.length > 0) {
          setActivityHistory(details.activityHistory);
        } else {
          setActivityHistory(report.activityHistory);
        }
      })
      .catch(() => {
        // Keep base report timeline if subcollections are empty
      })
      .finally(() => {
        if (active) setLoadingSubcollections(false);
      });

    return () => {
      active = false;
    };
  }, [report.id]);

  const locationQuality = evaluateLocationQuality(report.location);
  const hasCoords =
    report.location.latitude !== null && report.location.longitude !== null;

  const handleSaveChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveFeedback(null);
    try {
      const updated = await updateRoadReportAsStaff(
        {
          ...report,
          internalNotes,
          activityHistory,
        },
        {
          status,
          assignedTeam: assignedTeam.trim() || null,
          staffName: staffName.trim() || staffUser.displayName,
          newInternalNote: internalNote.trim() ? internalNote.trim() : undefined,
        }
      );
      setInternalNote('');
      setInternalNotes(updated.internalNotes);
      setActivityHistory(updated.activityHistory);
      onUpdated(updated);
      setSaveFeedback({ type: 'ok', msg: 'Report updated in MongoDB and logged in activity history.' });
    } catch (err) {
      setSaveFeedback({
        type: 'err',
        msg: formatFirebaseErrorMessage(err, 'Unable to save staff update.'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside
      aria-label={`Report details for ${report.id}`}
      className="flex h-full flex-col rounded-xl border border-slate-200 bg-white overflow-hidden"
    >
      {/* Inspector Header */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-bold text-slate-900">{report.id}</span>
            {report.isDemoSeed && (
              <span className="text-[11px] font-medium text-slate-500">· Demo sample</span>
            )}
          </div>
          <p className="text-xs text-slate-600 truncate">
            Submitted {formatLocalDateTime(report.createdAt)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close details for ${report.id}`}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Photo & Summary */}
        <div className="space-y-3">
          <ReportPhoto
            src={report.photoUrl}
            alt={`${ISSUE_TYPE_LABELS[report.issueType]} report ${report.id}`}
            className="h-52 w-full rounded-lg border border-slate-200 object-cover"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">
              {ISSUE_TYPE_LABELS[report.issueType]}
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              <SeverityBadge severity={report.severity} />
              <StatusBadge status={report.status} />
            </div>
          </div>
        </div>

        {/* Potential Duplicate Warning */}
        {report.duplicateCandidateIds.length > 0 && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
            <div className="flex items-start gap-2">
              <CopyCheck className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1">
                <p className="font-semibold">Potential nearby duplicate report(s)</p>
                <p className="mt-0.5 text-amber-900">
                  Shares a nearby road segment and similar issue type. Reports remain separate and are never auto-merged.
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {report.duplicateCandidateIds.map((dupId) => {
                    const match = allReports.find((r) => r.id === dupId);
                    return (
                      <button
                        key={dupId}
                        type="button"
                        onClick={() => onSelectCandidate(dupId)}
                        className="rounded border border-amber-400 bg-white px-2 py-1 font-mono text-[11px] font-semibold text-amber-950 hover:bg-amber-100"
                      >
                        {dupId}
                        {match ? ` (${REPORT_STATUS_LABELS[match.status]})` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Location Quality Warning */}
        {(locationQuality.isMissing || locationQuality.isUncertain) && (
          <div className="rounded-lg border border-orange-300 bg-orange-50 p-3 text-xs text-orange-950">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-orange-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">Location verification needed</p>
                <ul className="mt-1 list-disc pl-4 space-y-0.5 text-orange-900">
                  {locationQuality.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Location Details & Mini Map */}
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800 flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
              <span>Submitted location</span>
            </span>
            <span className="text-slate-600">{LOCATION_SOURCE_LABELS[report.location.source]}</span>
          </div>
          <p className="text-sm font-medium text-slate-900">
            {[
              report.location.address,
              report.location.landmark,
              report.location.city,
              report.location.district,
              report.location.state,
            ]
              .filter(Boolean)
              .join(', ') || 'No written address provided'}
          </p>
          {hasCoords ? (
            <>
              <p className="font-mono text-xs text-slate-600">
                {report.location.latitude?.toFixed(5)}° N, {report.location.longitude?.toFixed(5)}° E
                {report.location.accuracyMeters ? ` (±${report.location.accuracyMeters}m)` : ''}
                {` · Confidence: ${report.location.confidence}`}
              </p>
              <IndiaInteractiveMap
                reports={[report]}
                selectedReportId={report.id}
                focusCoords={{
                  lat: report.location.latitude!,
                  lng: report.location.longitude!,
                }}
                heightClass="h-[180px]"
                hideOverlayCards
              />
            </>
          ) : (
            <p className="text-xs font-medium text-amber-800">
              Coordinates unavailable — field team should use street address and landmark above.
            </p>
          )}
        </div>

        {/* Public Comments (clearly distinguished from internal staff notes) */}
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <MessageSquare className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Public reporter comments (visible to resident)</span>
          </p>
          <p className="mt-1.5 text-sm text-slate-800 leading-relaxed">
            {report.publicComments || 'No public comments submitted.'}
          </p>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Citizen ID: <span className="font-mono">{report.reporterId}</span>
          </p>
        </div>

        {/* Staff Triage & Internal Note Form */}
        <form onSubmit={handleSaveChanges} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
          <p className="text-xs font-bold text-slate-900">Department triage &amp; assignment</p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="staff-status-select" className="block text-xs font-medium text-slate-700">
                Status
              </label>
              <select
                id="staff-status-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as ReportStatus)}
                className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
              >
                {ReportStatusValues.map((st) => (
                  <option key={st} value={st}>
                    {REPORT_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="staff-actor-input" className="block text-xs font-medium text-slate-700">
                Updated by (staff name)
              </label>
              <input
                id="staff-actor-input"
                type="text"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="staff-team-select" className="block text-xs font-medium text-slate-700">
              Assigned team / unit
            </label>
            <select
              id="staff-team-select"
              value={assignedTeam}
              onChange={(e) => setAssignedTeam(e.target.value)}
              className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
            >
              <option value="">Unassigned</option>
              {DEPARTMENT_TEAMS.map((team) => (
                <option key={team} value={team}>
                  {team}
                </option>
              ))}
            </select>
          </div>

          <div className="pt-1 border-t border-slate-200">
            <label
              htmlFor="staff-internal-note"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-900"
            >
              <Lock className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              <span>Add internal staff note (never shown to public)</span>
            </label>
            <textarea
              id="staff-internal-note"
              rows={2}
              maxLength={500}
              value={internalNote}
              onChange={(e) => setInternalNote(e.target.value)}
              placeholder="Inspection findings, crew scheduling, equipment needed..."
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white p-2.5 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>

          {saveFeedback && (
            <div
              role="status"
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-medium ${
                saveFeedback.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{saveFeedback.msg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>{saving ? 'Saving update...' : 'Save staff update'}</span>
          </button>
        </form>

        {/* Delete Report Action */}
        <div className="rounded-lg border border-red-200 bg-red-50/50 p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-red-950">Remove report</p>
              <p className="text-[11px] text-red-700">Delete report from department queue</p>
            </div>
            {!confirmingDelete && (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 hover:text-red-800 transition-colors shadow-2xs"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete report</span>
              </button>
            )}
          </div>

          {confirmingDelete && (
            <div className="mt-3 rounded-md border border-red-300 bg-white p-3 space-y-2.5">
              <p className="text-xs font-semibold text-red-900">
                Are you sure you want to delete report <span className="font-mono text-red-950 font-bold">{report.id}</span>?
              </p>
              <p className="text-[11px] text-slate-600 leading-normal">
                This permanently deletes this report, attached photographs, internal staff notes, and activity history from the department database.
              </p>
              {deleteError && (
                <p className="text-xs font-medium text-red-700">{deleteError}</p>
              )}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteReport}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60 shadow-2xs"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{deleting ? 'Deleting report...' : 'Yes, delete report'}</span>
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => {
                    setConfirmingDelete(false);
                    setDeleteError('');
                  }}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Internal Staff Notes Log */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
            <span>Internal staff notes ({internalNotes.length})</span>
          </p>
          {loadingSubcollections ? (
            <p className="mt-1.5 text-xs text-slate-500">Loading department notes...</p>
          ) : internalNotes.length === 0 ? (
            <p className="mt-1.5 text-xs text-slate-500">No internal notes recorded yet.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {internalNotes.map((note) => (
                <li key={note.id} className="rounded border border-slate-200 bg-white p-2.5 text-xs">
                  <p className="text-slate-800 leading-relaxed">{note.content}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {note.author} · {note.role} · {formatLocalDateTime(note.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Full Activity History */}
        <div>
          <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Activity history</span>
          </p>
          <ol className="mt-2.5 space-y-2.5 border-l border-slate-200 pl-3.5">
            {activityHistory.map((entry) => (
              <li key={entry.id} className="relative text-xs">
                <span
                  className={`absolute -left-[18px] top-1.5 h-2 w-2 rounded-full ${
                    entry.isPublic ? 'bg-blue-700' : 'bg-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <p className="font-semibold text-slate-900">
                  {entry.action}{' '}
                  <span className="font-normal text-slate-500">
                    ({entry.isPublic ? 'Public timeline' : 'Staff only'})
                  </span>
                </p>
                <p className="text-slate-600">{entry.detail}</p>
                <p className="text-[11px] text-slate-500">
                  {formatLocalDateTime(entry.timestamp)} · {entry.actor}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </aside>
  );
}
