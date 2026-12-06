import type {
  AuthSession,
  PublicLoginInput,
  PublicRegisterInput,
} from '../shared/authSchema';
import type {
  CreateReportInput,
  PublicRoadReport,
} from '../shared/schema';

export async function registerResident(input: PublicRegisterInput): Promise<AuthSession> {
  const res = await fetch('/api/auth/public/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || 'Unable to create resident account.');
  }
  return body;
}

export async function loginResident(input: PublicLoginInput): Promise<AuthSession> {
  const res = await fetch('/api/auth/public/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || 'Unable to sign in to resident portal.');
  }
  return body;
}

export async function uploadReportPhoto(
  dataUrl: string,
  authToken: string
): Promise<{ photoUrl: string }> {
  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({ dataUrl }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || 'Photo upload failed. Please try again.');
  }
  return body;
}

export async function fetchPublicReports(
  authToken: string,
  params?: {
    reporterId?: string;
    lat?: number;
    lng?: number;
    radiusKm?: number;
  }
): Promise<PublicRoadReport[]> {
  const query = new URLSearchParams();
  if (params?.reporterId) query.set('reporterId', params.reporterId);
  if (params?.lat !== undefined && params?.lng !== undefined) {
    query.set('lat', String(params.lat));
    query.set('lng', String(params.lng));
    if (params.radiusKm) query.set('radiusKm', String(params.radiusKm));
  }
  const qs = query.toString();
  const res = await fetch(`/api/public/reports${qs ? `?${qs}` : ''}`, {
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || 'Failed to load public reports.');
  }
  return body.reports ?? [];
}

export async function createPublicReport(
  input: CreateReportInput,
  authToken: string
): Promise<{ report: PublicRoadReport; duplicateCount: number }> {
  const res = await fetch('/api/public/reports', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify(input),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const firstFieldError =
      body.fields && typeof body.fields === 'object'
        ? Object.values(body.fields)[0]
        : undefined;
    throw new Error(
      (typeof firstFieldError === 'string' && firstFieldError) ||
        body.error ||
        'Unable to submit report. Please review your entries.'
    );
  }
  return body;
}
