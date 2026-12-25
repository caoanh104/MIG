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
  approvalInLedBlock,
  blockOfDeptName,
  ledBlockOfAccount,
  permissionGroupLabel,
  unitsOfBlock,
  orgUnitFilterKey,
  orgUnitFilterLabel
} from './orgStructure';

// Mỗi khối lãnh đạo MIG phụ trách đúng các đơn vị trong sơ đồ giai đoạn 1.
const names = (b: Parameters<typeof unitsOfBlock>[0]) => unitsOfBlock(b).map((u) => u.name);
assert.deepEqual(names('PTGD_1'), ['Văn phòng – Nhân sự', 'Tài chính – Kế toán', 'Mua hàng']);
assert.deepEqual(names('PTGD_2'), ['Kinh doanh', 'Chi nhánh 1']);
assert.deepEqual(names('PTGD_3'), [
  'Ban Công nghệ',
  'Ban Công nghệ – Kiểm tra chất lượng',
  'Quản lý sản xuất',
  'Trung tâm nghiên cứu phát triển sản phẩm',
  'Đầu tư'
]);
assert.deepEqual(names('TGD'), [
  'Ban Tổng Giám đốc',
  'Tổng Giám đốc',
  'Phó Tổng Giám đốc 1 (Hành chính – Tài chính)',
  'Phó Tổng Giám đốc 2 (Kinh doanh)',
  'Phó Tổng Giám đốc 3 (Kỹ thuật)'
]);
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
// Trung tâm nghiên cứu PTSP có nhóm quyền riêng TT_NC_PTSP (12/2026).
const tt = { entity: 'MIG', departmentCode: 'TT_NC_PTSP', departmentName: 'Trung tâm nghiên cứu phát triển sản phẩm' } as const;
assert.equal(orgUnitOfAccount(tt)?.id, 'mig-trung-tam-rd');
assert.equal(orgUnitOfAccount({ ...tt, departmentName: '' })?.id, 'mig-trung-tam-rd');
assert.equal(blockOfAccount(tt)?.id, 'PTGD_3');
assert.ok(assignable.includes('mig-trung-tam-rd'));
assert.ok(!assignable.includes('mig-trung-tam-rd-cu'));
// Tài khoản TT gán trước đó (nhóm quyền Ban Công nghệ) vẫn hiện tên Trung tâm, ở đơn vị cũ cần chuyển.
const rd = { entity: 'MIG', departmentCode: 'KHOI_RD_CONG_NGHE', departmentName: 'Trung tâm R&D sản phẩm' } as const;
assert.equal(orgUnitOfAccount(rd)?.id, 'mig-trung-tam-rd-cu');
assert.equal(blockOfAccount(rd)?.id, 'PTGD_3');
for (const departmentName of ['Trung tâm nghiên cứu phát triển sản phẩm', 'Phòng PTSP']) {
  assert.equal(orgUnitOfAccount({ ...rd, departmentName })?.id, 'mig-trung-tam-rd-cu');
}
// Ban Công nghệ không còn kèm tên Trung tâm; nhóm quyền chỉ có đơn vị cũ vẫn hiện tên cũ.
assert.equal(permissionGroupLabel('KHOI_RD_CONG_NGHE'), 'Ban Công nghệ');
assert.equal(permissionGroupLabel('TT_NC_PTSP'), 'Trung tâm nghiên cứu phát triển sản phẩm');
assert.equal(permissionGroupLabel('PHONG_CSKH_BAO_HANH'), 'Bảo hành & CSKH (cơ cấu cũ)');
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

// Chức danh lãnh đạo: Phó TGĐ chỉ gom tờ trình của khối mình, TGĐ gom toàn MIG.
const acct = (id: string, departmentCode: string, departmentName: string, entity = 'MIG') =>
  ({ id, departmentCode, departmentName, entity }) as never;
