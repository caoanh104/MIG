import assert from 'node:assert/strict';
import { approvalListEquals, auditLogListEquals, canConfirmCash, canDecideApprovalItem, canDecideSalesProcess, canEditChart, canEditSalesThreshold, financeDutyOf, isApprovalQueueReader, isSecurityLogReader, listEntityScope, loginLogListEquals, nextFinanceDuty, pinnedOperatingEntity, recordEntityFor } from './dutyRoles';

const clerk = {
  id: 'clerk',
  role: 'STAFF' as const,
  departmentCode: 'PHONG_TAI_CHINH_KE_TOAN' as const,
  entity: 'MIG' as const,
  status: 'ACTIVE' as const
};
const chief = { ...clerk, id: 'chief', financeDuty: 'KE_TOAN_TRUONG' };
const bgd = {
  id: 'bgd',
  role: 'DEPT_HEAD' as const,
  departmentCode: 'BAN_TONG_GIAM_DOC' as const,
  entity: 'ALL' as const,
  status: 'ACTIVE' as const
};
const sales = {
  id: 'sales',
  role: 'STAFF' as const,
  departmentCode: 'PHONG_KINH_DOANH' as const,
  entity: 'MIG' as const,
  status: 'ACTIVE' as const
};

assert.equal(financeDutyOf(clerk), 'KE_TOAN_VIEN');
assert.equal(financeDutyOf(chief), 'KE_TOAN_TRUONG');
assert.equal(canEditChart(clerk), false);
assert.equal(canEditChart(chief), true);
assert.equal(canEditChart(bgd), true);
assert.equal(canEditChart({ ...clerk, id: 'admin', role: 'SUPREME_ADMIN' }), true);
assert.equal(canEditChart({ ...chief, status: 'LOCKED' }), false);
assert.equal(canConfirmCash(clerk), false);
assert.equal(canConfirmCash(clerk, true), true);
assert.equal(canConfirmCash(chief), true);
assert.equal(nextFinanceDuty(undefined, 'usr-vien', new Set()), 'KE_TOAN_VIEN');
assert.equal(nextFinanceDuty('KE_TOAN_TRUONG', 'usr-truong', new Set()), 'KE_TOAN_TRUONG');
assert.equal(nextFinanceDuty(undefined, 'usr-truong', new Set(['usr-truong'])), 'KE_TOAN_TRUONG');
assert.equal(canConfirmCash(bgd), true);
assert.equal(canConfirmCash({ ...chief, status: 'LOCKED' }), false);
assert.equal(listEntityScope(sales), 'MIG');
assert.equal(listEntityScope(bgd), null);

