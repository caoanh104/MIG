import assert from 'node:assert/strict';
import { DOC_FILE_TYPES } from './docFileTypes';
import {
  claimsByteLength,
  decideDocFileGrant,
  docGrantScope,
  mergeDocReadGrant,
  mergeDocUploadGrant,
  type DocFileGrantInput,
} from './docFileGrant';
import { mergeOrderReadGrant, mergeOrderUploadGrant, mergeUploadGrant } from './uploadGrant';

const DOC = 'doc-mig-' + 'k'.repeat(5);
const REV = `${DOC}-r-a`;

function input(overrides: Partial<DocFileGrantInput> = {}): DocFileGrantInput {
  return {
    signedIn: true,
    emailVerified: true,
    uid: 'author-1',
    lockedClaim: false,
    adminClaim: false,
    tokenRole: '',
    profileStatus: 'ACTIVE',
    profileId: 'author-1',
    departmentCode: 'KHOI_RD_CONG_NGHE',
    entity: 'MIG',
    role: 'STAFF',
    accountKind: 'STAFF',
    revisionId: REV,
    mode: 'upload',
    revisionExists: true,
    registerExists: true,
    recordEntity: 'MIG',
    docId: DOC,
    folderGroup: '01',
    revisionStatus: 'DRAFT',
    approvalState: 'NONE',
    authorUid: 'author-1',
    existingFileCount: 0,
    archived: false,
    fileReaderDepartments: [],
    controllerProfileIds: ['controller-1'],
    approverProfileIds: ['approver-1'],
    approverDeptHeads: ['PHONG_QA_QC'],
    settingsExists: true,
    files: [{ leaf: 'abcdefgh.pdf', contentType: 'application/pdf', size: 100 }],
    nowMs: 1_700_000_000_000,
    ...overrides,
  };
}

for (const row of DOC_FILE_TYPES) {
  const ext = row.extensions[0];
  const leaf = `abcdefgh.${ext}`;
  const ok = decideDocFileGrant(input({ files: [{ leaf, contentType: row.contentType, size: row.maxBytes - 1 }] }));
  assert.equal(ok.ok, true, `${ext} dưới ngưỡng`);
  const over = decideDocFileGrant(input({ files: [{ leaf, contentType: row.contentType, size: row.maxBytes }] }));
  assert.equal(over.ok, false, `${ext} đúng ngưỡng phải bị từ chối`);
  const mismatch = decideDocFileGrant(input({ files: [{ leaf, contentType: 'application/pdf', size: 10 }] }));
  if (row.contentType !== 'application/pdf') assert.equal(mismatch.ok, false, `${ext} lệch loại`);
}

assert.equal(decideDocFileGrant(input({
  files: Array.from({ length: 11 }, () => ({ leaf: 'abcdefgh.pdf', contentType: 'application/pdf', size: 10 })),
})).ok, false);
assert.equal(decideDocFileGrant(input({ revisionStatus: 'RELEASED' })).ok, false);
assert.equal(decideDocFileGrant(input({ uid: 'other', profileId: 'other' })).ok, false);
assert.equal(decideDocFileGrant(input({ lockedClaim: true })).ok, false);
assert.equal(decideDocFileGrant(input({ emailVerified: false })).ok, false);
assert.equal(decideDocFileGrant(input({ entity: 'MVN', recordEntity: 'MIG' })).ok, false);
assert.equal(decideDocFileGrant(input({ profileStatus: 'LOCKED' })).ok, false);
assert.equal(decideDocFileGrant(input({ existingFileCount: 20 })).ok, false);
assert.equal(decideDocFileGrant(input({ uid: 'controller-1', profileId: 'controller-1' })).ok, true);

const readReleased = decideDocFileGrant(input({
  mode: 'read',
  revisionStatus: 'RELEASED',
  uid: 'reader',
  profileId: 'reader',
  files: [],
}));
assert.equal(readReleased.ok, true);
assert.equal(decideDocFileGrant(input({
  mode: 'read',
  revisionStatus: 'RELEASED',
  fileReaderDepartments: ['PHONG_QA_QC'],
  departmentCode: 'PHONG_KINH_DOANH',
  uid: 'reader',
  profileId: 'reader',
  files: [],
})).ok, false);
assert.equal(decideDocFileGrant(input({
  mode: 'read',
  revisionStatus: 'RELEASED',
  fileReaderDepartments: ['PHONG_QA_QC'],
  departmentCode: 'PHONG_QA_QC',
  uid: 'reader',
  profileId: 'reader',
  files: [],
})).ok, true);
assert.equal(decideDocFileGrant(input({
  mode: 'read',
  revisionStatus: 'DRAFT',
  uid: 'reader',
  profileId: 'reader',
  files: [],
})).ok, false);
assert.equal(decideDocFileGrant(input({
  mode: 'read',
  revisionStatus: 'OBSOLETE',
  uid: 'author-1',
  files: [],
})).ok, true);
assert.equal(decideDocFileGrant(input({
  mode: 'read',
  revisionStatus: 'TRIAL',
  uid: 'approver-1',
  profileId: 'approver-1',
  fileReaderDepartments: ['PHONG_QA_QC'],
  departmentCode: 'KHOI_RD_CONG_NGHE',
  files: [],
})).ok, true);

const scope = docGrantScope('MIG', DOC, REV);
let claims: Record<string, unknown> = {
  admin: true,
  role: 'SUPREME_ADMIN',
  departmentCode: 'BAN_TONG_GIAM_DOC',
  support: true,
  migStaff: true,
};
claims = mergeUploadGrant(claims, 'GY-12345678', 10);
claims = mergeOrderUploadGrant(claims, 'o'.repeat(128), 'MSG', 'erp_order_acceptance', 11);
claims = mergeOrderReadGrant(claims, 'MSG', 'r'.repeat(128), 'erp_order_shipments', 12);
const merged = mergeDocReadGrant(mergeDocUploadGrant(claims, scope, 13), scope, 14);
assert.equal(merged.migUploadTicket, 'GY-12345678');
assert.equal(merged.migUploadOrder, 'o'.repeat(128));
assert.equal(merged.migOrderReadRecord, 'r'.repeat(128));
assert.equal(merged.migDocUp, scope);
assert.equal(merged.migDocRd, scope);
assert.equal(merged.support, true);
assert.ok(claimsByteLength(merged) < 1000, `claims ${claimsByteLength(merged)} bytes`);

const maxDoc = 'doc-mig-' + 'a'.repeat(40);
const maxRev = `${maxDoc}-r-${'b'.repeat(12)}`;
const maxScope = docGrantScope('MIG', maxDoc, maxRev);
const maxClaims = mergeDocReadGrant(mergeDocUploadGrant({
  admin: true,
  role: 'SUPREME_ADMIN',
  departmentCode: 'BAN_TONG_GIAM_DOC',
  support: true,
  migUploadTicket: 'GY-12345678',
  migUploadExp: 1_730_000_000_000,
  migUploadOrder: 'o'.repeat(128),
  migUploadOrderEntity: 'MSG',
  migUploadOrderCollection: 'erp_order_acceptance',
  migUploadOrderExp: 1_730_000_000_000,
  migOrderReadEntity: 'MSG',
  migOrderReadRecord: 'r'.repeat(128),
  migOrderReadCollection: 'erp_order_shipments',
  migOrderReadExp: 1_730_000_000_000,
}, maxScope, 1_730_000_000_000), maxScope, 1_730_000_000_000);
assert.ok(claimsByteLength(maxClaims) < 1000, `max claims ${claimsByteLength(maxClaims)}`);

console.log('docFileGrant.test.ts: passed');
