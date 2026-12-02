import assert from 'node:assert/strict';
import { GRANT_TTL_MS } from './uploadGrant';
import {
  decideProductionCostFileGrant,
  mergeProductionCostReadGrant,
  mergeProductionCostUploadGrant,
  PCOST_FILE_TTL_MS,
  PCOST_MAX_BYTES,
  PCOST_XLSX_TYPE,
  productionCostUploaderUids,
  type ProductionCostFileGrantInput,
} from './productionCostGrant';

const NOW = 1_700_000_000_000;
const XLSX = { leaf: 'bangtinh.xlsx', contentType: PCOST_XLSX_TYPE, size: 2048 };

function input(overrides: Partial<ProductionCostFileGrantInput> = {}): ProductionCostFileGrantInput {
  return {
    signedIn: true,
    emailVerified: true,
    uid: 'sx-1',
    lockedClaim: false,
    adminClaim: false,
    tokenRole: 'STAFF',
    profileStatus: 'ACTIVE',
    departmentCode: 'KHOI_SAN_XUAT_MES',
    entity: 'MIG',
    role: 'STAFF',
    recordId: 'pcost-lead-01',
    recordExists: true,
    recordEntity: 'MIG',
    recordKind: 'PRODUCTION_COST',
    costSource: 'SAN_XUAT',
    uploaderUids: [],
    mode: 'upload',
    files: [XLSX],
    nowMs: NOW,
    ...overrides,
  };
}

const allow = (overrides: Partial<ProductionCostFileGrantInput> = {}) => {
  const decision = decideProductionCostFileGrant(input(overrides));
  assert.equal(decision.ok, true, JSON.stringify(decision));
  if (decision.ok) assert.equal(decision.expiresAt, NOW + PCOST_FILE_TTL_MS);
};

const deny = (overrides: Partial<ProductionCostFileGrantInput>, code: string, messageIncludes?: string) => {
  const decision = decideProductionCostFileGrant(input(overrides));
  assert.equal(decision.ok, false, JSON.stringify(decision));
  if (!decision.ok) {
    assert.equal(decision.code, code);
    if (messageIncludes) assert.match(decision.message, new RegExp(messageIncludes));
  }
};

assert.equal(PCOST_FILE_TTL_MS, 10 * 60 * 1000);
assert.equal(PCOST_FILE_TTL_MS, GRANT_TTL_MS);
assert.equal(PCOST_MAX_BYTES, 10485760);

allow();
allow({ costSource: '' });
allow({ profileStatus: '' });
allow({ profileStatus: null });
allow({ entity: 'ALL', recordEntity: 'MSG' });
allow({ role: 'DEPT_HEAD', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'MIG', recordEntity: 'MVN' });
allow({
  adminClaim: false,
  tokenRole: 'STAFF',
  role: 'SUPREME_ADMIN',
  departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
  entity: 'MIG',
  recordEntity: 'MSG',
});

