/** Chạy: tsx src/accounting/depreciation.test.ts — đáp án tính tay ghi cạnh từng phép thử. */
import assert from 'node:assert/strict';
import { bookValues, depreciationIssues, increaseSources, lastFullMonth, otherCharges, reconcileAssets, unlinkedIncreases } from './assetChecks';
import { assetApprovalBlock, buildAdjustJournal, buildDisposalJournal, buildMonthJournal, cardBooked, chargeDrift, disposalError, doubleLinked, journalConflict, lastBookedMonth, monthCharges, monthDoc, type JournalResult } from './assetJournals';
import {
  addMonths,
  assetCardError,
  assetCardId,
  assetCardPayload,
  assetCards,
  chargeLines,
  depreciationSchedule,
  disposalLines,
  groupChargeLines,
  lastChargeMonth,
  monthEnd,
  monthlyCharge,
  monthRows,
  parseAssetCard,
  positionAt,
  smallAssetHint,
  type AssetCard
} from './depreciation';
import { blankCard, fromAsset, fromSource, sealCard, withType } from './assetDrafts';
import { annotateReceiptJournals, buildBankSummary, movementForAccount } from './bankLedger';
import { buildFinancialReport } from './financialReportExport';
import { buildGeneralLedger, computeBalances, netOf, type StoredJournalDoc } from './generalLedger';
import { isOperatingExpense, isStoredCatalogue } from './posting';
import { cashTotals } from '../utils/cashTotals';
import { advanceStates } from '../utils/advances';
import { quarterlyCashflow } from '../utils/executiveCashflow';
import { operatingCostTotal } from '../utils/financeReceipt';
import { bookedContractCosts } from '../utils/orderProfit';

const card = (patch: Partial<AssetCard> = {}): AssetCard => ({
  id: assetCardId('MIG', patch.assetCode || 'TS-01'),
  entity: 'MIG',
  assetType: 'TANGIBLE',
  assetCode: 'TS-01',
  assetName: 'Máy hàn',
  assetId: '',
  costAccount: '2112',
  wearAccount: '2141',
  expenseAccount: '6274',
  originalCost: 120_000_000,
  openingAccumulated: 0,
  increaseDate: '2026-01-10',
  startMonth: '2026-01',
  months: 36,
  department: '',
  contractCode: '',
  sourceRef: '',
  sourceCode: '',
  changes: [],
  disposalDate: '',
  disposalReason: '',
  voided: false,
  note: '',
  updatedAt: '',
  ...patch
});
const any = () => true;

// --- Tháng -----------------------------------------------------------------
assert.equal(addMonths('2026-12', 1), '2027-01');
assert.equal(addMonths('2026-01', -1), '2025-12');
assert.equal(monthEnd('2028-02'), '2028-02-29');
assert.equal(monthEnd('2026-12'), '2026-12-31');
assert.equal(lastFullMonth('2027-01-02'), '2026-12');
assert.equal(lastFullMonth('2026-12-31'), '2026-12');

// --- Đường thẳng, tháng cuối dồn phần lẻ -----------------------------------
// 120.000.000 / 36 = 3.333.333,33 → 3.333.333; tháng cuối = 120.000.000 − 35 × 3.333.333 = 120.000.000 − 116.666.655 = 3.333.345.
{
  const rows = depreciationSchedule(card(), '2029-03');
  assert.equal(rows.length, 39);
  assert.equal(rows[0].charge, 3_333_333);
  assert.equal(rows[34].charge, 3_333_333);
  assert.equal(rows[35].month, '2028-12');
  assert.equal(rows[35].charge, 3_333_345);
  assert.equal(rows[35].accumulated, 120_000_000);
  assert.equal(rows[35].remaining, 0);
  // Hết giá trị thì thôi.
  assert.deepEqual(rows.slice(36).map((r) => r.charge), [0, 0, 0]);
  assert.equal(lastChargeMonth(card()), '2028-12');
}
// 100.000.000 / 36 = 2.777.777,78 → 2.777.778; tháng cuối = 100.000.000 − 35 × 2.777.778 = 2.777.770.
assert.equal(monthlyCharge(100_000_000, 36), 2_777_778);
assert.equal(depreciationSchedule(card({ originalCost: 100_000_000 }), '2028-12')[35].charge, 2_777_770);
// Số quá nhỏ so với số tháng: làm tròn lên sẽ thành 99 > 60 trước tháng cuối, nên lấy phần nguyên; không tháng nào âm.
{
  const rows = depreciationSchedule(card({ originalCost: 60, months: 100 }), addMonths('2026-01', 99));
  assert.ok(rows.every((r) => r.charge >= 0));
  assert.equal(rows[99].accumulated, 60);
}

// --- Mang sang khi bắt đầu dùng phần mềm ------------------------------------
// Nguyên giá 600 triệu, đã hao mòn 240 triệu, còn 36 tháng: (600 − 240) / 36 = 10 triệu mỗi tháng.
{
  const old = card({ originalCost: 600_000_000, openingAccumulated: 240_000_000, increaseDate: '2024-01-05', months: 36 });
  assert.equal(positionAt(old, '2025-12').accumulated, 240_000_000);
  assert.equal(positionAt(old, '2025-12').charge, 0);
  const march = positionAt(old, '2026-03');
  assert.deepEqual([march.opening, march.charge, march.accumulated, march.remaining], [260_000_000, 10_000_000, 270_000_000, 330_000_000]);
}
// Đã trích hết trước khi dùng phần mềm, hoặc số tháng bằng 0: không trích.
assert.equal(positionAt(card({ openingAccumulated: 120_000_000, months: 0 }), '2026-06').charge, 0);
assert.equal(positionAt(card({ months: 0 }), '2026-06').remaining, 120_000_000);

