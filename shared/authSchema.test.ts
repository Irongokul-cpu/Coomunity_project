import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PublicLoginSchema,
  PublicRegisterSchema,
  StaffLoginSchema,
  StaffSetupSchema,
  normalizeIdentifier,
} from './authSchema';

test('normalizeIdentifier trims whitespace and lowercases', () => {
  assert.equal(normalizeIdentifier('  Aarav@Example.IN  '), 'aarav@example.in');
});

test('PublicRegisterSchema validates resident registration fields', () => {
  const valid = PublicRegisterSchema.safeParse({
    displayName: 'Aarav Mehta',
    identifier: 'aarav@example.in',
    city: 'Bengaluru',
    password: 'roaduser123',
  });
  assert.equal(valid.success, true);

  const shortPass = PublicRegisterSchema.safeParse({
    displayName: 'Aarav Mehta',
    identifier: 'aarav@example.in',
    password: '123',
  });
  assert.equal(shortPass.success, false);
});

test('StaffSetupSchema enforces at least 8-character password and division', () => {
  const valid = StaffSetupSchema.safeParse({
    displayName: 'Meera Nair',
    identifier: 'meera.nair@pwd.gov.in',
    departmentUnit: 'BBMP Road Maintenance — East Zone',
    password: 'DeptStaff!2026',
  });
  assert.equal(valid.success, true);

  const weakPass = StaffSetupSchema.safeParse({
    displayName: 'Meera Nair',
    identifier: 'meera.nair@pwd.gov.in',
    departmentUnit: 'BBMP Road Maintenance — East Zone',
    password: 'short',
  });
  assert.equal(weakPass.success, false);
});

test('PublicLoginSchema and StaffLoginSchema reject empty credentials', () => {
  assert.equal(PublicLoginSchema.safeParse({ identifier: '', password: '' }).success, false);
  assert.equal(StaffLoginSchema.safeParse({ identifier: 'eng', password: '' }).success, false);
});
