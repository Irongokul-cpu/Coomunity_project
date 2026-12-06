import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Trash2, UserPlus, X } from 'lucide-react';
import type { StaffMemberSummary } from '../../shared/authSchema';
import { DEPARTMENT_TEAMS } from '../../shared/schema';
import {
  createStaffMember,
  deleteStaffMember,
  fetchStaffMembers,
  updateStaffMember,
} from '../api';

interface StaffMembersModalProps {
  staffToken: string;
  currentStaffId: string;
  onClose: () => void;
}

export function StaffMembersModal({
  staffToken,
  currentStaffId,
  onClose,
}: StaffMembersModalProps) {
  const [members, setMembers] = useState<StaffMemberSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [displayName, setDisplayName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [departmentUnit, setDepartmentUnit] = useState<string>(DEPARTMENT_TEAMS[0]);
  const [password, setPassword] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchStaffMembers(staffToken);
      setMembers(list);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load authorized staff members.'
      );
    } finally {
      setLoading(false);
    }
  }, [staffToken]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    setSaving(true);
    try {
      const created = await createStaffMember(
        {
          displayName,
          identifier,
          departmentUnit,
          password,
          isAdmin,
        },
        staffToken
      );
      setMembers((prev) => [...prev, created]);
      setDisplayName('');
      setIdentifier('');
      setPassword('');
      setIsAdmin(false);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to add authorized staff member.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (member: StaffMemberSummary) => {
    setActionError('');
    try {
      const updated = await updateStaffMember(
        member.id,
        { active: !member.active },
        staffToken
      );
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update member access.'
      );
    }
  };

  const handleDelete = async (member: StaffMemberSummary) => {
    setActionError('');
    try {
      await deleteStaffMember(member.id, staffToken);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to remove member.'
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-members-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div>
            <h2
              id="staff-members-dialog-title"
              className="text-base font-bold text-slate-900 flex items-center gap-2"
            >
              <ShieldCheck className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <span>Authorized Department Members</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Only active staff accounts listed here (or emails in STAFF_ALLOWED_EMAILS) can access the Department Dashboard.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close staff access manager"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Add Authorized Member Form */}
          <form
            onSubmit={handleAddMember}
            className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
          >
            <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <UserPlus className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
              <span>Add authorized staff member</span>
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="member-name" className="block text-xs font-medium text-slate-700">
                  Officer full name
                </label>
                <input
                  id="member-name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Rohan Kulkarni"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="member-email" className="block text-xs font-medium text-slate-700">
                  Department email or officer ID
                </label>
                <input
                  id="member-email"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. rohan@pwd.gov.in"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="member-unit" className="block text-xs font-medium text-slate-700">
                  Department unit
                </label>
                <select
                  id="member-unit"
                  value={departmentUnit}
                  onChange={(e) => setDepartmentUnit(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  {DEPARTMENT_TEAMS.map((team) => (
                    <option key={team} value={team}>
                      {team}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="member-password" className="block text-xs font-medium text-slate-700">
                  Assigned password (min 8 chars)
                </label>
                <input
                  id="member-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Set password for this member"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isAdmin}
                  onChange={(e) => setIsAdmin(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                <span>Allow this member to manage staff access (Admin)</span>
              </label>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{saving ? 'Adding member...' : 'Add authorized member'}</span>
              </button>
            </div>
          </form>

          {actionError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900"
            >
              {actionError}
            </div>
          )}

          {/* Roster List */}
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              Current department roster ({members.length})
            </h3>
            {loading ? (
              <div className="mt-2 h-24 animate-pulse rounded-lg border border-slate-200 bg-slate-50" />
            ) : error ? (
              <p className="mt-2 text-xs text-red-700">{error}</p>
            ) : members.length === 0 ? (
              <p className="mt-2 text-xs text-slate-600">
                No individual roster accounts yet (access is currently using the environment passcode). Add specific members above to assign individual logins.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                {members.map((member) => {
                  const isSelf = member.id === currentStaffId;
                  return (
                    <li
                      key={member.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900">
                          {member.displayName}
                          {isSelf && (
                            <span className="ml-2 text-xs font-normal text-slate-500">(You)</span>
                          )}
                        </p>
                        <p className="text-xs text-slate-600 truncate">
                          <span className="font-mono">{member.identifier}</span> · {member.departmentUnit} ·{' '}
                          {member.isAdmin ? 'Admin' : 'Staff'} ·{' '}
                          <span className={member.active ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                            {member.active ? 'Active' : 'Suspended'}
                          </span>
                        </p>
                      </div>

                      {!isSelf && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(member)}
                            className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {member.active ? 'Suspend access' : 'Restore access'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${member.displayName}`}
                            onClick={() => handleDelete(member)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Remove</span>
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
