import assert from 'node:assert/strict';
import {
  SECONDMENT_SEED,
  blankSecondment,
  canManageSecondments,
  collectSecondments,
  endSecondment,
  isSecondmentActive,
  normalizeSecondments,
  secondedInto,
  secondmentsOfPerson,
  upsertSecondment,
  validateSecondment,
  type Secondment
} from './personnelSecondment';
import { inferHostDepartmentCode } from './secondmentDept';

const base = (over: Partial<Secondment> = {}): Secondment => ({
  ...blankSecondment('s1', '2026-12-16'),
  personName: 'Nguyễn Quang Huy',
  homeEntity: 'MIG',
  hostEntity: 'MVN',
  hostUnit: 'Ban Giám đốc',
  hostTitle: 'Phó Giám đốc',
  ...over
});

// Hợp lệ
assert.deepEqual(validateSecondment(base()), []);
// Thiếu công ty gốc, thiếu chức danh
assert.ok(validateSecondment(base({ homeEntity: '' })).some((e) => /công ty gốc/.test(e)));
assert.ok(validateSecondment(base({ hostTitle: ' ' })).length > 0);
// Điều chuyển trong cùng công ty không hợp lệ, kiêm nhiệm thì được
assert.ok(validateSecondment(base({ hostEntity: 'MIG', kind: 'DIEU_CHUYEN' })).length > 0);
assert.deepEqual(validateSecondment(base({ hostEntity: 'MIG', kind: 'KIEM_NHIEM' })), []);
// Biệt phái cần ngày kết thúc; ngày kết thúc không trước ngày bắt đầu
assert.ok(validateSecondment(base({ kind: 'BIET_PHAI' })).some((e) => /kết thúc/.test(e)));
assert.deepEqual(validateSecondment(base({ kind: 'BIET_PHAI', effectiveTo: '2027-03-01' })), []);
assert.ok(validateSecondment(base({ effectiveTo: '2026-12-01' })).length > 0);
// Tỷ lệ: khoảng 1-100 và tổng các mục đang hiệu lực không vượt 100
assert.ok(validateSecondment(base({ allocationPct: 0 })).length > 0);
assert.ok(validateSecondment(base({ allocationPct: 101 })).length > 0);
const a = base({ id: 'a', allocationPct: 60 });
assert.deepEqual(validateSecondment(base({ id: 'b', allocationPct: 40 }), [a]), []);
assert.ok(validateSecondment(base({ id: 'b', allocationPct: 50 }), [a]).some((e) => /vượt 100/.test(e)));
// Mục đã kết thúc không tính vào tổng
assert.deepEqual(validateSecondment(base({ id: 'b', allocationPct: 90 }), [{ ...a, status: 'ENDED' }]), []);

// Hiệu lực theo ngày
const s = base({ effectiveFrom: '2026-12-16', effectiveTo: '2027-02-01' });
assert.equal(isSecondmentActive(s, '2026-12-15'), false);
assert.equal(isSecondmentActive(s, '2026-12-16'), true);
assert.equal(isSecondmentActive(s, '2027-02-01'), true);
assert.equal(isSecondmentActive(s, '2027-02-02'), false);

// upsert / end không sửa mảng gốc, giữ lịch sử
const list0: Secondment[] = [];
const list1 = upsertSecondment(list0, s, '2026-12-16T01:00:00.000Z', 'hr');
assert.equal(list0.length, 0);
assert.equal(list1.length, 1);
assert.equal(list1[0].updatedBy, 'hr');
const list2 = upsertSecondment(list1, { ...s, hostTitle: 'Giám đốc' }, 'x', 'hr');
assert.equal(list2.length, 1);
assert.equal(list2[0].hostTitle, 'Giám đốc');
const ended = endSecondment(list2, 's1', '2026-12-20', 'x', 'hr');
assert.equal(ended[0].status, 'ENDED');
assert.equal(ended[0].effectiveTo, '2026-12-20');
assert.equal(isSecondmentActive(ended[0], '2026-12-18'), false);
assert.equal(endSecondment(list2, 's1', '2026-01-01', 'x', 'hr')[0].effectiveTo, '2026-12-16');

// normalize bỏ mục hỏng, không tin dữ liệu từ Firestore
assert.deepEqual(normalizeSecondments(undefined), []);
assert.deepEqual(normalizeSecondments([null, 5, { id: 'x' }, { ...s, hostEntity: 'XYZ' }]), []);
const norm = normalizeSecondments([{ ...s, allocationPct: 500, secretSalary: 99999999 }]);
assert.equal(norm.length, 1);
assert.equal(norm[0].allocationPct, undefined);
assert.equal('secretSalary' in norm[0], false);

