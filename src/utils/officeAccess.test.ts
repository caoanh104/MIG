import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { claimActorFor, emptyVehicleHint, officeAccess, officeLoadMessage, officeQueryPlans, tokenIsAdmin, pendingSaved, vehicleCatalogState, withSaved, writeEntityWithin, type OfficeFilter } from './officeAccess';
import { canAdvanceClaim, entitiesFor, newOffice, type OfficeActor } from './officeAdmin';

const hcns = 'PHONG_HANH_CHINH_NHAN_SU';
const user = (over: Partial<OfficeActor>) => ({ role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', status: 'ACTIVE', accountKind: 'STAFF', ...over });

// Token: cần email đã xác minh và claim quản trị, như subsystemCanonicalAdmin() trong rules.
assert.equal(tokenIsAdmin(null), false);
assert.equal(tokenIsAdmin({ email_verified: true }), false);
assert.equal(tokenIsAdmin({ email_verified: false, admin: true }), false);
assert.equal(tokenIsAdmin({ email_verified: true, admin: true }), true);
assert.equal(tokenIsAdmin({ email_verified: true, role: 'SUPREME_ADMIN' }), true);

// GY-0026: hồ sơ quản trị, phòng HC-NS, token không có quyền quản trị => như nhân viên Văn phòng.
const gy26 = officeAccess(user({ role: 'SUPREME_ADMIN', departmentCode: hcns }), false);
assert.deepEqual(gy26, { admin: false, manager: true, board: false, accountant: false, claimDepartment: '' });
assert.equal(officeAccess(user({ role: 'SUPREME_ADMIN', departmentCode: hcns }), true).board, true);
assert.equal(officeAccess(user({ role: 'SUPREME_ADMIN' }), false).manager, false);
// Claim trong token không nâng quyền cho hồ sơ thường.
assert.equal(officeAccess(user({}), true).manager, false);
assert.equal(officeAccess(user({ departmentCode: hcns }), false).board, false);
assert.equal(officeAccess(user({ departmentCode: hcns, role: 'DEPT_HEAD' }), false).board, true);
assert.equal(officeAccess(user({ departmentCode: 'BAN_TONG_GIAM_DOC' }), false).board, true);
assert.equal(officeAccess(user({ departmentCode: hcns, status: 'LOCKED' }), false).manager, false);
assert.equal(officeAccess(user({ departmentCode: hcns, accountKind: 'CUSTOMER' }), false).manager, false);
assert.equal(officeAccess(user({ departmentCode: hcns, accountKind: undefined }), false).manager, true);

const has = (filters: OfficeFilter[], field: string) => filters.some((row) => row.field === field);
const planGy26 = officeQueryPlans('u1', ['MIG', 'MVN', 'MSG'], gy26);
const all = planGy26.filter((plan) => plan.key.startsWith('all:'));
assert.equal(all.length, 3);
assert.ok(all.every((plan) => has(plan.filters, 'confidential')));
const boardPlan = officeQueryPlans('u1', ['MIG'], officeAccess(user({ departmentCode: 'BAN_TONG_GIAM_DOC' }), false)).find((plan) => plan.key === 'all:MIG');
assert.ok(boardPlan && !has(boardPlan.filters, 'confidential') && boardPlan.fallback && has(boardPlan.fallback, 'confidential'));

// Vượt ngưỡng: máy chủ không nhận hồ sơ quản trị thiếu quyền trong token là cấp Ban Giám đốc.
const claim = { kind: 'TRIP_CLAIM' as const, status: 'DEPT_OK', ownerUid: 'x', departmentCode: 'PHONG_KINH_DOANH', totalVnd: 9_000_000, limitVnd: 5_000_000 };
const actor: OfficeActor = { uid: 'u1', name: 'A', departmentName: '', entity: 'ALL', ...user({ role: 'SUPREME_ADMIN', departmentCode: hcns }) };
assert.equal(canAdvanceClaim(claimActorFor(actor, gy26), claim), '');
assert.equal(canAdvanceClaim(claimActorFor(actor, officeAccess(actor, true)), claim), 'FINAL');

// Emulator không báo thiếu index: đối chiếu mọi truy vấn (cả truy vấn dự phòng) với firestore.indexes.json.
type IndexField = { fieldPath: string; order?: string; arrayConfig?: string };
const indexes = (JSON.parse(readFileSync('firestore.indexes.json', 'utf8')) as { indexes: Array<{ collectionGroup: string; fields: IndexField[] }> }).indexes
  .filter((row) => row.collectionGroup === 'erp_office_admin');
const indexed = (filters: OfficeFilter[]) => indexes.some(({ fields }) => {
  const last = fields[fields.length - 1];
  if (last.fieldPath !== 'updatedAt' || last.order !== 'DESCENDING' || fields.length !== filters.length + 1) return false;
  return filters.every((filter) => fields.slice(0, -1).some((row) => row.fieldPath === filter.field && (filter.op === '==' ? Boolean(row.order) : row.arrayConfig === 'CONTAINS')));
});
const scopes = [true, false].flatMap((manager) => [true, false].map((board) => ({ manager, board, accountant: true, claimDepartment: 'PHONG_KINH_DOANH' })));
scopes.forEach((scope) => officeQueryPlans('u1', ['MIG'], scope).forEach((plan) => {
  assert.ok(indexed(plan.filters), `thiếu index cho ${plan.key}`);
  if (plan.fallback) assert.ok(indexed(plan.fallback), `thiếu index dự phòng cho ${plan.key}`);
}));

assert.equal(officeLoadMessage([]), '');
const issues = [{ key: 'all:MIG', label: 'hồ sơ chung của đơn vị (MIG)' }];
assert.ok(officeLoadMessage(issues).includes('hồ sơ chung của đơn vị (MIG)'));
assert.ok(officeLoadMessage(issues).includes('Các phần khác vẫn dùng bình thường'));
// Đang tải khác trống: chỉ 'ready' mới được nói là chưa có xe.
assert.equal(vehicleCatalogState({ issues: [], requested: [], loaded: [] }, ['MIG']), 'loading');
assert.equal(vehicleCatalogState({ issues: [], requested: ['vehicles:MIG'], loaded: [] }, ['MIG']), 'loading');
// Pháp nhân không được truy vấn thì không kẹt ở "Đang tải".
assert.equal(vehicleCatalogState({ issues: [], requested: ['vehicles:MVN'], loaded: ['vehicles:MVN'] }, ['MIG']), 'other');
assert.ok(emptyVehicleHint(true, 'other', 'MIG').includes('pháp nhân khác'));
assert.equal(writeEntityWithin('MIG', entitiesFor('MVN', 'ALL')), 'MVN');
assert.equal(writeEntityWithin('MSG', entitiesFor('ALL', 'ALL')), 'MSG');
assert.equal(vehicleCatalogState({ issues, requested: ['vehicles:MIG'], loaded: ['vehicles:MIG'] }, ['MIG']), 'ready');
assert.equal(vehicleCatalogState({ issues: [], requested: ['vehicles:MIG', 'vehicles:MVN'], loaded: ['vehicles:MIG'] }, ['MIG', 'MVN']), 'loading');
assert.equal(vehicleCatalogState({ issues: [{ key: 'vehicles:MIG', label: 'x' }], requested: ['vehicles:MIG'], loaded: [] }, ['MIG']), 'failed');
assert.equal(emptyVehicleHint(true, 'loading', 'MIG'), 'Đang tải danh mục xe.');
assert.ok(emptyVehicleHint(true, 'ready', 'MIG').includes('Bấm "Thêm xe"'));
assert.ok(emptyVehicleHint(false, 'ready', 'MIG').includes('Nhờ Văn phòng'));
assert.ok(emptyVehicleHint(false, 'failed', 'MIG').includes('Chưa tải được'));

// Xe vừa lưu hiện ngay, bản sửa biển số thắng bản cũ, và nhường chỗ khi máy chủ đẩy bản mới về.
const car = (id: string, plate: string, stamp: string) => newOffice('VEHICLE', actor, stamp, { id, title: id, plate });
const t1 = '2026-12-22T01:00:00.000Z';
const t2 = '2026-12-22T02:00:00.000Z';
assert.deepEqual(withSaved([], [car('a', '1', t1)]).map((row) => row.plate), ['1']);
assert.deepEqual(withSaved([car('a', '1', t1)], [car('a', '2', t2)]).map((row) => row.plate), ['2']);
assert.deepEqual(withSaved([car('a', '3', t2)], [car('a', '2', t1)]).map((row) => row.plate), ['3']);
assert.deepEqual(pendingSaved([car('a', '2', t2)], [car('a', '2', t2)]), []);

console.log('officeAccess.test.ts: all assertions passed');
