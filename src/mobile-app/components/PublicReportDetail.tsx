import React, { useEffect, useState } from 'react';
import { ArrowLeft, MapPin, Clock, Users } from 'lucide-react';
import {
  ISSUE_TYPE_LABELS,
  LOCATION_SOURCE_LABELS,
  type ActivityEntry,
  type PublicRoadReport,
} from '../../shared/schema';
import { formatLocalDateTime } from '../../shared/reportLogic';
import { fetchPublicReportActivity } from '../api';
import { SeverityBadge, StatusBadge } from '../../shared-ui/CivicBadges';
import { ReportPhoto } from '../../shared-ui/ReportPhoto';
import { IndiaInteractiveMap } from '../../shared-ui/IndiaInteractiveMap';

interface PublicReportDetailProps {
  report: PublicRoadReport;
  onBack: () => void;
}

export function PublicReportDetail({ report, onBack }: PublicReportDetailProps) {
  const [activity, setActivity] = useState<ActivityEntry[]>(report.activityHistory);
  const hasCoords =
    report.location.latitude !== null && report.location.longitude !== null;

  useEffect(() => {
    let active = true;
    fetchPublicReportActivity(report.id)
      .then((entries) => {
        if (active && entries.length > 0) {
          setActivity(entries);
        }
      })
      .catch(() => {
        // Retain initial timeline summary if subcollection has no extra entries yet
      });
    return () => {
      active = false;
    };
  }, [report.id]);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to reports</span>
        </button>
        <span className="font-mono text-sm font-semibold text-slate-700">
          {report.id}
        </span>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <ReportPhoto
          src={report.photoUrl}
          alt={`${ISSUE_TYPE_LABELS[report.issueType]} at ${report.location.address || report.location.city}`}
          className="h-64 sm:h-80 w-full object-cover"
        />

        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                {ISSUE_TYPE_LABELS[report.issueType]}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Submitted {formatLocalDateTime(report.createdAt)}
                {report.isDemoSeed ? ' · Sample demo record' : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={report.severity} />
              <StatusBadge status={report.status} />
            </div>
          </div>

          {report.assignedTeam && (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800">
              <Users className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
              <span>
                Assigned to <strong className="font-semibold">{report.assignedTeam}</strong>
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-3">
              <div>
                <p className="text-xs font-semibold text-slate-500">Location</p>
                <p className="mt-1 text-sm font-medium text-slate-900">
                  {[
                    report.location.address,
                    report.location.landmark,
                    report.location.city,
                    report.location.district,
                    report.location.state,
                  ]
                    .filter(Boolean)
                    .join(', ') || 'Location details pending'}
                </p>
                <p className="mt-1 text-xs text-slate-600 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span>{LOCATION_SOURCE_LABELS[report.location.source]}</span>
                  {hasCoords && (
                    <span className="font-mono text-slate-500">
                      · {report.location.latitude?.toFixed(4)}°N, {report.location.longitude?.toFixed(4)}°E
                    </span>
                  )}
                </p>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-500">Resident comments</p>
                <p className="mt-1 text-sm text-slate-800 leading-relaxed">
                  {report.publicComments || 'No additional comments were added.'}
                </p>
              </div>
            </div>

            {hasCoords && (
              <IndiaInteractiveMap
                reports={[report]}
                selectedReportId={report.id}
                focusCoords={{
                  lat: report.location.latitude!,
                  lng: report.location.longitude!,
                }}
                heightClass="h-[220px]"
                hideOverlayCards
              />
            )}
          </div>

          {/* Public Activity Timeline */}
          <div className="border-t border-slate-100 pt-5">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span>Status timeline</span>
            </h3>
            <ol className="mt-3 space-y-3 border-l border-slate-200 pl-4">
              {activity.map((entry) => (
                <li key={entry.id} className="relative">
                  <span
                    className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-blue-700"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-semibold text-slate-900">{entry.action}</p>
                  <p className="text-xs text-slate-600">{entry.detail}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {formatLocalDateTime(entry.timestamp)} · {entry.actor}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
