import assert from 'node:assert/strict';
import {
  advanceStates,
  buildAdvanceCashOut,
  buildAdvanceRequest,
  buildRefundEntry,
  buildSettlement,
  buildSettlementEntries,
  parseRequestSource,
  parseSettlementSource,
  type AdvanceApproval,
  type AdvanceEntry
} from './advances';
import { bookedContractCosts } from './orderProfit';
import { isOperatingExpense } from '../accounting/posting';
import { annotateReceiptJournals } from '../accounting/bankLedger';
import { buildGeneralLedger, computeBalances } from '../accounting/generalLedger';

const today = '2026-12-17';
const contract = { id: 'ct-1', code: 'HD-001', entity: 'MIG' };
const base = {
  amount: '5.000.000',
  purpose: 'Tạm ứng đi lắp đặt tại công trình khách',
  settleBy: '2026-12-31',
  entity: 'MIG',
  contract,
  planId: 'plan-1',
  requester: 'NV Dự án',
  requesterUid: 'uid-pm',
  dept: 'Kinh doanh',
  today,
  now: new Date('2026-12-17T03:00:00Z')
};

// Đề nghị tạm ứng
assert.equal(buildAdvanceRequest({ ...base, amount: 0 }).ok, false);
assert.equal(buildAdvanceRequest({ ...base, purpose: 'abc' }).ok, false);
assert.equal(buildAdvanceRequest({ ...base, settleBy: '2026-12-01' }).ok, false);
assert.equal(buildAdvanceRequest({ ...base, settleBy: '' }).ok, false);
assert.equal(buildAdvanceRequest({ ...base, contract: null, entity: 'ALL' }).ok, false);
const built = buildAdvanceRequest(base);
assert.ok(built.ok);
if (!built.ok) throw new Error('unreachable');
const request = built.value;
assert.equal(request.amount, 5_000_000);
assert.equal(request.sourceType, 'erp_finance_entries');
assert.equal(request.moduleCode, '15_TAI_CHINH');
assert.equal(request.status, 'Chờ phê duyệt');
assert.equal(request.kind, undefined);
assert.deepEqual(parseRequestSource(request.sourceId), { contractId: 'ct-1', advanceId: request.advanceId });
assert.deepEqual(parseRequestSource(buildAdvanceRequest({ ...base, contract: null }).ok ? 'adv:-:x' : ''), { contractId: '', advanceId: 'x' });

const banks = [
  { id: 'bank-mb', bank: 'MB', accountNumber: '1', currency: 'VND', ledgerAccount: '1121', openingBalance: 0, openingDate: '2026-01-01', entity: 'MIG' }
] as never[];

let states = advanceStates([request], [], today);
assert.equal(states[0].stage, 'CHO_DUYET');
assert.equal(
  buildAdvanceCashOut({ state: states[0], role: 'PAYOUT', method: 'Tiền mặt', bankAccountId: '', banks, today, todayVi: '17/12/2026' }).ok,
  false
);

const approved: AdvanceApproval = { ...request, status: 'Đã phê duyệt', updatedAt: '2026-12-17T04:00:00Z' };
states = advanceStates([approved], [], today);
assert.equal(states[0].stage, 'CHO_CHI');
assert.equal(states[0].approvedAmount, 5_000_000);

// Phiếu chi tạm ứng: Nợ 141 / Có 1121, chờ duyệt như phiếu chi thường.
const noBank = buildAdvanceCashOut({ state: states[0], role: 'PAYOUT', method: 'Chuyển khoản Ngân hàng', bankAccountId: '', banks, today, todayVi: '17/12/2026' });
assert.equal(noBank.ok, false);
const payout = buildAdvanceCashOut({
  state: states[0],
  role: 'PAYOUT',
  method: 'Chuyển khoản Ngân hàng',
  bankAccountId: 'bank-mb',
  banks,
  today,
  todayVi: '17/12/2026',
  now: 1000
});
assert.ok(payout.ok);
if (!payout.ok) throw new Error('unreachable');
assert.equal(payout.value.debitAccount, '141');
assert.equal(payout.value.creditAccount, '1121');
assert.equal(payout.value.status, 'PENDING');
assert.equal(payout.value.amount, 5_000_000);
assert.equal(payout.value.contractCode, 'HD-001');

// Đang chờ duyệt phiếu chi: không lập thêm.
const pendingStates = advanceStates([approved], [payout.value], today);
assert.equal(pendingStates[0].stage, 'CHO_CHI');
assert.equal(
  buildAdvanceCashOut({ state: pendingStates[0], role: 'PAYOUT', method: 'Tiền mặt', bankAccountId: '', banks, today, todayVi: '' }).ok,
  false
);

const paidOut: AdvanceEntry = { ...payout.value, status: 'APPROVED' };
states = advanceStates([approved], [paidOut], today);
assert.equal(states[0].stage, 'CHO_QUYET_TOAN');
assert.equal(states[0].overdue, false);
assert.equal(advanceStates([approved], [paidOut], '2027-01-05')[0].overdue, true);

