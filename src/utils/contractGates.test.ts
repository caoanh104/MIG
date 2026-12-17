import assert from 'node:assert/strict';
import {
  addContractFile,
  buildCustomerAgreement,
  buildDepositRequirement,
  buildDepositWaiver,
  canEditDeposit,
  contractBoardApproved,
  contractKickoff,
  costEstimateLine,
  depositStatus,
  longestLeadtime,
  normalizeLeadtimes,
  planContractIssue,
  planCostEstimate,
  planSubmitIssue,
  productionStartGate,
  waiverByBoard
} from './contractGates';
import { contractReadyForPlan } from './salesProcess';

const user = (role: string, departmentCode: string, entity = 'MIG', status = 'ACTIVE', id = 'u1') =>
  ({ id, fullName: 'Người dùng', role, departmentCode, entity, status }) as never;
const NOW = '2026-12-17T03:00:00.000Z';

// ---- Bước IV → V: Ban TGĐ duyệt hợp đồng rồi mới trình kế hoạch ----
assert.equal(contractBoardApproved({ approvalStatus: 'APPROVED' }), true);
assert.equal(contractBoardApproved({ approvalStatus: 'PENDING' }), false);
assert.equal(contractBoardApproved({}), false);
// Chữ ký Bên B / hợp đồng hiệu lực không thay được bước duyệt.
assert.equal(contractReadyForPlan({ status: 'active', partyBSignature: { signed: true } }), false);
assert.equal(contractReadyForPlan({ approvalStatus: 'APPROVED' }), true);
assert.match(planContractIssue({ code: 'HD-1', approvalStatus: 'PENDING' }), /chưa được Ban Tổng Giám đốc duyệt/);
assert.match(planContractIssue({ code: 'HD-1', approvalStatus: 'REJECTED' }), /trả lại/);
assert.match(planContractIssue(undefined), /gắn với một hợp đồng/);
assert.equal(planContractIssue({ code: 'HD-1', approvalStatus: 'APPROVED' }), '');

// ---- Đặt cọc ----
const kd = { uid: 'kd-1', name: 'Kinh doanh A' };
const pct = buildDepositRequirement({ mode: 'PERCENT', value: 30, dueDate: '2026-12-31', blockStart: true, note: '' }, 1_000_000_000, kd, NOW);
assert.ok(pct.ok);
if (pct.ok) assert.equal(pct.value.amountVnd, 300_000_000);
const fixed = buildDepositRequirement({ mode: 'AMOUNT', value: 50_000_000, dueDate: '2026-12-31', blockStart: false, note: 'Điều 4' }, 0, kd, NOW);
assert.ok(fixed.ok && fixed.value.amountVnd === 50_000_000 && fixed.value.blockStart === false);
assert.equal(buildDepositRequirement({ mode: 'PERCENT', value: 120, dueDate: '2026-12-31', blockStart: true, note: '' }, 100, kd).ok, false);
assert.equal(buildDepositRequirement({ mode: 'PERCENT', value: 30, dueDate: '2026-12-31', blockStart: true, note: '' }, 0, kd).ok, false);
assert.equal(buildDepositRequirement({ mode: 'AMOUNT', value: 0, dueDate: '2026-12-31', blockStart: true, note: '' }, 100, kd).ok, false);
assert.equal(buildDepositRequirement({ mode: 'AMOUNT', value: 500, dueDate: '2026-12-31', blockStart: true, note: '' }, 100, kd).ok, false);
assert.equal(buildDepositRequirement({ mode: 'AMOUNT', value: 50, dueDate: '', blockStart: true, note: '' }, 100, kd).ok, false);
assert.equal(buildDepositRequirement({ mode: 'X', value: 50, dueDate: '2026-12-31', blockStart: true, note: '' }, 100, kd).ok, false);

assert.equal(canEditDeposit(user('STAFF', 'PHONG_KINH_DOANH'), 'MIG'), true);
assert.equal(canEditDeposit(user('STAFF', 'PHONG_KINH_DOANH', 'MVN'), 'MIG'), false);
assert.equal(canEditDeposit(user('STAFF', 'PHONG_MUA_HANG_KHO'), 'MIG'), false);
assert.equal(canEditDeposit(user('STAFF', 'BAN_TONG_GIAM_DOC', 'MVN'), 'MIG'), true);
assert.equal(canEditDeposit(user('STAFF', 'PHONG_KINH_DOANH', 'MIG', 'LOCKED'), 'MIG'), false);

