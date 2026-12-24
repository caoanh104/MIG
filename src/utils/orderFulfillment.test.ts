import assert from 'node:assert/strict';
import { effectiveShipmentKind } from './shipmentKind';
import { incotermBookingRequired, needsIncotermBooking } from './shipmentTradeTerms';
import {
  actualRevenueFromPayments,
  revenueShareOfReceipts,
  addAcceptanceAttachment,
  applyPnlActuals,
  canAdvanceShipment,
  canConfirmCustomerApproval,
  canEditOrderPnl,
  canEditShipment,
  canLockOrderPnl,
  canReadOrderPnl,
  canRecordLot,
  canRecordQa,
  confirmSampleCustomer,
  initialAcceptance,
  initialLot,
  lotCodeTaken,
  initialPnl,
  initialShipment,
  lockOrderPnl,
  markSampleMade,
  massProductionGate,
  needsSampleStage,
  pnlView,
  recordSampleQa,
  reopenSample,
  reserveLotForShipment,
  saveShipment,
  selectApprovedPriceSheet,
  updateLot
} from './orderFulfillment';
import { routeForAmount, DEFAULT_APPROVAL_THRESHOLD_VND } from './salesProcess';
import { approveLotQuality, approveSampleQuality, canApproveBoardQuality } from './boardQuality';

const NOW = '2026-11-04T02:00:00.000Z';
const uid = 'qa-user-01';

assert.equal(needsSampleStage('SAN_PHAM_MOI'), true);
assert.equal(needsSampleStage('NGHIEN_CUU_PHAT_TRIEN'), true);
assert.equal(needsSampleStage('GIA_CONG_MOI'), true);
assert.equal(needsSampleStage('DON_PHAT_TRIEN'), true);
assert.equal(needsSampleStage('SAN_PHAM_CU'), false);
assert.equal(needsSampleStage('GIA_CONG_CU'), false);
assert.equal(routeForAmount(DEFAULT_APPROVAL_THRESHOLD_VND, 'SAN_PHAM_MOI', DEFAULT_APPROVAL_THRESHOLD_VND), 'BAN_TONG_GIAM_DOC');
assert.equal(routeForAmount(DEFAULT_APPROVAL_THRESHOLD_VND - 1, 'SAN_PHAM_CU', DEFAULT_APPROVAL_THRESHOLD_VND), 'TRUONG_PHONG_KD');

const pending = initialAcceptance({
  planId: 'plan-ct-1000',
  entity: 'MIG',
  contractId: 'ct-1000',
  contractCode: 'HD-1000',
  orderType: 'SAN_PHAM_MOI',
  planStatus: 'PENDING',
  uid,
  now: NOW
});
assert.equal(pending.ok, false);

const opened = initialAcceptance({
  planId: 'plan-ct-1000',
  entity: 'MIG',
  contractId: 'ct-1000',
  contractCode: 'HD-1000',
  orderType: 'SAN_PHAM_MOI',
  planStatus: 'APPROVED',
  uid,
  now: NOW
});
assert.equal(opened.ok, true);
if (!opened.ok) throw new Error('open');
assert.equal(opened.value.sampleStatus, 'OPEN');
assert.equal(opened.value.massOpen, false);
assert.equal(massProductionGate(opened.value).ok, false);

const legacy = initialAcceptance({
  planId: 'plan-ct-1001',
  entity: 'MVN',
  contractId: 'ct-1001',
  contractCode: 'HD-GC',
  orderType: 'GIA_CONG_CU',
  planStatus: 'APPROVED',
  uid,
  now: NOW
});
assert.equal(legacy.ok, true);
if (!legacy.ok) throw new Error('legacy');
assert.equal(legacy.value.sampleStatus, 'SKIPPED');
assert.equal(legacy.value.massOpen, true);
assert.equal(markSampleMade(legacy.value, 'không làm', uid).ok, false);

