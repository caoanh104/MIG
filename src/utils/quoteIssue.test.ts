import assert from 'node:assert/strict';
import type { ERPApprovalRequest, PriceCostLine } from '../types/erp';
import { buildPriceRejection, canRejectPrice } from './priceConfirm';
import { DEFAULT_APPROVAL_THRESHOLD_VND, quotationGate } from './salesProcess';
import {
  applyPriceRevision,
  canMarkQuoteSent,
  customerReleaseBlock,
  priceSheetIdForQuote,
  pricesMatchSheet,
  quoteIssueLabel,
  quoteIssueStep,
  quoteMayPublish,
  priceRevisionMessage,
  quoteUsesMigPriceGate,
  reopenPriceSheet,
  sellingFingerprint,
  sellingTotals
} from './quoteIssue';

const threshold = DEFAULT_APPROVAL_THRESHOLD_VND;
const finance = {
  by: 'Kế toán',
  byUid: 'chief-1',
  at: '2026-12-01T00:00:00.000Z',
  note: 'Biên đạt'
};

function sheet(patch: Partial<ERPApprovalRequest> = {}): ERPApprovalRequest {
  return {
    id: 'apr-quote-q1',
    title: 'Tờ trình giá',
    dept: 'Kinh doanh',
    requester: 'KD',
    requesterUid: 'kd-1',
    createdByUid: 'kd-1',
    entity: 'MIG',
    status: 'Chờ phê duyệt',
    createdAt: '01/12/2026',
    sourceType: 'erp_quotes',
    sourceId: 'q1',
    kind: 'PRICE_SHEET',
    amountVnd: 220_000_000,
    routeTo: 'BAN_TONG_GIAM_DOC',
    orderType: 'NGHIEN_CUU_PHAT_TRIEN',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...patch
  };
}

const mig = { id: 'q1', entity: 'MIG', status: 'PENDING_APPROVAL', totalAmount: 220_000_000, orderType: 'NGHIEN_CUU_PHAT_TRIEN' };

assert.equal(quoteUsesMigPriceGate({ entity: 'MIG' }), true);
assert.equal(quoteUsesMigPriceGate({}), true);
// Ban TGĐ duyệt mọi đơn: cổng duyệt giá áp cả MVN và MSG.
assert.equal(quoteUsesMigPriceGate({ entity: 'MVN' }), true);
assert.equal(quoteUsesMigPriceGate({ entity: 'MSG' }), true);
assert.equal(priceSheetIdForQuote('q1'), 'apr-quote-q1');

assert.equal(quoteIssueStep(mig, undefined), 'WAIT_TCKT');
assert.equal(quoteIssueLabel(quoteIssueStep(mig, sheet())), 'Chờ TCKT xác nhận giá');
assert.equal(
  quoteIssueLabel(quoteIssueStep(mig, sheet({ financeConfirm: finance }))),
  'Chờ BGĐ duyệt giá'
);
assert.equal(
  quoteIssueLabel(
    quoteIssueStep(mig, sheet({ financeConfirm: finance, routeTo: 'TRUONG_PHONG_KD', amountVnd: 1_000_000 }))
  ),
  'Chờ Trưởng phòng KD duyệt giá'
);
assert.equal(
  quoteIssueStep(
    { ...mig, totalAmount: 1_000_000 },
    sheet({ financeConfirm: finance, routeTo: 'TRUONG_PHONG_KD', amountVnd: 1_000_000, status: 'Đã phê duyệt' })
  ),
  'READY'
);
assert.equal(quoteIssueStep(mig, sheet({ status: 'Từ chối', rejectReason: 'Biên thấp' })), 'RETURNED');
assert.equal(
  quoteIssueStep(mig, sheet({ status: 'Đã phê duyệt', financeConfirm: finance, amountVnd: 100 })),
  'STALE'
);
assert.equal(quoteIssueStep({ ...mig, status: 'EXPIRED' }, undefined), 'GRANDFATHERED');
assert.equal(
  quoteIssueStep({ ...mig, status: 'EXPIRED', totalAmount: 1 }, sheet({ status: 'Đã phê duyệt', financeConfirm: finance })),
  'STALE'
);
assert.equal(customerReleaseBlock({ ...mig, status: 'EXPIRED', totalAmount: 1 }, [sheet({ status: 'Đã phê duyệt', financeConfirm: finance })]), 'Giá đã đổi — chờ TCKT xác nhận lại. Chưa gửi báo giá cho khách.');
assert.equal(priceRevisionMessage({ status: 'ACCEPTED' }), 'Báo giá khách đã chấp thuận. Không sửa giá tại đây.');
assert.equal(priceRevisionMessage({ status: 'CONVERTED' }), 'Báo giá đã chuyển thành hợp đồng. Không sửa giá tại đây.');
assert.equal(quoteIssueStep({ ...mig, status: 'SENT' }, undefined), 'GRANDFATHERED');
assert.equal(quoteIssueStep({ ...mig, status: 'APPROVED' }, undefined), 'GRANDFATHERED');
assert.equal(quoteIssueLabel('GRANDFATHERED', 'SENT'), 'Đã gửi khách');
assert.equal(quoteIssueStep({ id: 'm', entity: 'MVN', status: 'PENDING_APPROVAL' }, undefined), 'WAIT_TCKT');
assert.equal(quoteIssueStep({ id: 'm', entity: 'MSG', status: 'PENDING_APPROVAL' }, sheet({ entity: 'MSG', financeConfirm: finance })), 'WAIT_BGD');
// Khách đề nghị chỉnh giá: không gửi lại được cho tới khi sửa giá và duyệt lại, kể cả khi tờ trình cũ đã duyệt.
assert.equal(
  quoteIssueStep({ ...mig, status: 'NEGOTIATING' }, sheet({ status: 'Đã phê duyệt', financeConfirm: finance, amountVnd: 220_000_000 })),
  'NEGOTIATING'
);
assert.equal(canMarkQuoteSent('NEGOTIATING', 'NEGOTIATING'), false);
assert.equal(quoteMayPublish({ entity: 'MIG', status: 'NEGOTIATING' }), false);
assert.match(customerReleaseBlock({ ...mig, status: 'NEGOTIATING' }, []), /Khách đề nghị chỉnh giá/);
assert.equal(applyPriceRevision({ ...mig, status: 'NEGOTIATING' }, [{ id: 'a', description: 'X', quantity: 1, costUnit: 1, sellUnit: 2 }]).status, 'PENDING_APPROVAL');