// Tạm ứng (Nợ 141) không phải chi phí của đơn.
assert.equal(bookedContractCosts([paidOut as never], 'HD-001').total, 0);
assert.equal(bookedContractCosts([paidOut as never], 'HD-001').advances, 5_000_000);

// Quyết toán: chứng từ chi
const lines = [
  { docNo: 'HD0001', docDate: '15/12/2026', content: 'Vé xe, khách sạn', category: 'Vận hành & Triển khai' as const, amount: 3_000_000 },
  { docNo: 'HD0002', docDate: '2026-12-16', content: 'Mua khuôn thử', category: 'Chi phí R&D / Khuôn mẫu' as const, amount: 1_200_000 }
];
assert.equal(buildSettlement({ request, lines, requester: 'a', requesterUid: 'u', dept: '' }).ok, false, 'chưa duyệt tạm ứng');
assert.equal(buildSettlement({ request: approved, lines: [], requester: 'a', requesterUid: 'u', dept: '' }).ok, false);
assert.equal(
  buildSettlement({ request: approved, lines: [{ ...lines[0], docNo: '' }], requester: 'a', requesterUid: 'u', dept: '' }).ok,
  false
);
const settlementBuilt = buildSettlement({ request: approved, lines, requester: 'NV Dự án', requesterUid: 'uid-pm', dept: 'KD', now: new Date('2026-12-18T00:00:00Z') });
assert.ok(settlementBuilt.ok);
if (!settlementBuilt.ok) throw new Error('unreachable');
const settlement = settlementBuilt.value;
assert.equal(settlement.amount, 4_200_000);
assert.equal(parseSettlementSource(settlement.sourceId), approved.advanceId);
assert.equal(settlement.sourceType, 'erp_finance_entries');

states = advanceStates([approved, settlement], [paidOut], today);
assert.equal(states[0].stage, 'CHO_DUYET_QUYET_TOAN');
const settlementOk: AdvanceApproval = { ...settlement, status: 'Đã phê duyệt' };
states = advanceStates([approved, settlementOk], [paidOut], today);
assert.equal(states[0].stage, 'CHO_GHI_SO');
assert.equal(states[0].difference, 800_000);

// Ghi sổ: Nợ 642 / Có 141 và Nợ 242 / Có 141; thu hoàn 800.000 (Nợ 1111 / Có 141).
const posted = buildSettlementEntries({ state: states[0], today, todayVi: '17/12/2026', approver: 'KTT', refundNow: true, now: 2000 });
assert.ok(posted.ok);
if (!posted.ok) throw new Error('unreachable');
const settle = posted.value.filter((e) => e.advanceRole === 'SETTLE');
assert.deepEqual(
  settle.map((e) => [e.debitAccount, e.creditAccount, e.amount]).sort(),
  [
    ['242', '141', 1_200_000],
    ['642', '141', 3_000_000]
  ]
);
const refund = posted.value.find((e) => e.advanceRole === 'REFUND')!;
assert.equal(refund.debitAccount, '1111');
assert.equal(refund.creditAccount, '141');
assert.equal(refund.amount, 800_000);
assert.equal(refund.voucherKind, 'PHIEU_THU');
assert.equal(isOperatingExpense(refund as never), false, 'phiếu thu hoàn ứng không vào danh sách chi phí');
assert.ok(settle.every((e) => isOperatingExpense(e as never)), 'quyết toán là chi phí');
assert.ok(settle.every((e) => e.bankAccountId === ''), 'quyết toán không lên sổ tiền gửi');

// Lãi lỗ đơn: chi phí = quyết toán, R&D 242 = 1.200.000, không tính phiếu tạm ứng.
const costs = bookedContractCosts([paidOut, ...posted.value] as never[], 'HD-001');
assert.equal(costs.total, 4_200_000);
assert.equal(costs.rd242, 1_200_000);

states = advanceStates([approved, settlementOk], [paidOut, ...posted.value], today);
assert.equal(states[0].stage, 'HOAN_TAT');

// Mất mạng sau chứng từ đầu rồi bấm lại (hoặc hai người cùng bấm): ghi đè đúng chứng từ cũ, không ghi Có 141 hai lần.
const halfDone = advanceStates([approved, settlementOk], [paidOut, posted.value[0]], today)[0];
assert.equal(halfDone.stage, 'CHO_GHI_SO');
const retry = buildSettlementEntries({ state: halfDone, today, todayVi: '17/12/2026', approver: 'KTT', refundNow: true, now: 9000 });
assert.ok(retry.ok);
if (retry.ok) {
  assert.deepEqual(retry.value.map((e) => [e.id, e.code, e.amount]), posted.value.map((e) => [e.id, e.code, e.amount]));
  assert.equal(new Set(retry.value.map((e) => e.id)).size, 3);
  assert.ok(retry.value.every((e) => String(e.id).startsWith('exp-')));
}