const pt1 = acct('u-huy', 'BAN_TONG_GIAM_DOC', 'Phó Tổng Giám đốc 1 (Hành chính – Tài chính)');
const pt2 = acct('u-ha', 'BAN_TONG_GIAM_DOC', 'Phó Tổng Giám đốc 2 (Kinh doanh)');
const tgd = acct('u-tgd', 'BAN_TONG_GIAM_DOC', 'Tổng Giám đốc');
const board = acct('u-board', 'BAN_TONG_GIAM_DOC', 'Ban Tổng Giám Đốc & Hội Đồng Cố Vấn', 'ALL');
const buyer = acct('u-buy', 'PHONG_MUA_HANG_KHO', 'Mua hàng');
const branch1 = acct('u-cn1', 'PHONG_KINH_DOANH', 'Chi nhánh 1');
const everyone = [pt1, pt2, tgd, board, buyer, branch1];
assert.equal(ledBlockOfAccount(pt1), 'PTGD_1');
assert.equal(ledBlockOfAccount(board), undefined);
assert.equal(ledBlockOfAccount(buyer), undefined);
assert.equal(ledBlockOfAccount(null), undefined);
assert.equal(blockOfDeptName('Phòng Kinh Doanh & Dự Án B2B'), 'PTGD_2');
assert.equal(blockOfDeptName('Tài chính'), 'PTGD_1');
assert.equal(blockOfDeptName('Không có phòng này'), undefined);
// Theo người lập tờ trình.
assert.equal(approvalInLedBlock(pt1, { requesterUid: 'u-buy' }, everyone), true);
assert.equal(approvalInLedBlock(pt2, { requesterUid: 'u-buy' }, everyone), false);
assert.equal(approvalInLedBlock(pt2, { createdByUid: 'u-cn1', dept: 'Mua hàng' }, everyone), true);
// Không tìm thấy người lập thì theo tên phòng ghi trên tờ trình (kể cả tên cũ).
assert.equal(approvalInLedBlock(pt1, { dept: 'Phòng Tài Chính - Kế Toán' }, everyone), true);
assert.equal(approvalInLedBlock(pt1, { dept: 'Khối Sản Xuất Điện Tử & Nhà Máy SMT' }, everyone), false);
// Tờ trình của MVN không thuộc khối nào của MIG; TGĐ gom mọi tờ trình MIG.
assert.equal(approvalInLedBlock(pt1, { entity: 'MVN', dept: 'Mua hàng' }, everyone), false);
assert.equal(approvalInLedBlock(tgd, { dept: 'Bất kỳ' }, everyone), true);
assert.equal(approvalInLedBlock(tgd, { entity: 'MSG', dept: 'Kinh doanh' }, everyone), false);
// Người không giữ chức lãnh đạo thì không có khối phụ trách.
assert.equal(approvalInLedBlock(buyer, { requesterUid: 'u-buy' }, everyone), false);
assert.equal(findOrgUnitById('mvn-cn-dong-nai')?.entity, 'MVN');

// Bản V10.03: Đầu tư thuộc Phó TGĐ 3; tên đơn vị trong bảng chức năng nhiệm vụ khớp đúng đơn vị.
assert.equal(blockOfDeptName('P. Đầu tư'), 'PTGD_3');
assert.equal(blockOfDeptName('P. Văn phòng'), 'PTGD_1');
assert.equal(blockOfDeptName('P. QL Sản xuất'), 'PTGD_3');
assert.equal(blockOfDeptName('Trung tâm Nghiên cứu PTSP'), 'PTGD_3');
// 18/12/2026: QLSX và Đầu tư vẫn thuộc khối Phó TGĐ 3; Tổng Giám đốc gom mọi tờ trình MIG nên cũng duyệt được.
const khanh = { id: 'u-khanh', departmentCode: 'BAN_TONG_GIAM_DOC' as const, departmentName: 'Phó Tổng Giám đốc 3 (Kỹ thuật)' };
assert.equal(approvalInLedBlock(khanh, { dept: 'P. QL Sản xuất' }, []), true);
assert.equal(approvalInLedBlock(khanh, { dept: 'P. Đầu tư' }, []), true);
assert.equal(approvalInLedBlock(tgd, { dept: 'P. QL Sản xuất' }, everyone), true);
assert.equal(approvalInLedBlock(tgd, { dept: 'P. Đầu tư' }, everyone), true);

assert.equal(orgUnitFilterKey('MIG', 'Phòng Kinh Doanh & Dự Án B2B'), orgUnitFilterKey('MIG', 'Kinh doanh'));
assert.equal(orgUnitFilterLabel('MIG', 'P. Kinh doanh'), 'Kinh doanh');
assert.notEqual(orgUnitFilterKey('MIG', 'Kinh doanh'), orgUnitFilterKey('MIG', 'Chi nhánh 1'));
assert.equal(orgUnitFilterKey('MVN', 'KH-SX-KD'), orgUnitFilterKey('MVN', 'P. KH-SX-KD'));
assert.equal(orgUnitFilterKey('MVN', 'Ban Giám đốc'), 'mvn-ban-giam-doc');
assert.equal(orgUnitFilterLabel('MVN', 'Ban Giám đốc'), 'Ban Giám đốc MVN');
assert.notEqual(orgUnitFilterKey('MIG', 'Tài chính – Kế toán'), orgUnitFilterKey('MVN', 'P. Tài chính – Kế toán'));

console.log('orgStructure: OK');
