import assert from 'node:assert/strict';
import {
  MIG_BLOCKS,
  assignableOrgUnits,
  blockOfAccount,
  defaultOrgUnit,
  findOrgUnitById,
  orgUnitLabel,
  orgUnitOfAccount,
  orgUnitsFor,
  permissionGroupLabel,
  unitsOfBlock
} from './orgStructure';

// Mỗi khối lãnh đạo MIG phụ trách đúng các đơn vị trong sơ đồ giai đoạn 1.
const names = (b: Parameters<typeof unitsOfBlock>[0]) => unitsOfBlock(b).map((u) => u.name);
assert.deepEqual(names('PTGD_1'), ['Văn phòng – Nhân sự', 'Tài chính – Kế toán', 'Mua hàng']);
assert.deepEqual(names('PTGD_2'), ['Kinh doanh', 'Chi nhánh 1']);
assert.deepEqual(names('PTGD_3'), [
  'Ban Công nghệ',
  'Ban Công nghệ – Kiểm tra chất lượng',
  'Quản lý sản xuất',
  'Trung tâm R&D sản phẩm'
]);
assert.deepEqual(names('TGD'), ['Ban Tổng Giám đốc', 'Đầu tư']);
assert.equal(MIG_BLOCKS.length, 4);

// Id đơn vị không trùng nhau.
const all = [...orgUnitsFor('MIG'), ...orgUnitsFor('MVN'), ...orgUnitsFor('MSG')];
assert.equal(new Set(all.map((u) => u.id)).size, all.length);

// Đầu tư chưa có nhóm quyền và đơn vị cũ không gán được cho tài khoản.
const assignable = assignableOrgUnits('MIG').map((u) => u.id);
assert.ok(!assignable.includes('mig-dau-tu'));
assert.ok(!assignable.includes('mig-cskh-cu'));
assert.ok(assignable.includes('mig-chi-nhanh-1'));
assert.ok(assignableOrgUnits('MIG').every((u) => u.permissionDept !== null));

// Tài khoản cũ (tên phòng cũ) rơi về đơn vị mặc định của nhóm quyền.
const oldSales = { entity: 'MIG', departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Phòng Kinh Doanh & Dự Án B2B' } as const;
assert.equal(orgUnitLabel(oldSales), 'Kinh doanh');
assert.equal(blockOfAccount(oldSales)?.id, 'PTGD_2');

// Chi nhánh 1 và Trung tâm R&D dùng chung nhóm quyền nhưng vẫn nhận ra theo tên đã lưu.
const branch = { entity: 'MIG', departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Chi nhánh 1' } as const;
assert.equal(orgUnitOfAccount(branch)?.id, 'mig-chi-nhanh-1');
const rd = { entity: 'MIG', departmentCode: 'KHOI_RD_CONG_NGHE', departmentName: 'Trung tâm R&D sản phẩm' } as const;
assert.equal(orgUnitOfAccount(rd)?.id, 'mig-trung-tam-rd');
assert.equal(blockOfAccount(rd)?.id, 'PTGD_3');
// Gạch nối thường hay gạch dài đều khớp.
assert.equal(
  orgUnitOfAccount({ entity: 'MIG', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', departmentName: 'Văn phòng - Nhân sự' })?.id,
  'mig-van-phong-nhan-su'
);
// Tên đúng nhưng sai nhóm quyền thì không khớp nhầm.
assert.equal(
  orgUnitOfAccount({ entity: 'MIG', departmentCode: 'PHONG_MUA_HANG_KHO', departmentName: 'Chi nhánh 1' })?.id,
  'mig-mua-hang'
);

// MVN giữ cơ cấu cũ, lãnh đạo tập đoàn (ALL) theo cơ cấu MIG.
assert.equal(orgUnitLabel({ entity: 'MVN', departmentCode: 'PHONG_KINH_DOANH' }), 'P. KH-SX-KD');
assert.equal(orgUnitLabel({ entity: 'MVN', departmentCode: 'KHOI_SAN_XUAT_MES' }), 'CN. Đồng Nai');
assert.equal(blockOfAccount({ entity: 'MVN', departmentCode: 'PHONG_KINH_DOANH' }), undefined);
assert.equal(orgUnitLabel({ entity: 'ALL', departmentCode: 'BAN_TONG_GIAM_DOC' }), 'Ban Tổng Giám đốc');
assert.equal(defaultOrgUnit('MSG', 'PHONG_QA_QC')?.name, 'Chất lượng (QA/QC)');

// Mọi nhóm quyền đều có ít nhất một đơn vị ở cả ba pháp nhân.
for (const entity of ['MIG', 'MVN', 'MSG']) {
  for (const dept of [
    'BAN_TONG_GIAM_DOC', 'PHONG_KINH_DOANH', 'KHOI_RD_CONG_NGHE', 'PHONG_TAI_CHINH_KE_TOAN',
    'KHOI_SAN_XUAT_MES', 'PHONG_MUA_HANG_KHO', 'PHONG_QA_QC', 'PHONG_HANH_CHINH_NHAN_SU', 'PHONG_CSKH_BAO_HANH'
  ] as const) {
    assert.ok(defaultOrgUnit(entity, dept), `${entity}/${dept}`);
  }
}
assert.equal(permissionGroupLabel('PHONG_KINH_DOANH'), 'Kinh doanh • Chi nhánh 1');
assert.equal(findOrgUnitById('mvn-cn-dong-nai')?.entity, 'MVN');

console.log('orgStructure: OK');