// Phân quyền hiển thị
assert.equal(canManageSecondments({ role: 'STAFF', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', status: 'ACTIVE' } as never), true);
assert.equal(canManageSecondments({ role: 'STAFF', departmentCode: 'BAN_TONG_GIAM_DOC', status: 'ACTIVE' } as never), true);
assert.equal(canManageSecondments({ role: 'SUPREME_ADMIN', departmentCode: 'BAN_TONG_GIAM_DOC', status: 'ACTIVE' } as never), true);
assert.equal(canManageSecondments({ role: 'DEPT_HEAD', departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', status: 'ACTIVE' } as never), false);
assert.equal(canManageSecondments({ role: 'STAFF', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', status: 'LOCKED' } as never), false);
assert.equal(canManageSecondments(null), false);

// Dữ liệu mẫu: 5 mục tại MVN + lãnh đạo kiêm nhiệm MIG + người có tỷ trọng ở đơn vị thứ hai (sheet Phân công nhân sự)
assert.equal(SECONDMENT_SEED.length, 19);
assert.equal(new Set(SECONDMENT_SEED.map((x) => x.id)).size, 19);
const mvnSeeds = SECONDMENT_SEED.filter((x) => x.hostEntity === 'MVN');
const migSeeds = SECONDMENT_SEED.filter((x) => x.hostEntity === 'MIG');
assert.deepEqual(mvnSeeds.map((x) => x.personName).sort(), ['Hoàng Khánh Tùng', 'Hoàng Thị Hương', 'Hà Trần Minh', 'Lục Thị Trang', 'Nguyễn Quang Huy'].sort());
assert.deepEqual(
  migSeeds.map((x) => [x.personName, x.hostDepartmentCode || '']).sort(),
  [
    ['Hà Minh Tùng', 'PHONG_KINH_DOANH'],
    ['Hà Trần Minh', ''],
    ['Hoàng Khánh Tùng', 'TT_NC_PTSP'],
    ['Lê Minh Khánh', 'KHOI_RD_CONG_NGHE'],
    ['Lê Ngọc Hà', 'PHONG_KINH_DOANH'],
    ['Mai Chí Thanh', 'PHONG_MUA_HANG_KHO'],
    ['Nguyễn Duy Thành', ''],
    ['Nguyễn Mạnh Tiến', 'PHONG_MUA_HANG_KHO'],
    ['Nguyễn Quang Huy', 'PHONG_MUA_HANG_KHO'],
    ['Nguyễn Văn Mạnh', 'KHOI_RD_CONG_NGHE'],
    ['Sử Từ Tân', 'KHOI_SAN_XUAT_MES'],
    ['Trừ Ngọc An', 'PHONG_MUA_HANG_KHO'],
    ['Võ Quốc Tuấn', 'PHONG_MUA_HANG_KHO'],
    ['Đào Thị Linh', 'PHONG_KINH_DOANH']
  ].sort()
);
for (const x of SECONDMENT_SEED) {
  assert.equal(x.confirmed, false);
  assert.equal(x.kind, 'KIEM_NHIEM', x.id);
  assert.match(x.note || '', /xác nhận/);
  assert.doesNotMatch(JSON.stringify(x), /@|\b0\d{9}\b|\+84/);
  assert.deepEqual(validateSecondment(x), [], x.id);
  // Công ty gốc của mọi người trong mẫu là MIG (chốt 17/12/2026)
  assert.equal(x.homeEntity, 'MIG', x.id);
  // Mã phòng ghi sẵn khớp với cách suy từ tên phòng (mục cũ không có mã vẫn ra cùng kết quả)
  assert.equal(inferHostDepartmentCode(x.hostUnit, x.hostEntity), x.hostDepartmentCode || '', x.id);
}
assert.equal(SECONDMENT_SEED.find((x) => x.id === 'seed-le-minh-khanh-mig-cong-nghe')!.hostTitle, 'Trưởng Ban Công nghệ');
assert.equal(SECONDMENT_SEED.find((x) => x.id === 'seed-dao-thi-linh-mig-kd')!.allocationPct, 30);
assert.equal(SECONDMENT_SEED.find((x) => x.id === 'seed-ha-tran-minh-mig-dau-tu')!.hostDepartmentCode, '');
// Hoàng Khánh Tùng (KH-SX-KD tại MVN) tính vào cả Kinh doanh và Sản xuất; mã đơn giữ Kinh doanh cho bản cũ
{
  const tung = SECONDMENT_SEED.find((x) => x.id === 'seed-hoang-khanh-tung-mvn')!;
  assert.deepEqual(tung.hostDepartmentCodes, ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES']);
  assert.equal(tung.hostDepartmentCode, 'PHONG_KINH_DOANH');
  assert.equal(tung.allocationPct, 60);
  assert.equal(SECONDMENT_SEED.filter((x) => x.hostDepartmentCodes).length, 1);
}
// normalize / validate mảng nhiều phòng
assert.deepEqual(normalizeSecondments([{ ...s, hostDepartmentCodes: ['PHONG_KINH_DOANH', 'X', 'KHOI_SAN_XUAT_MES', 'PHONG_KINH_DOANH'] }])[0].hostDepartmentCodes, ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES']);
assert.deepEqual(normalizeSecondments([{ ...s, hostDepartmentCodes: [] }])[0].hostDepartmentCodes, []);
assert.equal('hostDepartmentCodes' in normalizeSecondments([s])[0], false);
assert.deepEqual(validateSecondment(base({ hostDepartmentCodes: ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES'] })), []);
assert.deepEqual(validateSecondment(base({ hostDepartmentCodes: [] })), []);
assert.ok(validateSecondment(base({ hostDepartmentCodes: ['XYZ' as never] })).some((e) => /Mã phòng/.test(e)));
assert.ok(validateSecondment(base({ hostDepartmentCodes: ['PHONG_QA_QC', 'PHONG_QA_QC'] })).some((e) => /trùng/.test(e)));
assert.ok(validateSecondment(base({ hostDepartmentCodes: ['PHONG_QA_QC', 'PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES', 'PHONG_MUA_HANG_KHO', 'BAN_TONG_GIAM_DOC'] })).some((e) => /tối đa 4/.test(e)));
// normalize giữ mã phòng hợp lệ, bỏ mã lạ, giữ '' (đã chọn không thuộc phòng nào)
assert.equal(normalizeSecondments([{ ...s, hostDepartmentCode: 'PHONG_KINH_DOANH' }])[0].hostDepartmentCode, 'PHONG_KINH_DOANH');
assert.equal('hostDepartmentCode' in normalizeSecondments([{ ...s, hostDepartmentCode: 'PHONG_LA' }])[0], false);
assert.equal(normalizeSecondments([{ ...s, hostDepartmentCode: '' }])[0].hostDepartmentCode, '');
assert.ok(validateSecondment(base({ hostDepartmentCode: 'XYZ' as never })).some((e) => /Mã phòng/.test(e)));

// Gộp: mục thật của một người tại một công ty thay mục mẫu của người đó tại công ty ấy
const rows = collectSecondments([
  { id: 'e1', fullName: 'Nguyễn Quang Huy', entity: 'MIG', secondments: [base({ id: 'real-1', hostTitle: 'Phó Giám đốc MVN' })] as never },
  { id: 'e2', fullName: 'Ai Đó', entity: 'MVN' }
]);
const huy = secondmentsOfPerson(rows, 'nguyễn quang huy');
assert.equal(huy.length, 2);
assert.deepEqual(huy.map((r) => [r.hostEntity, r.seed]).sort(), [['MIG', true], ['MVN', false]]);
assert.equal(huy.find((r) => !r.seed)!.employeeId, 'e1');
assert.equal(rows.filter((r) => r.seed).length, 18);
// Mục thật tại một đơn vị không che mục mẫu ở đơn vị khác cùng công ty
const tungRows = collectSecondments([
  { id: 'e-tung', fullName: 'Hoàng Khánh Tùng', entity: 'MIG', secondments: [{ ...SECONDMENT_SEED.find((x) => x.id === 'seed-hoang-khanh-tung-mvn')!, id: 'real-tung', confirmed: true }] as never }
]);
assert.ok(secondmentsOfPerson(tungRows, 'Hoàng Khánh Tùng').some((r) => r.hostUnit === 'Trung tâm nghiên cứu phát triển sản phẩm' && r.seed));
assert.ok(secondmentsOfPerson(tungRows, 'Hoàng Khánh Tùng').some((r) => r.id === 'real-tung' && !r.seed));
// Ai đang làm ở MVN / MIG vào một ngày
assert.equal(secondedInto(rows, 'MVN', '2026-12-20').length, 5);
assert.equal(secondedInto(rows, 'MIG', '2026-12-20').length, 14);
assert.equal(secondedInto(rows, 'MSG', '2026-12-20').length, 0);

console.log('personnelSecondment: OK');