const made = markSampleMade(opened.value, 'Đã ráp mẫu A', uid, NOW);
assert.equal(made.ok, true);
if (!made.ok) throw new Error('made');
assert.equal(recordSampleQa(made.value, 'PASS', '', uid).ok, false);
const qaFail = recordSampleQa(made.value, 'FAIL', 'Lệch kích thước', uid, NOW);
assert.equal(qaFail.ok, true);
if (!qaFail.ok) throw new Error('fail');
assert.equal(qaFail.value.sampleStatus, 'FAILED');
assert.equal(qaFail.value.massOpen, false);
const redo = reopenSample(qaFail.value, 'Làm lại theo biên bản', uid, NOW);
assert.equal(redo.ok, true);
if (!redo.ok) throw new Error('redo');
assert.equal(redo.value.sampleStatus, 'REDO');
const madeAgain = markSampleMade(redo.value, 'Mẫu lần 2', uid, NOW);
assert.equal(madeAgain.ok, true);
if (!madeAgain.ok) throw new Error('made2');
assert.equal(madeAgain.value.qaResult, '');
const qaPass = recordSampleQa(madeAgain.value, 'PASS', 'KCS đạt', uid, NOW);
assert.equal(qaPass.ok, true);
if (!qaPass.ok) throw new Error('pass');
assert.equal(confirmSampleCustomer(qaPass.value, 'APPROVED', '', uid).ok, false);
// Lưu đồ V10.03 bước VI: chưa có Ban TGĐ duyệt chất lượng mẫu thì chưa gửi khách xác nhận.
assert.equal(confirmSampleCustomer(qaPass.value, 'APPROVED', 'Khách đồng ý', uid, NOW).ok, false);
assert.equal(approveSampleQuality(madeAgain.value, 'BTGĐ', uid, '').ok, false);
const boardOk = approveSampleQuality(qaPass.value, 'Ban TGĐ', uid, 'Mẫu đạt', NOW);
assert.equal(boardOk.ok, true);
if (!boardOk.ok) throw new Error('board');
assert.equal(approveSampleQuality(boardOk.value, 'Ban TGĐ', uid, '').ok, false);
// Ghi lại KCS thì phải duyệt lại.
const reQa = recordSampleQa(boardOk.value, 'PASS', 'KCS lại', uid, NOW);
assert.ok(reQa.ok && reQa.value.boardQuality === null);
const rejected = confirmSampleCustomer(boardOk.value, 'REJECTED', 'Khách chưa ưng màu', uid, NOW);
assert.equal(rejected.ok, true);
if (!rejected.ok) throw new Error('reject');
assert.equal(rejected.value.massOpen, false);
const accepted = confirmSampleCustomer(boardOk.value, 'APPROVED', 'Khách đồng ý sản xuất', uid, NOW);
assert.equal(accepted.ok, true);
if (!accepted.ok) throw new Error('accepted');
assert.equal(accepted.value.sampleStatus, 'PASSED');
assert.equal(accepted.value.massOpen, true);
assert.equal(initialLot({
  id: 'lot-before',
  acceptance: opened.value,
  lotCode: 'LO-0',
  quantityAccepted: 1,
  quantityRejected: 0,
  uid,
  now: NOW
}).ok, false);

const lot = initialLot({
  id: 'lot-1000-a',
  acceptance: accepted.value,
  lotCode: 'LO-01',
  quantityAccepted: 80,
  quantityRejected: 2,
    ncrId: 'ncr-1000',
    ncrEntity: 'MIG',
    ncrContractId: 'ct-1000',
    note: 'Hai cái xước',
  uid,
  now: NOW
});
assert.equal(lot.ok, true);
if (!lot.ok) throw new Error('lot');
assert.equal(initialLot({
  id: 'lot-1000-b',
  acceptance: accepted.value,
  lotCode: 'LO-02',
  quantityAccepted: 0,
  quantityRejected: 0,
  uid
}).ok, false);
assert.equal(initialLot({
  id: 'lot-1000-c',
  acceptance: accepted.value,
  lotCode: 'LO-03',
  quantityAccepted: 1,
  quantityRejected: 0,
  ncrId: 'ncr-mvn',
  ncrEntity: 'MVN',
  ncrContractId: 'ct-1000',
  uid
}).ok, false);
assert.equal(initialLot({
  id: 'lot-1000-d',
  acceptance: accepted.value,
  lotCode: 'LO-04',
  quantityAccepted: 1,
  quantityRejected: 0,
  ncrId: 'ncr-other',
  ncrEntity: 'MIG',
  ncrContractId: 'ct-other',
  uid
}).ok, false);
const legacyLot = initialLot({
  id: 'lot-legacy1',
  acceptance: legacy.value,
  lotCode: 'LO-CU',
  quantityAccepted: 0,
  quantityRejected: 4,
  uid,
  now: NOW
});
assert.equal(legacyLot.ok, true);