const mvnSales = { ...sales, id: 'mvn-sales', entity: 'MVN' as const };
const msgSales = { ...sales, id: 'msg-sales', entity: 'MSG' as const };
const adminOnMig = { ...sales, id: 'admin', role: 'SUPREME_ADMIN' as const, entity: 'MIG' as const };
assert.equal(pinnedOperatingEntity(undefined), null);
assert.equal(pinnedOperatingEntity(sales), 'MIG');
assert.equal(pinnedOperatingEntity(mvnSales), 'MVN');
assert.equal(pinnedOperatingEntity(msgSales), 'MSG');
assert.equal(pinnedOperatingEntity(bgd), null);
assert.equal(pinnedOperatingEntity(adminOnMig), null);
assert.equal(pinnedOperatingEntity({ ...sales, entity: 'ALL' }), null);
assert.equal(pinnedOperatingEntity({ ...clerk, entity: 'MVN' }), 'MVN');
assert.equal(recordEntityFor(sales, 'MVN'), 'MIG');
assert.equal(recordEntityFor(mvnSales, 'ALL'), 'MVN');
assert.equal(recordEntityFor(bgd, 'ALL'), 'MIG');
assert.equal(recordEntityFor(bgd, 'MSG'), 'MSG');
assert.equal(recordEntityFor(msgSales, 'MIG'), 'MSG');
assert.equal(recordEntityFor({ ...clerk, entity: 'MVN' }, 'MIG'), 'MVN');
assert.equal(recordEntityFor(adminOnMig, 'MSG'), 'MSG');
assert.equal(recordEntityFor(adminOnMig, 'ALL'), 'MIG');
assert.equal(recordEntityFor(undefined, 'MSG'), 'MIG');
assert.equal(isSecurityLogReader(sales), false);
assert.equal(isSecurityLogReader({ ...sales, departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' }), true);
assert.equal(isSecurityLogReader({ ...bgd, status: 'LOCKED' }), false);
assert.equal(isApprovalQueueReader(sales), false);
assert.equal(isApprovalQueueReader({ ...sales, role: 'DEPT_HEAD' }), true);
assert.deepEqual(auditLogListEquals(sales, 'uid-sales'), [{ field: 'actorUid', value: 'uid-sales' }]);
assert.deepEqual(loginLogListEquals(bgd, 'uid-bgd'), []);
assert.deepEqual(approvalListEquals(sales), [{ field: 'requesterUid', value: 'sales' }]);
assert.deepEqual(approvalListEquals({ ...clerk, entity: 'MVN' }), [{ field: 'entity', value: 'MVN' }]);
assert.equal(
  canDecideApprovalItem(chief, {
    sourceType: 'erp_finance_entries',
    moduleCode: '15_TAI_CHINH',
    requesterUid: 'clerk',
    status: 'Chờ phê duyệt'
  }),
  true
);
assert.equal(
  canDecideApprovalItem(clerk, {
    sourceType: 'erp_finance_entries',
    moduleCode: '15_TAI_CHINH',
    status: 'Chờ phê duyệt'
  }),
  false
);
assert.equal(
  canDecideApprovalItem(clerk, {
    sourceType: 'erp_finance_entries',
    moduleCode: '15_TAI_CHINH',
    status: 'Chờ phê duyệt'
  }, true),
  true
);
assert.equal(
  canDecideApprovalItem(chief, {
    sourceType: 'erp_finance_entries',
    requesterUid: 'chief',
    status: 'Chờ phê duyệt'
  }),
  false
);

const salesHead = { ...sales, id: 'tpkd', role: 'DEPT_HEAD' as const };
const mvnMesHead = {
  id: 'khsx',
  role: 'DEPT_HEAD' as const,
  departmentCode: 'KHOI_SAN_XUAT_MES' as const,
  entity: 'MVN' as const,
  status: 'ACTIVE' as const
};
const low = { kind: 'FEASIBILITY' as const, routeTo: 'TRUONG_PHONG_KD' as const, entity: 'MIG' as const, requesterUid: 'sales', status: 'Chờ phê duyệt' as const };
const high = { ...low, kind: 'PRICE_SHEET' as const, routeTo: 'BAN_TONG_GIAM_DOC' as const, entity: 'MVN' as const };

assert.equal(canDecideSalesProcess(salesHead, low), true);
assert.equal(canDecideSalesProcess(salesHead, high), false);
assert.equal(canDecideSalesProcess(bgd, high), true);
assert.equal(canDecideSalesProcess(bgd, low), true);
assert.equal(canDecideSalesProcess({ ...bgd, id: 'sales' }, low), false);
assert.equal(canDecideSalesProcess(chief, low), false);
assert.equal(canDecideSalesProcess(sales, low), false);
assert.equal(canDecideSalesProcess(salesHead, { ...low, requesterUid: 'tpkd' }), false);
assert.equal(canDecideSalesProcess(mvnMesHead, { ...low, entity: 'MVN' }), false);
assert.equal(canDecideSalesProcess(mvnMesHead, { ...low, kind: 'PRICE_SHEET', entity: 'MVN' }), true);
assert.equal(canDecideSalesProcess(mvnMesHead, low), false);
const mvnKhSxKd = { ...mvnMesHead, id: 'tp-kh', departmentCode: 'PHONG_KINH_DOANH' as const };
assert.equal(canDecideSalesProcess(mvnKhSxKd, { ...low, entity: 'MVN' }), true);
assert.equal(canDecideSalesProcess(mvnKhSxKd, high), false);
assert.equal(canDecideSalesProcess({ ...bgd, role: 'SUPREME_ADMIN' }, low), true);
assert.equal(canEditSalesThreshold(bgd), true);
assert.equal(canEditSalesThreshold(salesHead), false);
assert.equal(canDecideApprovalItem(salesHead, { sourceType: 'erp_quotes', status: 'Chờ phê duyệt' }), true);

// ECN thường: Trưởng Ban Công nghệ duyệt được. Ý tưởng sản phẩm (KD04, đi nhờ erp_ecn): chỉ Ban TGĐ.
const rdHead = { ...sales, id: 'rd-head', role: 'DEPT_HEAD' as const, departmentCode: 'KHOI_RD_CONG_NGHE' as const };
assert.equal(canDecideApprovalItem(rdHead, { sourceType: 'erp_ecn', moduleCode: '07_SAN_PHAM_CAU_HINH', status: 'Chờ phê duyệt' }), true);
// Biên bản chuyển giai đoạn không quyết định từ hộp phê duyệt, kể cả Ban TGĐ.
assert.equal(canDecideApprovalItem(rdHead, { sourceType: 'erp_ecn', moduleCode: '06_RD_NPI', status: 'Chờ phê duyệt' }), false);
assert.equal(canDecideApprovalItem(bgd, { sourceType: 'erp_ecn', moduleCode: '06_RD_NPI', status: 'Chờ phê duyệt' }), false);
assert.equal(canDecideApprovalItem(rdHead, { sourceType: 'erp_ecn', moduleCode: 'KD04', status: 'Chờ phê duyệt' }), false);
assert.equal(canDecideApprovalItem(bgd, { sourceType: 'erp_ecn', moduleCode: 'KD04', status: 'Chờ phê duyệt' }), true);
assert.equal(canDecideApprovalItem(bgd, { sourceType: 'erp_ecn', moduleCode: 'KD04', status: 'Chờ phê duyệt', requesterUid: 'bgd' }), false);

const hcnsHead = { ...sales, id: 'hcns', role: 'DEPT_HEAD' as const, departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' as const };
const officeSlip = { sourceType: 'erp_office_admin', moduleCode: '27_HANH_CHINH', status: 'Chờ phê duyệt' as const, requesterUid: 'sales' };
assert.equal(canDecideApprovalItem(hcnsHead, officeSlip), true);
assert.equal(canDecideApprovalItem(bgd, officeSlip), true);
assert.equal(canDecideApprovalItem(salesHead, officeSlip), false);
assert.equal(canDecideApprovalItem(sales, officeSlip), false);
assert.equal(canDecideApprovalItem({ ...hcnsHead, id: 'sales' }, officeSlip), false);
const claimLow = { ...officeSlip, brief: 'CLAIM', departmentCode: 'PHONG_KINH_DOANH', amountVnd: 1000000, requesterUid: 'sales' };
const claimHigh = { ...claimLow, amountVnd: 6000000, brief: 'BOARD' };
assert.equal(canDecideApprovalItem(salesHead, claimLow), true);
assert.equal(canDecideApprovalItem(hcnsHead, claimLow), false);
assert.equal(canDecideApprovalItem(salesHead, claimHigh), false);
assert.equal(canDecideApprovalItem(bgd, claimHigh), true);
const claimCustom = { ...claimLow, amountVnd: 6000000, brief: 'CLAIM' };
assert.equal(canDecideApprovalItem(salesHead, claimCustom), true);
assert.equal(canDecideApprovalItem(bgd, claimCustom), false);
assert.equal(canDecideApprovalItem({ ...salesHead, id: 'sales' }, claimLow), false);
const hcHead = { ...sales, id: 'hc-head', role: 'DEPT_HEAD' as const, departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' as const };
const hcStaff = { ...sales, id: 'hc-staff', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' as const };
assert.equal(canDecideApprovalItem(hcHead, { sourceType: 'erp_hr_office', moduleCode: '25_TUYEN_DUNG_KPI', status: 'Chờ phê duyệt' }), true);
assert.equal(canDecideApprovalItem(bgd, { sourceType: 'erp_hr_office', moduleCode: '25_TUYEN_DUNG_KPI', status: 'Chờ phê duyệt' }), true);
assert.equal(canDecideApprovalItem(hcStaff, { sourceType: 'erp_hr_office', moduleCode: '25_TUYEN_DUNG_KPI', status: 'Chờ phê duyệt' }), false);
assert.equal(canDecideApprovalItem(salesHead, { sourceType: 'erp_hr_office', moduleCode: '25_TUYEN_DUNG_KPI', status: 'Chờ phê duyệt' }), false);
assert.equal(canDecideApprovalItem({ ...hcHead, id: 'self' }, { sourceType: 'erp_hr_office', moduleCode: '25_TUYEN_DUNG_KPI', status: 'Chờ phê duyệt', requesterUid: 'self' }), false);

console.log('dutyRoles.test.ts: all assertions passed');

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
