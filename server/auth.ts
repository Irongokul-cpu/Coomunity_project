import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeIdentifier,
  parseAllowedEmailList,
  type AuthenticatedUser,
  type CreateStaffMemberInput,
  type PortalRole,
  type PublicLoginInput,
  type PublicRegisterInput,
  type StaffLoginInput,
  type StaffMemberSummary,
  type StaffSetupInput,
  type UpdateStaffMemberInput,
} from '../src/shared/authSchema';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// In-memory signing secret fallback if SESSION_SECRET is unset (never written to disk)
const EPHEMERAL_SIGNING_KEY = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_SIGNING_KEY;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

export interface TokenPayload {
  sub: string;
  role: PortalRole;
  identifier: string;
  displayName: string;
  departmentUnit?: string;
  city?: string;
  isAdmin?: boolean;
  exp: number;
}

export function signAuthToken(user: AuthenticatedUser, ttlMs = TOKEN_TTL_MS): string {
  const payload: TokenPayload = {
    sub: user.id,
    role: user.role,
    identifier: user.identifier,
    displayName: user.displayName,
    departmentUnit: user.departmentUnit,
    city: user.city,
    isAdmin: user.isAdmin,
    exp: Date.now() + ttlMs,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifyAuthToken(token: string): AuthenticatedUser | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const encodedPayload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf-8')
    ) as TokenPayload;

    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    if (decoded.role !== 'resident' && decoded.role !== 'staff') {
      return null;
    }
    if (!decoded.sub || !decoded.identifier || !decoded.displayName) {
      return null;
    }

    return {
      id: decoded.sub,
      role: decoded.role,
      identifier: decoded.identifier,
      displayName: decoded.displayName,
      departmentUnit: decoded.departmentUnit,
      city: decoded.city,
      isAdmin: decoded.isAdmin,
    };
  } catch {
    return null;
  }
}

interface StoredAccount {
  id: string;
  role: PortalRole;
  identifier: string;
  displayName: string;
  departmentUnit?: string;
  city?: string;
  isAdmin?: boolean;
  active?: boolean;
  passwordHash: string;
  createdAt: string;
}

interface AuthDatabase {
  residents: StoredAccount[];
  staff: StoredAccount[];
}

export class AuthStore {
  private db: AuthDatabase = { residents: [], staff: [] };
  private filePath: string;

  constructor(customFilePath?: string) {
    this.filePath = customFilePath ?? AUTH_FILE;
    this.ensureDirectory();
    this.load();
  }