deny({ signedIn: false, uid: '' }, 'unauthenticated', 'đăng nhập');
deny({ recordId: 'pcost-' }, 'invalid-argument', 'Mã báo giá');
deny({ recordId: 'ptech-lead-01' }, 'invalid-argument', 'Mã báo giá');
deny({ recordId: 'pcost-lead 1' }, 'invalid-argument', 'Mã báo giá');
deny({ lockedClaim: true }, 'permission-denied', 'khóa');
deny({ emailVerified: false }, 'permission-denied', 'xác minh');
deny({ profileStatus: 'LOCKED' }, 'permission-denied', 'kích hoạt');
deny({ profileStatus: 'PENDING' }, 'permission-denied', 'kích hoạt');
deny({ profileStatus: 'DELETED' }, 'permission-denied', 'kích hoạt');
deny({ role: '' }, 'permission-denied', 'vai trò');
deny({
  adminClaim: true,
  tokenRole: 'SUPREME_ADMIN',
  role: '',
  departmentCode: '',
  entity: '',
  profileStatus: null,
}, 'permission-denied', 'vai trò');
deny({ recordExists: false }, 'not-found', 'Chưa có báo giá');
deny({ recordEntity: 'ALL' }, 'permission-denied', 'pháp nhân');
deny({ recordKind: 'ECN' }, 'permission-denied', 'Công nghệ');
deny({ costSource: 'CONG_NGHE' }, 'permission-denied', 'Công nghệ');
deny({
  costSource: 'CONG_NGHE',
  role: 'SUPREME_ADMIN',
  departmentCode: 'BAN_TONG_GIAM_DOC',
}, 'permission-denied', 'Công nghệ');
deny({ departmentCode: 'PHONG_KINH_DOANH', role: 'DEPT_HEAD' }, 'permission-denied', 'Quản lý sản xuất');
deny({ departmentCode: 'KHOI_RD_CONG_NGHE' }, 'permission-denied', 'Quản lý sản xuất');
deny({ departmentCode: 'PHONG_QA_QC' }, 'permission-denied', 'Quản lý sản xuất');
deny({ entity: 'MVN', recordEntity: 'MIG' }, 'permission-denied', 'pháp nhân');
deny({ entity: 'MSG', recordEntity: 'MVN', departmentCode: 'KHOI_SAN_XUAT_MES' }, 'permission-denied', 'pháp nhân');
deny({
  adminClaim: true,
  tokenRole: 'SUPREME_ADMIN',
  role: 'STAFF',
  departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
  entity: 'MIG',
  recordEntity: 'MSG',
}, 'permission-denied', 'Quản lý sản xuất');
deny({ files: [] }, 'invalid-argument', 'một tệp');
deny({ files: [XLSX, XLSX] }, 'invalid-argument', 'một tệp');
deny({ files: [{ leaf: 'short.xlsx', contentType: PCOST_XLSX_TYPE, size: 20 }] }, 'invalid-argument', 'Tên tệp');
deny({ files: [{ leaf: '../secret.xlsx', contentType: PCOST_XLSX_TYPE, size: 20 }] }, 'invalid-argument', 'Tên tệp');
deny({ files: [{ leaf: 'bangtinh.XLSX', contentType: PCOST_XLSX_TYPE, size: 20 }] }, 'invalid-argument', 'Tên tệp');
deny({ files: [{ leaf: 'bangtinh.xlsx', contentType: 'application/vnd.ms-excel', size: 20 }] }, 'invalid-argument', 'Excel');
deny({ files: [{ leaf: 'bangtinh.xlsx', contentType: 'text/plain', size: 20 }] }, 'invalid-argument', 'Excel');
deny({ files: [{ leaf: 'bangtinh.xlsx', contentType: 'application/pdf', size: 20 }] }, 'invalid-argument', 'Excel');
deny({ files: [{ leaf: 'bangtinh.xlsx', contentType: PCOST_XLSX_TYPE, size: 0 }] }, 'invalid-argument', '10 MB');
deny({ files: [{ leaf: 'bangtinh.xlsx', contentType: PCOST_XLSX_TYPE, size: PCOST_MAX_BYTES }] }, 'invalid-argument', '10 MB');
allow({ files: [{ leaf: 'bangtinh.xlsx', contentType: PCOST_XLSX_TYPE, size: PCOST_MAX_BYTES - 1 }] });

allow({
  mode: 'read',
  files: [],
  departmentCode: 'PHONG_KINH_DOANH',
  role: 'STAFF',
});
allow({
  mode: 'read',
  files: [],
  departmentCode: 'PHONG_KINH_DOANH',
  role: 'DEPT_HEAD',
  entity: 'ALL',
  recordEntity: 'MVN',
});
allow({
  mode: 'read',
  files: [],
  departmentCode: 'KHOI_SAN_XUAT_MES',
  entity: 'ALL',
  recordEntity: 'MSG',
});
allow({
  mode: 'read',
  files: [],
  departmentCode: 'BAN_TONG_GIAM_DOC',
  role: 'DEPT_HEAD',
  entity: 'MIG',
  recordEntity: 'MIG',
});
allow({
  mode: 'read',
  files: [],
  departmentCode: 'PHONG_QA_QC',
  role: 'STAFF',
  uid: 'sx-1',
  uploaderUids: ['sx-1'],
  entity: 'MVN',
  recordEntity: 'MIG',
});
const salesRead = decideProductionCostFileGrant(input({
  mode: 'read',
  files: [],
  departmentCode: 'PHONG_KINH_DOANH',
  uid: 'sx-1',
  uploaderUids: ['sx-1'],
}));
assert.equal(salesRead.ok && salesRead.readScope, 'record');
const ownRead = decideProductionCostFileGrant(input({
  mode: 'read',
  files: [],
  departmentCode: 'PHONG_QA_QC',
  uid: 'sx-1',
  uploaderUids: ['sx-1'],
}));
assert.equal(ownRead.ok && ownRead.readScope, 'own');
allow({ mode: 'read', files: [], costSource: '' });