const contract = {
  id: 'ct-1',
  depositRequirement: pct.ok ? pct.value : null,
  depositWaiver: null
};
// Chưa có phiếu thu: chưa nhận cọc, chặn mềm.
let status = depositStatus(contract, [], '2026-12-20');
assert.equal(status.required, true);
assert.equal(status.received, false);
assert.equal(status.overdue, false);
assert.equal(productionStartGate(status).ok, false);
// Phiếu chờ Kế toán xác nhận không tính; phiếu của hợp đồng khác không tính; hoàn tiền trừ ra.
status = depositStatus(contract, [
  { id: 'p1', contractId: 'ct-1', amount: 300_000_000, paymentType: 'DEPOSIT', accountingStatus: 'PENDING_ACCOUNTING' },
  { id: 'p2', contractId: 'ct-2', amount: 300_000_000, paymentType: 'DEPOSIT', accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }
], '2027-01-05');
assert.equal(status.receivedVnd, 0);
assert.equal(status.overdue, true);
status = depositStatus(contract, [
  { id: 'p3', code: 'PT-03', contractId: 'ct-1', amount: 200_000_000, paymentType: 'DEPOSIT', accountingStatus: 'CONFIRMED_BY_ACCOUNTING' },
  { id: 'p4', code: 'PT-04', contractId: 'ct-1', amount: 150_000_000, paymentType: 'INSTALLMENT', status: 'CONFIRMED' },
  { id: 'p5', code: 'PT-05', contractId: 'ct-1', amount: 20_000_000, paymentType: 'REFUND', accountingStatus: 'CONFIRMED_BY_ACCOUNTING' },
  { id: 'p6', code: 'PT-06', contractId: 'ct-1', amount: 999_000_000, paymentType: 'ADJUSTMENT', accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }
]);
assert.equal(status.receivedVnd, 330_000_000);
assert.equal(status.received, true);
assert.deepEqual(status.receipts, ['PT-03', 'PT-04']);
assert.equal(productionStartGate(status).ok, true);
// Không chặn khi hợp đồng chỉ cảnh báo, hoặc không yêu cầu cọc.
assert.equal(productionStartGate(depositStatus({ ...contract, depositRequirement: fixed.ok ? fixed.value : null }, [])).ok, true);
assert.equal(productionStartGate(depositStatus({ id: 'ct-9' }, [])).ok, true);

// Ban TGĐ cho phép bắt đầu khi chưa nhận cọc.
assert.equal(buildDepositWaiver(user('STAFF', 'PHONG_KINH_DOANH'), 'kd-1', 'Khách quen, cho làm trước').ok, false);
assert.equal(buildDepositWaiver(user('STAFF', 'BAN_TONG_GIAM_DOC'), 'bgd-1', '').ok, false);
const waiver = buildDepositWaiver(user('STAFF', 'BAN_TONG_GIAM_DOC'), 'bgd-1', 'Khách quen, cho làm trước', NOW);
assert.ok(waiver.ok);
const waived = { ...contract, depositWaiver: waiver.ok ? waiver.value : null };
assert.equal(productionStartGate(depositStatus(waived, [])).ok, true);
// Người ghi cho phép có trong danh bạ mà không phải Ban TGĐ: không có hiệu lực.
const forged = { ...contract, depositWaiver: { by: 'X', byUid: 'kd-1', at: NOW, note: 'Tự cho phép' } };
const accounts = [user('STAFF', 'PHONG_KINH_DOANH', 'MIG', 'ACTIVE', 'kd-1'), user('STAFF', 'BAN_TONG_GIAM_DOC', 'ALL', 'ACTIVE', 'bgd-1')];
assert.equal(productionStartGate(depositStatus(forged, [], undefined, waiverByBoard(accounts))).ok, false);
assert.equal(productionStartGate(depositStatus(waived, [], undefined, waiverByBoard(accounts))).ok, true);

// ---- PO và hợp đồng đã ký ----
const files = addContractFile(
  { id: 'ct-1', entity: 'MIG', contractFiles: [] },
  { name: 'po.pdf', storagePath: 'mig-orders/MIG/ct-1/kd-1/abcdefgh12', contentType: 'application/pdf', size: 100 },
  'SIGNED',
  'kd-1',
  NOW
);
assert.ok(files.ok);
if (files.ok) {
  assert.equal(files.value.contractFiles.length, 1);
  assert.equal(files.value.signedCopyAttachment, 'mig-orders/MIG/ct-1/kd-1/abcdefgh12');
}
const po = addContractFile(
  { id: 'ct-1', entity: 'MIG' },
  { name: 'po.pdf', storagePath: 'mig-orders/MIG/ct-1/kd-1/abcdefgh12', contentType: 'application/pdf', size: 100 },
  'PO',
  'kd-1'
);
assert.ok(po.ok && !('signedCopyAttachment' in po.value));
assert.equal(
  addContractFile({ id: 'ct-1', entity: 'MIG' }, { name: 'x', storagePath: 'mig-orders/MIG/ct-2/kd-1/abcdefgh12', contentType: 'application/pdf', size: 1 }, 'PO', 'kd-1').ok,
  false
);

