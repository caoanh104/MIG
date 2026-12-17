import assert from 'node:assert/strict';
import { activeExtraDepartments, extraDeptSubsystems, isDeptMember, isExtraDeptHead } from './extraDepartments';
import { canApproveNcr, canConfirmScan, isDeptHeadOf, isRulesDeptHeadOf } from './dutyRoles';
import { kd04PriceEdits } from './kd04PricePolicy';
import { canEditShipment, canMarkSampleMade, canRecordQa, canConfirmCustomerApproval } from './orderFulfillment';
import { canEnterProductionCost, canEnterTechCost } from './productionCost';
import { canEditContractSetup } from './contractModel';
import { canReceivePartnerGoods } from './contractOwnership';

const NOW = Date.now();
const FUTURE = NOW + 86400000;
const PAST = NOW - 1000;
const tung = {
  id: 'tung', role: 'STAFF', departmentCode: 'KHOI_SAN_XUAT_MES', entity: 'MIG', status: 'ACTIVE',
  extraDeptUntil: { PHONG_KINH_DOANH: FUTURE, PHONG_QA_QC: FUTURE, KHOI_RD_CONG_NGHE: FUTURE, PHONG_MUA_HANG_KHO: PAST },
} as never;
const plain = { id: 'p', role: 'STAFF', departmentCode: 'PHONG_CSKH_BAO_HANH', entity: 'MIG', status: 'ACTIVE' } as never;

assert.deepEqual(activeExtraDepartments(tung, NOW), ['KHOI_RD_CONG_NGHE', 'PHONG_KINH_DOANH', 'PHONG_QA_QC']);
assert.deepEqual(activeExtraDepartments({ extraDeptUntil: ['PHONG_QA_QC'] }), []);
assert.deepEqual(activeExtraDepartments({ extraDeptUntil: { 'bad code': FUTURE, PHONG_QA_QC: '9' } }), []);
assert.ok(isDeptMember(tung, 'KHOI_SAN_XUAT_MES'));
assert.ok(isDeptMember(tung, 'PHONG_KINH_DOANH'));
assert.ok(!isDeptMember(tung, 'PHONG_MUA_HANG_KHO'), 'hết hạn thì không còn là thành viên');
assert.ok(!isDeptMember(null, 'PHONG_KINH_DOANH'));

// Thao tác của phòng kiêm nhiệm, đúng pháp nhân
assert.ok(canRecordQa(tung, 'MIG'));
assert.ok(!canRecordQa(tung, 'MVN'), 'vẫn giữ kiểm tra pháp nhân');
assert.ok(canMarkSampleMade(tung, 'MIG'));
assert.ok(canEditShipment(tung, 'MIG'));
assert.ok(canEnterTechCost(tung, 'MIG'));
assert.ok(canEnterProductionCost(tung, 'MIG'));
assert.ok(canEditContractSetup(tung, 'MIG'));
// Nhận hàng đối tác: Mua hàng – Kho hoặc QA (src/utils/contractOwnership.ts). tung còn kiêm QA nên được.
assert.ok(canReceivePartnerGoods(tung, 'MIG'), 'kiêm QA còn hạn');
assert.ok(
  !canReceivePartnerGoods({ ...(tung as object), extraDeptUntil: { PHONG_MUA_HANG_KHO: PAST, PHONG_QA_QC: PAST } } as never, 'MIG'),
  'kiêm Mua hàng, QA đã hết hạn'
);
// Không thành trưởng phòng qua kiêm nhiệm
assert.ok(!canConfirmCustomerApproval({ ...(tung as object), role: 'DEPT_HEAD' } as never, 'MIG'), 'trưởng SX kiêm KD không thành trưởng KD');
// Người không kiêm nhiệm: như cũ
assert.ok(!canRecordQa(plain, 'MIG'));
assert.ok(!canEditShipment(plain, 'MIG'));

// Phân hệ mở thêm theo phòng kiêm nhiệm, trừ phân hệ rules chỉ cho theo phòng chính
const perms = [
  { deptCode: 'PHONG_KINH_DOANH', allowedSubsystems: ['04_CRM', '05_BAO_GIA_HOP_DONG', 'KD08'] },
  { deptCode: 'PHONG_MUA_HANG_KHO', allowedSubsystems: ['09_KHO_TRUY_XUAT', '10_X'] },
  { deptCode: 'PHONG_QA_QC', allowedSubsystems: ['11_CHAT_LUONG', '15_TAI_CHINH'] },
] as never;
assert.deepEqual(extraDeptSubsystems(tung, perms, NOW), ['04_CRM', '05_BAO_GIA_HOP_DONG', '11_CHAT_LUONG']);
assert.deepEqual(extraDeptSubsystems(plain, perms, NOW), []);

// Trưởng phòng kiêm nhiệm (extraDeptHeadUntil): chỉ ở chỗ rules dùng isDeptHeadOf
const trang = { id: 'trang', role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', status: 'ACTIVE',
  extraDeptUntil: { PHONG_QA_QC: FUTURE }, extraDeptHeadUntil: { PHONG_QA_QC: FUTURE, KHOI_SAN_XUAT_MES: PAST } } as never;
assert.ok(isExtraDeptHead(trang, 'PHONG_QA_QC'));
assert.ok(!isExtraDeptHead(trang, 'KHOI_SAN_XUAT_MES'), 'hết hạn');
assert.ok(!isExtraDeptHead(tung, 'PHONG_QA_QC'), 'thành viên kiêm nhiệm không phải trưởng phòng');
assert.ok(isRulesDeptHeadOf(trang, 'PHONG_QA_QC'));
assert.ok(!isDeptHeadOf(trang, 'PHONG_QA_QC'), 'chỗ rules so role/phòng trực tiếp vẫn theo phòng chính');
assert.ok(canApproveNcr(trang));
assert.ok(canConfirmScan(trang));
assert.ok(!canApproveNcr(tung));
assert.ok(!isRulesDeptHeadOf({ ...(trang as object), status: 'LOCKED' } as never, 'PHONG_QA_QC'));
assert.ok(kd04PriceEdits({ role: 'STAFF', departmentCode: 'PHONG_QA_QC', entity: 'MIG', status: 'ACTIVE', extraDeptHeadUntil: { PHONG_KINH_DOANH: FUTURE } } as never).canEditDiscountCap);
assert.ok(!kd04PriceEdits(tung).canEditDiscountCap);

console.log('extraDepartments.test.ts (client): OK');