// --- Nâng cấp ----------------------------------------------------------------
// 360 triệu / 36 = 10 triệu. Hết tháng 6 đã trích 60 triệu. Từ tháng 7 nguyên giá 480 triệu, còn 30 tháng: (480 − 60) / 30 = 14 triệu.
{
  const up = card({
    originalCost: 360_000_000,
    changes: [{ month: '2026-07', originalCost: 480_000_000, remainingMonths: 30, sourceRef: '', note: 'Thay động cơ' }]
  });
  assert.equal(positionAt(up, '2026-06').charge, 10_000_000);
  assert.equal(positionAt(up, '2026-06').cost, 360_000_000);
  assert.deepEqual([positionAt(up, '2026-07').cost, positionAt(up, '2026-07').charge], [480_000_000, 14_000_000]);
  assert.equal(lastChargeMonth(up), '2028-12');
  assert.equal(positionAt(up, '2028-12').remaining, 0);
  // Đã trích hết rồi mới nâng cấp thì trích lại từ tháng nâng cấp: 12 triệu / 12 tháng = 1 triệu.
  const again = card({ originalCost: 30_000_000, months: 3, changes: [{ month: '2026-10', originalCost: 42_000_000, remainingMonths: 12, sourceRef: '', note: '' }] });
  assert.deepEqual(['2026-03', '2026-04', '2026-10', '2027-09', '2027-10'].map((m) => positionAt(again, m).charge), [10_000_000, 0, 1_000_000, 1_000_000, 0]);
}

// --- Ghi giảm giữa chừng -------------------------------------------------------
// 360 triệu / 36 = 10 triệu. Ghi giảm 15/05: tháng 5 vẫn trích (đã trích 50 triệu), từ tháng 6 thôi. Còn lại 310 triệu.
{
  const sold = card({ originalCost: 360_000_000, disposalDate: '2026-05-15', disposalReason: 'Thanh lý' });
  assert.equal(positionAt(sold, '2026-05').charge, 10_000_000);
  assert.equal(positionAt(sold, '2026-06').charge, 0);
  assert.equal(monthRows([sold], '2026-05').length, 1);
  assert.equal(monthRows([sold], '2026-06').length, 0);
  assert.deepEqual(disposalLines(sold).map((l) => [l.debitAccount, l.creditAccount, l.amount]), [
    ['2141', '2112', 50_000_000],
    ['811', '2112', 310_000_000]
  ]);
}
// CCDC 24 triệu, 12 tháng, mỗi tháng 2 triệu. Báo hỏng 20/04 sau 4 tháng: còn 16 triệu vào chi phí, Có 242.
const tool = card({
  id: assetCardId('MIG', 'CC-01'), assetCode: 'CC-01', assetName: 'Bàn ghế', assetType: 'TOOL', costAccount: '242', wearAccount: '', expenseAccount: '6423',
  originalCost: 24_000_000, months: 12
});
assert.deepEqual(disposalLines({ ...tool, disposalDate: '2026-04-20' }).map((l) => [l.debitAccount, l.creditAccount, l.amount]), [['6423', '242', 16_000_000]]);
assert.deepEqual(disposalLines({ ...tool, disposalDate: '2026-12-20' }), []);

// --- Đọc, ghi thẻ ----------------------------------------------------------------
{
  const payload = assetCardPayload(card({ contractCode: 'HD-9' }));
  assert.equal(payload.amount, 0);
  assert.equal(payload.kind, 'FIXED_ASSET');
  assert.equal(payload.entryCode, 'TS-01');
  assert.equal(payload.originalCost, 120_000_000);
  assert.deepEqual(parseAssetCard(payload), card({ contractCode: 'HD-9' }));
  assert.ok(String(payload.id).startsWith('fa-MIG-'));
  // Cùng mã thì cùng id dù gõ hoa thường; mã khác dấu thì khác id.
  assert.equal(assetCardId('MIG', ' ts-01 '), assetCardId('MIG', 'TS-01'));
  assert.notEqual(assetCardId('MIG', 'MÁY'), assetCardId('MIG', 'MÂY'));
  assert.notEqual(assetCardId('MIG', 'TS-01'), assetCardId('MVN', 'TS-01'));
  // Thẻ thiếu gần hết trường vẫn mở được, không trích.
  const bare = parseAssetCard({ id: 'fa-x', entity: 'MIG', code: 'X' } as StoredJournalDoc)!;
  assert.equal(bare.assetCode, 'X');
  assert.equal(positionAt(bare, '2026-12').charge, 0);
  assert.equal(parseAssetCard({ id: 'gj-1', kind: 'GENERAL_JOURNAL' }), null);
}

// --- Kiểm tra lúc nhập ------------------------------------------------------------
{
  const ctx = { cards: [card()], knownAccount: any, openingDate: '2026-01-01' };
  const check = (patch: Partial<AssetCard>) => assetCardError(card({ id: 'fa-new', assetCode: 'TS-02', ...patch }), ctx);
  assert.equal(check({}), '');
  assert.match(check({ assetCode: 'ts-01' }), /đã có thẻ/);
  assert.match(check({ costAccount: '213' }), /nguyên giá/);
  assert.match(check({ wearAccount: '2143' }), /hao mòn/);
  assert.match(check({ expenseAccount: '511' }), /chi phí/);
  assert.match(check({ originalCost: 0 }), /lớn hơn 0/);
  assert.match(check({ openingAccumulated: 120_000_001 }), /lớn hơn nguyên giá/);
  assert.match(check({ increaseDate: '2025-06-01', startMonth: '2025-07' }), /Số dư đầu kỳ nhập tại ngày 01\/01\/2026/);
  assert.match(check({ startMonth: '2025-12' }), /trước tháng ghi tăng/);
  assert.match(check({ changes: [{ month: '2026-07', originalCost: 1_000, remainingMonths: 5, sourceRef: '', note: '' }] }), /không được nhỏ hơn số đã trích/);
  assert.match(assetCardError(card({ id: 'fa-new', assetCode: 'TS-02' }), { ...ctx, knownAccount: (c) => c !== '6274' }), /6274/);
  assert.match(assetCardError(card({ id: 'fa-new', assetCode: 'TS-02', assetId: 'ast-1' }), { ...ctx, cards: [card({ assetId: 'ast-1' })] }), /đã có thẻ kế toán TS-01/);
  // Dưới 30 triệu chỉ gợi ý.
  assert.match(smallAssetHint(card({ originalCost: 29_999_999 })), /công cụ dụng cụ/);
  assert.equal(smallAssetHint(card({ originalCost: 30_000_000 })), '');
  assert.equal(check({ originalCost: 29_999_999 }), '');
  assert.equal(smallAssetHint(tool), '');
}