// Ghi sổ không thu ngay: chờ hoàn ứng, rồi lập phiếu thu riêng.
const noRefund = buildSettlementEntries({ state: advanceStates([approved, settlementOk], [paidOut], today)[0], today, todayVi: '', approver: 'KTT', refundNow: false, now: 3000 });
assert.ok(noRefund.ok);
if (noRefund.ok) {
  const waiting = advanceStates([approved, settlementOk], [paidOut, ...noRefund.value], today)[0];
  assert.equal(waiting.stage, 'CHO_HOAN_UNG');
  const r = buildRefundEntry({ state: waiting, today, todayVi: '', approver: 'KTT', now: 4000 });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.amount, 800_000);
    assert.equal(advanceStates([approved, settlementOk], [paidOut, ...noRefund.value, r.value], today)[0].stage, 'HOAN_TAT');
  }
}

// Chi vượt tạm ứng: chi bổ sung Nợ 141.
const over = buildSettlement({
  request: approved,
  lines: [{ ...lines[0], amount: 6_000_000 }],
  requester: 'a',
  requesterUid: 'u',
  dept: '',
  now: new Date('2026-12-19T00:00:00Z')
});
assert.ok(over.ok);
if (over.ok) {
  const overOk = { ...over.value, status: 'Đã phê duyệt' as const };
  const s1 = advanceStates([approved, overOk], [paidOut], today)[0];
  assert.equal(s1.difference, -1_000_000);
  const ghi = buildSettlementEntries({ state: s1, today, todayVi: '', approver: 'KTT', refundNow: true, now: 5000 });
  assert.ok(ghi.ok);
  if (ghi.ok) {
    assert.equal(ghi.value.some((e) => e.advanceRole === 'REFUND'), false);
    const s2 = advanceStates([approved, overOk], [paidOut, ...ghi.value], today)[0];
    assert.equal(s2.stage, 'CHO_CHI_BO_SUNG');
    const topup = buildAdvanceCashOut({ state: s2, role: 'TOPUP', method: 'Tiền mặt', bankAccountId: '', banks, today, todayVi: '', now: 6000 });
    assert.ok(topup.ok);
    if (topup.ok) {
      assert.equal(topup.value.amount, 1_000_000);
      assert.equal(topup.value.debitAccount, '141');
      assert.equal(topup.value.creditAccount, '1111');
      const s3 = advanceStates([approved, overOk], [paidOut, ...ghi.value, { ...topup.value, status: 'APPROVED' }], today)[0];
      assert.equal(s3.stage, 'HOAN_TAT');
    }
  }
}

// Chứng từ bị sửa sau khi duyệt: không ghi sổ.
const tampered: AdvanceApproval = { ...settlementOk, lines: [{ ...lines[0], amount: 1 }] };
const st = advanceStates([approved, tampered], [paidOut], today)[0];
assert.equal(st.linesMismatch, true);
assert.equal(buildSettlementEntries({ state: st, today, todayVi: '', approver: 'KTT', refundNow: true }).ok, false);

// Từ chối
assert.equal(advanceStates([{ ...request, status: 'Từ chối' }], [], today)[0].stage, 'TU_CHOI');

// Sổ cái: phiếu thu hoàn ứng phải vào sổ, tạm ứng (141) về 0 khi đã quyết toán và thu lại tiền thừa.
{
  const voucherDate = (e: AdvanceEntry) => ({ ...e, date: '17/12/2026' });
  const books = annotateReceiptJournals([paidOut, ...posted.value].map(voucherDate) as never[], []);
  const ledger = buildGeneralLedger(books as never[], 'MIG');
  const balances = computeBalances(ledger, { from: '2026-12-01', to: '2026-12-31' });
  assert.equal(balances.leaves.get('141')?.closing, 0, 'TK 141 hết số dư sau khi hoàn ứng');
  assert.equal(balances.leaves.get('1111')?.debit, 800_000, 'tiền hoàn ứng vào quỹ tiền mặt');
  assert.equal(ledger.issues.some((i) => i.code === 'PENDING'), false, 'không còn chứng từ treo');

  // Phiếu hoàn ứng chưa duyệt, bị từ chối hoặc thiếu trạng thái thì chưa vào sổ.
  for (const status of ['PENDING', 'REJECTED', undefined]) {
    const draft = annotateReceiptJournals([{ ...voucherDate(refund), status }] as never[], []);
    assert.equal(buildGeneralLedger(draft as never[], 'MIG').lines.length, 0, `hoàn ứng ${status} chưa vào sổ`);
  }
  // Phiếu thu khác không mang mã phiếu thanh toán vẫn bị chặn như cũ.
  const stray = annotateReceiptJournals([{ ...voucherDate(refund), id: 'exp-khac', kind: undefined }] as never[], []);
  assert.equal(buildGeneralLedger(stray as never[], 'MIG').lines.length, 0);
}

console.log('advances tests passed');
