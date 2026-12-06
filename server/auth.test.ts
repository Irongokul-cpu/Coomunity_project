import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AuthStore,
  hashPassword,
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
} from './auth';

function createTempAuthFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sadaksetu-auth-'));
  return path.join(dir, 'auth.json');
}

test('hashPassword and verifyPassword validate matching passwords and reject wrong ones', () => {
  const hash = hashPassword('MySecurePass!9');
  assert.equal(verifyPassword('MySecurePass!9', hash), true);
  assert.equal(verifyPassword('WrongPass!9', hash), false);
});

test('signAuthToken and verifyAuthToken reject tampered and expired tokens', () => {
  const token = signAuthToken({
    id: 'pub-123',
    role: 'resident',
    identifier: 'resident@example.in',
    displayName: 'Resident User',
  });
  const verified = verifyAuthToken(token);
  assert.equal(verified?.id, 'pub-123');
  assert.equal(verified?.role, 'resident');

  const tampered = `${token.slice(0, -2)}xx`;
  assert.equal(verifyAuthToken(tampered), null);

  const expired = signAuthToken(
    {
      id: 'pub-123',
      role: 'resident',
      identifier: 'resident@example.in',
      displayName: 'Resident User',
    },
    -1000
  );
  assert.equal(verifyAuthToken(expired), null);
});

test('AuthStore enforces strict separation between resident and staff credentials', () => {
  const store = new AuthStore(createTempAuthFile());
  assert.equal(store.isStaffSetupRequired(), true);

  const resReg = store.registerResident({
    displayName: 'Aarav Mehta',
    identifier: 'aarav@example.in',
    city: 'Bengaluru',
    password: 'ResidentPass1',
  });
  assert.equal(resReg.ok, true);

  const staffAttemptWithResident = store.loginStaff({
    identifier: 'aarav@example.in',
    password: 'ResidentPass1',
  });
  assert.equal(staffAttemptWithResident.ok, false);

  const staffSetup = store.setupFirstStaffAdmin({
    displayName: 'Meera Nair',
    identifier: 'meera@pwd.gov.in',
    departmentUnit: 'PWD Road Safety',
    password: 'StaffPassword!2026',
  });
  assert.equal(staffSetup.ok, true);
  if (staffSetup.ok) {
    assert.equal(staffSetup.user.isAdmin, true);
  }
  assert.equal(store.isStaffSetupRequired(), false);

  const secondSetup = store.setupFirstStaffAdmin({
    displayName: 'Other Officer',
    identifier: 'other@pwd.gov.in',
    departmentUnit: 'PWD',
    password: 'AnotherPassword!2026',
  });
  assert.equal(secondSetup.ok, false);
  if (!secondSetup.ok) {
    assert.equal(secondSetup.status, 409);
  }

  const residentAttemptWithStaff = store.loginResident({
    identifier: 'meera@pwd.gov.in',
    password: 'StaffPassword!2026',
  });
  assert.equal(residentAttemptWithStaff.ok, false);
});

test('AuthStore restricts staff login to admin-approved members and revokes deactivated members', () => {
  const store = new AuthStore(createTempAuthFile());
  const adminSetup = store.setupFirstStaffAdmin({
    displayName: 'Chief Engineer',
    identifier: 'chief@pwd.gov.in',
    departmentUnit: 'BBMP Road Maintenance — East Zone',
    password: 'ChiefPassword!2026',
  });
  assert.equal(adminSetup.ok, true);
  if (!adminSetup.ok) return;

  // Unapproved person cannot log in
  const outsider = store.loginStaff({
    identifier: 'outsider@example.com',
    password: 'ChiefPassword!2026',
  });
  assert.equal(outsider.ok, false);

  // Admin adds an authorized member
  const added = store.createStaffMember({
    displayName: 'Rohan Kulkarni',
    identifier: 'rohan@pwd.gov.in',
    departmentUnit: 'PMC Road Engineering — West Division',
    password: 'RohanPassword!2026',
    isAdmin: false,
  });
  assert.equal(added.ok, true);
  if (!added.ok) return;

  // Authorized member can log in
  const rohanLogin = store.loginStaff({
    identifier: 'rohan@pwd.gov.in',
    password: 'RohanPassword!2026',
  });
  assert.equal(rohanLogin.ok, true);
  if (!rohanLogin.ok) return;
  assert.equal(store.isStaffAuthorized(rohanLogin.user), true);

  // Deactivating immediately revokes authorization & blocks login
  const deactivated = store.updateStaffMember(
    added.member.id,
    { active: false },
    adminSetup.user.id
  );
  assert.equal(deactivated.ok, true);
  assert.equal(store.isStaffAuthorized(rohanLogin.user), false);

  const blockedLogin = store.loginStaff({
    identifier: 'rohan@pwd.gov.in',
    password: 'RohanPassword!2026',
  });
  assert.equal(blockedLogin.ok, false);

  // Admin cannot deactivate or delete self
  const selfDelete = store.deleteStaffMember(adminSetup.user.id, adminSetup.user.id);
  assert.equal(selfDelete.ok, false);
});