// --- Mọi nơi đọc sổ chứng từ bỏ qua thẻ tài sản, kể cả khi amount bị ghi sai khác 0 ---------------
{
  const wrong = { ...assetCardPayload(card({ contractCode: 'HD-9' })), amount: 999, status: 'APPROVED', date: '10/01/2026', entryDate: '2026-01-10', debitAccount: '642', creditAccount: '1111', method: 'Tiền mặt' } as StoredJournalDoc;
  const noKind = { ...wrong, kind: undefined } as StoredJournalDoc;
  for (const entry of [wrong, noKind]) {
    assert.equal(isStoredCatalogue(entry), true);
    assert.equal(isOperatingExpense(entry), false);
    assert.equal(operatingCostTotal([entry]), 0);
    assert.equal(cashTotals([], [entry]).cashOut, 0);
    assert.equal(cashTotals([], [entry]).nonCash, 0);
    assert.ok(quarterlyCashflow({ contracts: [], payments: [], expenses: [entry as never], today: '2026-03-01' }).every((q) => q.chiPhi === 0));
    const ledger = buildGeneralLedger([entry], 'MIG');
    assert.equal(ledger.lines.length, 0);
    assert.deepEqual(ledger.issues.map((i) => i.code), ['NO_OPENING']);
    assert.deepEqual(advanceStates([], [entry as never], '2026-03-01'), []);
    assert.deepEqual(annotateReceiptJournals([entry], []), [entry]);
    const bank = { id: 'b1', bank: 'MB', accountNumber: '1', currency: 'VND', ledgerAccount: '1121', openingBalance: 0, openingDate: '2026-01-01', entity: 'MIG' } as const;
    const onBank = { ...entry, creditAccount: '1121', bankAccountId: 'b1', currency: 'VND', originalAmount: 999 };
    assert.equal(movementForAccount(onBank, bank), null);
    assert.equal(buildBankSummary([bank], [onBank], { from: '2026-01-01', to: '2026-12-31' }, 'MIG').unassigned.length, 0);
  }
  // Lãi lỗ theo đơn lấy từ danh sách chi phí đã lọc như ERPContext.
  const costs = bookedContractCosts([wrong].filter(isOperatingExpense) as never, 'HD-9');
  assert.ok(Object.values(costs).every((v) => typeof v !== 'number' || v === 0));
}

// --- Một bộ sổ trọn vẹn ------------------------------------------------------------
// Số dư đầu kỳ 01/01/2026: 2112 Nợ 600, 2141 Có 240, 242 Nợ 24, 4111 Có 384 (triệu đồng).
const M = 1_000_000;
const opening: StoredJournalDoc = {
  id: 'opening-balance-MIG', kind: 'OPENING_BALANCE', entity: 'MIG', entryDate: '2026-01-01', status: 'APPROVED',
  lines: [
    { account: '2112', debit: 600 * M },
    { account: '2141', credit: 240 * M },
    { account: '242', debit: 24 * M },
    { account: '4111', credit: 384 * M }
  ]
};
const oldMachine = card({ id: assetCardId('MIG', 'MAY-CU'), assetCode: 'MAY-CU', originalCost: 600 * M, openingAccumulated: 240 * M, increaseDate: '2024-01-05', months: 36, assetId: 'ast-cu' });
const chairs = { ...tool, increaseDate: '2025-12-20' };
// Mua máy mới 15/02: Nợ 2112 120 triệu + thuế 1332 12 triệu / Có 331. Trích từ tháng 3, 60 tháng: 2 triệu mỗi tháng, tính cho đơn HD-1.
const invoice: StoredJournalDoc = {
  id: 'gj-inv-1', kind: 'GENERAL_JOURNAL', code: 'HDV-1', entity: 'MIG', entryDate: '2026-02-15', status: 'APPROVED', purpose: 'INPUT_INVOICE',
  lines: [
    { debitAccount: '2112', creditAccount: '331', amount: 120 * M, partner: 'NCC A' },
    { debitAccount: '1332', creditAccount: '331', amount: 12 * M, partner: 'NCC A' }
  ]
};
const newMachine = card({
  id: assetCardId('MIG', 'MAY-MOI'), assetCode: 'MAY-MOI', originalCost: 120 * M, increaseDate: '2026-02-15', startMonth: '2026-03', months: 60, contractCode: 'HD-1',
  sourceRef: 'gj-inv-1', sourceCode: 'HDV-1', assetId: 'ast-moi'
});
const store = (...cards: AssetCard[]) => cards.map((c) => assetCardPayload(c) as StoredJournalDoc);
const make = (result: JournalResult | null): StoredJournalDoc => {
  assert.ok(result, 'phải có chứng từ');
  if (!result.ok) throw new Error((result as { message: string }).message);
  return result.value as StoredJournalDoc;
};
const book = (entries: StoredJournalDoc[], month: string, group: 'DEPRECIATION' | 'PREPAID_ALLOCATION', status = 'APPROVED') => {
  const doc = make(buildMonthJournal({ entries, cards: assetCards(entries, 'MIG'), entity: 'MIG', month, group, actorName: 'KT', knownAccount: any }));
  return { ...doc, status };
};