const earlyShip = initialShipment({ id: 'ship-early1', acceptance: opened.value, lot: lot.value, uid });
assert.equal(earlyShip.ok, false);
const zeroShip = initialShipment({
  id: 'ship-zero01',
  acceptance: accepted.value,
  lot: legacyLot.ok ? legacyLot.value : lot.value,
  uid
});
assert.equal(zeroShip.ok, false);
// Lưu đồ V10.03 bước VII: chưa có Ban TGĐ duyệt chất lượng lô thì chưa giữ lô.
assert.equal(reserveLotForShipment(lot.value, 'ship-1000a', uid, NOW).ok, false);
const lotOk = approveLotQuality(lot.value, 'Ban TGĐ', uid, '', NOW);
assert.equal(lotOk.ok, true);
if (!lotOk.ok) throw new Error('lot board');
const reQty = updateLot(lotOk.value, { quantityAccepted: lotOk.value.quantityAccepted - 1, quantityRejected: lotOk.value.quantityRejected + 1 }, uid);
assert.ok(reQty.ok && reQty.value.boardQuality === null);
const keepQty = updateLot(lotOk.value, { quantityAccepted: lotOk.value.quantityAccepted, quantityRejected: lotOk.value.quantityRejected, note: 'Ghi chú' }, uid);
assert.ok(keepQty.ok && keepQty.value.boardQuality);
assert.equal(canApproveBoardQuality({ role: 'DEPT_HEAD', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL', status: 'ACTIVE' } as never, 'MIG'), true);
assert.equal(canApproveBoardQuality({ role: 'DEPT_HEAD', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'MVN', status: 'ACTIVE' } as never, 'MIG'), false);
assert.equal(canApproveBoardQuality({ role: 'DEPT_HEAD', departmentCode: 'PHONG_QA_QC', entity: 'MIG', status: 'ACTIVE' } as never, 'MIG'), false);
const reserved = reserveLotForShipment(lotOk.value, 'ship-1000a', uid, NOW);
assert.equal(reserved.ok, true);
if (!reserved.ok) throw new Error('reserve');
assert.equal(updateLot(reserved.value, { quantityAccepted: 1, quantityRejected: 2, ncrId: '', note: 'Đổi' }, uid).ok, false);
const shipment = initialShipment({ id: 'ship-1000a', acceptance: accepted.value, lot: reserved.value, uid, now: NOW });
assert.equal(shipment.ok, true);
if (!shipment.ok) throw new Error('ship');
assert.equal(canAdvanceShipment('DRAFT', 'SHIPPED'), false);
assert.equal(canAdvanceShipment('DRAFT', 'BOOKED'), true);
const jumped = saveShipment(shipment.value, { status: 'SHIPPED', shipDate: '2026-11-05' }, uid);
assert.equal(jumped.ok, false);
const booked = saveShipment(
  shipment.value,
  {
    status: 'BOOKED',
    packingList: 'Thùng 1-4',
    invoiceNumber: 'INV-9',
    incoterm: 'FOB',
    bookingNo: 'BL-7788'
  },
  uid,
  NOW
);
assert.equal(booked.ok, true);
if (!booked.ok) throw new Error('booked');
// Lô cũ không có trường loại và chưa có tờ khai: suy ra trong nước, đi thẳng được, và lưu loại rõ ràng.
assert.equal(booked.value.shipmentKind, 'DOMESTIC');
const domesticShipped = saveShipment(booked.value, { status: 'SHIPPED', shipDate: '2026-11-06' }, uid, NOW);
assert.equal(domesticShipped.ok, true);
// Lô xuất khẩu phải có tờ khai, thông báo tiếng Việt.
const exportBooked = saveShipment(booked.value, { status: 'BOOKED', shipmentKind: 'EXPORT' }, uid, NOW);
assert.equal(exportBooked.ok, true);
if (!exportBooked.ok) throw new Error('exportBooked');
assert.equal(saveShipment(exportBooked.value, { status: 'SHIPPED', shipDate: '2026-11-06' }, uid, NOW).ok, false);
const noTk = saveShipment(exportBooked.value, { status: 'DECLARED' }, uid, NOW);
assert.equal(noTk.ok, false);
if (!noTk.ok) assert.match(noTk.message, /tờ khai/);
// Lô cũ đã có số tờ khai thì suy ra xuất khẩu.
assert.equal(effectiveShipmentKind({ customsDeclarationNo: 'TK-1', status: 'BOOKED' }), 'EXPORT');
assert.equal(effectiveShipmentKind({ customsDeclarationNo: '', customsStatus: 'NONE', status: 'BOOKED' }), 'DOMESTIC');
assert.equal(effectiveShipmentKind({ status: 'SHIPPED' }), 'EXPORT');
const declared = saveShipment(
  booked.value,
  { status: 'DECLARED', shipmentKind: 'EXPORT', customsDeclarationNo: 'TK-2026-1', customsStatus: 'CLEARED' },
  uid,
  NOW
);
assert.equal(declared.ok, true);
if (!declared.ok) throw new Error('declared');
const shipped = saveShipment(declared.value, { status: 'SHIPPED', shipDate: '2026-11-06' }, uid, NOW);
assert.equal(shipped.ok, true);
if (!shipped.ok) throw new Error('shipped');
const delivered = saveShipment(shipped.value, { status: 'DELIVERED', deliveredDate: '2026-11-10' }, uid, NOW);
assert.equal(delivered.ok, true);
if (!delivered.ok) throw new Error('delivered');
assert.equal(saveShipment(delivered.value, { status: 'DELIVERED', invoiceNumber: 'INV-KHAC' }, uid).ok, false);
assert.equal(
  saveShipment(delivered.value, {
    status: 'DELIVERED',
    attachments: [{
      name: 'to-khai.pdf',
      storagePath: 'mig-orders/MIG/ship-1000a/qa-user-01/tokhai001',
      contentType: 'application/pdf',
      size: 100
    }]
  }, uid, NOW).ok,
  true
);
// Lô trong nước: mặc định không bắt buộc Incoterm/booking; tích ô thì bắt buộc. Lô xuất khẩu luôn bắt buộc.
const docsOnly = { packingList: 'Thùng 1-2', invoiceNumber: 'INV-10' };
const domNoTerms = saveShipment(shipment.value, { status: 'BOOKED', shipmentKind: 'DOMESTIC', ...docsOnly }, uid, NOW);
assert.equal(domNoTerms.ok, true);
if (!domNoTerms.ok) throw new Error('domNoTerms');
assert.equal(domNoTerms.value.needsIncotermBooking, false);
assert.equal(saveShipment(domNoTerms.value, { status: 'SHIPPED', shipDate: '2026-11-06' }, uid, NOW).ok, true);
const domTicked = saveShipment(shipment.value, { status: 'BOOKED', shipmentKind: 'DOMESTIC', needsIncotermBooking: true, ...docsOnly }, uid, NOW);
assert.equal(domTicked.ok, false);
if (!domTicked.ok) assert.match(domTicked.message, /Incoterm/);
assert.equal(
  saveShipment(shipment.value, { status: 'BOOKED', shipmentKind: 'DOMESTIC', needsIncotermBooking: true, ...docsOnly, incoterm: 'DAP', bookingNo: 'VD-1' }, uid, NOW).ok,
  true
);
const expNoTerms = saveShipment(shipment.value, { status: 'BOOKED', shipmentKind: 'EXPORT', needsIncotermBooking: false, ...docsOnly }, uid, NOW);
assert.equal(expNoTerms.ok, false);
if (!expNoTerms.ok) assert.match(expNoTerms.message, /xuất khẩu/);
assert.equal(saveShipment(shipment.value, { status: 'BOOKED', shipmentKind: 'DOMESTIC', incoterm: 'DAP', bookingNo: 'VD-1' }, uid, NOW).ok, false);
// Lô cũ thiếu trường: nháp chưa điền thì bỏ tích; đã rời nháp, đã điền, hoặc xuất khẩu thì coi như đã tích.
assert.equal(needsIncotermBooking({ status: 'DRAFT', shipmentKind: 'DOMESTIC', incoterm: '', bookingNo: '' }), false);
assert.equal(needsIncotermBooking({ status: 'BOOKED', shipmentKind: 'DOMESTIC', incoterm: '', bookingNo: '' }), true);
assert.equal(needsIncotermBooking({ status: 'DRAFT', shipmentKind: 'DOMESTIC', incoterm: 'FOB', bookingNo: '' }), true);
assert.equal(needsIncotermBooking({ status: 'DRAFT', shipmentKind: 'EXPORT' }), true);
assert.equal(incotermBookingRequired({ status: 'BOOKED', shipmentKind: 'EXPORT', needsIncotermBooking: false }), true);
assert.equal(incotermBookingRequired({ status: 'BOOKED', shipmentKind: 'DOMESTIC', needsIncotermBooking: false }), false);
const corrected = updateLot(lot.value, { quantityAccepted: 79, quantityRejected: 3, ncrId: '', note: 'Đếm lại' }, uid, NOW);
assert.equal(corrected.ok, true);

const sheet = {
  id: 'apr-quote-qt-1000',
  kind: 'PRICE_SHEET',
  status: 'Đã phê duyệt',
  entity: 'MIG',
  sourceType: 'erp_quotes',
  sourceId: 'qt-1000',
  sellingTotal: 10_000_000,
  costTotal: 7_000_000,
  updatedAt: NOW
};
const picked = selectApprovedPriceSheet(
  [sheet, { ...sheet, id: 'apr-old', status: 'Chờ phê duyệt', updatedAt: '2026-01-01' }],
  { entity: 'MIG', opportunityId: 'lead-1', quoteId: 'qt-1000' },
  [{ id: 'qt-1000', opportunityId: 'lead-1' }]
);
assert.equal(picked?.id, sheet.id);
const pnl = initialPnl({
  planId: 'plan-ct-1000',
  entity: 'MIG',
  contractId: 'ct-1000',
  orderType: 'SAN_PHAM_MOI',
  planStatus: 'APPROVED',
  sheet,
  uid,
  now: NOW
});
assert.equal(pnl.ok, true);
if (!pnl.ok) throw new Error('pnl');
const revenue = actualRevenueFromPayments(
  [
    { id: 'pay-1', contractId: 'ct-1000', amount: 6_000_000, accountingStatus: 'CONFIRMED_BY_ACCOUNTING', invoiceNumber: 'INV-9' },
    { id: 'pay-2', contractId: 'ct-1000', amount: 1_000_000, accountingStatus: 'PENDING_ACCOUNTING', invoiceNumber: 'INV-X' },
    { id: 'pay-3', contractId: 'ct-1000', amount: 500_000, paymentType: 'REFUND', accountingStatus: 'CONFIRMED_BY_ACCOUNTING' },
    { id: 'pay-4', contractId: 'ct-other', amount: 9_000_000, accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }
  ],
  'ct-1000'
);
assert.equal(revenue.actualRevenue, 5_500_000);
assert.deepEqual(revenue.paymentIds, ['pay-1', 'pay-3']);
assert.deepEqual(revenue.invoiceNumbers, ['INV-9']);
// Phiếu thu gồm cả thuế GTGT: doanh thu thực tế lấy phần chưa thuế theo hợp đồng (150 tr + 10% = 165 tr).
assert.equal(revenueShareOfReceipts({ value: 165_000_000, subtotalValue: 150_000_000, taxAmount: 15_000_000 }), 150 / 165);
assert.equal(revenueShareOfReceipts({ value: 165_000_000, taxAmount: 15_000_000 }), 150 / 165);
assert.equal(revenueShareOfReceipts({ value: 0 }), 1);
assert.equal(revenueShareOfReceipts(null), 1);
assert.equal(
  actualRevenueFromPayments(
    [{ id: 'p', contractId: 'ct-vat', amount: 165_000_000, accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }],
    'ct-vat',
    revenueShareOfReceipts({ value: 165_000_000, subtotalValue: 150_000_000 })
  ).actualRevenue,
  150_000_000
);
const actual = applyPnlActuals(
  pnl.value,
  {
    actualRevenue: revenue.actualRevenue,
    materials: 4_000_000,
    labour: 1_000_000,
    overhead: 500_000,
    logistics: 200_000,
    customsFees: 100_000,
    paymentIds: revenue.paymentIds,
    note: 'Theo sổ kế toán'
  },
  uid,
  NOW
);
assert.equal(actual.ok, true);
if (!actual.ok) throw new Error('actual');
const view = pnlView(actual.value);
assert.equal(view.plannedMargin, 3_000_000);
assert.equal(view.actualCost, 5_800_000);
assert.equal(view.actualMargin, -300_000);
assert.equal(view.revenueVariance, 5_500_000 - 10_000_000);
assert.equal(view.costVariance, 5_800_000 - 7_000_000);
assert.equal(view.marginVariance, view.actualMargin - view.plannedMargin);
const locked = lockOrderPnl(actual.value, uid, NOW);
assert.equal(locked.ok, true);
if (!locked.ok) throw new Error('lock');
assert.equal(applyPnlActuals(locked.value, { ...actual.value, paymentIds: [] }, uid).ok, false);
assert.equal(lockOrderPnl(locked.value, uid).ok, false);

const file = addAcceptanceAttachment(
  accepted.value,
  {
    name: 'bien-ban.pdf',
    storagePath: 'mig-orders/MIG/plan-ct-1000/qa-user-01/bienban01',
    contentType: 'application/pdf',
    size: 1200
  },
  uid,
  NOW
);
assert.equal(file.ok, true);
assert.equal(addAcceptanceAttachment(accepted.value, { name: 'a.txt', storagePath: 'mig-orders/MIG/plan-ct-1000/qa-user-01/not-allowed', contentType: 'text/plain', size: 10 }, uid).ok, false);

const staff = { id: 'sales-1', role: 'STAFF' as const, departmentCode: 'PHONG_KINH_DOANH' as const, entity: 'MIG' as const, status: 'ACTIVE' as const };
const head = { ...staff, id: 'head-1', role: 'DEPT_HEAD' as const };
const qa = { id: 'qa-1', role: 'STAFF' as const, departmentCode: 'PHONG_QA_QC' as const, entity: 'MIG' as const, status: 'ACTIVE' as const };
const logistics = { id: 'log-1', role: 'STAFF' as const, departmentCode: 'PHONG_MUA_HANG_KHO' as const, entity: 'MIG' as const, status: 'ACTIVE' as const };
const accountant = { id: 'fin-1', role: 'STAFF' as const, departmentCode: 'PHONG_TAI_CHINH_KE_TOAN' as const, entity: 'MIG' as const, status: 'ACTIVE' as const, financeDuty: 'KE_TOAN_VIEN' as const };
const chief = { ...accountant, id: 'chief-1', role: 'DEPT_HEAD' as const, financeDuty: 'KE_TOAN_TRUONG' as const };
const board = { id: 'board-1', role: 'DEPT_HEAD' as const, departmentCode: 'BAN_TONG_GIAM_DOC' as const, entity: 'ALL' as const, status: 'ACTIVE' as const };
const lockedUser = { ...head, status: 'LOCKED' as const };
const mvnHead = { id: 'mvn-1', role: 'DEPT_HEAD' as const, departmentCode: 'KHOI_SAN_XUAT_MES' as const, entity: 'MVN' as const, status: 'ACTIVE' as const };

assert.equal(canRecordQa(qa, 'MIG'), true);
assert.equal(canRecordQa(staff, 'MIG'), false);
assert.equal(canRecordLot(qa, 'MIG'), true);
assert.equal(canConfirmCustomerApproval(staff, 'MIG'), false);
assert.equal(canConfirmCustomerApproval(head, 'MIG'), true);
assert.equal(canConfirmCustomerApproval(board, 'MIG'), true);
assert.equal(canConfirmCustomerApproval(mvnHead, 'MVN'), true);
assert.equal(canConfirmCustomerApproval(mvnHead, 'MIG'), false);
assert.equal(canConfirmCustomerApproval(lockedUser, 'MIG'), false);
assert.equal(canEditShipment(logistics, 'MIG'), true);
assert.equal(canEditShipment(staff, 'MIG'), true);
assert.equal(canEditShipment(accountant, 'MIG'), false);
assert.equal(canReadOrderPnl(staff, 'MIG'), false);
assert.equal(canReadOrderPnl(head, 'MIG'), true);
assert.equal(canReadOrderPnl(accountant, 'MIG'), true);
assert.equal(canReadOrderPnl(board, 'MSG'), true);
assert.equal(canReadOrderPnl(qa, 'MIG'), false);
assert.equal(canReadOrderPnl(mvnHead, 'MVN'), false);
assert.equal(canEditOrderPnl(head, 'MIG'), false);
assert.equal(canEditOrderPnl(accountant, 'MIG'), true);
assert.equal(canLockOrderPnl(accountant, 'MIG'), false);
assert.equal(canLockOrderPnl(chief, 'MIG'), true);
assert.equal(canEditOrderPnl(accountant, 'MVN'), false);

// Mã lô không trùng trong một đơn.
assert.equal(lotCodeTaken([{ lotCode: 'LO-01' }, { lotCode: 'LO-02' }], ' lo-01 '), true);
assert.equal(lotCodeTaken([{ lotCode: 'LO-01' }], 'LO-03'), false);
assert.equal(lotCodeTaken([{ lotCode: 'LO-01' }, {}], ''), false, 'mã trống để initialLot báo thiếu mã');
assert.equal(lotCodeTaken([], 'LO-01'), false);

console.log('orderFulfillment.test.ts: passed');
