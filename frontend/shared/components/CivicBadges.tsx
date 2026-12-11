import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  ShieldAlert,
  UserCheck,
  Wrench,
  Archive,
} from 'lucide-react';
import {
  ISSUE_TYPE_LABELS,
  REPORT_STATUS_LABELS,
  SEVERITY_META,
  type IssueType,
  type ReportStatus,
  type Severity,
} from '../../../shared/schema';

export function SeverityBadge({
  severity,
  compact = false,
}: {
  severity: Severity;
  compact?: boolean;
}) {
  const styles: Record<Severity, string> = {
    low: 'bg-slate-100 text-slate-700 border-slate-300',
    moderate: 'bg-amber-50 text-amber-800 border-amber-300',
    high: 'bg-orange-50 text-orange-800 border-orange-300',
    critical: 'bg-red-50 text-red-800 border-red-300 font-semibold',
  };

  const Icon =
    severity === 'critical'
      ? ShieldAlert
      : severity === 'high'
        ? AlertTriangle
        : severity === 'moderate'
          ? AlertCircle
          : Info;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs whitespace-nowrap shrink-0 ${styles[severity]}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{compact ? SEVERITY_META[severity].label : `${SEVERITY_META[severity].label} severity`}</span>
    </span>
  );
}

export function StatusBadge({ status }: { status: ReportStatus }) {
  const styles: Record<ReportStatus, string> = {
    submitted: 'bg-blue-50 text-blue-800 border-blue-200',
    under_review: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    assigned: 'bg-slate-100 text-slate-800 border-slate-300',
    in_progress: 'bg-amber-50 text-amber-800 border-amber-300',
    resolved: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    closed: 'bg-slate-100 text-slate-600 border-slate-200',
  };

  const Icon =
    status === 'submitted'
      ? Clock
      : status === 'under_review'
        ? Info
        : status === 'assigned'
          ? UserCheck
          : status === 'in_progress'
            ? Wrench
            : status === 'resolved'
              ? CheckCircle2
              : Archive;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${styles[status]}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{REPORT_STATUS_LABELS[status]}</span>
    </span>
  );
}

export function IssueTypeText({ issueType }: { issueType: IssueType }) {
  return <span>{ISSUE_TYPE_LABELS[issueType]}</span>;
}
