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

// Dữ liệu mẫu: đúng 5 người, đều chưa xác nhận, không có email/số điện thoại
const names = SECONDMENT_SEED.map((x) => x.personName).sort();
assert.deepEqual(names, ['Hoàng Khánh Tùng', 'Hoàng Thị Hương', 'Hà Trần Minh', 'Lục Thị Trang', 'Nguyễn Quang Huy'].sort());
for (const x of SECONDMENT_SEED) {
  assert.equal(x.confirmed, false);
  assert.match(x.note || '', /xác nhận/);
  assert.doesNotMatch(JSON.stringify(x), /@|\b0\d{9}\b/);
  assert.deepEqual(validateSecondment(x), [], x.id);
  // Công ty gốc của cả 5 người là MIG (chốt 17/12/2026), kiêm nhiệm tại MVN
  assert.equal(x.homeEntity, 'MIG', x.id);
  assert.equal(x.hostEntity, 'MVN', x.id);
}

// Gộp: mục thật của một người thay mục mẫu của người đó
const rows = collectSecondments([
  { id: 'e1', fullName: 'Nguyễn Quang Huy', entity: 'MIG', secondments: [base({ id: 'real-1', hostTitle: 'Phó Giám đốc MVN' })] as never },
  { id: 'e2', fullName: 'Ai Đó', entity: 'MVN' }
]);
const huy = secondmentsOfPerson(rows, 'nguyễn quang huy');
assert.equal(huy.length, 1);
assert.equal(huy[0].seed, false);
assert.equal(huy[0].employeeId, 'e1');
assert.equal(rows.filter((r) => r.seed).length, 4);
// Ai đang sang làm ở MVN vào một ngày
assert.equal(secondedInto(rows, 'MVN', '2026-12-20').length, 5);
assert.equal(secondedInto(rows, 'MSG', '2026-12-20').length, 0);

console.log('personnelSecondment: OK');
