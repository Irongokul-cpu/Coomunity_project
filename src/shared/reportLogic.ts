import {
  CreateReportInputSchema,
  type CreateReportInput,
  type IssueType,
  type PublicRoadReport,
  type ReportLocation,
  type ReportStatus,
  type RoadReport,
  type Severity,
  SEVERITY_META,
} from './schema';
import { isPointLikelyInIndia } from './indiaGeography';

export interface DuplicateMatch {
  reportId: string;
  distanceMeters: number;
  issueType: IssueType;
  status: ReportStatus;
}

export interface LocationQualityAssessment {
  isMissing: boolean;
  isUncertain: boolean;
  warnings: string[];
}

export interface ReportFilterCriteria {
  search?: string;
  status?: ReportStatus | 'all';
  severity?: Severity | 'all';
  issueType?: IssueType | 'all';
  state?: string | 'all';
  city?: string | 'all';
  dateRange?: 'all' | '24h' | '7d' | '30d';
  onlyFlaggedQuality?: boolean;
  onlyDuplicates?: boolean;
}

export interface DashboardSummary {
  total: number;
  newUnreviewed: number;
  highAndCritical: number;
  inProgress: number;
  resolved: number;
  needsAttentionLocation: number;
  duplicateFlagged: number;
  bySeverity: Record<Severity, number>;
  byStatus: Record<ReportStatus, number>;
  byIssueType: Record<IssueType, number>;
}

/**
 * Great-circle Haversine distance between two WGS84 coordinates in meters.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

const RELATED_ISSUE_GROUPS: IssueType[][] = [
  ['pothole', 'damaged_road'],
  ['waterlogging', 'broken_manhole'],
  ['road_obstruction', 'other'],
];

export function areIssueTypesSimilar(a: IssueType, b: IssueType): boolean {
  if (a === b) return true;
  return RELATED_ISSUE_GROUPS.some((group) => group.includes(a) && group.includes(b));
}

/**
 * Finds potential duplicate reports within `radiusMeters` with matching or similar issue types.
 * Never auto-merges or discards reports; flags them for staff review.
 */
export function findDuplicateCandidates(
  target: { id?: string; issueType: IssueType; location: ReportLocation },
  existingReports: Array<Pick<RoadReport, 'id' | 'issueType' | 'location' | 'status'>>,
  radiusMeters = 250
): DuplicateMatch[] {
  if (target.location.latitude === null || target.location.longitude === null) {
    return [];
  }

  const matches: DuplicateMatch[] = [];
  for (const other of existingReports) {
    if (target.id && other.id === target.id) continue;
    if (other.location.latitude === null || other.location.longitude === null) continue;
    if (!areIssueTypesSimilar(target.issueType, other.issueType)) continue;

    const distanceMeters = haversineDistanceMeters(
      target.location.latitude,
      target.location.longitude,
      other.location.latitude,
      other.location.longitude
    );

    if (distanceMeters <= radiusMeters) {
      matches.push({
        reportId: other.id,
        distanceMeters,
        issueType: other.issueType,
        status: other.status,
      });
    }
  }

  return matches.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

/**
 * Evaluates whether location data is missing or uncertain so staff can verify before dispatch.
 */
export function evaluateLocationQuality(location: ReportLocation): LocationQualityAssessment {
  const warnings: string[] = [];
  const hasCoords =
    location.latitude !== null &&
    location.longitude !== null &&
    Number.isFinite(location.latitude) &&
    Number.isFinite(location.longitude);

  const isMissing = !hasCoords && !location.address.trim() && !location.landmark.trim();

  if (!hasCoords) {
    warnings.push('No GPS or map pin coordinates captured — rely on written address/landmark.');
  } else if (!isPointLikelyInIndia(location.latitude!, location.longitude!)) {
    warnings.push('Coordinates fall outside standard Indian geographic bounds; verify pin.');
  }

  if (location.source === 'photo_metadata') {
    warnings.push('Derived from photo metadata; verify against road segment before dispatch.');
  }
  if (location.source === 'address_only') {
    warnings.push('Submitted without GPS coordinates (manual address/landmark only).');
  }
  if (location.confidence === 'low' || location.confidence === 'uncertain') {
    warnings.push('Reporter or device reported low/uncertain location accuracy.');
  }
  if (location.accuracyMeters !== null && location.accuracyMeters !== undefined && location.accuracyMeters > 100) {
    warnings.push(`Wide GPS accuracy radius (~${Math.round(location.accuracyMeters)}m).`);
  }

  return {
    isMissing,
    isUncertain: !hasCoords || warnings.length > 0,
    warnings,
  };
}

export function filterReports<T extends Pick<
  RoadReport,
  'id' | 'issueType' | 'severity' | 'status' | 'location' | 'publicComments' | 'assignedTeam' | 'createdAt' | 'duplicateCandidateIds'
>>(reports: T[] = [], criteria: ReportFilterCriteria, referenceNowMs = Date.now()): T[] {
  const safeReports = Array.isArray(reports) ? reports : [];
  const searchTerm = (criteria.search ?? '').trim().toLowerCase();

  return safeReports.filter((report) => {
    if (criteria.status && criteria.status !== 'all' && report.status !== criteria.status) {
      return false;
    }
    if (criteria.severity && criteria.severity !== 'all' && report.severity !== criteria.severity) {
      return false;
    }
    if (criteria.issueType && criteria.issueType !== 'all' && report.issueType !== criteria.issueType) {
      return false;
    }
    if (criteria.state && criteria.state !== 'all' && report.location.state !== criteria.state) {
      return false;
    }
    if (criteria.city && criteria.city !== 'all' && report.location.city !== criteria.city) {
      return false;
    }

    if (criteria.dateRange && criteria.dateRange !== 'all') {
      const createdMs = new Date(report.createdAt).getTime();
      const windowHours =
        criteria.dateRange === '24h' ? 24 : criteria.dateRange === '7d' ? 24 * 7 : 24 * 30;
      if (referenceNowMs - createdMs > windowHours * 3600 * 1000) {
        return false;
      }
    }

    if (criteria.onlyFlaggedQuality) {
      const quality = evaluateLocationQuality(report.location);
      if (!quality.isMissing && !quality.isUncertain) return false;
    }

    if (criteria.onlyDuplicates && report.duplicateCandidateIds.length === 0) {
      return false;
    }

    if (searchTerm) {
      const haystack = [
        report.id,
        report.location.address,
        report.location.landmark,
        report.location.city,
        report.location.district,
        report.location.state,
        report.publicComments,
        report.assignedTeam ?? '',
      ]
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(searchTerm)) {
        return false;
      }
    }

    return true;
  });
}