// ---- Báo Ban Công nghệ, Kế toán khi duyệt hợp đồng ----
const people = [
  { id: 'bgd-1', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL', status: 'ACTIVE' },
  { id: 'cn-1', departmentCode: 'KHOI_RD_CONG_NGHE', entity: 'MIG', status: 'ACTIVE' },
  { id: 'cn-mvn', departmentCode: 'KHOI_RD_CONG_NGHE', entity: 'MVN', status: 'ACTIVE' },
  { id: 'cn-off', departmentCode: 'KHOI_RD_CONG_NGHE', entity: 'MIG', status: 'LOCKED' },
  { id: 'kt-1', departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', entity: 'ALL', status: 'ACTIVE' },
  { id: 'kd-x', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', status: 'ACTIVE', extraDeptUntil: { PHONG_TAI_CHINH_KE_TOAN: Date.now() + 86_400_000 } },
  { id: 'kh-1', departmentCode: 'KHOI_RD_CONG_NGHE', entity: 'MIG', status: 'ACTIVE', accountKind: 'CUSTOMER' }
] as never[];
const kick = contractKickoff(
  { id: 'ct-1', code: 'HD-01', partnerName: 'Công ty A', entity: 'MIG', value: 1_000_000_000, depositRequirement: pct.ok ? pct.value : null },
  people,
  'bgd-1',
  new Date(NOW)
);
assert.equal(kick.notices.length, 2);
assert.deepEqual(kick.notices[0].uids, ['cn-1']);
assert.deepEqual(kick.notices[1].uids.sort(), ['kd-x', 'kt-1']);
assert.match(kick.notices[1].body, /300\.000\.000 đ/);
assert.match(kick.notices[0].body, /BOM/);
assert.equal(kick.tasks.length, 2);
assert.equal(kick.tasks[0].id, 'tsk-ct-ct-1-cn');
assert.equal(kick.tasks[1].department, 'Phòng Tài chính - Kế toán');
assert.equal(kick.tasks[1].entity, 'MIG');
assert.equal(kick.tasks[1].dueDate, new Date('2026-12-31T12:00:00').toLocaleDateString('vi-VN'));
assert.equal(contractKickoff({ id: 'ct-2', code: 'HD-02', partnerName: '', entity: 'MSG', value: 1 }, people, 'bgd-1').notices.length, 1);

// ---- Bước V: kế hoạch ----
assert.equal(buildCustomerAgreement({ agreedOn: '', note: 'x', evidence: '' }, kd, NOW).ok, false);
assert.equal(buildCustomerAgreement({ agreedOn: '2026-12-10', note: '', evidence: '' }, kd, NOW).ok, false);
assert.equal(buildCustomerAgreement({ agreedOn: '2027-01-10', note: 'Email', evidence: '' }, kd, NOW).ok, false);
const agreement = buildCustomerAgreement({ agreedOn: '2026-12-10', note: 'Khách đồng ý qua email', evidence: 'Email 10/12' }, kd, NOW);
assert.ok(agreement.ok && agreement.value.byUid === 'kd-1');
assert.match(planSubmitIssue({ contract: { code: 'HD', approvalStatus: 'APPROVED' }, agreement: null }), /khách đã đồng ý/);
assert.match(planSubmitIssue({ contract: { code: 'HD', approvalStatus: 'PENDING' }, agreement: agreement.ok ? agreement.value : null }), /Ban Tổng Giám đốc/);
assert.equal(planSubmitIssue({ contract: { code: 'HD', approvalStatus: 'APPROVED' }, agreement: agreement.ok ? agreement.value : null }), '');

const lead = normalizeLeadtimes({ purchaseDays: '21', techDays: '10', supplierDays: '', note: 'Mua hàng báo 15/12' });
assert.ok(lead.ok);
if (lead.ok) {
  assert.deepEqual(lead.value, { purchaseDays: 21, techDays: 10, supplierDays: 0, note: 'Mua hàng báo 15/12' });
  assert.equal(longestLeadtime(lead.value), 21);
}
assert.equal(normalizeLeadtimes({ purchaseDays: '-1' }).ok, false);
const empty = normalizeLeadtimes({});
assert.ok(empty.ok && empty.value === null);

const estimate = planCostEstimate({ id: 'apr-quote-1', costTotal: 700_000_000, sellingTotal: 1_000_000_000 });
assert.deepEqual(estimate, { costVnd: 700_000_000, sellingVnd: 1_000_000_000, sheetId: 'apr-quote-1' });
assert.match(costEstimateLine(estimate), /700\.000\.000 đ.*biên 30%/);
assert.equal(planCostEstimate(null), null);
assert.match(costEstimateLine(null), /Chưa có tờ trình giá/);

console.log('contractGates.test.ts: ok');
