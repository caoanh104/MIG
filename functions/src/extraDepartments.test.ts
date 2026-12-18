import assert from 'node:assert/strict';
import {
  extraDeptHeadUntilOf,
  extraDeptMapsOf,
  extraDeptUpdate,
  isDeptHead,
  isHeadTitle,
  activeExtraDepartmentCodes,
  endOfVnDayMs,
  extraDeptUntilOf,
  extraDeptWriteNeeded,
  isDeptMember,
  MAX_EXTRA_DEPARTMENTS,
  NO_END_MS,
  onlyExtraDeptChanged,
  readExtraDeptUntil,
  sameExtraDeptUntil,
} from './extraDepartments';
import { decideProductionCostFileGrant } from './productionCostGrant';
import type { ServerSecondment } from './secondmentRooms';

const ON = '2026-12-17';
const staff = (extra: Record<string, unknown> = {}) => ({
  status: 'ACTIVE', accountKind: 'STAFF', departmentCode: 'KHOI_SAN_XUAT_MES', entity: 'MIG', email: 'a@x.test', ...extra,
});
const sec = (extra: Partial<ServerSecondment> = {}): ServerSecondment => ({
  id: 's1', hostEntity: 'MIG', hostUnit: 'Kinh doanh', status: 'ACTIVE', confirmed: true, effectiveFrom: '2026-12-01', ...extra,
});

// Hết ngày theo giờ Việt Nam
assert.equal(endOfVnDayMs('2026-12-17'), Date.parse('2026-12-18T00:00:00+07:00'));
assert.ok(Number.isNaN(endOfVnDayMs('17/12/2026')));

