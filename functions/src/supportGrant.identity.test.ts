/**
 * Independent QA of PR #81: operator role alone is NOT proof of MIG identity.
 * Pure-function boundary tests; full Auth/named-Firestore/Functions Emulator
 * regression runs separately in supportGrant.security.emulator.test.ts.
 */
import assert from 'node:assert/strict';
import { migSupportOperatorApproved } from './uploadGrant';

const staff = {
  email: 'operator@qa.invalid',
  accountKind: 'STAFF',
  status: 'ACTIVE',
  role: 'SUPPORT',
  departmentCode: 'PHONG_CSKH_BAO_HANH',
};
function test(name: string, expected: boolean, profile: Parameters<typeof migSupportOperatorApproved>[0], authEmail: string) {
  assert.equal(migSupportOperatorApproved(profile, authEmail), expected, name);
}

// A UID-bound profile with a different address must NOT acquire operator rights.
// The existing PR #81 Emulator test already expects this deny but cannot run without runners.
test('UID profile email mismatch, despite SUPREME_ADMIN', false,
  { ...staff, role: 'SUPREME_ADMIN', email: 'different@qa.invalid' }, 'operator@qa.invalid');
test('shared Auth user with staff-style role but CUSTOMER profile', false,
  { ...staff, accountKind: 'CUSTOMER' }, 'operator@qa.invalid');
test('other nonstaff account kind may not impersonate MIG staff', false,
  { ...staff, accountKind: 'PARTNER' }, 'operator@qa.invalid');
test('customer UID with staff email-index alias cannot elevate', false,
  { ...staff, uidAccountKind: 'CUSTOMER' }, 'operator@qa.invalid');
test('missing persisted email is not a verified binding', false,
  { ...staff, email: '' }, 'operator@qa.invalid');
test('no persisted MIG profile', false, null, 'operator@qa.invalid');
test('locked MIG staff', false, { ...staff, status: 'LOCKED' }, 'operator@qa.invalid');
test('stale/deleted MIG staff', false, { ...staff, status: 'DELETED' }, 'operator@qa.invalid');
test('ordinary HR not support operator', false,
  { ...staff, role: 'STAFF', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' }, 'operator@qa.invalid');

// Legitimate active staff in MIG, including legacy no-status or no-kind records.
test('persisted current CSKH', true, { ...staff, role: 'STAFF' }, 'operator@qa.invalid');
test('persisted board', true,
  { ...staff, role: 'SUPREME_ADMIN', departmentCode: 'BAN_TONG_GIAM_DOC' }, 'operator@qa.invalid');
test('legacy email-linked account, no accountKind/status', true,
  { email: 'legacy@qa.invalid', role: 'SUPPORT', departmentCode: '', status: undefined, accountKind: undefined },
  'legacy@qa.invalid');
test('case-insensitive canonical Auth/profile email match', true,
  { ...staff, email: '  OPERATOR@QA.INVALID  ' }, 'operator@qa.invalid');

console.log('supportGrant.identity.test.ts: 13 independent positive/negative identity guards passed');
