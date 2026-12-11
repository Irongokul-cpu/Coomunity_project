import { authorizedApiFetch } from './authService';
import type {
  ActivityEntry,
  CreateReportInput,
  InternalNote,
  PublicRoadReport,
  RoadReport,
  UpdateStaffReportInput,
} from '../../../shared/schema';

const POLL_INTERVAL_MS = 10_000;

function startVisibilityAwarePolling(
  loadOnce: (signal: AbortSignal) => Promise<void>,
  onError: (err: Error) => void
): () => void {
  let disposed = false;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const run = async () => {
    if (disposed) return;
    controller?.abort();
    controller = new AbortController();
    try {
      await loadOnce(controller.signal);
    } catch (err) {
      if (disposed) return;
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      onError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  void run();

  timer = setInterval(() => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      void run();
    }
  }, POLL_INTERVAL_MS);

  const onVisibilityOrFocus = () => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      void run();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', onVisibilityOrFocus);
  }

  return () => {
    disposed = true;
    controller?.abort();
    if (timer) clearInterval(timer);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', onVisibilityOrFocus);
    }
  };
}

/**
 * Polling subscription for authorized Government Web Dashboard staff.
 * Automatically refreshes while the tab is visible.
 */
export function subscribeToAllRoadReports(
  onData: (reports: RoadReport[]) => void,
  onError: (err: Error) => void
): () => void {
  return startVisibilityAwarePolling(async (signal) => {
    const res = await authorizedApiFetch<{ reports?: RoadReport[] }>(
      '/api/staff/reports',
      { signal }
    );
    onData(Array.isArray(res?.reports) ? res.reports : []);
  }, onError);
}

/**
 * Polling subscription scoped strictly to the signed-in citizen's own reports.
 */
export function subscribeToCitizenReports(
  _citizenUid: string,
  onData: (reports: PublicRoadReport[]) => void,
  onError: (err: Error) => void
): () => void {
  return startVisibilityAwarePolling(async (signal) => {
    const res = await authorizedApiFetch<{ reports?: PublicRoadReport[] }>(
      '/api/public/reports',
      { signal }
    );
    onData(Array.isArray(res?.reports) ? res.reports : []);
  }, onError);
}

/**
 * Loads private internal notes + full activity timeline when an official opens a report.
 */
export async function fetchReportDetailsForStaff(reportId: string): Promise<{
  internalNotes: InternalNote[];
  activityHistory: ActivityEntry[];
}> {
  const res = await authorizedApiFetch<{
    internalNotes?: InternalNote[];
    activityHistory?: ActivityEntry[];
  }>(`/api/staff/reports/${encodeURIComponent(reportId)}`);
  return {
    internalNotes: Array.isArray(res?.internalNotes) ? res.internalNotes : [],
    activityHistory: Array.isArray(res?.activityHistory) ? res.activityHistory : [],
  };
}

/**
 * Loads public activity timeline entries for the owning citizen.
 */
export async function fetchPublicReportActivity(
  reportId: string
): Promise<ActivityEntry[]> {
  const res = await authorizedApiFetch<{ activity?: ActivityEntry[] }>(
    `/api/public/reports/${encodeURIComponent(reportId)}/activity`
  );
  return Array.isArray(res?.activity) ? res.activity : [];
}

/**
 * Saves a new citizen road-damage report to MongoDB via the protected server API.
 */
export async function createRoadReport(
  input: CreateReportInput
): Promise<{ report: PublicRoadReport; duplicateCount: number }> {
  const res = await authorizedApiFetch<{
    report?: PublicRoadReport;
    duplicateCount?: number;
  }>('/api/public/reports', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!res?.report?.id) {
    throw new Error('Server returned an unexpected report payload.');
  }
  return {
    report: res.report,
    duplicateCount: typeof res.duplicateCount === 'number' ? res.duplicateCount : 0,
  };
}

/**
 * Updates report status, assigned unit, and optional internal notes as an authorized official.
 */
export async function updateRoadReportAsStaff(
  report: RoadReport,
  patch: UpdateStaffReportInput
): Promise<RoadReport> {
  const res = await authorizedApiFetch<{ report?: RoadReport }>(
    `/api/staff/reports/${encodeURIComponent(report.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
  if (!res?.report?.id) {
    throw new Error('Server returned an unexpected report update payload.');
  }
  return res.report;
}

/**
 * Deletes a road-damage report from the department queue as an authorized official.
 */
export async function deleteRoadReportAsStaff(
  reportId: string
): Promise<{ ok: boolean; deletedId: string }> {
  const res = await authorizedApiFetch<{ ok?: boolean; deletedId?: string }>(
    `/api/staff/reports/${encodeURIComponent(reportId)}`,
    {
      method: 'DELETE',
    }
  );
  return {
    ok: Boolean(res?.ok),
    deletedId: res?.deletedId || reportId,
  };
}