// Kiêm nhiệm cùng pháp nhân, đã xác nhận, đang hiệu lực: có quyền. Phòng chính bị bỏ khỏi danh sách phụ.
assert.deepEqual(
  extraDeptUntilOf(staff(), [sec({ hostUnit: 'KH-SX-KD', hostDepartmentCodes: ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES'] })], ON),
  { PHONG_KINH_DOANH: NO_END_MS },
);
// Có ngày kết thúc: hạn là hết ngày đó (giờ VN)
assert.deepEqual(
  extraDeptUntilOf(staff(), [sec({ hostDepartmentCode: 'PHONG_QA_QC', effectiveTo: '2026-12-31' })], ON),
  { PHONG_QA_QC: endOfVnDayMs('2026-12-31') },
);
// Hai mục cùng phòng: lấy hạn xa nhất
assert.deepEqual(
  extraDeptUntilOf(staff(), [
    sec({ id: 'a', hostDepartmentCode: 'PHONG_QA_QC', effectiveTo: '2026-12-20' }),
    sec({ id: 'b', hostDepartmentCode: 'PHONG_QA_QC', effectiveTo: '2027-01-05' }),
  ], ON),
  { PHONG_QA_QC: endOfVnDayMs('2027-01-05') },
);
// Chưa xác nhận / đã kết thúc / chưa tới ngày / hết hạn: không có
for (const s of [
  sec({ confirmed: false }),
  sec({ status: 'ENDED' }),
  sec({ effectiveFrom: '2026-12-18' }),
  sec({ effectiveTo: '2026-12-16' }),
]) assert.deepEqual(extraDeptUntilOf(staff(), [s], ON), {});
// Khác pháp nhân: không cấp quyền (hồ sơ MIG kiêm nhiệm ở MVN)
assert.deepEqual(extraDeptUntilOf(staff(), [sec({ hostEntity: 'MVN' })], ON), {});
// Hồ sơ entity ALL: mọi pháp nhân
assert.deepEqual(extraDeptUntilOf(staff({ entity: 'ALL' }), [sec({ hostEntity: 'MVN' })], ON), { PHONG_KINH_DOANH: NO_END_MS });
// Hồ sơ thiếu entity coi là MIG
assert.deepEqual(extraDeptUntilOf(staff({ entity: '' }), [sec()], ON), { PHONG_KINH_DOANH: NO_END_MS });
// Ban TGĐ không cấp qua kiêm nhiệm
assert.deepEqual(extraDeptUntilOf(staff(), [sec({ hostUnit: 'Ban Giám đốc', hostDepartmentCode: 'BAN_TONG_GIAM_DOC' })], ON), {});
// Hồ sơ khóa / khách / chưa đổi mật khẩu: không có
for (const p of [staff({ status: 'LOCKED' }), staff({ accountKind: 'CUSTOMER' }), staff({ authPasswordResetRequired: true })]) {
  assert.deepEqual(extraDeptUntilOf(p, [sec()], ON), {});
}
assert.deepEqual(extraDeptUntilOf(null, [sec()], ON), {});
// Tối đa MAX_EXTRA_DEPARTMENTS phòng
const many = ['PHONG_KINH_DOANH', 'KHOI_RD_CONG_NGHE', 'PHONG_TAI_CHINH_KE_TOAN', 'PHONG_MUA_HANG_KHO', 'PHONG_QA_QC', 'PHONG_HANH_CHINH_NHAN_SU', 'PHONG_CSKH_BAO_HANH']
  .map((code, i) => sec({ id: `m${i}`, hostDepartmentCode: code as ServerSecondment['hostDepartmentCode'] }));
assert.equal(Object.keys(extraDeptUntilOf(staff(), many, ON)).length, MAX_EXTRA_DEPARTMENTS);

// Đọc / so sánh / cần ghi
assert.deepEqual(readExtraDeptUntil({ PHONG_QA_QC: 5, bad: 1, PHONG_KINH_DOANH: '9', X_Y: -1 }), { PHONG_QA_QC: 5 });
assert.deepEqual(readExtraDeptUntil(['PHONG_QA_QC']), {});
assert.ok(sameExtraDeptUntil({ A_B: 1, C_D: 2 }, { C_D: 2, A_B: 1 }));
assert.ok(!sameExtraDeptUntil({ A_B: 1 }, { A_B: 2 }));
assert.equal(extraDeptWriteNeeded(undefined, {}), false);
assert.equal(extraDeptWriteNeeded({}, {}), false);
assert.equal(extraDeptWriteNeeded(undefined, { PHONG_QA_QC: 1 }), true);
assert.equal(extraDeptWriteNeeded({ PHONG_QA_QC: 1 }, {}), true);
assert.equal(extraDeptWriteNeeded({ PHONG_QA_QC: 1 }, { PHONG_QA_QC: 1 }), false);
assert.equal(extraDeptWriteNeeded({ PHONG_QA_QC: 1, junk: 'x' }, { PHONG_QA_QC: 1 }), true, 'giá trị lạ ghi tay bị ghi đè');
assert.equal(extraDeptWriteNeeded(['PHONG_QA_QC'], {}), true);

// Còn hạn / thành viên phòng
assert.deepEqual(activeExtraDepartmentCodes({ PHONG_QA_QC: 100, PHONG_KINH_DOANH: 50 }, 60), ['PHONG_QA_QC']);
assert.ok(isDeptMember({ departmentCode: 'KHOI_SAN_XUAT_MES' }, 'KHOI_SAN_XUAT_MES', 0));
assert.ok(isDeptMember({ departmentCode: 'KHOI_SAN_XUAT_MES', extraDeptUntil: { PHONG_QA_QC: 100 } }, 'PHONG_QA_QC', 99));
assert.ok(!isDeptMember({ departmentCode: 'KHOI_SAN_XUAT_MES', extraDeptUntil: { PHONG_QA_QC: 100 } }, 'PHONG_QA_QC', 100));
assert.ok(!isDeptMember(null, 'PHONG_QA_QC', 0));

// Trigger: chỉ đổi extraDeptUntil thì không đồng bộ nhóm chat (tránh vòng lặp)
const base = { email: 'a@x.test', departmentCode: 'PHONG_QA_QC', nested: { a: 1, b: [1, 2] } };
assert.ok(onlyExtraDeptChanged(base, { ...base, extraDeptUntil: { PHONG_KINH_DOANH: 1 } }));
assert.ok(onlyExtraDeptChanged({ ...base, extraDeptUntil: { PHONG_KINH_DOANH: 1 } }, { nested: { b: [1, 2], a: 1 }, departmentCode: 'PHONG_QA_QC', email: 'a@x.test' }));
assert.ok(!onlyExtraDeptChanged(base, { ...base }), 'không đổi gì: không phải trường hợp chỉ đổi extra');
assert.ok(!onlyExtraDeptChanged(base, { ...base, departmentCode: 'PHONG_KINH_DOANH', extraDeptUntil: { X_Y: 1 } }));
assert.ok(!onlyExtraDeptChanged(null, base));
class Odd { x = 1; }
assert.ok(!onlyExtraDeptChanged({ ...base, o: new Odd() }, { ...base, o: new Odd(), extraDeptUntil: { X_Y: 1 } }), 'kiểu lạ: chạy đủ');
const ts = (ms: number) => ({ toMillis: () => ms, isEqual: () => false });
assert.ok(onlyExtraDeptChanged({ ...base, at: ts(5) }, { ...base, at: ts(5), extraDeptUntil: { X_Y: 1 } }));
assert.ok(!onlyExtraDeptChanged({ ...base, at: ts(5) }, { ...base, at: ts(6), extraDeptUntil: { X_Y: 1 } }));

// Báo giá sản xuất: người kiêm nhiệm Khối sản xuất (còn hạn) được đính kèm như thành viên phòng
const pcost = (extra: Record<string, unknown>) => decideProductionCostFileGrant({
  signedIn: true, emailVerified: true, uid: 'u1', lockedClaim: false, adminClaim: false, tokenRole: '',
  profileStatus: 'ACTIVE', departmentCode: 'PHONG_QA_QC', entity: 'MIG', role: 'STAFF',
  recordId: 'pcost-abc123', recordExists: true, recordEntity: 'MIG', recordKind: 'PRODUCTION_COST', costSource: '',
  uploaderUids: [], mode: 'upload',
  files: [{ leaf: 'bao-gia-san-xuat.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 1000 }],
  nowMs: 1, ...extra,
} as Parameters<typeof decideProductionCostFileGrant>[0]);
assert.equal(pcost({}).ok, false);
assert.equal(pcost({ extraDepartmentCodes: ['KHOI_SAN_XUAT_MES'] }).ok, true);
assert.equal(pcost({ extraDepartmentCodes: ['KHOI_SAN_XUAT_MES'], recordEntity: 'MVN' }).ok, false, 'vẫn đúng pháp nhân');
assert.equal(pcost({ extraDepartmentCodes: ['PHONG_KINH_DOANH'], mode: 'read' }).ok, true);

// Trưởng phòng kiêm nhiệm: chỉ chức danh trưởng phòng ở đầu
for (const t of ['Trưởng phòng', 'Trưởng phòng Kinh doanh', 'TRƯỞNG BAN Công nghệ', 'Trưởng khối sản xuất', 'Kế toán trưởng', 'Trưởng Trung tâm Nghiên cứu PTSP', 'Giám đốc Trung tâm nghiên cứu PTSP']) assert.ok(isHeadTitle(t), t);
for (const t of ['Phó trưởng phòng', 'Nhân viên', 'Phó Giám đốc', 'Giám đốc', 'Trưởng nhóm', 'Phó Giám đốc Trung tâm', '', undefined]) assert.ok(!isHeadTitle(t), String(t));
const head = (extra: Partial<ServerSecondment> = {}) => sec({ hostDepartmentCode: 'PHONG_MUA_HANG_KHO', hostTitle: 'Trưởng phòng', ...extra });
assert.deepEqual(extraDeptHeadUntilOf(staff(), [head()], ON), { PHONG_MUA_HANG_KHO: NO_END_MS });
assert.deepEqual(extraDeptHeadUntilOf(staff(), [head({ hostTitle: 'Nhân viên' })], ON), {});
assert.deepEqual(extraDeptHeadUntilOf(staff(), [head({ confirmed: false })], ON), {});
assert.deepEqual(extraDeptHeadUntilOf(staff(), [head({ effectiveTo: '2026-12-16' })], ON), {});
assert.deepEqual(extraDeptHeadUntilOf(staff(), [head({ hostEntity: 'MVN' })], ON), {}, 'khác pháp nhân');
assert.deepEqual(extraDeptHeadUntilOf(staff({ entity: 'ALL' }), [head({ hostEntity: 'MVN' })], ON), { PHONG_MUA_HANG_KHO: NO_END_MS });
assert.deepEqual(extraDeptHeadUntilOf(staff(), [head({ hostDepartmentCode: 'BAN_TONG_GIAM_DOC', hostTitle: 'Trưởng ban' })], ON), {}, 'không cấp Ban TGĐ');
assert.deepEqual(extraDeptHeadUntilOf(staff(), [head({ hostDepartmentCode: 'KHOI_SAN_XUAT_MES' })], ON), {}, 'phòng chính theo role');
const maps = extraDeptMapsOf(staff(), [head(), sec({ id: 's2', hostDepartmentCode: 'PHONG_QA_QC', hostTitle: 'Nhân viên' })], ON);
assert.deepEqual(Object.keys(maps.extra), ['PHONG_MUA_HANG_KHO', 'PHONG_QA_QC']);
assert.deepEqual(Object.keys(maps.head), ['PHONG_MUA_HANG_KHO']);
// Cần ghi trường nào
const DEL = '<del>';
assert.equal(extraDeptUpdate({}, { extra: {}, head: {} }, DEL), null);
assert.deepEqual(extraDeptUpdate({}, maps, DEL), { extraDeptUntil: maps.extra, extraDeptHeadUntil: maps.head });
assert.deepEqual(extraDeptUpdate({ extraDeptUntil: maps.extra }, maps, DEL), { extraDeptHeadUntil: maps.head });
assert.deepEqual(extraDeptUpdate({ extraDeptUntil: maps.extra, extraDeptHeadUntil: maps.head }, { extra: maps.extra, head: {} }, DEL), { extraDeptHeadUntil: DEL });
// Trưởng phòng: phòng chính theo role, phòng kiêm nhiệm theo hạn
assert.ok(isDeptHead({ role: 'DEPT_HEAD', departmentCode: 'PHONG_QA_QC' }, 'PHONG_QA_QC', 0));
assert.ok(!isDeptHead({ role: 'STAFF', departmentCode: 'PHONG_QA_QC' }, 'PHONG_QA_QC', 0));
assert.ok(isDeptHead({ role: 'STAFF', extraDeptHeadUntil: { PHONG_QA_QC: 10 } }, 'PHONG_QA_QC', 9));
assert.ok(!isDeptHead({ role: 'DEPT_HEAD', departmentCode: 'X_Y', extraDeptUntil: { PHONG_QA_QC: 10 } }, 'PHONG_QA_QC', 9), 'thành viên kiêm nhiệm không phải trưởng phòng');
// Trigger: chỉ đổi trường trưởng phòng kiêm nhiệm cũng không đồng bộ lại chat
assert.ok(onlyExtraDeptChanged(base, { ...base, extraDeptHeadUntil: { PHONG_QA_QC: 1 } }));
assert.ok(onlyExtraDeptChanged({ ...base, extraDeptUntil: { A_B: 1 } }, { ...base, extraDeptUntil: { A_B: 1 }, extraDeptHeadUntil: { A_B: 1 } }));

console.log('extraDepartments.test.ts: OK');