let entries: StoredJournalDoc[] = [opening, invoice, ...store(oldMachine, chairs, newMachine)];
for (const month of ['2026-01', '2026-02', '2026-03']) {
  entries = [...entries, book(entries, month, 'DEPRECIATION'), book(entries, month, 'PREPAID_ALLOCATION')];
}
{
  const march = entries.find((e) => e.id === 'gj-kh-MIG-2026-03')!;
  assert.equal(march.entryDate, '2026-03-31');
  assert.equal(march.code, 'KH-MIG-2026-03');
  assert.equal(march.purpose, 'DEPRECIATION');
  // Tháng 3: máy cũ 10 triệu + máy mới 2 triệu.
  assert.equal(march.amount, 12 * M);
  assert.deepEqual((march.lines as Array<Record<string, unknown>>).map((l) => [l.debitAccount, l.creditAccount, l.amount, l.contractCode]), [
    ['6274', '2141', 10 * M, undefined],
    ['6274', '2141', 2 * M, 'HD-1']
  ]);
  const ledger = buildGeneralLedger(entries, 'MIG');
  const balances = computeBalances(ledger, { from: '2026-01-01', to: '2026-03-31' });
  // 2141: 240 + 10 + 10 + 12 = 272. 242: 24 − 3 × 2 = 18. 2112: 600 + 120 = 720.
  assert.equal(-netOf(balances, ['214']), 272 * M);
  assert.equal(netOf(balances, ['242']), 18 * M);
  assert.equal(netOf(balances, ['211']), 720 * M);
  // 6274: 10 + 10 + 12 = 32. 6423: 6.
  assert.equal(netOf(balances, ['6274']), 32 * M);
  assert.equal(netOf(balances, ['6423']), 6 * M);
  const checks = reconcileAssets(entries, ledger, '2026-03');
  assert.deepEqual(checks.map((r) => [r.key, r.cards, r.ledger, r.diff]), [
    ['211', 720 * M, 720 * M, 0],
    ['213', 0, 0, 0],
    ['214', 272 * M, 272 * M, 0],
    ['242', 18 * M, 18 * M, 0]
  ]);
  assert.deepEqual(depreciationIssues(entries, ledger, { from: '2026-01-01', to: '2026-03-31' }, '2026-04-02'), []);
}

// Tháng chưa lập: đến 02/05 thì tháng 4 đã hết mà chưa trích: 12 triệu khấu hao + 2 triệu phân bổ.
{
  const ledger = buildGeneralLedger(entries, 'MIG');
  const quarter = { from: '2026-04-01', to: '2026-06-30' };
  const issues = depreciationIssues(entries, ledger, quarter, '2026-05-02');
  assert.deepEqual(issues.map((i) => [i.code, i.amount, i.count]), [['DEPRECIATION_MISSING', 14 * M, 2]]);
  assert.match(issues[0].message, /tháng 04\/2026 chưa lập/);
  // Tháng đang chạy chưa hết thì chưa nhắc.
  assert.deepEqual(depreciationIssues(entries, ledger, quarter, '2026-04-29'), []);
  // Lập rồi nhưng chưa duyệt: báo chờ duyệt, không báo chưa lập.
  const waiting = [...entries, book(entries, '2026-04', 'DEPRECIATION', 'PENDING'), book(entries, '2026-04', 'PREPAID_ALLOCATION', 'PENDING')];
  assert.deepEqual(depreciationIssues(waiting, buildGeneralLedger(waiting, 'MIG'), quarter, '2026-05-02').map((i) => i.code), ['DEPRECIATION_PENDING']);
  // Kế toán đã ghi tay Nợ 6274 / Có 2141 tháng 4: nhắc kẻo trích hai lần.
  const manual: StoredJournalDoc = { id: 'gj-tay', kind: 'GENERAL_JOURNAL', code: 'TH-1', entity: 'MIG', entryDate: '2026-04-30', status: 'APPROVED', purpose: 'MANUAL', lines: [{ debitAccount: '6274', creditAccount: '2141', amount: 12 * M }] };
  const both = [...entries, manual];
  assert.deepEqual(otherCharges(buildGeneralLedger(both, 'MIG'), '2026-04'), [{ group: 'DEPRECIATION', amount: 12 * M, codes: ['TH-1'] }]);
  assert.match(depreciationIssues(both, buildGeneralLedger(both, 'MIG'), quarter, '2026-05-02')[0].message, /trích hai lần/);
  // Lập rồi, chờ duyệt thì vẫn phải nhắc. TK chi phí 241 cũng tính.
  const bothWaiting = [...both, ...waiting.slice(-2)];
  assert.match(depreciationIssues(bothWaiting, buildGeneralLedger(bothWaiting, 'MIG'), quarter, '2026-05-02')[0].message, /chờ Kế toán trưởng duyệt.*trích hai lần/);
  const building = { ...manual, lines: [{ debitAccount: '2412', creditAccount: '2141', amount: 5 * M }] };
  assert.equal(otherCharges(buildGeneralLedger([building], 'MIG'), '2026-04')[0].amount, 5 * M);
  // Vào được phần kiểm tra của báo cáo (các tháng đã qua so với ngày máy).
  const report = buildFinancialReport(entries, 'MIG', quarter, 'Quý 2/2026');
  assert.ok(report.issues.some((i) => i.code === 'DEPRECIATION_MISSING' && i.amount === 42 * M), 'báo cáo quý 2 nhắc 3 tháng × 14 triệu');
  // Pháp nhân khác hoặc chưa có thẻ nào: không nhắc.
  assert.deepEqual(depreciationIssues(entries, buildGeneralLedger(entries, 'MVN'), quarter, '2026-07-02'), []);
}