deny({
  mode: 'read',
  files: [],
  departmentCode: 'PHONG_KINH_DOANH',
  entity: 'MVN',
  recordEntity: 'MIG',
}, 'permission-denied', 'không được xem');
deny({
  mode: 'read',
  files: [],
  departmentCode: 'PHONG_QA_QC',
  uploaderUids: [],
}, 'permission-denied', 'không được xem');
deny({
  mode: 'read',
  files: [],
  departmentCode: 'BAN_TONG_GIAM_DOC',
  role: 'DEPT_HEAD',
  entity: 'MIG',
  recordEntity: 'MSG',
}, 'permission-denied', 'không được xem');
deny({
  mode: 'read',
  files: [],
  costSource: 'CONG_NGHE',
  departmentCode: 'PHONG_KINH_DOANH',
}, 'permission-denied', 'Công nghệ');
deny({
  mode: 'read',
  files: [],
  adminClaim: true,
  tokenRole: 'SUPREME_ADMIN',
  role: '',
  departmentCode: '',
}, 'permission-denied', 'vai trò');

const path = 'mig-pcost/MIG/pcost-lead-01/sx-1/bangtinh.xlsx';
assert.deepEqual(
  productionCostUploaderUids('pcost-lead-01', 'MIG', [{ uploaderUid: 'sx-1', storagePath: path }]),
  ['sx-1']
);
assert.deepEqual(
  productionCostUploaderUids('pcost-lead-01', 'MVN', [{ uploaderUid: 'sx-1', storagePath: path }]),
  []
);
assert.deepEqual(
  productionCostUploaderUids('pcost-other', 'MIG', [{ uploaderUid: 'sx-1', storagePath: path }]),
  []
);
assert.deepEqual(
  productionCostUploaderUids('pcost-lead-01', 'MIG', [{ uploaderUid: 'other', storagePath: path }]),
  []
);
assert.deepEqual(productionCostUploaderUids('pcost-lead-01', 'MIG', null), []);

const merged = mergeProductionCostUploadGrant(
  {
    admin: true,
    role: 'SUPREME_ADMIN',
    migStaff: true,
    passwordResetRequired: true,
    migUploadOrder: 'plan-1',
    migUploadTicket: 'GY-0001',
  },
  'pcost-lead-01',
  'MIG',
  NOW + PCOST_FILE_TTL_MS
);
assert.equal(merged.admin, true);
assert.equal(merged.role, 'SUPREME_ADMIN');
assert.equal(merged.migStaff, true);
assert.equal(merged.passwordResetRequired, true);
assert.equal(merged.migUploadOrder, 'plan-1');
assert.equal(merged.migUploadTicket, 'GY-0001');
assert.equal(merged.migPcostUp, 'pcost-lead-01');
assert.equal(merged.migPcostUpEnt, 'MIG');
assert.equal(merged.migPcostUpExp, NOW + PCOST_FILE_TTL_MS);

const readMerged = mergeProductionCostReadGrant(merged, 'pcost-lead-01', 'MVN', NOW + PCOST_FILE_TTL_MS, 'own');
assert.equal(readMerged.migPcostUp, 'pcost-lead-01');
assert.equal(readMerged.migPcostRd, 'pcost-lead-01');
assert.equal(readMerged.migPcostRdEnt, 'MVN');
assert.equal(readMerged.migPcostRdScope, 'own');
assert.equal(readMerged.admin, true);
assert.equal(readMerged.passwordResetRequired, true);
const widened = mergeProductionCostReadGrant(readMerged, 'pcost-lead-01', 'MVN', NOW + PCOST_FILE_TTL_MS, 'record');
assert.equal(widened.migPcostRdScope, 'record');

console.log('productionCostGrant.test.ts: ok');
