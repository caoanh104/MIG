import assert from 'node:assert/strict';
import {
  DEFAULT_APPROVAL_THRESHOLD_VND,
  addWorkingDays,
  isApprovalOverdue,
  isLegacyProduct,
  priceSheetTotals,
  quotationGate,
  resubmitSalesApproval,
  buildSalesApproval,
  feasibilityRoute,
  feasibilityRouteLabel,
  canFileFeasibility,
  displayedFeasibilityApproval,
  feasibilityStatusLabel,
  resolveSalesSettings,
  routeForAmount
} from './salesProcess';
import type { ERPApprovalRequest } from '../types/erp';
import {
  buildHeadReview,
  canRecordHeadReview,
  headReviewBlocksApproval,
  headReviewIssue,
  headReviewRequired,
  headReviewReturned,
  headReviewRoleOf,
  headReviewStatusText,
  isRdOrderType,
  rdTechGateIssue
} from './rdHeadReview';

const threshold = DEFAULT_APPROVAL_THRESHOLD_VND;

assert.equal(routeForAmount(threshold - 1, 'SAN_PHAM_MOI', threshold), 'TRUONG_PHONG_KD');
assert.equal(routeForAmount(threshold, 'SAN_PHAM_MOI', threshold), 'BAN_TONG_GIAM_DOC');
assert.equal(routeForAmount(threshold + 1, 'DON_PHAT_TRIEN', threshold), 'BAN_TONG_GIAM_DOC');
assert.equal(routeForAmount(900_000_000, 'SAN_PHAM_CU', threshold), 'BAN_TONG_GIAM_DOC');
assert.equal(routeForAmount(900_000_000, 'GIA_CONG_CU', threshold), 'BAN_TONG_GIAM_DOC');
assert.equal(routeForAmount(threshold - 1, 'SAN_PHAM_CU', threshold), 'TRUONG_PHONG_KD');
assert.equal(feasibilityRoute('MIG', threshold - 1, threshold), 'BAN_TONG_GIAM_DOC');
assert.equal(feasibilityRoute('MSG', 1_000_000, threshold), 'BAN_TONG_GIAM_DOC');
assert.equal(feasibilityRoute('MVN', threshold - 1, threshold), 'TRUONG_PHONG_KD');
assert.equal(feasibilityRoute('MVN', threshold, threshold), 'BAN_TONG_GIAM_DOC');
assert.equal(feasibilityRouteLabel('TRUONG_PHONG_KD', 'MVN'), 'Trưởng phòng KH-SX-KD');
assert.equal(feasibilityRouteLabel('BAN_TONG_GIAM_DOC', 'MIG'), 'Ban Tổng Giám đốc');
assert.equal(feasibilityStatusLabel('PENDING', undefined), 'Chờ duyệt nhận làm đơn');
assert.equal(feasibilityStatusLabel('PENDING', null), 'Chưa trình duyệt nhận làm đơn');
assert.equal(feasibilityStatusLabel('NONE', undefined), 'Chưa trình duyệt nhận làm đơn');
assert.equal(feasibilityStatusLabel('PENDING', { status: 'Chờ phê duyệt' }), 'Chờ duyệt nhận làm đơn');
assert.equal(feasibilityStatusLabel('REJECTED', undefined), 'Trả lại — sửa rồi trình lại');
assert.equal(feasibilityStatusLabel('REJECTED', null), 'Chưa trình duyệt nhận làm đơn');
assert.equal(feasibilityStatusLabel('REJECTED', { status: 'Từ chối' }), 'Trả lại — sửa rồi trình lại');
assert.equal(canFileFeasibility('PENDING', undefined), false);
assert.equal(canFileFeasibility('PENDING', null), true);
assert.equal(canFileFeasibility('PENDING', { status: 'Chờ phê duyệt' }), false);
assert.equal(canFileFeasibility('NONE', undefined), true);
assert.equal(canFileFeasibility('REJECTED', { status: 'Từ chối' }), true);

const justFiled = { status: 'Chờ phê duyệt' };
const returned = { status: 'Từ chối' };

const beforeSubmit = displayedFeasibilityApproval({ live: null, pendingSubmit: null });
assert.equal(beforeSubmit, null);
assert.equal(feasibilityStatusLabel('PENDING', beforeSubmit), 'Chưa trình duyệt nhận làm đơn');

