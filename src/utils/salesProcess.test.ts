import assert from 'node:assert/strict';
import {
  DEFAULT_APPROVAL_THRESHOLD_VND,
  addWorkingDays,
  isApprovalOverdue,
  isLegacyProduct,
  priceSheetTotals,
  quotationGate,
  resubmitSalesApproval,
  resolveSalesSettings,
  routeForAmount
} from './salesProcess';
import type { ERPApprovalRequest } from '../types/erp';

const threshold = DEFAULT_APPROVAL_THRESHOLD_VND;

assert.equal(routeForAmount(threshold - 1, 'SAN_PHAM_MOI', threshold), 'TRUONG_PHONG_KD');
assert.equal(routeForAmount(threshold, 'SAN_PHAM_MOI', threshold), 'BAN_TONG_GIAM_DOC');
assert.equal(routeForAmount(threshold + 1, 'DON_PHAT_TRIEN', threshold), 'BAN_TONG_GIAM_DOC');
assert.equal(routeForAmount(900_000_000, 'SAN_PHAM_CU', threshold), 'BAN_TONG_GIAM_DOC');
assert.equal(routeForAmount(900_000_000, 'GIA_CONG_CU', threshold), 'BAN_TONG_GIAM_DOC');
assert.equal(routeForAmount(threshold - 1, 'SAN_PHAM_CU', threshold), 'TRUONG_PHONG_KD');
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

// Lưu đồ đơn hàng V10.03: Ban TGĐ duyệt mọi phiếu khi ngưỡng đặt về 0; sản phẩm cũ không còn bỏ qua cổng nhận đơn.
assert.equal(routeForAmount(1, 'SAN_PHAM_CU', 0), 'BAN_TONG_GIAM_DOC');
assert.equal(routeForAmount(0, 'SAN_PHAM_MOI', 0), 'BAN_TONG_GIAM_DOC');
assert.equal(quotationGate({ orderType: 'SAN_PHAM_CU', estimatedValue: 1_000_000 }, 0).ok, false);

console.log('salesProcess.test.ts: all assertions passed');