// Bấm hai lần, hai người cùng bấm, đã duyệt, bị từ chối.
{
  const first = book(entries, '2026-04', 'DEPRECIATION', 'PENDING');
  const second = book(entries, '2026-04', 'DEPRECIATION', 'PENDING');
  assert.equal(first.id, second.id);
  assert.equal(journalConflict(first as Record<string, unknown>, second as Record<string, unknown>), '');
  assert.match(journalConflict({ ...first, status: 'APPROVED' } as Record<string, unknown>, second as Record<string, unknown>), /đã duyệt/);
  assert.match(journalConflict({ ...first, amount: 5 } as Record<string, unknown>, second as Record<string, unknown>), /chờ duyệt/);
  assert.match(journalConflict({ ...first, status: 'REJECTED' } as Record<string, unknown>, second as Record<string, unknown>), /từ chối/);
  const again = buildMonthJournal({ entries, cards: assetCards(entries, 'MIG'), entity: 'MIG', month: '2026-03', group: 'DEPRECIATION', actorName: 'KT', knownAccount: any });
  assert.equal(again?.ok, false);
  // Từ chối rồi lập lại: id mới, chứng từ cũ không vào sổ nên không trùng.
  const rejected = [...entries, { ...first, status: 'REJECTED' }];
  const redo = book(rejected, '2026-04', 'DEPRECIATION');
  assert.equal(redo.id, 'gj-kh-MIG-2026-04-2');
  assert.equal(redo.code, 'KH-MIG-2026-04-2');
  const all = [...rejected, redo];
  assert.equal(monthDoc(all, 'MIG', 'DEPRECIATION', '2026-04')?.id, redo.id);
  assert.equal(-netOf(computeBalances(buildGeneralLedger(all, 'MIG'), { from: '2026-04-01', to: '2026-04-30' }), ['214']), 284 * M);
  assert.equal(book([...all.slice(0, -1), { ...redo, status: 'REJECTED' }], '2026-04', 'DEPRECIATION').id, 'gj-kh-MIG-2026-04-3');
  // Không có gì để trích.
  assert.equal(buildMonthJournal({ entries: [], cards: [], entity: 'MIG', month: '2026-04', group: 'DEPRECIATION', actorName: '', knownAccount: any }), null);
  // TK không còn mở: báo đúng tên thẻ.
  const closed = buildMonthJournal({ entries, cards: assetCards(entries, 'MIG'), entity: 'MIG', month: '2026-04', group: 'DEPRECIATION', actorName: '', knownAccount: (c) => c !== '6274' });
  assert.ok(closed && !closed.ok && /MAY-CU/.test((closed as { message: string }).message));
}

// Sửa thẻ sau khi đã ghi sổ: báo lệch đúng thẻ. Máy mới 120 → 180 triệu: 3 triệu mỗi tháng, tháng 3 đã ghi 2, lệch 1 triệu.
{
  const swap = (list: StoredJournalDoc[], next: AssetCard) => list.map((e) => (e.id === next.id ? (assetCardPayload(next) as StoredJournalDoc) : e));
  const edited = swap(entries, { ...newMachine, originalCost: 180 * M });
  assert.deepEqual(chargeDrift(edited, 'MIG').map((r) => [r.card.assetCode, r.booked, r.computed, r.diff]), [['MAY-MOI', 2 * M, 3 * M, 1 * M]]);
  const q1 = { from: '2026-01-01', to: '2026-03-31' };
  // TK 211 lệch 60 triệu so với hóa đơn mua; TK 214 chỉ lệch vì 1 triệu đã báo nên không báo thêm.
  assert.deepEqual(depreciationIssues(edited, buildGeneralLedger(edited, 'MIG'), q1, '2026-04-02').map((i) => [i.code, i.amount]), [
    ['DEPRECIATION_DRIFT', 1 * M],
    ['ASSET_LEDGER_DIFF', 60 * M]
  ]);
  // Điều chỉnh vào tháng 3: Nợ 6274 / Có 2141 1 triệu; lập xong hết lệch, kể cả khi còn chờ duyệt; bấm lần nữa không có gì để lập.
  const fix = (list: StoredJournalDoc[]) => buildAdjustJournal({ entries: list, entity: 'MIG', month: '2026-03', group: 'DEPRECIATION', actorName: 'KT', knownAccount: any });
  const up = make(fix(edited));
  assert.equal(up.id, 'gj-kh-MIG-dc');
  // Người khác cùng bấm mà chọn tháng khác: vẫn là một chứng từ.
  assert.equal(make(buildAdjustJournal({ entries: edited, entity: 'MIG', month: '2026-04', group: 'DEPRECIATION', actorName: 'KT2', knownAccount: any })).id, up.id);
  assert.deepEqual((up.lines as Array<Record<string, unknown>>).map((l) => [l.debitAccount, l.creditAccount, l.amount, l.contractCode]), [['6274', '2141', 1 * M, 'HD-1']]);
  const fixed = [...edited, { ...up, status: 'APPROVED' }];
  assert.deepEqual(chargeDrift([...edited, up], 'MIG'), []);
  assert.equal(fix([...edited, up]), null);
  // 2141: 272 + 1 = 273.
  assert.equal(reconcileAssets(fixed, buildGeneralLedger(fixed, 'MIG'), '2026-03').find((r) => r.key === '214')!.diff, 0);
  assert.equal(-netOf(computeBalances(buildGeneralLedger(fixed, 'MIG'), q1), ['214']), 273 * M);
  // Sửa thẻ về 120 triệu: sổ ghi thừa 1 triệu, điều chỉnh ngược bằng số chứng từ kế tiếp.
  const back = swap(fixed, newMachine);
  const down = make(fix(back));
  assert.equal(down.id, 'gj-kh-MIG-dc-2');
  assert.deepEqual((down.lines as Array<Record<string, unknown>>).map((l) => [l.debitAccount, l.creditAccount, l.amount]), [['2141', '6274', 1 * M]]);
  assert.deepEqual(chargeDrift([...back, { ...down, status: 'APPROVED' }], 'MIG'), []);
  // Thẻ bổ sung sau vào tháng đã trích cũng ra phần thiếu: 36 triệu / 36 tháng, tháng 3.
  const late = card({ id: assetCardId('MIG', 'BO-SUNG'), assetCode: 'BO-SUNG', originalCost: 36 * M, startMonth: '2026-03', increaseDate: '2026-03-01' });
  assert.deepEqual(chargeDrift([...entries, ...store(late)], 'MIG').map((r) => [r.card.assetCode, r.diff]), [['BO-SUNG', 1 * M]]);
  assert.equal(lastBookedMonth(entries, newMachine), '2026-03');
  assert.equal(lastBookedMonth(entries, late), '');
  // Đang có điều chỉnh chờ duyệt thì không lập thêm; ghi bù xong thì thẻ coi như đã trích, không hủy được.
  const pendingFix = make(fix([...entries, ...store(late)]));
  const withFix = [...entries, ...store(late), pendingFix];
  assert.equal(lastBookedMonth(withFix, late), '2026-03');
  assert.deepEqual([cardBooked(entries, late), cardBooked(withFix, late), cardBooked(withFix, newMachine)], [false, true, true]);
  const blocked = fix(swap(withFix, { ...newMachine, originalCost: 180 * M }));
  assert.ok(blocked && !blocked.ok && /đang chờ duyệt/.test((blocked as { message: string }).message));
  // Hủy thẻ trùng đã trích: cả 2 triệu đã ghi thành phần thừa, điều chỉnh ghi ngược Nợ 2141 / Có 6274.
  const cancelled = swap(entries, { ...newMachine, voided: true });
  assert.deepEqual(chargeDrift(cancelled, 'MIG').map((r) => [r.card.assetCode, r.diff]), [['MAY-MOI', -2 * M]]);
  assert.deepEqual((make(fix(cancelled)).lines as Array<Record<string, unknown>>).map((l) => [l.debitAccount, l.creditAccount, l.amount]), [['2141', '6274', 2 * M]]);
  // Hủy thẻ khi chứng từ tháng còn chờ duyệt, dù không còn thẻ nào khác: vẫn báo phải từ chối.
  const only = [assetCardPayload({ ...newMachine, voided: true }) as StoredJournalDoc, book(store(newMachine), '2026-03', 'DEPRECIATION', 'PENDING')];
  assert.deepEqual(monthCharges(only, 'MIG', '2026-05').map((r) => [r.month, r.stale]), [['2026-03', true]]);
  // Hai thẻ cùng gắn một tài sản.
  assert.deepEqual(doubleLinked([oldMachine, newMachine]), []);
  assert.equal(doubleLinked([oldMachine, { ...newMachine, assetId: 'ast-cu' }]).length, 1);
  // Đổi TK chi phí không làm lệch số đã ghi.
  assert.deepEqual(chargeDrift(swap(entries, { ...newMachine, expenseAccount: '6424' }), 'MIG'), []);
  // Chứng từ còn chờ duyệt mà thẻ đã đổi: báo phải lập lại.
  const waiting = [...entries, book(entries, '2026-04', 'DEPRECIATION', 'PENDING')];
  assert.deepEqual(monthCharges(waiting, 'MIG', '2026-04').filter((r) => r.stale), []);
  assert.deepEqual(monthCharges(swap(waiting, { ...newMachine, originalCost: 180 * M }), 'MIG', '2026-04').filter((r) => r.stale).map((r) => r.month), ['2026-04']);
}