const afterSubmit = displayedFeasibilityApproval({ live: null, pendingSubmit: justFiled });
assert.equal(afterSubmit?.status, 'Chờ phê duyệt');
assert.equal(feasibilityStatusLabel('PENDING', afterSubmit), 'Chờ duyệt nhận làm đơn');
assert.equal(canFileFeasibility('PENDING', afterSubmit), false);
assert.equal(
  displayedFeasibilityApproval({ live: undefined, pendingSubmit: justFiled })?.status,
  'Chờ phê duyệt'
);

const afterReturn = displayedFeasibilityApproval({ live: returned, pendingSubmit: justFiled });
assert.equal(afterReturn?.status, 'Từ chối');
assert.equal(canFileFeasibility('PENDING', afterReturn), true);
assert.equal(canFileFeasibility('REJECTED', afterReturn), true);
assert.equal(feasibilityStatusLabel('REJECTED', afterReturn), 'Trả lại — sửa rồi trình lại');

const deleted = displayedFeasibilityApproval({ live: null, pendingSubmit: null });
assert.equal(deleted, null);
assert.equal(feasibilityStatusLabel('PENDING', deleted), 'Chưa trình duyệt nhận làm đơn');
assert.equal(canFileFeasibility('PENDING', deleted), true);
const pendingMissing = quotationGate({ feasibilityStatus: 'PENDING' }, threshold, null);
assert.equal(pendingMissing.ok, false);
if (!pendingMissing.ok) assert.match(pendingMissing.message, /Chưa trình duyệt nhận làm đơn/);
const pendingUnknown = quotationGate({ feasibilityStatus: 'PENDING' }, threshold, undefined);
assert.equal(pendingUnknown.ok, false);
if (!pendingUnknown.ok) assert.match(pendingUnknown.message, /Đơn đang chờ duyệt nhận làm đơn/);
assert.equal(isLegacyProduct('GIA_CONG_MOI'), false);

assert.deepEqual(quotationGate({ feasibilityStatus: 'APPROVED', orderType: 'SAN_PHAM_MOI', estimatedValue: 9e9 }, threshold), {
  ok: true,
  bypass: false
});
assert.equal(
  quotationGate({ orderType: 'SAN_PHAM_CU', estimatedValue: threshold - 1 }, threshold).ok,
  true
);
assert.equal(
  (quotationGate({ orderType: 'SAN_PHAM_CU', estimatedValue: threshold - 1 }, threshold) as { bypass: boolean }).bypass,
  true
);
assert.equal(quotationGate({ orderType: 'SAN_PHAM_CU', estimatedValue: threshold }, threshold).ok, false);
assert.equal(quotationGate({ orderType: 'GIA_CONG_CU', estimatedValue: 1_000_000 }, threshold).ok, true);
assert.equal(quotationGate({ orderType: 'SAN_PHAM_MOI', estimatedValue: 1_000_000 }, threshold).ok, false);
assert.equal(quotationGate({ feasibilityStatus: 'REJECTED', orderType: 'SAN_PHAM_CU', estimatedValue: 1 }, threshold).ok, false);
assert.equal(quotationGate({}, threshold).ok, false);

const totals = priceSheetTotals([
  { id: 'a', description: 'Linh kiện', quantity: 2, costUnit: 1000, sellUnit: 1500 },
  { id: 'b', description: 'Gia công', quantity: 1, costUnit: 500, sellUnit: 1000 }
]);
assert.equal(totals.costTotal, 2500);
assert.equal(totals.sellingTotal, 4000);
assert.equal(totals.marginPercent, 37.5);

const friday = new Date('2026-11-06T02:00:00.000Z');
const due = addWorkingDays(friday, 2);
const dueVn = new Date(due.getTime() + 7 * 60 * 60 * 1000);
assert.equal(dueVn.getUTCDay(), 2);
assert.equal(dueVn.getUTCDate(), 10);

assert.equal(isApprovalOverdue({ status: 'Chờ phê duyệt', dueAt: '2020-01-01T00:00:00.000Z' }, friday), true);
assert.equal(isApprovalOverdue({ status: 'Đã phê duyệt', dueAt: '2020-01-01T00:00:00.000Z' }, friday), false);
assert.equal(isApprovalOverdue({ status: 'Chờ phê duyệt' }, friday), false);

assert.deepEqual(resolveSalesSettings(undefined, 'MVN'), {
  amountThresholdVnd: threshold,
  slaWorkingDays: 2
});
assert.deepEqual(
  resolveSalesSettings([{ entity: 'MSG', amountThresholdVnd: 50_000_000, slaWorkingDays: 4 }], 'MSG'),
  { amountThresholdVnd: 50_000_000, slaWorkingDays: 4 }
);

