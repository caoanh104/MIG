import assert from 'node:assert/strict';
import {
  GRANT_TTL_MS,
  decideOrderUploadGrant,
  decideSupportUploadGrant,
  fileIntentIssue,
  isClosedSupportTicket,
  mergeOrderReadGrant,
  mergeOrderUploadGrant,
  mergeUploadGrant,
  ORDER_READ_TTL_MS,
  resolvedStaffStatus,
  type OrderUploadGrantInput,
  type UploadGrantInput,
} from './uploadGrant';

const NOW = 1_700_000_000_000;

function input(overrides: Partial<UploadGrantInput> = {}): UploadGrantInput {
  return {
    signedIn: true,
    emailVerified: true,
    email: 'staff@mig.com.vn',
    uid: 'staff-1',
    lockedClaim: false,
    adminClaim: false,
    supportClaim: false,
    tokenRole: 'STAFF',
    profileStatus: 'ACTIVE',
    migOperatorApproved: false,
    ticketExists: true,
    ticketId: 'GY-0042',
    reporterUid: 'staff-1',
  assigneeUid: '',
  ticketStatus: 'NEW',
  files: [{ leaf: 'file12345678', contentType: 'image/png', size: 1200 }],
    nowMs: NOW,
    ...overrides,
  };
}

const allow = (overrides: Partial<UploadGrantInput> = {}) => {
  const decision = decideSupportUploadGrant(input(overrides));
  assert.equal(decision.ok, true, JSON.stringify(decision));
  if (decision.ok) assert.equal(decision.expiresAt, NOW + GRANT_TTL_MS);
};

const deny = (overrides: Partial<UploadGrantInput>, code: string, messageIncludes: string) => {
  const decision = decideSupportUploadGrant(input(overrides));
  assert.equal(decision.ok, false);
  if (!decision.ok) {
    assert.equal(decision.code, code);
    assert.match(decision.message, new RegExp(messageIncludes));
  }
};

allow();
allow({ profileStatus: null });
allow({ profileStatus: '' });
allow({ files: [] });
allow({ assigneeUid: 'assignee-1', reporterUid: 'someone', uid: 'assignee-1' });
allow({ reporterUid: 'someone', adminClaim: true, migOperatorApproved: true, uid: 'boss-1' });
allow({ reporterUid: 'someone', supportClaim: true, migOperatorApproved: true, uid: 'support-1', emailVerified: true });
allow({ reporterUid: 'someone', tokenRole: 'SUPPORT', migOperatorApproved: true, uid: 'role-support' });
allow({ reporterUid: 'someone', tokenRole: 'SUPREME_ADMIN', migOperatorApproved: true, uid: 'supreme-1' });
allow({
  reporterUid: 'someone',
  uid: 'ops-1',
  email: 'admin@mig.com.vn',
  migOperatorApproved: true,
  emailVerified: true,
});
allow({
  reporterUid: 'someone',
  uid: 'ops-2',
  email: 'CAOANH104@gmail.com',
  migOperatorApproved: true,
  emailVerified: true,
});

