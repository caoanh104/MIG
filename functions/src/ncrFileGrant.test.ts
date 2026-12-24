import assert from 'node:assert/strict';
import {
  countStoredNcrFiles,
  decideNcrFileGrant,
  mergeNcrReadGrant,
  mergeNcrUploadGrant,
  type NcrFileGrantInput
} from './ncrFileGrant';

const NOW = 1_700_000_000_000;
const file = { leaf: 'ncrfile01', contentType: 'image/png', size: 2048 };

function input(overrides: Partial<NcrFileGrantInput> = {}): NcrFileGrantInput {
  return {
    signedIn: true,
    emailVerified: true,
    uid: 'qa-1',
    lockedClaim: false,
    profileStatus: 'ACTIVE',
    accountKind: 'STAFF',
    departmentCode: 'PHONG_QA_QC',
    entity: 'MSG',
    role: 'STAFF',
    ncrId: 'ncr-grant-1',
    mode: 'upload',
    recordExists: true,
    recordEntity: 'MSG',
    recordStatus: 'OPEN',
    existingImages: 0,
    existingPdfs: 0,
    files: [file],
    nowMs: NOW,
    ...overrides
  };
}

const allowed = decideNcrFileGrant(input());
assert.equal(allowed.ok, true);
if (allowed.ok) assert.equal(allowed.expiresAt, NOW + 10 * 60 * 1000);

assert.equal(decideNcrFileGrant(input({ role: '', profileStatus: null })).ok, false);
assert.equal(decideNcrFileGrant(input({ accountKind: 'CUSTOMER', role: 'STAFF' })).ok, false);
assert.equal(decideNcrFileGrant(input({ entity: 'MIG' })).ok, false);
assert.equal(decideNcrFileGrant(input({ recordExists: false })).ok, false);
assert.equal(decideNcrFileGrant(input({ recordStatus: 'CLOSED' })).ok, false);
assert.equal(decideNcrFileGrant(input({ recordStatus: 'PENDING_CLOSE' })).ok, false);
assert.equal(decideNcrFileGrant(input({ recordStatus: '' })).ok, true);
assert.equal(decideNcrFileGrant(input({ mode: 'read', recordStatus: 'CLOSED', files: [] })).ok, true);
assert.equal(decideNcrFileGrant(input({ role: 'SUPREME_ADMIN', entity: 'MIG', departmentCode: 'BAN_TONG_GIAM_DOC' })).ok, true);
assert.equal(decideNcrFileGrant(input({ entity: 'ALL', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' })).ok, true);
// Phòng Kinh doanh cùng pháp nhân được đọc tệp NCR; pháp nhân khác thì không.
assert.equal(decideNcrFileGrant(input({
  uid: 'kd-1',
  departmentCode: 'PHONG_KINH_DOANH',
  role: 'STAFF',
  mode: 'read',
  files: []
})).ok, true);
assert.equal(decideNcrFileGrant(input({
  uid: 'kd-head',
  departmentCode: 'PHONG_KINH_DOANH',
  role: 'DEPT_HEAD',
  mode: 'read',
  recordStatus: 'CLOSED',
  files: []
})).ok, true);
assert.equal(decideNcrFileGrant(input({
  uid: 'kd-other',
  departmentCode: 'PHONG_KINH_DOANH',
  entity: 'MIG',
  recordEntity: 'MSG',
  mode: 'read',
  files: []
})).ok, false);

const excel = decideNcrFileGrant(input({
  files: [{ leaf: 'sheet0001', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 100 }]
}));
assert.equal(excel.ok, false);
const huge = decideNcrFileGrant(input({ files: [{ leaf: 'ncrfile01', contentType: 'image/jpeg', size: 10 * 1024 * 1024 + 1 }] }));
assert.equal(huge.ok, false);
const exact = decideNcrFileGrant(input({ files: [{ leaf: 'ncrfile01', contentType: 'application/pdf', size: 10 * 1024 * 1024 }] }));
assert.equal(exact.ok, true);
assert.equal(decideNcrFileGrant(input({ existingImages: 6 })).ok, false);
assert.equal(decideNcrFileGrant(input({ existingPdfs: 2, files: [{ leaf: 'report01', contentType: 'application/pdf', size: 100 }] })).ok, false);
assert.equal(decideNcrFileGrant(input({ files: [] })).ok, false);

const merged = mergeNcrUploadGrant({ admin: true, migUploadOrder: 'plan-1', role: 'STAFF' }, 'MSG/ncr-grant-1', NOW);
assert.equal(merged.migNcrUp, 'MSG/ncr-grant-1');
assert.equal(merged.migUploadOrder, 'plan-1');
assert.equal(merged.admin, true);
assert.equal(merged.role, 'STAFF');
const read = mergeNcrReadGrant(merged, 'MSG/ncr-grant-1', NOW);
assert.equal(read.migNcrRd, 'MSG/ncr-grant-1');
assert.equal(read.migNcrUp, 'MSG/ncr-grant-1');
assert.deepEqual(countStoredNcrFiles([
  { kind: 'image', contentType: 'image/png' },
  { kind: 'pdf' },
  { contentType: 'image/jpeg' }
]), { images: 2, pdfs: 1 });

console.log('ncrFileGrant.test.ts: passed');
