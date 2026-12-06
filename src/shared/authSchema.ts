import { z } from 'zod';

export type PortalRole = 'resident' | 'staff';

export interface AuthenticatedUser {
  id: string;
  role: PortalRole;
  identifier: string;
  displayName: string;
  departmentUnit?: string;
  city?: string;
  isAdmin?: boolean;
}

export interface AuthSession {
  token: string;
  user: AuthenticatedUser;
}

export interface StaffMemberSummary {
  id: string;
  identifier: string;
  displayName: string;
  departmentUnit: string;
  isAdmin: boolean;
  active: boolean;
  createdAt: string;
}

export function normalizeIdentifier(raw: string): string {
  return raw.trim().toLowerCase();
}

export function parseAllowedEmailList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => normalizeIdentifier(s))
    .filter(Boolean);
}

export const PublicRegisterSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Please enter your full name (at least 2 characters).')
    .max(80, 'Name must be 80 characters or fewer.'),
  identifier: z
    .string()
    .trim()
    .min(4, 'Enter a valid email address or mobile number.')
    .max(120, 'Email or phone is too long.'),
  city: z.string().trim().max(80).optional().default(''),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters.')
    .max(128, 'Password is too long.'),
});

export type PublicRegisterInput = z.infer<typeof PublicRegisterSchema>;

export const PublicLoginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(4, 'Enter your registered email address or mobile number.')
    .max(120),
  password: z
    .string()
    .min(1, 'Please enter your password.')
    .max(128),
});

export type PublicLoginInput = z.infer<typeof PublicLoginSchema>;

export const StaffSetupSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Enter officer full name (at least 2 characters).')
    .max(80),
  identifier: z
    .string()
    .trim()
    .min(4, 'Enter a department email or officer ID.')
    .max(120),
  departmentUnit: z
    .string()
    .trim()
    .min(2, 'Enter or select your department division.')
    .max(120),
  password: z
    .string()
    .min(8, 'Staff password must be at least 8 characters.')
    .max(128),
});

export type StaffSetupInput = z.infer<typeof StaffSetupSchema>;

export const StaffLoginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Enter your department email or officer ID.')
    .max(120),
  password: z
    .string()
    .min(1, 'Enter your staff password.')
    .max(128),
});

export type StaffLoginInput = z.infer<typeof StaffLoginSchema>;

export const CreateStaffMemberSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Enter officer full name (at least 2 characters).')
    .max(80),
  identifier: z
    .string()
    .trim()
    .min(4, 'Enter the authorized department email or officer ID.')
    .max(120),
  departmentUnit: z
    .string()
    .trim()
    .min(2, 'Select a department division.')
    .max(120),
  password: z
    .string()
    .min(8, 'Initial staff password must be at least 8 characters.')
    .max(128),
  isAdmin: z.boolean().optional().default(false),
});

export type CreateStaffMemberInput = z.infer<typeof CreateStaffMemberSchema>;

export const UpdateStaffMemberSchema = z.object({
  active: z.boolean().optional(),
  isAdmin: z.boolean().optional(),
});

export type UpdateStaffMemberInput = z.infer<typeof UpdateStaffMemberSchema>;
