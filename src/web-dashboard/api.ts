import type {
  AuthSession,
  CreateStaffMemberInput,
  StaffLoginInput,
  StaffMemberSummary,
  StaffSetupInput,
  UpdateStaffMemberInput,
} from '../shared/authSchema';
import type {
  RoadReport,
  UpdateStaffReportInput,
} from '../shared/schema';

export interface ServerHealth {
  ok: boolean;
  storageMode: string;
  staffSetupRequired: boolean;
  staffPasscodeConfigured: boolean;
  mapProvider: string;
}

export async function fetchHealth(): Promise<ServerHealth> {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error('Unable to reach server.');
  return res.json();
}

export async function setupStaffAdmin(input: StaffSetupInput): Promise<AuthSession> {
  const res = await fetch('/api/auth/staff/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || 'Unable to complete department setup.');
  }
  return body;
}

export async function loginStaff(input: StaffLoginInput): Promise<AuthSession> {
  const res = await fetch('/api/auth/staff/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || 'Unable to sign in to department dashboard.');
  }
  return body;
}

export async function fetchStaffReports(staffToken: string): Promise<RoadReport[]> {
  const res = await fetch('/api/staff/reports', {
    headers: {
      Authorization: `Bearer ${staffToken}`,
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || 'Failed to load department reports.');
  }
  return body.reports ?? [];
}

export async function updateStaffReport(
  reportId: string,
  patch: UpdateStaffReportInput,
  staffToken: string
): Promise<RoadReport> {
  const res = await fetch(`/api/staff/reports/${encodeURIComponent(reportId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${staffToken}`,
    },
    body: JSON.stringify(patch),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || 'Failed to update report.');
  }
  return body.report;
}

export async function fetchStaffMembers(staffToken: string): Promise<StaffMemberSummary[]> {
  const res = await fetch('/api/staff/members', {
    headers: {
      Authorization: `Bearer ${staffToken}`,
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || 'Failed to load department staff roster.');
  }
  return body.members ?? [];
}

export async function createStaffMember(
  input: CreateStaffMemberInput,
  staffToken: string
): Promise<StaffMemberSummary> {
  const res = await fetch('/api/staff/members', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${staffToken}`,
    },
    body: JSON.stringify(input),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || 'Unable to add department member.');
  }
  return body.member;
}

export async function updateStaffMember(
  memberId: string,
  patch: UpdateStaffMemberInput,
  staffToken: string
): Promise<StaffMemberSummary> {
  const res = await fetch(`/api/staff/members/${encodeURIComponent(memberId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${staffToken}`,
    },
    body: JSON.stringify(patch),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || 'Unable to update department member.');
  }
  return body.member;
}

export async function deleteStaffMember(
  memberId: string,
  staffToken: string
): Promise<void> {
  const res = await fetch(`/api/staff/members/${encodeURIComponent(memberId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${staffToken}`,
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || 'Unable to remove department member.');
  }
}