assert.equal(customerReleaseBlock(mig, [sheet()]), 'Chờ TCKT xác nhận giá. Chưa gửi báo giá cho khách.');
assert.equal(
  customerReleaseBlock(
    { ...mig, status: 'APPROVED' },
    [sheet({ status: 'Đã phê duyệt', financeConfirm: finance })]
  ),
  ''
);
assert.equal(customerReleaseBlock({ id: 'm', entity: 'MVN', status: 'DRAFT' }, []), 'Chờ TCKT xác nhận giá. Chưa gửi báo giá cho khách.');
assert.equal(customerReleaseBlock({ ...mig, status: 'SENT' }, []), '');
assert.equal(quoteMayPublish({ entity: 'MIG', status: 'PENDING_APPROVAL' }), false);
assert.equal(quoteMayPublish({ entity: 'MIG', status: 'SENT' }), true);
assert.equal(quoteMayPublish({ entity: 'MVN', status: 'DRAFT' }), false);
assert.equal(quoteMayPublish({ entity: 'MSG', status: 'SENT' }), true);
assert.equal(canMarkQuoteSent('READY', 'PENDING_APPROVAL'), true);
assert.equal(canMarkQuoteSent('WAIT_BGD', 'PENDING_APPROVAL'), false);
assert.equal(canMarkQuoteSent('GRANDFATHERED', 'SENT'), false);
assert.equal(canMarkQuoteSent('GRANDFATHERED', 'APPROVED'), true);

const lines: PriceCostLine[] = [{ id: 'a', description: 'Bo mạch', quantity: 2, costUnit: 10, sellUnit: 100 }];
const revised = applyPriceRevision(
  {
    id: 'q1',
    entity: 'MIG',
    status: 'SENT',
    vatRate: 10,
    totalAmount: 50,
    subtotal: 40,
    items: [{ id: 'a', quantity: 1, unitPrice: 40 }]
  },
  lines
);
assert.equal(revised.status, 'PENDING_APPROVAL');
assert.equal(revised.subtotal, 200);
assert.equal(revised.vatAmount, 20);
assert.equal(revised.totalAmount, 220);
assert.equal(revised.items?.[0]?.unitPrice, 100);
const swapped = applyPriceRevision(
  {
    id: 'q1',
    entity: 'MIG',
    status: 'PENDING_APPROVAL',
    vatRate: 10,
    items: [
      { id: 'a', description: 'Cũ', quantity: 1, unitPrice: 10, itemCode: 'CU' },
      { id: 'b', description: 'Bỏ', quantity: 1, unitPrice: 5 }
    ]
  },
  [
    { id: 'a', description: 'Mới', quantity: 2, costUnit: 1, sellUnit: 20 },
    { id: 'c', description: 'Thêm', quantity: 1, costUnit: 1, sellUnit: 3 }
  ]
);
assert.deepEqual(
  swapped.items?.map((item) => item.id),
  ['a', 'c']
);
assert.equal(swapped.items?.[0]?.description, 'Mới');
assert.equal(swapped.items?.[0]?.itemCode, 'CU');
assert.notEqual(
  sellingFingerprint({ id: 'q1', items: [{ id: 'a', description: 'Cũ', quantity: 2, unitPrice: 20 }] }),
  sellingFingerprint({ id: 'q1', items: [{ id: 'a', description: 'Mới', quantity: 2, unitPrice: 20 }] })
);
assert.notEqual(sellingFingerprint({ id: 'q1', totalAmount: 50, subtotal: 40, items: [{ id: 'a', quantity: 1, unitPrice: 40 }] }), sellingFingerprint(revised));