// Ngày ghi giảm.
{
  const check = (date: string, reason = 'Hỏng') => disposalError({ entries, card: oldMachine, date, reason, today: '2026-05-02', openingDate: '2026-01-01' });
  assert.equal(check('2026-04-20'), '');
  assert.equal(check('2026-03-05'), '');
  assert.match(check('2026-02-20'), /đã trích đến tháng 03\/2026/);
  assert.match(check('2026-05-03'), /sau hôm nay/);
  assert.match(check('2025-12-20'), /số dư đầu kỳ/);
  assert.match(check('2026-04-20', ' '), /lý do/);
}

// Ghi giảm máy cũ 20/04: trích hết tháng 4. Hao mòn 240 + 4 × 10 = 280, còn lại 320 vào 811.
{
  const sold = { ...oldMachine, disposalDate: '2026-04-20', disposalReason: 'Bán' };
  let next = entries.map((e) => (e.id === oldMachine.id ? (assetCardPayload(sold) as StoredJournalDoc) : e));
  const doc = make(buildDisposalJournal({ entries: next, card: sold, actorName: 'KT', knownAccount: any }));
  assert.equal(doc.entryDate, '2026-04-20');
  assert.deepEqual((doc.lines as Array<Record<string, unknown>>).map((l) => [l.debitAccount, l.creditAccount, l.amount]), [
    ['2141', '2112', 280 * M],
    ['811', '2112', 320 * M]
  ]);
  const before = reconcileAssets(next, buildGeneralLedger(next, 'MIG'), '2026-04').find((r) => r.key === '211')!;
  assert.equal(before.diff, -600 * M);
  assert.match(before.reasons.join(' '), /chứng từ chưa vào sổ: MAY-CU\.$/);
  next = [...next, book(next, '2026-04', 'DEPRECIATION'), book(next, '2026-04', 'PREPAID_ALLOCATION'), { ...doc, status: 'APPROVED' }];
  const ledger = buildGeneralLedger(next, 'MIG');
  const rows = reconcileAssets(next, ledger, '2026-04');
  // 211 còn máy mới 120. 214 còn máy mới 2 tháng × 2 = 4. 242 còn 16.
  assert.deepEqual(rows.map((r) => [r.ledger, r.diff]), [[120 * M, 0], [0, 0], [4 * M, 0], [16 * M, 0]]);
  // Tháng 5 chỉ còn máy mới.
  assert.equal(book(next, '2026-05', 'DEPRECIATION').amount, 2 * M);
  assert.equal(bookValues(next, '2026-04').get('ast-cu'), 0);
  // Duyệt rồi thì không lập lại.
  assert.equal(buildDisposalJournal({ entries: next, card: sold, actorName: 'KT', knownAccount: any })?.ok, false);
}