const rejected: ERPApprovalRequest = {
  id: 'apr-1',
  title: 'Nhận đơn',
  dept: 'Kinh doanh',
  requester: 'A',
  status: 'Từ chối',
  createdAt: '01/11/2026',
  kind: 'FEASIBILITY',
  amountVnd: 10,
  orderType: 'SAN_PHAM_MOI',
  routeTo: 'TRUONG_PHONG_KD',
  reworkCount: 0,
  updatedAt: '2026-11-01T00:00:00.000Z'
};
const again = resubmitSalesApproval(
  rejected,
  { amountVnd: threshold, orderType: 'SAN_PHAM_MOI', brief: 'Bổ sung spec' },
  { amountThresholdVnd: threshold, slaWorkingDays: 2 },
  friday
);
assert.equal(again.status, 'Chờ phê duyệt');
assert.equal(again.reworkCount, 1);
assert.equal(again.routeTo, 'BAN_TONG_GIAM_DOC');
assert.equal(again.brief, 'Bổ sung spec');
const migLow = resubmitSalesApproval(
  { ...rejected, entity: 'MIG' },
  { amountVnd: 1_000_000, orderType: 'SAN_PHAM_MOI' },
  { amountThresholdVnd: threshold, slaWorkingDays: 2 },
  friday
);
assert.equal(migLow.routeTo, 'BAN_TONG_GIAM_DOC');
const mvnLow = resubmitSalesApproval(
  { ...rejected, entity: 'MVN' },
  { amountVnd: 1_000_000, orderType: 'GIA_CONG_MOI' },
  { amountThresholdVnd: threshold, slaWorkingDays: 2 },
  friday
);
assert.equal(mvnLow.routeTo, 'TRUONG_PHONG_KD');
const filed = buildSalesApproval({
  id: 'apr-feas-x',
  title: 'Duyệt nhận làm đơn',
  dept: 'Kinh doanh',
  requester: 'A',
  entity: 'MSG',
  sourceType: 'erp_leads',
  sourceId: 'lead-x',
  moduleCode: 'KD03',
  kind: 'FEASIBILITY',
  amountVnd: 1_000_000,
  thresholdVnd: threshold,
  slaWorkingDays: 2,
  now: friday
});
assert.equal(filed.routeTo, 'BAN_TONG_GIAM_DOC');

// Lưu đồ đơn hàng V10.03: Ban TGĐ duyệt mọi phiếu khi ngưỡng đặt về 0; sản phẩm cũ không còn bỏ qua cổng nhận đơn.
assert.equal(routeForAmount(1, 'SAN_PHAM_CU', 0), 'BAN_TONG_GIAM_DOC');
assert.equal(routeForAmount(0, 'SAN_PHAM_MOI', 0), 'BAN_TONG_GIAM_DOC');
assert.equal(quotationGate({ orderType: 'SAN_PHAM_CU', estimatedValue: 1_000_000 }, 0).ok, false);