deny({ signedIn: false, uid: '' }, 'unauthenticated', 'đăng nhập');
deny({ ticketId: 'GY-12' }, 'invalid-argument', 'Mã phiếu');
deny({ ticketId: 'XX-0001' }, 'invalid-argument', 'Mã phiếu');
deny({ lockedClaim: true }, 'permission-denied', 'khóa');
deny({ emailVerified: false }, 'permission-denied', 'xác minh');
deny({ emailVerified: false, adminClaim: true }, 'permission-denied', 'xác minh');
deny({ profileStatus: 'LOCKED' }, 'permission-denied', 'kích hoạt');
deny({ profileStatus: 'DELETED' }, 'permission-denied', 'kích hoạt');
deny({ profileStatus: 'PENDING' }, 'permission-denied', 'kích hoạt');
deny({ files: Array.from({ length: 11 }, () => ({ leaf: 'file12345678', contentType: 'image/png', size: 10 })) }, 'invalid-argument', '10 tệp');
deny({ files: [{ leaf: 'short', contentType: 'image/png', size: 10 }] }, 'invalid-argument', 'Tên tệp');
deny({ files: [{ leaf: 'file12345678', contentType: 'text/plain', size: 10 }] }, 'invalid-argument', 'ảnh');
deny({ files: [{ leaf: 'file12345678', contentType: 'image/png', size: 0 }] }, 'invalid-argument', '100 MB');
deny({ files: [{ leaf: 'file12345678', contentType: 'image/png', size: 100 * 1024 * 1024 }] }, 'invalid-argument', '100 MB');
deny({ ticketExists: false }, 'not-found', 'Không thấy phiếu');
deny({ ticketStatus: 'CLOSED' }, 'permission-denied', 'đã đóng');
deny({ ticketStatus: 'đã đóng' }, 'permission-denied', 'đã đóng');
deny({ ticketStatus: 'da-dong', assigneeUid: 'staff-1' }, 'permission-denied', 'đã đóng');
allow({ ticketStatus: 'CLOSED', reporterUid: 'someone', adminClaim: true, migOperatorApproved: true, uid: 'boss-1' });
allow({ ticketStatus: 'CLOSED', reporterUid: 'someone', supportClaim: true, migOperatorApproved: true, uid: 'support-1' });
allow({ ticketStatus: 'REOPENED' });
deny({ reporterUid: 'other', assigneeUid: '', uid: 'stranger' }, 'permission-denied', 'không được');
deny({ reporterUid: 'other', assigneeUid: '', tokenRole: 'DEPT_HEAD', uid: 'head-1' }, 'permission-denied', 'không được');
deny({
  reporterUid: 'other',
  email: 'admin@mig.com.vn',
  emailVerified: false,
  uid: 'ops-3',
}, 'permission-denied', 'xác minh');

assert.equal(isClosedSupportTicket('CLOSED'), true);
assert.equal(isClosedSupportTicket(' closed '), true);
assert.equal(isClosedSupportTicket('WAITING_CONFIRM'), false);
assert.equal(isClosedSupportTicket('REOPENED'), false);
assert.equal(resolvedStaffStatus({ exists: true, accountKind: 'STAFF', status: 'LOCKED' }, { exists: true, status: 'ACTIVE' }), 'LOCKED');
assert.equal(resolvedStaffStatus({ exists: false }, { exists: true, accountKind: 'STAFF', status: 'PENDING' }), 'PENDING');
assert.equal(resolvedStaffStatus({ exists: true, accountKind: 'CUSTOMER', status: 'ACTIVE' }, { exists: true, accountKind: 'STAFF', status: 'DELETED' }), 'DELETED');
assert.equal(resolvedStaffStatus({ exists: false }, null), null);
assert.equal(resolvedStaffStatus({ exists: true, accountKind: 'STAFF' }, null), '');