// Duyệt từ danh sách Chứng từ tổng hợp: thẻ đổi hoặc bị hủy sau lúc lập thì chặn.
{
  const swap = (list: StoredJournalDoc[], next: AssetCard) => list.map((e) => (e.id === next.id ? (assetCardPayload(next) as StoredJournalDoc) : e));
  const april = book(entries, '2026-04', 'DEPRECIATION', 'PENDING');
  const list = [...entries, april];
  assert.equal(assetApprovalBlock(list, april), '');
  // Đổi nguyên giá, hủy thẻ, hoặc chỉ đổi TK chi phí (tổng tiền không đổi).
  for (const next of [{ ...newMachine, originalCost: 180 * M }, { ...newMachine, voided: true }, { ...newMachine, expenseAccount: '6424' }, { ...newMachine, contractCode: 'HD-2' }]) {
    assert.match(assetApprovalBlock(swap(list, next), april), /thẻ tài sản đã đổi/);
    assert.deepEqual(monthCharges(swap(list, next), 'MIG', '2026-04').filter((r) => r.stale).map((r) => r.month), ['2026-04']);
  }
  // Chỉ đổi TK chi phí thì tổng tiền như cũ: lập lại ghi đè được chứng từ đang chờ.
  const renamed = swap(list, { ...newMachine, expenseAccount: '6424' });
  const again = book(renamed, '2026-04', 'DEPRECIATION', 'PENDING');
  assert.equal(again.id, april.id);
  assert.equal(assetApprovalBlock([...renamed.filter((e) => e.id !== april.id), again], again), '');
  // Tháng đã có chứng từ khác vào sổ.
  assert.match(assetApprovalBlock([...list, { ...april, id: 'gj-kh-MIG-2026-04-2', status: 'APPROVED' }], april), /đã có chứng từ/);
  // Điều chỉnh: còn đúng thì duyệt được, thẻ đổi tiếp thì chặn; thẻ khác lệch thêm thì không liên quan.
  const edited = swap(entries, { ...newMachine, originalCost: 180 * M });
  const fix = { ...make(buildAdjustJournal({ entries: edited, entity: 'MIG', month: '2026-03', group: 'DEPRECIATION', actorName: 'KT', knownAccount: any })), status: 'PENDING' };
  assert.equal(assetApprovalBlock([...edited, fix], fix), '');
  assert.match(assetApprovalBlock(swap([...edited, fix], newMachine), fix), /thẻ tài sản đã đổi/);
  assert.equal(assetApprovalBlock(swap([...edited, fix], { ...oldMachine, months: 72 }), fix), '');
  // Ghi giảm: bỏ ghi giảm, đổi ngày, đổi số.
  const sold = { ...oldMachine, disposalDate: '2026-04-20', disposalReason: 'Bán' };
  const gone = swap(list, sold);
  const out = { ...make(buildDisposalJournal({ entries: gone, card: sold, actorName: 'KT', knownAccount: any })), status: 'PENDING' };
  assert.equal(assetApprovalBlock([...gone, out], out), '');
  assert.match(assetApprovalBlock([...list, out], out), /đã bỏ ghi giảm/);
  assert.match(assetApprovalBlock(swap([...gone, out], { ...sold, disposalDate: '2026-05-04' }), out), /thẻ tài sản đã đổi/);
  assert.match(assetApprovalBlock(swap([...gone, out], { ...sold, originalCost: 660 * M }), out), /thẻ tài sản đã đổi/);
  assert.match(assetApprovalBlock([...gone, out, { ...out, id: 'khac', status: 'APPROVED' }], out), /đã có chứng từ ghi giảm/);
  // Chứng từ không phải của tài sản: không can thiệp.
  assert.equal(assetApprovalBlock(list, invoice), '');
}

// Chứng từ mua và thẻ.
{
  const pay: StoredJournalDoc = { id: 'exp-1', code: 'PC-1', entity: 'MIG', date: '10/03/2026', amount: 50 * M, status: 'APPROVED', debitAccount: '242', creditAccount: '1121', voucherKind: 'PHIEU_CHI' };
  const sources = increaseSources([...entries, pay], 'MIG', '2026-01-01');
  assert.deepEqual(sources.map((s) => [s.code, s.account, s.amount]), [['PC-1', '242', 50 * M], ['HDV-1', '2112', 120 * M]]);
  assert.deepEqual(unlinkedIncreases(sources, assetCards(entries, 'MIG')).map((s) => [s.code, s.amount]), [['PC-1', 50 * M]]);
  // Một chứng từ mua hai máy, mới lập thẻ một máy 70 triệu: còn 50 triệu chưa có thẻ.
  assert.deepEqual(unlinkedIncreases(sources.slice(1), [{ ...newMachine, originalCost: 70 * M }]).map((s) => s.amount), [50 * M]);
  const row = reconcileAssets([...entries, pay], buildGeneralLedger([...entries, pay], 'MIG'), '2026-03').find((r) => r.key === '242')!;
  assert.equal(row.diff, -50 * M);
  assert.match(row.reasons.join(' '), /PC-1 50\.000\.000 đ/);
  assert.ok(!/Còn chênh/.test(row.reasons.join(' ')), 'đã giải thích hết');
  // Chưa lập thẻ máy cũ: 600 trong số dư đầu kỳ, cộng hóa đơn 120 chưa có thẻ. Chênh −720, chưa rõ −600.
  const bare = reconcileAssets([opening, invoice, ...store(chairs)], buildGeneralLedger([opening, invoice], 'MIG'), '2026-03').find((r) => r.key === '211')!;
  assert.equal(bare.diff, -720 * M);
  assert.match(bare.reasons.join(' '), /HDV-1 120\.000\.000 đ.*Còn chênh -600\.000\.000 đ/);
}