// Lưu đồ V10.03 giai đoạn II, đơn R&D: Ban Công nghệ đánh giá → Trưởng phòng KD đánh giá khả thi/rủi ro → Ban TGĐ.
assert.equal(filed.headReview, null, 'phiếu nhận làm đơn mới chưa có đánh giá của Trưởng phòng KD');
const priceFiled = buildSalesApproval({
  id: 'apr-quote-x', title: 'Tờ trình giá', dept: 'KD', requester: 'A', entity: 'MIG', sourceType: 'erp_quotes',
  sourceId: 'q-x', moduleCode: 'KD05', kind: 'PRICE_SHEET', amountVnd: 1, thresholdVnd: threshold, slaWorkingDays: 2
});
assert.equal('headReview' in priceFiled, false, 'tờ trình giá không mang trường đánh giá');
const rdTicket = { ...filed, entity: 'MIG' as const, orderType: 'NGHIEN_CUU_PHAT_TRIEN' as const, status: 'Chờ phê duyệt' as const };
const salesHeadMig = { id: 'h', role: 'DEPT_HEAD' as const, departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG' as const, status: 'ACTIVE' as const };
const salesHeadMvn = { ...salesHeadMig, entity: 'MVN' as const };
const boardUser = { id: 'b', role: 'STAFF' as const, departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' as const, status: 'ACTIVE' as const };
const salesStaff = { id: 's', role: 'STAFF' as const, departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG' as const, status: 'ACTIVE' as const };
assert.equal(isRdOrderType('NGHIEN_CUU_PHAT_TRIEN'), true);
assert.equal(isRdOrderType('DON_PHAT_TRIEN'), true);
assert.equal(isRdOrderType('SAN_PHAM_MOI'), false);
assert.equal(headReviewRequired(rdTicket), true);
assert.equal(headReviewRequired({ ...rdTicket, orderType: 'SAN_PHAM_MOI' }), false, 'đơn không phải R&D giữ luồng cũ');
assert.equal(headReviewRequired({ ...rdTicket, kind: 'PRICE_SHEET' }), false, 'tờ trình giá R&D không thêm bước');
assert.equal(headReviewBlocksApproval(rdTicket), true);
assert.equal(headReviewBlocksApproval({ ...rdTicket, orderType: 'SAN_PHAM_MOI' }), false);
assert.equal(headReviewRoleOf(salesHeadMig, 'MIG'), 'TRUONG_PHONG_KD');
assert.equal(headReviewRoleOf(salesHeadMvn, 'MIG'), null, 'trưởng phòng pháp nhân khác không ghi');
assert.equal(headReviewRoleOf(boardUser, 'MIG'), 'BAN_TGD');
assert.equal(headReviewRoleOf(salesStaff, 'MIG'), null);
assert.equal(headReviewRoleOf({ ...salesHeadMig, status: 'LOCKED' as const }, 'MIG'), null);
assert.equal(canRecordHeadReview(salesHeadMig, rdTicket), true);
assert.equal(canRecordHeadReview(salesHeadMig, { ...rdTicket, requesterUid: 'h' }), true, 'người trình là Trưởng phòng KD vẫn ghi bước');
assert.equal(canRecordHeadReview(salesStaff, rdTicket), false);
assert.equal(canRecordHeadReview(salesHeadMig, { ...rdTicket, status: 'Từ chối' }), false);
assert.match(headReviewIssue('  '), /nhận xét/);
assert.equal(headReviewIssue('Rủi ro thấp'), '');
const agreed = buildHeadReview({ by: 'TP KD', byUid: 'u1', agree: true, note: ' Khả thi ', role: 'TRUONG_PHONG_KD', now: friday });
assert.deepEqual(agreed, { by: 'TP KD', byUid: 'u1', at: friday.toISOString(), agree: true, note: 'Khả thi', role: 'TRUONG_PHONG_KD' });
assert.equal(canRecordHeadReview(salesHeadMig, { ...rdTicket, headReview: agreed }), false, 'không ghi đè đánh giá');
assert.equal(headReviewBlocksApproval({ ...rdTicket, headReview: agreed }), false);
const disagreed = { ...agreed, agree: false };
assert.equal(headReviewBlocksApproval({ ...rdTicket, headReview: disagreed }), true);
assert.equal(headReviewReturned({ ...rdTicket, headReview: disagreed }), true);
assert.equal(feasibilityStatusLabel('PENDING', { ...rdTicket, headReview: disagreed }), 'Trưởng phòng KD không đồng ý — sửa rồi trình lại');
assert.equal(canFileFeasibility('PENDING', { ...rdTicket, headReview: disagreed }), true, 'Kinh doanh trình lại sau khi Trưởng phòng KD không đồng ý');
assert.equal(canFileFeasibility('PENDING', { ...rdTicket, headReview: agreed }), false);
const refiled = resubmitSalesApproval({ ...rdTicket, headReview: disagreed }, { amountVnd: 2_000_000 }, { amountThresholdVnd: threshold, slaWorkingDays: 2 }, friday);
assert.equal(refiled.headReview, null, 'trình lại thì Trưởng phòng KD đánh giá lại');
assert.equal(refiled.status, 'Chờ phê duyệt');
assert.match(headReviewStatusText(rdTicket), /Chờ Trưởng phòng KD/);
assert.match(headReviewStatusText({ ...rdTicket, headReview: agreed }), /TP KD \(Trưởng phòng KD\) đồng ý: Khả thi/);
assert.equal(headReviewStatusText({ ...rdTicket, orderType: 'SAN_PHAM_MOI' }), '');
assert.match(rdTechGateIssue('NGHIEN_CUU_PHAT_TRIEN', undefined), /Ban Công nghệ chưa đánh giá/);
assert.equal(rdTechGateIssue('NGHIEN_CUU_PHAT_TRIEN', { leadId: 'x' }), '');
assert.equal(rdTechGateIssue('SAN_PHAM_MOI', undefined), '', 'đơn không phải R&D không cần đánh giá Ban Công nghệ khi trình');

console.log('salesProcess.test.ts: all assertions passed');