assert.equal(fileIntentIssue({ leaf: 'okfile123', contentType: 'video/quicktime', size: 5 }), null);
assert.match(fileIntentIssue({ leaf: '../secret', contentType: 'image/png', size: 5 }) || '', /Tên tệp/);

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MB20 = 20 * 1024 * 1024;
for (const [leaf, contentType] of [
  ['tailieu01-so.xlsx', XLSX], ['tailieu01-so.xls', 'application/vnd.ms-excel'], ['tailieu01-cv.docx', DOCX],
  ['tailieu01-qd.pdf', 'application/pdf'], ['tailieu01-ds.csv', 'text/csv'],
]) {
  assert.equal(fileIntentIssue({ leaf, contentType, size: MB20 }), null, leaf);
  assert.match(fileIntentIssue({ leaf, contentType, size: MB20 + 1 }) || '', /20 MB/, leaf);
  assert.match(fileIntentIssue({ leaf, contentType, size: 0 }) || '', /trống/, leaf);
}
assert.match(fileIntentIssue({ leaf: 'tailieu01-so.xlsx', contentType: 'application/pdf', size: 5 }) || '', /không khớp/);
// Khai tài liệu là ảnh hay video để lách mức 20 MB: không nhận.
assert.match(fileIntentIssue({ leaf: 'tailieu01-so.xlsx', contentType: 'image/png', size: 5 }) || '', /không khớp/);
assert.match(fileIntentIssue({ leaf: 'tailieu01-so.PDF', contentType: 'video/mp4', size: 5 }) || '', /không khớp/);
assert.match(fileIntentIssue({ leaf: 'tailieu01-so', contentType: XLSX, size: 5 }) || '', /không khớp/);
for (const [leaf, contentType] of [
  ['tailieu01-so.xlsm', XLSX], ['tailieu01-so.xlsm', 'application/vnd.ms-excel.sheet.macroEnabled.12'],
  ['tailieu01-cv.docm', DOCX], ['tailieu01.html', 'text/html'], ['tailieu01.html', 'image/png'],
  ['tailieu01.svg', 'image/svg+xml'], ['tailieu01.svg', 'image/png'], ['tailieu01.exe', 'application/pdf'],
]) {
  assert.match(fileIntentIssue({ leaf, contentType, size: 5 }) || '', /Chỉ nhận/, `${leaf} ${contentType}`);
}

const merged = mergeUploadGrant(
  { admin: true, role: 'SUPREME_ADMIN', migStaff: true, passwordResetRequired: true, support: false },
  'GY-0042',
  NOW + GRANT_TTL_MS
);
assert.equal(merged.admin, true);
assert.equal(merged.role, 'SUPREME_ADMIN');
assert.equal(merged.migStaff, true);
assert.equal(merged.passwordResetRequired, true);
assert.equal(merged.support, false);
assert.equal(merged.migUploadTicket, 'GY-0042');
assert.equal(merged.migUploadExp, NOW + GRANT_TTL_MS);
assert.deepEqual(mergeUploadGrant(undefined, 'GY-0001', 5), {
  migUploadTicket: 'GY-0001',
  migUploadExp: 5,
});

function orderInput(overrides: Partial<OrderUploadGrantInput> = {}): OrderUploadGrantInput {
  return {
    signedIn: true,
    emailVerified: true,
    uid: 'qa-1',
    lockedClaim: false,
    adminClaim: false,
    tokenRole: 'STAFF',
    profileStatus: 'ACTIVE',
    departmentCode: 'PHONG_QA_QC',
    entity: 'MIG',
    role: 'STAFF',
    collectionName: 'erp_order_acceptance',
    recordId: 'plan-new-1',
    recordExists: true,
    recordEntity: 'MIG',
    files: [{ leaf: 'bienban01', contentType: 'application/pdf', size: 2048 }],
    nowMs: NOW,
    ...overrides,
  };
}

const orderAllow = (overrides: Partial<OrderUploadGrantInput> = {}) => {
  const decision = decideOrderUploadGrant(orderInput(overrides));
  assert.equal(decision.ok, true, JSON.stringify(decision));
};
const orderDeny = (overrides: Partial<OrderUploadGrantInput>, code: string) => {
  const decision = decideOrderUploadGrant(orderInput(overrides));
  assert.equal(decision.ok, false, JSON.stringify(decision));
  if (!decision.ok) assert.equal(decision.code, code);
};