  private ensureDirectory(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private load(): void {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<AuthDatabase>;
        const staffList = Array.isArray(parsed.staff) ? parsed.staff : [];
        this.db = {
          residents: Array.isArray(parsed.residents) ? parsed.residents : [],
          staff: staffList.map((s, idx) => ({
            ...s,
            isAdmin: s.isAdmin ?? idx === 0,
            active: s.active ?? true,
          })),
        };
        return;
      }
    } catch {
      // Reset to empty auth store if corrupted
    }
    this.db = { residents: [], staff: [] };
  }

  private persist(): void {
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2), 'utf-8');
    fs.renameSync(tmp, this.filePath);
  }

  private toPublicUser(acc: StoredAccount): AuthenticatedUser {
    return {
      id: acc.id,
      role: acc.role,
      identifier: acc.identifier,
      displayName: acc.displayName,
      departmentUnit: acc.departmentUnit,
      city: acc.city,
      isAdmin: acc.role === 'staff' ? Boolean(acc.isAdmin) : undefined,
    };
  }

  private toStaffSummary(acc: StoredAccount): StaffMemberSummary {
    return {
      id: acc.id,
      identifier: acc.identifier,
      displayName: acc.displayName,
      departmentUnit: acc.departmentUnit || 'Road Safety Department',
      isAdmin: Boolean(acc.isAdmin),
      active: acc.active !== false,
      createdAt: acc.createdAt,
    };
  }

  private getAllowedStaffIdentifiers(): string[] {
    const list = parseAllowedEmailList(process.env.STAFF_ALLOWED_EMAILS);
    const singleAdmin = process.env.STAFF_ADMIN_EMAIL?.trim().toLowerCase();
    if (singleAdmin && !list.includes(singleAdmin)) {
      list.push(singleAdmin);
    }
    return list;
  }

  private isAllowedByEnvAllowlist(normalizedIdentifier: string): boolean {
    const allowlist = this.getAllowedStaffIdentifiers();
    if (allowlist.length === 0) return true;
    return allowlist.includes(normalizedIdentifier);
  }

  public isEnvStaffPasscodeConfigured(): boolean {
    return Boolean(process.env.STAFF_DEMO_PASSCODE?.trim());
  }

  public isStaffSetupRequired(): boolean {
    if (this.isEnvStaffPasscodeConfigured()) {
      return false;
    }
    return this.db.staff.length === 0;
  }

  public isStaffAuthorized(user: AuthenticatedUser): boolean {
    if (user.role !== 'staff') return false;
    if (!this.isAllowedByEnvAllowlist(user.identifier)) {
      return false;
    }
    if (user.id.startsWith('staff-env-')) {
      return this.isEnvStaffPasscodeConfigured();
    }
    const account = this.db.staff.find((s) => s.id === user.id);
    if (!account) return false;
    return account.active !== false;
  }

  public registerResident(input: PublicRegisterInput): {
    ok: true;
    user: AuthenticatedUser;
    token: string;
  } | { ok: false; status: number; error: string } {
    const normalized = normalizeIdentifier(input.identifier);
    if (this.db.residents.some((r) => r.identifier === normalized)) {
      return {
        ok: false,
        status: 409,
        error: 'An account with this email or mobile number already exists. Please sign in.',
      };
    }

    if (this.db.staff.some((s) => s.identifier === normalized)) {
      return {
        ok: false,
        status: 409,
        error: 'This identifier is reserved for department staff. Use a personal resident email or phone.',
      };
    }

    const account: StoredAccount = {
      id: `pub-${crypto.randomBytes(5).toString('hex')}`,
      role: 'resident',
      identifier: normalized,
      displayName: input.displayName.trim(),
      city: input.city?.trim() || undefined,
      active: true,
      passwordHash: hashPassword(input.password),
      createdAt: new Date().toISOString(),
    };

    this.db.residents.push(account);
    this.persist();

    const user = this.toPublicUser(account);
    return { ok: true, user, token: signAuthToken(user) };
  }

  public loginResident(input: PublicLoginInput): {
    ok: true;
    user: AuthenticatedUser;
    token: string;
  } | { ok: false; status: number; error: string } {
    const normalized = normalizeIdentifier(input.identifier);
    const account = this.db.residents.find((r) => r.identifier === normalized);

    if (!account || !verifyPassword(input.password, account.passwordHash)) {
      return {
        ok: false,
        status: 401,
        error: 'Invalid resident email/phone or password. Please check your credentials or create an account.',
      };
    }

    const user = this.toPublicUser(account);
    return { ok: true, user, token: signAuthToken(user) };
  }

  public setupFirstStaffAdmin(input: StaffSetupInput): {
    ok: true;
    user: AuthenticatedUser;
    token: string;
  } | { ok: false; status: number; error: string } {
    if (this.isEnvStaffPasscodeConfigured()) {
      return {
        ok: false,
        status: 409,
        error: 'Department staff credentials are managed via environment configuration.',
      };
    }

    if (this.db.staff.length > 0) {
      return {
        ok: false,
        status: 409,
        error: 'Department administrator has already been set up. Please sign in with an authorized staff account.',
      };
    }

    const normalized = normalizeIdentifier(input.identifier);
    if (!this.isAllowedByEnvAllowlist(normalized)) {
      return {
        ok: false,
        status: 403,
        error: 'This email/ID is not on the authorized department allowlist.',
      };
    }

    if (this.db.residents.some((r) => r.identifier === normalized)) {
      return {
        ok: false,
        status: 409,
        error: 'This identifier is already registered as a resident account. Use a separate department ID or email.',
      };
    }

    const account: StoredAccount = {
      id: `staff-${crypto.randomBytes(5).toString('hex')}`,
      role: 'staff',
      identifier: normalized,
      displayName: input.displayName.trim(),
      departmentUnit: input.departmentUnit.trim(),
      isAdmin: true,
      active: true,
      passwordHash: hashPassword(input.password),
      createdAt: new Date().toISOString(),
    };

    this.db.staff.push(account);
    this.persist();

    const user = this.toPublicUser(account);
    return { ok: true, user, token: signAuthToken(user) };
  }

  public loginStaff(input: StaffLoginInput): {
    ok: true;
    user: AuthenticatedUser;
    token: string;
  } | { ok: false; status: number; error: string } {
    const normalized = normalizeIdentifier(input.identifier);

    if (!this.isAllowedByEnvAllowlist(normalized)) {
      return {
        ok: false,
        status: 403,
        error: 'Access denied: this email or officer ID is not authorized for the department dashboard.',
      };
    }

    const envPasscode = process.env.STAFF_DEMO_PASSCODE?.trim();

    if (envPasscode) {
      const expectedBuf = Buffer.from(envPasscode, 'utf-8');
      const providedBuf = Buffer.from(input.password, 'utf-8');
      if (
        expectedBuf.length === providedBuf.length &&
        crypto.timingSafeEqual(expectedBuf, providedBuf)
      ) {
        const user: AuthenticatedUser = {
          id: `staff-env-${crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 8)}`,
          role: 'staff',
          identifier: normalized,
          displayName: normalized.includes('@') ? normalized.split('@')[0] : input.identifier.trim(),
          departmentUnit: 'Road Safety Department',
          isAdmin: true,
        };
        return { ok: true, user, token: signAuthToken(user) };
      }
      // If env passcode didn't match, check whether an individual roster account exists with that password
    }

    const account = this.db.staff.find((s) => s.identifier === normalized);
    if (!account || !verifyPassword(input.password, account.passwordHash)) {
      return {
        ok: false,
        status: 401,
        error: 'Invalid department staff ID or password. Only authorized department members can sign in.',
      };
    }

    if (account.active === false) {
      return {
        ok: false,
        status: 403,
        error: 'Your department dashboard access has been deactivated by an administrator.',
      };
    }

    const user = this.toPublicUser(account);
    return { ok: true, user, token: signAuthToken(user) };
  }

  public listStaffMembers(): StaffMemberSummary[] {
    return this.db.staff.map((s) => this.toStaffSummary(s));
  }

  public createStaffMember(input: CreateStaffMemberInput): {
    ok: true;
    member: StaffMemberSummary;
  } | { ok: false; status: number; error: string } {
    const normalized = normalizeIdentifier(input.identifier);

    if (this.db.staff.some((s) => s.identifier === normalized)) {
      return {
        ok: false,
        status: 409,
        error: 'A department member with this email or officer ID already exists.',
      };
    }

    if (this.db.residents.some((r) => r.identifier === normalized)) {
      return {
        ok: false,
        status: 409,
        error: 'This email/phone is used by a public resident account. Use an official department email or ID.',
      };
    }

    const account: StoredAccount = {
      id: `staff-${crypto.randomBytes(5).toString('hex')}`,
      role: 'staff',
      identifier: normalized,
      displayName: input.displayName.trim(),
      departmentUnit: input.departmentUnit.trim(),
      isAdmin: Boolean(input.isAdmin),
      active: true,
      passwordHash: hashPassword(input.password),
      createdAt: new Date().toISOString(),
    };

    this.db.staff.push(account);
    this.persist();
    return { ok: true, member: this.toStaffSummary(account) };
  }

  public updateStaffMember(
    memberId: string,
    patch: UpdateStaffMemberInput,
    actingAdminId: string
  ): { ok: true; member: StaffMemberSummary } | { ok: false; status: number; error: string } {
    const member = this.db.staff.find((s) => s.id === memberId);
    if (!member) {
      return { ok: false, status: 404, error: 'Department member not found.' };
    }

    if (member.id === actingAdminId && patch.active === false) {
      return {
        ok: false,
        status: 400,
        error: 'You cannot deactivate your own active administrator account.',
      };
    }

    if (member.id === actingAdminId && patch.isAdmin === false) {
      return {
        ok: false,
        status: 400,
        error: 'You cannot remove your own administrator permissions.',
      };
    }

    if (patch.active !== undefined) {
      member.active = patch.active;
    }
    if (patch.isAdmin !== undefined) {
      member.isAdmin = patch.isAdmin;
    }

    this.persist();
    return { ok: true, member: this.toStaffSummary(member) };
  }

  public deleteStaffMember(
    memberId: string,
    actingAdminId: string
  ): { ok: true } | { ok: false; status: number; error: string } {
    if (memberId === actingAdminId) {
      return {
        ok: false,
        status: 400,
        error: 'You cannot remove your own active administrator account.',
      };
    }

    const idx = this.db.staff.findIndex((s) => s.id === memberId);
    if (idx === -1) {
      return { ok: false, status: 404, error: 'Department member not found.' };
    }

    this.db.staff.splice(idx, 1);
    this.persist();
    return { ok: true };
  }
}
