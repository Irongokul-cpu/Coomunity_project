import {
  IssueTypeValues,
  LocationConfidenceValues,
  LocationSourceValues,
  ReportStatusValues,
  SeverityValues,
  type ActivityEntry,
  type InternalNote,
  type IssueType,
  type LocationConfidence,
  type LocationSource,
  type PhotoCaptureLocation,
  type ReportStatus,
  type RoadReport,
  type Severity,
} from './schema';

export type PrimaryReportStatus = 'Pending' | 'In Progress' | 'Resolved';

export const REPORT_FIELD_LIMITS = {
  reportIdMin: 3,
  reportIdMax: 64,
  reportIdPattern: /^[a-zA-Z0-9_-]+$/,
  uidMax: 128,
  uidPattern: /^[a-zA-Z0-9_-]+$/,
  citizenNameMax: 80,
  photoUrlMax: 1024,
  addressMax: 240,
  landmarkMax: 160,
  cityMax: 100,
  districtMax: 100,
  stateMax: 100,
  descriptionMax: 500,
  assignedTeamMax: 120,
  noteContentMax: 500,
  actorMax: 80,
  actionMax: 100,
} as const;

export function truncateBounded(value: string, maxLength: number): string {
  const trimmed = value.trim();
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

export function workflowStatusToPrimaryStatus(
  status: ReportStatus
): PrimaryReportStatus {
  switch (status) {
    case 'submitted':
    case 'under_review':
      return 'Pending';
    case 'assigned':
    case 'in_progress':
      return 'In Progress';
    case 'resolved':
    case 'closed':
      return 'Resolved';
  }
}

export function normalizeReportStatus(
  primaryStatus: unknown,
  workflowStatus?: unknown
): ReportStatus {
  if (
    typeof workflowStatus === 'string' &&
    (ReportStatusValues as readonly string[]).includes(workflowStatus)
  ) {
    return workflowStatus as ReportStatus;
  }

  const raw = String(primaryStatus ?? '').trim();
  if ((ReportStatusValues as readonly string[]).includes(raw)) {
    return raw as ReportStatus;
  }

  const normalized = raw.toLowerCase();
  if (normalized === 'in progress' || normalized === 'in_progress') {
    return 'in_progress';
  }
  if (normalized === 'resolved') {
    return 'resolved';
  }
  if (normalized === 'assigned') {
    return 'assigned';
  }
  if (normalized === 'under review' || normalized === 'under_review') {
    return 'under_review';
  }
  if (normalized === 'closed') {
    return 'closed';
  }
  return 'submitted';
}

export function normalizeIssueType(category: unknown): IssueType {
  const raw = String(category ?? '').trim();
  if ((IssueTypeValues as readonly string[]).includes(raw)) {
    return raw as IssueType;
  }
  const lower = raw.toLowerCase();
  if (lower.includes('pothole')) return 'pothole';
  if (lower.includes('water') || lower.includes('flood')) return 'waterlogging';
  if (lower.includes('manhole') || lower.includes('drain')) return 'broken_manhole';
  if (lower.includes('obstruct') || lower.includes('block') || lower.includes('debris')) {
    return 'road_obstruction';
  }
  if (lower.includes('damage') || lower.includes('uneven') || lower.includes('crack')) {
    return 'damaged_road';
  }
  return 'other';
}

export function timestampToIso(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (value && typeof value === 'object') {
    const maybeTimestamp = value as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTimestamp.toDate === 'function') {
      return maybeTimestamp.toDate().toISOString();
    }
    if (typeof maybeTimestamp.seconds === 'number') {
      return new Date(maybeTimestamp.seconds * 1000).toISOString();
    }
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return new Date().toISOString();
}

export interface RawStoredReportDoc {
  id?: string;
  reportId?: string;
  reporterId?: string;
  citizenId?: string;
  reporterLabel?: string;
  citizenName?: string;
  photoUrl?: string;
  imageUrl?: string;
  photoFileId?: string | null;
  photoCaptureLocation?: PhotoCaptureLocation;
  issueType?: string;
  category?: string;
  severity?: string;
  publicComments?: string;
  description?: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  address?: string;
  landmark?: string;
  city?: string;
  district?: string;
  state?: string;
  locationSource?: string;
  locationConfidence?: string;
  status?: string;
  workflowStatus?: string;
  primaryStatus?: string;
  assignedTeam?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
  isDemoSeed?: boolean;
  location?: {
    latitude?: number | null;
    longitude?: number | null;
    accuracyMeters?: number | null;
    address?: string;
    landmark?: string;
    city?: string;
    district?: string;
    state?: string;
    source?: string;
    confidence?: string;
    locationNote?: string;
  };
}

export function mapStoredDocToRoadReport(
  fallbackId: string,
  data: RawStoredReportDoc,
  internalNotes: InternalNote[] = [],
  activityHistory?: ActivityEntry[]
): RoadReport {
  const lat =
    typeof data.location?.latitude === 'number' && Number.isFinite(data.location.latitude)
      ? data.location.latitude
      : typeof data.latitude === 'number' && Number.isFinite(data.latitude)
        ? data.latitude
        : null;
  const lng =
    typeof data.location?.longitude === 'number' && Number.isFinite(data.location.longitude)
      ? data.location.longitude
      : typeof data.longitude === 'number' && Number.isFinite(data.longitude)
        ? data.longitude
        : null;

  const rawSource = data.location?.source || data.locationSource || '';
  const source: LocationSource = (LocationSourceValues as readonly string[]).includes(
    rawSource
  )
    ? (rawSource as LocationSource)
    : lat !== null && lng !== null
      ? 'device_gps'
      : 'address_only';

  const rawConf = data.location?.confidence || data.locationConfidence || '';
  const confidence: LocationConfidence = (
    LocationConfidenceValues as readonly string[]
  ).includes(rawConf)
    ? (rawConf as LocationConfidence)
    : lat !== null && lng !== null
      ? 'high'
      : 'low';

  const rawSeverity = String(data.severity ?? '').toLowerCase();
  const severity: Severity = (SeverityValues as readonly string[]).includes(
    rawSeverity
  )
    ? (rawSeverity as Severity)
    : 'moderate';

  const createdAt = timestampToIso(data.createdAt);
  const updatedAt = timestampToIso(data.updatedAt ?? data.createdAt);
  const status = normalizeReportStatus(data.status, data.workflowStatus);
  const issueType = normalizeIssueType(data.issueType ?? data.category);
  const reportId = data.reportId || data.id || fallbackId;
  const reporterLabel =
    data.reporterLabel || data.citizenName || 'Resident (Mobile App)';
  const canonicalPhotoUrl =
    data.photoFileId && /^[a-f0-9]{24}$/i.test(data.photoFileId)
      ? `/api/photos/${data.photoFileId}`
      : data.photoUrl || data.imageUrl || '';

  const defaultActivity: ActivityEntry[] = [
    {
      id: `act-init-${reportId}`,
      timestamp: createdAt,
      actor: reporterLabel,
      actorRole: 'reporter',
      action: 'Report submitted',
      detail: `Submitted (${workflowStatusToPrimaryStatus(status)}).`,
      isPublic: true,
    },
  ];

  return {
    id: reportId,
    reporterId: data.reporterId || data.citizenId || 'unknown-citizen',
    reporterLabel,
    photoUrl: canonicalPhotoUrl,
    photoCaptureLocation: data.photoCaptureLocation ?? null,
    issueType,
    severity,
    publicComments: data.publicComments ?? data.description ?? '',
    location: {
      latitude: lat,
      longitude: lng,
      accuracyMeters:
        typeof data.location?.accuracyMeters === 'number'
          ? data.location.accuracyMeters
          : typeof data.accuracyMeters === 'number'
            ? data.accuracyMeters
            : null,
      address: data.location?.address ?? data.address ?? '',
      landmark: data.location?.landmark ?? data.landmark ?? '',
      city: data.location?.city ?? data.city ?? '',
      district: data.location?.district ?? data.district ?? '',
      state: data.location?.state ?? data.state ?? '',
      source,
      confidence,
      ...(data.location?.locationNote
        ? { locationNote: data.location.locationNote }
        : {}),
    },
    createdAt,
    updatedAt,
    status,
    assignedTeam: data.assignedTeam ?? null,
    internalNotes,
    activityHistory:
      activityHistory && activityHistory.length > 0
        ? activityHistory
        : defaultActivity,
    duplicateCandidateIds: [],
    isDemoSeed: Boolean(data.isDemoSeed),
  };
}