orderAllow();
orderAllow({ profileStatus: '' });
orderAllow({ profileStatus: null });
orderDeny({ role: '' }, 'permission-denied');
orderDeny({ files: [] }, 'invalid-argument');
orderAllow({ departmentCode: 'PHONG_MUA_HANG_KHO', role: 'STAFF' });
orderAllow({ collectionName: 'erp_order_shipments', departmentCode: 'PHONG_MUA_HANG_KHO' });
orderAllow({ collectionName: 'erp_order_shipments', departmentCode: 'PHONG_KINH_DOANH' });
orderAllow({ collectionName: 'erp_order_lots', departmentCode: 'PHONG_QA_QC' });
orderAllow({ departmentCode: 'PHONG_KINH_DOANH', entity: 'ALL', recordEntity: 'MVN' });
orderAllow({ adminClaim: true, role: 'SUPREME_ADMIN', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MIG', recordEntity: 'MSG' });

// P0: a Firebase Auth project-wide admin token is NOT a MIG employee profile.
orderDeny({
  adminClaim: true, tokenRole: 'SUPREME_ADMIN',
  role: '', departmentCode: '', entity: '', profileStatus: null,
  mode: 'read', files: [], collectionName: 'erp_order_shipments', recordEntity: 'MSG',
}, 'permission-denied');
orderDeny({
  adminClaim: true, tokenRole: 'SUPREME_ADMIN',
  role: '', departmentCode: '', entity: '', profileStatus: null,
  mode: 'upload', collectionName: 'erp_order_shipments', recordEntity: 'MSG',
}, 'permission-denied');
// Even for a persisted ordinary MIG employee, a stale foreign admin claim
// must not upgrade their department or cross-entity rights.
orderDeny({
  adminClaim: true, tokenRole: 'STAFF',
  role: 'STAFF', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
  entity: 'MIG', recordEntity: 'MSG',
  mode: 'read', files: [], collectionName: 'erp_order_shipments',
}, 'permission-denied');
orderDeny({
  adminClaim: false, tokenRole: 'SUPREME_ADMIN',
  role: 'STAFF', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
  entity: 'MIG', recordEntity: 'MSG',
  mode: 'upload', collectionName: 'erp_order_shipments',
}, 'permission-denied');
// Positive: authorization comes from a currently persisted Board MIG profile,
// even if the shared Auth token has NO old admin/role claim.
orderAllow({
  adminClaim: false, tokenRole: 'STAFF',
  role: 'SUPREME_ADMIN', departmentCode: 'BAN_TONG_GIAM_DOC',
  entity: 'MIG', recordEntity: 'MSG',
  mode: 'read', files: [], collectionName: 'erp_order_shipments',
});

orderDeny({ recordExists: false }, 'not-found');
orderDeny({ departmentCode: 'PHONG_TAI_CHINH_KE_TOAN' }, 'permission-denied');
orderDeny({ collectionName: 'erp_order_shipments', departmentCode: 'PHONG_QA_QC' }, 'permission-denied');
orderDeny({ collectionName: 'erp_order_shipments', departmentCode: 'KHOI_SAN_XUAT_MES' }, 'permission-denied');
orderDeny({ collectionName: 'erp_order_lots', departmentCode: 'PHONG_KINH_DOANH' }, 'permission-denied');
orderDeny({ collectionName: 'erp_payments' }, 'invalid-argument');
// Lưu đồ V10.03 bước IV: Kinh doanh lưu PO của khách / hợp đồng đã ký; Kế toán, Ban TGĐ mở được; phòng khác không tải.
orderAllow({ collectionName: 'erp_contracts', departmentCode: 'PHONG_KINH_DOANH', role: 'STAFF' });
orderAllow({ collectionName: 'erp_contracts', departmentCode: 'BAN_TONG_GIAM_DOC', role: 'STAFF', entity: 'MIG', recordEntity: 'MVN' });
orderDeny({ collectionName: 'erp_contracts', departmentCode: 'PHONG_MUA_HANG_KHO' }, 'permission-denied');
orderDeny({ collectionName: 'erp_contracts', departmentCode: 'PHONG_TAI_CHINH_KE_TOAN' }, 'permission-denied');
orderDeny({ collectionName: 'erp_contracts', departmentCode: 'PHONG_KINH_DOANH', entity: 'MVN', recordEntity: 'MIG' }, 'permission-denied');
orderAllow({ collectionName: 'erp_contracts', departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', mode: 'read', files: [] });
orderDeny({ collectionName: 'erp_contracts', departmentCode: 'KHOI_SAN_XUAT_MES', mode: 'read', files: [] }, 'permission-denied');
orderDeny({ entity: 'MVN', recordEntity: 'MIG' }, 'permission-denied');
orderDeny({ profileStatus: 'PENDING' }, 'permission-denied');
orderDeny({ files: [{ leaf: 'bienban01', contentType: 'text/plain', size: 20 }] }, 'invalid-argument');
orderDeny({ recordId: 'ab' }, 'invalid-argument');
orderDeny({ recordId: 'bad id' }, 'invalid-argument');

const readOk = decideOrderUploadGrant(orderInput({
  mode: 'read',
  files: [],
  collectionName: 'erp_order_shipments',
  departmentCode: 'PHONG_TAI_CHINH_KE_TOAN',
  role: 'STAFF',
}));
assert.equal(readOk.ok, true);
assert.equal(ORDER_READ_TTL_MS, 10 * 60 * 1000);
assert.equal(GRANT_TTL_MS, 10 * 60 * 1000);
if (readOk.ok) assert.equal(readOk.expiresAt, NOW + ORDER_READ_TTL_MS);
orderDeny({
  mode: 'read',
  files: [],
  collectionName: 'erp_order_shipments',
  departmentCode: 'PHONG_TAI_CHINH_KE_TOAN',
  entity: 'MVN',
  recordEntity: 'MIG',
}, 'permission-denied');
orderDeny({
  mode: 'read',
  files: [],
  collectionName: 'erp_order_shipments',
  departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
  role: 'STAFF',
  entity: 'ALL',
  recordEntity: 'MIG',
}, 'permission-denied');
orderAllow({
  mode: 'read',
  files: [],
  collectionName: 'erp_order_shipments',
  departmentCode: 'PHONG_TAI_CHINH_KE_TOAN',
  role: 'STAFF',
  entity: 'ALL',
  recordEntity: 'MVN',
  profileStatus: '',
});
orderDeny({
  mode: 'read',
  files: [],
  collectionName: 'erp_order_shipments',
  departmentCode: 'PHONG_QA_QC',
}, 'permission-denied');
orderAllow({
  mode: 'read',
  files: [],
  collectionName: 'erp_order_shipments',
  departmentCode: 'BAN_TONG_GIAM_DOC',
  role: 'DEPT_HEAD',
  entity: 'ALL',
  recordEntity: 'MVN',
});
orderAllow({
  mode: 'read',
  files: [],
  collectionName: 'erp_order_acceptance',
  departmentCode: 'PHONG_QA_QC',
});

const orderClaims = mergeOrderUploadGrant(
  { migUploadTicket: 'GY-0042', migUploadExp: 9, migStaff: true, migOrderEntity: 'MIG' },
  'plan-new-1',
  'MIG',
  'erp_order_shipments',
  NOW + GRANT_TTL_MS
);
assert.equal(orderClaims.migUploadTicket, 'GY-0042');
assert.equal(orderClaims.migUploadOrder, 'plan-new-1');
assert.equal(orderClaims.migUploadOrderEntity, 'MIG');
assert.equal(orderClaims.migUploadOrderCollection, 'erp_order_shipments');
assert.equal(orderClaims.migOrderEntity, undefined);
assert.equal(orderClaims.migStaff, true);
const readClaims = mergeOrderReadGrant(orderClaims, 'MVN', 'ship-mvn-1', 'erp_order_shipments', NOW + ORDER_READ_TTL_MS);
assert.equal(readClaims.migOrderReadEntity, 'MVN');
assert.equal(readClaims.migOrderReadRecord, 'ship-mvn-1');
assert.equal(readClaims.migOrderReadCollection, 'erp_order_shipments');
assert.equal(readClaims.migOrderReadExp, NOW + ORDER_READ_TTL_MS);
assert.equal(readClaims.migOrderEntity, undefined);

console.log('uploadGrant.test.ts: passed');