// Báo giá cũ tính 8%: trình lại giá tới 31/12/2026 giữ 8%, từ 01/01/2027 về 10%; khách đã chấp thuận thì giữ nguyên.
const reduced = { id: 'q8', entity: 'MIG', status: 'NEGOTIATING', vatRate: 8, items: [] };
const million = [{ id: 'l1', description: 'X', quantity: 1, costUnit: 0, sellUnit: 1_000_000 }];
assert.equal(applyPriceRevision(reduced, million, '2026-12-31').totalAmount, 1_080_000);
assert.equal(applyPriceRevision(reduced, million, '2027-01-01').totalAmount, 1_100_000);
assert.equal(applyPriceRevision({ ...reduced, status: 'ACCEPTED' }, million, '2027-01-01').totalAmount, 1_080_000);

const kept = applyPriceRevision({ id: 'q1', entity: 'MIG', status: 'CONVERTED', vatRate: 10, items: [] }, lines);
assert.equal(kept.status, 'CONVERTED');

const reopened = reopenPriceSheet(
  sheet({ status: 'Đã phê duyệt', financeConfirm: finance, reworkCount: 1 }),
  lines,
  220,
  { amountThresholdVnd: threshold, slaWorkingDays: 2 },
  new Date('2026-12-02T00:00:00.000Z'),
  [{ id: 'a', itemCode: 'CU', description: 'Bo mạch', quantity: 2, unitPrice: 100, amount: 200, category: 'Thiết bị phần cứng', unit: 'Bộ', warrantyMonths: 24 }]
);
assert.equal(reopened.status, 'Chờ phê duyệt');
assert.equal(reopened.financeConfirm, null);
assert.equal(reopened.reworkCount, 2);
assert.equal(reopened.amountVnd, 220);
assert.equal(reopened.routeTo, 'TRUONG_PHONG_KD');
assert.equal(reopened.quoteItems?.[0]?.description, 'Bo mạch');
assert.equal(pricesMatchSheet(reopened, { totalAmount: 220 }), true);
assert.equal(pricesMatchSheet({ amountVnd: 111 }, { totalAmount: 110.6 }), false);
const fractional = sellingTotals([{ id: 'a', description: 'Lẻ', quantity: 3, costUnit: 1, sellUnit: 10.4 }], 10);
assert.equal(fractional.subtotal, 31);
assert.equal(fractional.vatAmount, 3);
assert.equal(fractional.totalAmount, 34);
assert.equal(Number.isInteger(fractional.totalAmount), true);

const tckt = { id: 'acc-1', departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', entity: 'MIG', status: 'ACTIVE' };
assert.equal(canRejectPrice(tckt, sheet({ financeConfirm: finance }), 'other'), true);
assert.equal(canRejectPrice(tckt, sheet({ entity: 'MVN' }), 'other'), false, 'TCKT MIG không trả tờ trình MVN');
assert.equal(canRejectPrice({ ...tckt, entity: 'MVN' }, sheet({ entity: 'MVN' }), 'other'), true, 'TCKT MVN trả tờ trình MVN');
assert.equal(canRejectPrice({ ...tckt, entity: 'ALL' }, sheet({ entity: 'MSG' }), 'other'), true);
assert.equal(canRejectPrice({ ...tckt, id: 'kd-1' }, sheet(), 'kd-1'), false);
const rejected = buildPriceRejection(sheet({ financeConfirm: finance }), '  Biên thấp  ');
assert.equal(rejected.status, 'Từ chối');
assert.equal(rejected.rejectReason, 'Biên thấp');
assert.equal(rejected.decisionComment, 'Biên thấp');
assert.equal(rejected.financeConfirm?.byUid, 'chief-1');

// Miễn hiện có không đổi: sản phẩm cũ / gia công cũ dưới ngưỡng vẫn bỏ cổng nhận đơn.
assert.equal(quotationGate({ orderType: 'SAN_PHAM_CU', estimatedValue: threshold - 1 }, threshold).ok, true);
assert.equal(quotationGate({ orderType: 'GIA_CONG_CU', estimatedValue: 1_000_000 }, threshold).ok, true);
assert.equal(quotationGate({ orderType: 'NGHIEN_CUU_PHAT_TRIEN', estimatedValue: 1_000_000 }, threshold).ok, false);

console.log('quoteIssue.test.ts: all assertions passed');