export function sortReportsByPriorityAndDate<T extends Pick<RoadReport, 'severity' | 'status' | 'createdAt'>>(
  reports: T[] = []
): T[] {
  const safeReports = Array.isArray(reports) ? reports : [];
  return [...safeReports].sort((a, b) => {
    const aClosed = a.status === 'resolved' || a.status === 'closed' ? 1 : 0;
    const bClosed = b.status === 'resolved' || b.status === 'closed' ? 1 : 0;
    if (aClosed !== bClosed) return aClosed - bClosed;

    const sevDiff = SEVERITY_META[b.severity].priorityRank - SEVERITY_META[a.severity].priorityRank;
    if (sevDiff !== 0) return sevDiff;

    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export function computeDashboardSummary(
  reports: Array<Pick<RoadReport, 'severity' | 'status' | 'issueType' | 'location' | 'duplicateCandidateIds'>> = []
): DashboardSummary {
  const safeReports = Array.isArray(reports) ? reports : [];
  const bySeverity: Record<Severity, number> = { low: 0, moderate: 0, high: 0, critical: 0 };
  const byStatus: Record<ReportStatus, number> = {
    submitted: 0,
    under_review: 0,
    assigned: 0,
    in_progress: 0,
    resolved: 0,
    closed: 0,
  };
  const byIssueType: Record<IssueType, number> = {
    pothole: 0,
    damaged_road: 0,
    waterlogging: 0,
    broken_manhole: 0,
    road_obstruction: 0,
    other: 0,
  };

  let needsAttentionLocation = 0;
  let duplicateFlagged = 0;

  for (const r of safeReports) {
    if (!r) continue;
    if (r.severity && r.severity in bySeverity) bySeverity[r.severity]++;
    if (r.status && r.status in byStatus) byStatus[r.status]++;
    if (r.issueType && r.issueType in byIssueType) byIssueType[r.issueType]++;
    if (r.location) {
      const q = evaluateLocationQuality(r.location);
      if (q.isMissing || q.isUncertain) needsAttentionLocation++;
    }
    if (Array.isArray(r.duplicateCandidateIds) && r.duplicateCandidateIds.length > 0) {
      duplicateFlagged++;
    }
  }

  return {
    total: safeReports.length,
    newUnreviewed: byStatus.submitted,
    highAndCritical: bySeverity.high + bySeverity.critical,
    inProgress: byStatus.assigned + byStatus.in_progress,
    resolved: byStatus.resolved + byStatus.closed,
    needsAttentionLocation,
    duplicateFlagged,
    bySeverity,
    byStatus,
    byIssueType,
  };
}

export function validateNewReportInput(input: unknown): {
  success: true;
  data: CreateReportInput;
} | {
  success: false;
  errors: Record<string, string>;
} {
  const parsed = CreateReportInputSchema.safeParse(input);
  if (parsed.success) {
    return { success: true, data: parsed.data };
  }
  const errors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.join('.') || 'form';
    if (!errors[key]) {
      errors[key] = issue.message;
    }
  }
  return { success: false, errors };
}

export function stripInternalStaffData(report: RoadReport): PublicRoadReport {
  const { internalNotes: _internal, ...rest } = report;
  return {
    ...rest,
    activityHistory: report.activityHistory.filter((entry) => entry.isPublic),
  };
}

export function formatLocalDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeTime(isoString: string, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(isoString).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return formatLocalDateTime(isoString);
}
