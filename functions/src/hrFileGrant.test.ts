import assert from 'node:assert/strict';
import {
  decideHrFileGrant,
  mergeHrReadGrant,
  mergeHrUploadGrant,
  type HrFileGrantInput,
} from './hrFileGrant';

const NOW = 1_700_000_000_000;
const file = { leaf: 'hrfile001', contentType: 'image/png', size: 2048 };

function input(overrides: Partial<HrFileGrantInput> = {}): HrFileGrantInput {
  return {
    signedIn: true,
    emailVerified: true,
    uid: 'hr-mig',
    lockedClaim: false,
    profileStatus: 'ACTIVE',
    accountKind: 'STAFF',
    departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
    entity: 'MIG',
    role: 'STAFF',
    employeeId: 'emp-mig',
    mode: 'upload',
    recordExists: true,
    recordEntity: 'MIG',
    existingCount: 0,
    files: [file],
    nowMs: NOW,
    ...overrides,
  };
}

const allowed = decideHrFileGrant(input());
assert.equal(allowed.ok, true);
if (allowed.ok) assert.equal(allowed.expiresAt, NOW + 10 * 60 * 1000);

assert.equal(decideHrFileGrant(input({ departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', mode: 'read', files: [] })).ok, true);
assert.equal(decideHrFileGrant(input({ departmentCode: 'PHONG_TAI_CHINH_KE_TOAN' })).ok, false);
assert.equal(decideHrFileGrant(input({ departmentCode: 'PHONG_KINH_DOANH', mode: 'read', files: [] })).ok, false);
assert.equal(decideHrFileGrant(input({ accountKind: 'CUSTOMER', mode: 'read', files: [] })).ok, false);
assert.equal(decideHrFileGrant(input({ entity: 'MIG', recordEntity: 'MVN' })).ok, false);
assert.equal(decideHrFileGrant(input({ role: 'SUPREME_ADMIN', entity: 'ALL', recordEntity: 'MVN' })).ok, true);
assert.equal(decideHrFileGrant(input({ recordExists: false })).ok, false);
assert.equal(decideHrFileGrant(input({ files: [{ ...file, contentType: 'application/zip' }] })).ok, false);
assert.equal(decideHrFileGrant(input({ existingCount: 30 })).ok, false);
assert.equal(decideHrFileGrant(input({ lockedClaim: true })).ok, false);

const uploaded = mergeHrUploadGrant({ admin: true, migHrRd: 'MIG/emp-mig' }, 'MIG/emp-mig', NOW);
assert.equal(uploaded.admin, true);
assert.equal(uploaded.migHrUp, 'MIG/emp-mig');
assert.equal(uploaded.migHrRd, 'MIG/emp-mig');
const read = mergeHrReadGrant(uploaded, 'MIG/emp-mig', NOW + 1);
assert.equal(read.migHrUp, 'MIG/emp-mig');
assert.equal(read.migHrRdExp, NOW + 1);

console.log('hrFileGrant.test.ts: ok');
