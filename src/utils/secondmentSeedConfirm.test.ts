import assert from 'node:assert/strict';
import { normalizeSecondments } from './personnelSecondment';
import { confirmedSeedId, pickProfile, planEmployee, seedByKey } from './secondmentSeedConfirm';

const NOW = '2026-12-17T05:00:00.000Z';
const tungSeed = seedByKey('hoang-khanh-tung-mvn')!;
const huongSeed = seedByKey('huong-mvn')!;
assert.ok(tungSeed && huongSeed);
assert.equal(seedByKey('khong-co'), null);

// Chọn hồ sơ erp_users
const p = (id: string, extra: Record<string, unknown> = {}) => ({ id, data: { email: 'a@x.vn', fullName: 'A', status: 'ACTIVE', accountKind: 'STAFF', ...extra } });
assert.equal(pickProfile([p('u1')]).profile?.id, 'u1');
assert.equal(pickProfile([p('u1'), p('c1', { accountKind: 'CUSTOMER' }), p('d1', { status: 'DELETED' })]).profile?.id, 'u1');
assert.equal(pickProfile([p('u1'), p('u2')]).profile, null, 'trùng email: phải chỉ định');
assert.match(pickProfile([p('u1'), p('u2')]).issue, /--profile/);
assert.equal(pickProfile([p('u1'), p('u2')], 'u2').profile?.id, 'u2');
assert.equal(pickProfile([p('u1')], 'zz').profile, null);
assert.equal(pickProfile([]).profile, null);

const base = { seedKey: 'hoang-khanh-tung-mvn', seed: tungSeed, profile: p('u-tung', { title: 'NV QLSX', departmentName: 'Quản lý sản xuất' }), by: 'HC-NS', now: NOW, createMissing: false };

// Thiếu hồ sơ nhân sự: mặc định bỏ qua; --create-missing tạo hồ sơ tối thiểu
const miss = planEmployee({ ...base, employees: [] });
assert.equal(miss.action, 'skip');
const created = planEmployee({ ...base, employees: [], createMissing: true });
assert.equal(created.action, 'create');
if (created.action === 'create') {
  assert.equal(created.doc.profileId, 'u-tung');
  assert.equal(created.doc.entity, 'MIG');
  assert.equal(created.doc.baseSalary, 0);
  const [entry] = normalizeSecondments(created.doc.secondments);
  assert.equal(entry.id, confirmedSeedId('hoang-khanh-tung-mvn'));
  assert.equal(entry.confirmed, true);
  assert.equal(entry.confirmedBy, 'HC-NS');
  assert.equal(entry.confirmedAt, NOW);
  assert.deepEqual(entry.hostDepartmentCodes, ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES']);
  assert.equal(entry.hostEntity, 'MVN');
  assert.equal(entry.personName, 'Hoàng Khánh Tùng', 'giữ tên mẫu để giao diện không hiện trùng mục mẫu');
}

// Có hồ sơ nhân sự trùng email, chưa gắn tài khoản: gắn profileId, thêm mục
const emp = (id: string, data: Record<string, unknown> = {}) => ({ id, data: { fullName: 'Tùng', entity: 'MIG', email: 'a@x.vn', ...data } });
const upd = planEmployee({ ...base, employees: [emp('e1', { secondments: [{ id: 'old', personName: 'Tùng', hostEntity: 'MSG', hostUnit: 'Kho', hostTitle: 'NV', effectiveFrom: '2026-01-01', status: 'ACTIVE', confirmed: true }] })] });
assert.equal(upd.action, 'update');
if (upd.action === 'update') {
  assert.equal(upd.setProfileId, true);
  assert.equal(upd.secondments.length, 2, 'giữ mục cũ');
  assert.equal(upd.secondments[1].confirmed, true);
}
// Đã gắn đúng tài khoản: không gắn lại; chạy lại thì cập nhật đúng mục, giữ thời điểm xác nhận đầu tiên
const again = planEmployee({ ...base, now: '2026-12-18T00:00:00.000Z', employees: [emp('e1', { profileId: 'u-tung', secondments: [{ ...tungSeed, id: confirmedSeedId('hoang-khanh-tung-mvn'), confirmed: true, confirmedAt: NOW, confirmedBy: 'X' }] })] });
assert.equal(again.action, 'update');
if (again.action === 'update') {
  assert.equal(again.setProfileId, false);
  assert.equal(again.secondments.length, 1);
  assert.equal(again.secondments[0].confirmedAt, NOW);
  assert.equal(again.secondments[0].confirmedBy, 'X');
}
// Đã có đúng mục, không đổi gì: không ghi lại
const same = { ...tungSeed, id: confirmedSeedId('hoang-khanh-tung-mvn'), employeeId: 'e1', hostDepartmentCodes: ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES'], confirmed: true, confirmedAt: NOW, confirmedBy: 'X', updatedAt: NOW, updatedBy: 'X' };
const unchanged = planEmployee({ ...base, employees: [emp('e1', { profileId: 'u-tung', secondments: [same] })] });
assert.equal(unchanged.action, 'skip');
// Gắn tài khoản khác: bỏ qua
assert.equal(planEmployee({ ...base, employees: [emp('e1', { profileId: 'u-khac' })] }).action, 'skip');
// Hai hồ sơ nhân sự: bỏ qua
assert.equal(planEmployee({ ...base, employees: [emp('e1'), emp('e2')] }).action, 'skip');
// Ưu tiên hồ sơ gắn profileId hơn hồ sơ chỉ trùng email
const prefer = planEmployee({ ...base, employees: [emp('e1', { profileId: 'u-tung' }), emp('e2')] });
assert.equal(prefer.action === 'update' && prefer.employeeId, 'e1');
// Đã có mục thật đã xác nhận cùng đơn vị: không ghi đè
const clash = planEmployee({ ...base, employees: [emp('e1', { profileId: 'u-tung', secondments: [{ ...tungSeed, id: 'sec-real', confirmed: true }] })] });
assert.equal(clash.action, 'skip');

console.log('secondmentSeedConfirm.test.ts: OK');
