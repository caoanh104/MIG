import assert from 'node:assert/strict';
import {
  canViewLibrary,
  canWriteLibrary,
  decideLibraryGrant,
  LIBRARY_TTL_MS,
  libraryPath,
  MISSING_RECORD,
  toLibraryRecord,
  type LibraryActor,
  type LibraryGrantInput,
  type LibraryRecord,
} from './libraryFiles';

const staff = (over: Partial<LibraryActor> = {}): LibraryActor => ({
  accountKind: 'STAFF', status: 'ACTIVE', role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH',
  entity: 'MIG', passwordResetRequired: false, ...over,
});
const vanThu = staff({ departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' });
const board = staff({ departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'MIG' });
const salesHead = staff({ role: 'DEPT_HEAD' });
const mvnStaff = staff({ entity: 'MVN' });

const record = (over: Partial<LibraryRecord> = {}): LibraryRecord => ({
  exists: true, entity: 'MIG', ownerDept: 'PHONG_HANH_CHINH_NHAN_SU', viewLevel: 'NOI_BO',
  deptCodes: [], viewerUids: [], createdByUid: 'vt', currentRev: 1, status: 'ACTIVE',
  versions: [{ rev: 1, path: 'library/MIG/lib-abc123/v1-mau-cong-van.docx', name: 'Mẫu công văn.docx', size: 10, contentType: 'application/msword' }],
  ...over,
});

// Ai được ghi
assert.equal(canWriteLibrary(vanThu, 'MIG', 'PHONG_HANH_CHINH_NHAN_SU'), true, 'văn thư ghi được');
assert.equal(canWriteLibrary(vanThu, 'MVN', 'PHONG_HANH_CHINH_NHAN_SU'), false, 'văn thư MIG không ghi MVN');
assert.equal(canWriteLibrary(staff({ departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'ALL' }), 'MVN', 'X'), true, 'văn thư toàn tập đoàn ghi mọi pháp nhân');
assert.equal(canWriteLibrary(board, 'MSG', 'PHONG_KINH_DOANH'), true, 'Ban TGĐ ghi mọi pháp nhân');
assert.equal(canWriteLibrary(salesHead, 'MIG', 'PHONG_KINH_DOANH'), true, 'trưởng phòng ghi mục phòng mình');
assert.equal(canWriteLibrary(salesHead, 'MIG', 'PHONG_HANH_CHINH_NHAN_SU'), false, 'trưởng phòng không ghi mục phòng khác');
assert.equal(canWriteLibrary(staff(), 'MIG', 'PHONG_KINH_DOANH'), false, 'nhân viên không ghi');
assert.equal(canWriteLibrary(staff({ accountKind: 'CUSTOMER', role: 'SUPREME_ADMIN' }), 'MIG', 'X'), false, 'khách hàng không ghi');
assert.equal(canWriteLibrary(staff({ role: 'SUPREME_ADMIN', status: 'LOCKED' }), 'MIG', 'X'), false, 'tài khoản khóa không ghi');

// Ai được xem
assert.equal(canViewLibrary(staff(), 'u1', record()), true, 'nội bộ: mọi nhân sự cùng pháp nhân');
assert.equal(canViewLibrary(mvnStaff, 'u2', record()), false, 'nhân sự MVN không xem tệp MIG');
assert.equal(canViewLibrary(mvnStaff, 'u2', record({ viewerUids: ['u2'] })), true, 'trừ người được chỉ đích danh');
const deptRec = record({ viewLevel: 'PHONG_BAN', ownerDept: 'PHONG_KINH_DOANH', deptCodes: ['PHONG_TAI_CHINH_KE_TOAN'] });
assert.equal(canViewLibrary(staff(), 'u1', deptRec), true, 'phòng quản lý xem được');
assert.equal(canViewLibrary(staff({ departmentCode: 'PHONG_TAI_CHINH_KE_TOAN' }), 'u3', deptRec), true, 'phòng nhận xem được');
assert.equal(canViewLibrary(staff({ departmentCode: 'PHONG_MUA_HANG_KHO' }), 'u4', deptRec), false, 'phòng khác không xem');
assert.equal(canViewLibrary(vanThu, 'vt2', deptRec), true, 'văn thư xem được mức phòng ban');
const secret = record({ viewLevel: 'MAT', viewerUids: ['u9'], createdByUid: 'vt' });
assert.equal(canViewLibrary(vanThu, 'vt2', secret), false, 'văn thư khác không xem tệp mật');
assert.equal(canViewLibrary(vanThu, 'vt', secret), true, 'người tạo xem được');
assert.equal(canViewLibrary(staff(), 'u9', secret), true, 'người được chỉ đích danh xem được');
assert.equal(canViewLibrary(board, 'ceo', secret), true, 'Ban TGĐ xem được tệp mật');
assert.equal(canViewLibrary(staff(), 'u1', MISSING_RECORD), false);

// Cấp URL
const base: LibraryGrantInput = {
  uid: 'vt', emailVerified: true, lockedClaim: false, actor: vanThu, mode: 'upload', fileId: 'lib-abc123',
  entity: 'MIG', ownerDept: 'PHONG_HANH_CHINH_NHAN_SU', rev: 1, name: 'Mẫu công văn.docx', size: 1000,
  contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', path: '',
  record: MISSING_RECORD, nowMs: 1000,
};
const up = decideLibraryGrant(base);
assert.ok(up.ok && up.mode === 'upload');
assert.equal(up.ok && up.path, 'library/MIG/lib-abc123/v1-Mau-cong-van.docx');
assert.equal(up.ok && up.expiresAt, 1000 + LIBRARY_TTL_MS);
assert.equal(decideLibraryGrant({ ...base, actor: staff() }).ok, false, 'nhân viên không tải lên');
assert.equal(decideLibraryGrant({ ...base, rev: 2 }).ok, false, 'tệp mới phải là phiên bản 1');
assert.equal(decideLibraryGrant({ ...base, entity: 'XYZ' }).ok, false);
assert.equal(decideLibraryGrant({ ...base, name: 'virus.exe' }).ok, false, 'chặn tệp chạy được');
assert.equal(decideLibraryGrant({ ...base, size: 26 * 1024 * 1024 }).ok, false, 'tối đa 25 MB');
assert.equal(decideLibraryGrant({ ...base, fileId: '../x' }).ok, false);
assert.equal(decideLibraryGrant({ ...base, emailVerified: false }).ok, false);
assert.equal(decideLibraryGrant({ ...base, uid: '' }).ok, false);

// Thay bản mới: theo hồ sơ đã có, không theo pháp nhân gửi lên
const next = decideLibraryGrant({ ...base, record: record(), rev: 2, entity: 'MVN' });
assert.ok(next.ok);
assert.equal(next.ok && next.path, libraryPath('MIG', 'lib-abc123', 2, 'Mẫu công văn.docx'));
assert.equal(decideLibraryGrant({ ...base, record: record(), rev: 3 }).ok, false, 'sai số phiên bản');
assert.equal(decideLibraryGrant({ ...base, record: record({ status: 'ARCHIVED' }), rev: 2 }).ok, false);
assert.equal(decideLibraryGrant({ ...base, actor: salesHead, record: record(), rev: 2 }).ok, false, 'trưởng phòng khác không thay bản');

// Mở tệp
const dl = { ...base, mode: 'download' as const, record: record(), path: 'library/MIG/lib-abc123/v1-mau-cong-van.docx' };
const opened = decideLibraryGrant({ ...dl, actor: staff(), uid: 'u1' });
assert.ok(opened.ok && opened.mode === 'download');
assert.equal(opened.ok && opened.mode === 'download' && opened.name, 'Mẫu công văn.docx');
assert.equal(decideLibraryGrant({ ...dl, actor: mvnStaff, uid: 'u2' }).ok, false, 'MVN không mở tệp MIG');
assert.equal(decideLibraryGrant({ ...dl, path: 'library/MIG/lib-other1/v1-x.docx' }).ok, false, 'đường dẫn không thuộc hồ sơ');
assert.equal(decideLibraryGrant({ ...dl, record: MISSING_RECORD }).ok, false);
assert.equal(decideLibraryGrant({ ...dl, record: record({ versions: [{ rev: 1, path: 'library/MVN/lib-abc123/v1-x.docx', name: 'x', size: 1, contentType: '' }] }), path: 'library/MVN/lib-abc123/v1-x.docx' }).ok, false, 'đường dẫn phải đúng pháp nhân của hồ sơ');

// Đọc hồ sơ Firestore
const parsed = toLibraryRecord({ entity: 'MIG', viewLevel: 'LA', deptCodes: ['A', 3], versions: [{ rev: 1, path: 'p', name: 'n', size: 2 }, null] });
assert.equal(parsed.viewLevel, 'MAT', 'mức xem lạ coi như mật');
assert.deepEqual(parsed.deptCodes, ['A']);
assert.equal(parsed.versions.length, 1);

console.log('libraryFiles.test.ts: OK');