// Giá trị còn lại cho màn tài sản: hết tháng 3 máy cũ 600 − 270 = 330, máy mới 120 − 2 = 118.
assert.deepEqual([...bookValues(entries, '2026-03')].sort(), [['ast-cu', 330 * M], ['ast-moi', 118 * M]]);

// Điền sẵn thẻ.
{
  const open = new Set(['211', '2112', '2113', '2114', '2135', '2141', '2143', '242', '6274', '6423', '6424', '642']);
  const blank = blankCard('MIG', '2026-12-20', open);
  assert.deepEqual([blank.costAccount, blank.wearAccount, blank.expenseAccount, blank.startMonth], ['2112', '2141', '6424', '2027-01']);
  const line = fromAsset(blank, { id: 'ast-9', assetCode: 'SMT-9', name: 'Máy dán', category: 'Dây chuyền Máy SMT / FA', value: 900 * M, purchaseDate: '05/03/2026', holderDept: 'Xưởng' }, open, '2026-01-01');
  assert.deepEqual(
    [line.assetType, line.assetId, line.originalCost, line.increaseDate, line.startMonth, line.costAccount, line.expenseAccount, line.department],
    ['TANGIBLE', 'ast-9', 900 * M, '2026-03-05', '2026-04', '2112', '6274', 'Xưởng']
  );
  // Mua từ 2024, số dư đầu kỳ 01/01/2026: trích tiếp từ tháng 01/2026. Xe thì TK 2113.
  const car = fromAsset(blank, { id: 'x', assetCode: 'XE', name: 'Xe', category: 'Phương tiện', value: 700 * M, purchaseDate: '2024-03-15' }, open, '2026-01-01');
  assert.deepEqual([car.increaseDate, car.startMonth, car.costAccount], ['2024-03-15', '2026-01', '2113']);
  // Dưới 30 triệu thành công cụ dụng cụ, TK 242, không có TK hao mòn.
  const small = fromAsset(blank, { id: 'y', assetCode: 'GHE', name: 'Ghế', category: 'Nội thất', value: 5 * M, purchaseDate: '' }, open);
  assert.deepEqual([small.assetType, small.costAccount, small.wearAccount, small.expenseAccount, small.increaseDate], ['TOOL', '242', '', '6423', '2026-12-20']);
  const bought = fromSource(blank, { docId: 'gj-1', code: 'HDV-9', date: '2026-11-08', account: '2135', amount: 80 * M, partner: 'NCC', note: 'Phần mềm', contractCode: 'HD-2', approved: true }, open);
  assert.deepEqual(
    [bought.assetType, bought.costAccount, bought.wearAccount, bought.sourceRef, bought.sourceCode, bought.originalCost, bought.startMonth, bought.contractCode, bought.assetName],
    ['INTANGIBLE', '2135', '2143', 'gj-1', 'HDV-9', 80 * M, '2026-12', 'HD-2', 'Phần mềm']
  );
  assert.equal(fromSource(bought, undefined, open).sourceRef, '');
  assert.deepEqual([withType(bought, 'TOOL', open).costAccount, withType(bought, 'TOOL', open).wearAccount], ['242', '']);
  const sealed = sealCard({ ...line, assetCode: ' smt-9 ' });
  assert.equal(sealed.id, assetCardId('MIG', 'SMT-9'));
  assert.equal(sealCard({ ...sealed, assetCode: 'X' }).id, sealed.id);
}

// Quá 200 dòng: gộp theo cặp TK và mã đơn. 250 thẻ, mỗi thẻ 1 triệu mỗi tháng; 100 thẻ của HD-A, 150 thẻ không gắn đơn.
{
  const many = Array.from({ length: 250 }, (_, i) =>
    card({ id: `fa-${i}`, assetCode: `T${i}`, originalCost: 36 * M, months: 36, contractCode: i < 100 ? 'HD-A' : '' })
  );
  const doc = make(buildMonthJournal({ entries: [], cards: many, entity: 'MIG', month: '2026-01', group: 'DEPRECIATION', actorName: 'KT', knownAccount: any }));
  assert.deepEqual((doc.lines as Array<Record<string, unknown>>).map((l) => [l.contractCode, l.amount, l.ref]), [['HD-A', 100 * M, undefined], [undefined, 150 * M, undefined]]);
  assert.equal(doc.amount, 250 * M);
  assert.equal(groupChargeLines(chargeLines(many.slice(0, 200), '2026-01', 'DEPRECIATION'), 200, '').length, 200);
  const saved = [...store(...many), { ...doc, status: 'APPROVED' }];
  assert.deepEqual(monthCharges(saved, 'MIG', '2026-01').map((r) => r.state), ['POSTED']);
  assert.deepEqual(chargeDrift(saved, 'MIG'), []);
  assert.deepEqual(chargeDrift(saved.map((e) => (e.id === 'fa-7' ? { ...e, originalCost: 72 * M } : e)), 'MIG').map((r) => [r.card.id, r.diff]), [['fa-7', 1 * M]]);
  assert.equal(lastBookedMonth(saved, many[0]), '2026-01');
}

// Kỳ 2025 theo Thông tư 200: cùng cách tính, báo cáo quý 4/2025 nhắc đủ.
{
  const y25 = card({ increaseDate: '2025-10-01', startMonth: '2025-10', originalCost: 36 * M, months: 36 });
  const report = buildFinancialReport([{ ...opening, entryDate: '2025-01-01' }, ...store(y25)], 'MIG', { from: '2025-10-01', to: '2025-12-31' }, 'Quý 4/2025');
  assert.equal(report.regime, 'TT200');
  assert.equal(report.issues.find((i) => i.code === 'DEPRECIATION_MISSING')?.amount, 3 * M);
}

console.log('depreciation: ok');
