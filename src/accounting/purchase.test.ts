/**
 * Mua hàng, phải trả, thuế GTGT đầu vào. Chạy: npx tsx src/accounting/purchase.test.ts
 * Một tháng mẫu (12/2026), mọi số là số giả định, đáp án TÍNH TAY ghi cạnh từng phép so. Chứng từ kho ảo dựng đúng hợp đồng
 * chung (id stk-…, purpose STOCK, Nợ 152 Có 331, ref mv-…) nên test không phụ thuộc phần kho tự lên sổ.
 */
import assert from 'node:assert/strict';
import { effectiveChartFor, openAccounts } from './chartCatalogue';
import { buildFinancialReport } from './financialReportExport';
import { buildGeneralLedger, computeBalances, netOf, type StoredJournalDoc, type StoredJournalLine } from './generalLedger';
import {
  blankDraft, draftFromInvoice, findDuplicate, inputInvoicePayload, nameUsedForTaxId, normalizeNumber, normalizeSeries, normalizeTaxId, openGoods, planAttach, planInputInvoice,
  purchaseReceipts, readInputInvoices, bookedReceiptIds, type InputInvoiceDraft, type PlanContext
} from './inputInvoice';
import { buildInputVat, buildVatOffset, VAT_OFFSET_PURPOSE, vatOffsetBlocked, vatOffsetOverrun, vatOffsetPayload } from './inputVat';
import { journalPayload, openingPayload } from './journalDocs';
import { purchaseApprovalBlock, rejectedTogether } from './journalDecision';
import { buildPayables, dueDatesOf, payableBucket, similarSupplier, unknownPayees } from './payables';
import { isOperatingExpense } from './posting';
import { cashLimitOn, cashPaidInvoices, duplicateInvoices, invoiceGaps, needsBankPayment, paidWithoutInvoice, purchaseIssues, receiptGaps } from './purchaseChecks';
import { buildInputVatXlsx, buildPayablesXlsx } from './purchaseExport';
import { regimeOfDay } from './regime';

const K = 1_000;
const M = 1_000_000;
const DEC = { from: '2026-12-01', to: '2026-12-31' };
const A_CHAU = 'Công ty TNHH Linh Kiện Á Châu';
const KHUON = 'Công ty CP Khuôn Việt';
const MINH_LONG = 'Công ty Vận tải Minh Long';
const NAM_PHAT = 'Công ty Máy CNC Nam Phát';
const NHA_HANG = 'Nhà hàng Hoa Sen';
const BAO_BI = 'Công ty Bao Bì Sài Gòn';
const SHENZHEN = 'Shenzhen Display Co';

// --- Kho: phiếu nhập (kind VOUCHER) và chứng từ ảo của chúng ---
function voucherDoc(id: string, code: string, date: string, partner: string, amounts: number[], more: Record<string, unknown> = {}) {
  return {
    kind: 'VOUCHER', id, code, entity: 'MIG', type: 'NHAP', purpose: 'MUA_HANG', date, partner, counterAccount: '331', poId: '', poCode: '',
    lines: amounts.map((amount, i) => ({ itemCode: `VT-${i + 1}`, qty: 1, unitCost: amount, amount })), totalAmount: amounts.reduce((s, x) => s + x, 0), ...more
  };
}
function virtualDoc(v: ReturnType<typeof voucherDoc>): StoredJournalDoc {
  return {
    id: `stk-${v.id}`, kind: 'GENERAL_JOURNAL', purpose: 'STOCK', status: 'APPROVED', entity: v.entity, entryDate: v.date, code: v.code, sourceRef: v.id, note: `Nhập mua ${v.code}`, amount: v.totalAmount,
    lines: v.lines.map((l, i) => ({ debitAccount: '152', creditAccount: '331', amount: l.amount, partner: v.partner, contractCode: '', note: l.itemCode, ref: `mv-${v.id}-${i + 1}` }))
  } as StoredJournalDoc;
}
const pn1 = voucherDoc('v1', 'PN-2026-0001', '2026-12-05', A_CHAU, [60 * M, 40 * M], { poId: 'po1', poCode: 'PO-2026-0001' });
const pn2 = voucherDoc('v2', 'PN-2026-0002', '2026-12-12', A_CHAU, [50 * M]);
const pn3 = voucherDoc('v3', 'PN-2026-0003', '2026-12-20', BAO_BI, [4 * M]);
const stock = [pn1, pn2, pn3];

let seq = 0;
function journal(date: string, note: string, lines: StoredJournalLine[], purpose = 'MANUAL'): StoredJournalDoc {
  seq += 1;
  return { ...journalPayload({ entity: 'MIG', date, note, lines, purpose, preparedBy: 'Kế toán', now: 2_000_000 + seq }), status: 'APPROVED' } as StoredJournalDoc;
}
function payment(date: string, creditAccount: string, amount: number, recipient: string, debitAccount = '331'): StoredJournalDoc {
  seq += 1;
  return { id: `exp-${seq}`, code: `PC-${seq}`, voucherKind: 'PHIEU_CHI', status: 'APPROVED', entity: 'MIG', entryDate: date, amount, debitAccount, creditAccount, recipient, currency: 'VND', exchangeRate: 1, originalAmount: amount };
}

// Vốn = 500 + 20 + 10 (trả trước) − 30 − 8 = 492 triệu.
const opening = {
  ...openingPayload({
    entity: 'MIG', date: '2026-12-01', preparedBy: 'Kế toán',
    lines: [
      { account: '1121', partner: '', debit: 500 * M, credit: 0 }, { account: '1111', partner: '', debit: 20 * M, credit: 0 },
      { account: '331', partner: A_CHAU, debit: 0, credit: 30 * M }, { account: '331', partner: KHUON, debit: 10 * M, credit: 0 },
      { account: '3331', partner: '', debit: 0, credit: 8 * M }, { account: '4111', partner: '', debit: 0, credit: 492 * M }
    ]
  }),
  status: 'APPROVED'
} as StoredJournalDoc;

let entries: StoredJournalDoc[] = [
  opening,
  ...stock.map(virtualDoc),
  journal('2026-12-10', 'Bán hàng', [
    { debitAccount: '131', creditAccount: '511', amount: 500 * M, partner: 'Khách A' }, { debitAccount: '131', creditAccount: '3331', amount: 50 * M, partner: 'Khách A' }
  ], 'INVOICE'),
  journal('2026-12-18', 'Khách trả lại hàng', [
    { debitAccount: '5212', creditAccount: '131', amount: 20 * M, partner: 'Khách A' }, { debitAccount: '3331', creditAccount: '131', amount: 2 * M, partner: 'Khách A' }
  ])
];

function context(receiptDocs: readonly Record<string, unknown>[] = stock, day = '2026-12-31', editingId?: string): PlanContext {
  const chart = new Set(openAccounts(effectiveChartFor(entries, 'MIG', regimeOfDay(day))).map((a) => a.code));
  return { entries, entity: 'MIG', todayIso: '2027-02-28', receipts: purchaseReceipts(receiptDocs), knownAccount: (code) => chart.has(code), editingId };
}
function draft(patch: Partial<InputInvoiceDraft>): InputInvoiceDraft {
  return { ...blankDraft('2026-12-31', patch.kind || 'GOODS'), entryDate: patch.entryDate || patch.invoiceDate || '2026-12-31', ...patch };
}
function plan(patch: Partial<InputInvoiceDraft>, ctx = context()) {
  const result = planInputInvoice(draft(patch), ctx);
  assert.ok(result.ok, result.ok ? '' : result.error);
  return result;
}
function refuse(patch: Partial<InputInvoiceDraft>, pattern: RegExp, ctx = context()) {
  const result = planInputInvoice(draft(patch), ctx);
  assert.ok(!result.ok, `phải bị chặn: ${pattern}`);
  assert.match(result.ok ? '' : result.error, pattern);
}
function save(patch: Partial<InputInvoiceDraft>, status = 'APPROVED', ctx = context()): StoredJournalDoc {
  const d = draft(patch);
  const result = plan(patch, ctx);
  const doc = { ...inputInvoicePayload({ entries, entity: 'MIG', entryDate: d.entryDate, note: d.note, invoice: result.invoice, lines: result.lines, preparedBy: 'Kế toán', editingId: ctx.editingId }), status } as StoredJournalDoc;
  entries = [...entries.filter((e) => e.id !== doc.id), doc];
  return doc;
}
const short = (doc: StoredJournalDoc) => (doc.lines as StoredJournalLine[]).map((l) => `${l.debitAccount}/${l.creditAccount} ${l.amount}`);

// --- Chuẩn hóa: cùng một hóa đơn dù gõ kiểu nào ---
assert.equal(normalizeTaxId(' 0101234567 001'), '0101234567-001');
assert.equal(normalizeSeries('1c26 taa'), 'C26TAA');
assert.equal(normalizeNumber('00000101'), '101');

// --- 1. Hàng nhập kho khớp phiếu nhập: chỉ ghi thuế. 100.000.000 × 8% = 8.000.000 ---
const goods1 = { invoiceDate: '2026-12-05', series: 'C26TAA', number: '101', supplier: A_CHAU, taxId: '0101234567', taxes: [{ rate: '8%' as const, net: 100 * M, tax: 8 * M }], receiptIds: ['v1'], poId: 'po1', poCode: 'PO-2026-0001' };
const hd1 = save(goods1);
assert.deepEqual(short(hd1), ['1331/331 8000000']);
assert.deepEqual([hd1.id, hd1.code, hd1.purpose, hd1.sourceRef], ['gj-hdv-MIG-0101234567-C26TAA-101', 'HDV-C26TAA-101', 'INPUT_INVOICE', 'PN-2026-0001']);
assert.equal(inputInvoicePayload({ entries: [], entity: 'MIG', entryDate: '2026-12-05', note: '', invoice: plan({ ...goods1, number: '999', receiptIds: [] }).invoice, lines: plan({ ...goods1, number: '999', receiptIds: [] }).lines, preparedBy: 'x' }).status, 'PENDING');

// --- Chặn trùng: thêm số mẫu, số 0 đứng trước, dấu cách vẫn là hóa đơn cũ; pháp nhân khác cũng không nhập được ---
refuse({ ...goods1, series: '1C26TAA', number: '00000101', taxId: '0101 234 567', receiptIds: [] }, /đã nhập, hạch toán ngày 05\/12\/2026/);
refuse({ ...goods1, receiptIds: [] }, /ở pháp nhân MIG/, { ...context(), entity: 'MVN' });

// --- 2. Lệch phiếu nhập: báo số lệch, ba cách xử lý. 50.300.000 − 50.000.000 = 300.000; thuế 8% = 4.024.000 ---
const goods2 = { invoiceDate: '2026-12-12', series: 'C26TAA', number: '102', supplier: A_CHAU, taxId: '0101234567', taxes: [{ rate: '8%' as const, net: 50_300 * K, tax: 4_024 * K }], receiptIds: ['v2'] };
refuse(goods2, /hóa đơn 50\.300\.000 đ, trên phiếu nhập 50\.000\.000 đ, lệch 300\.000 đ\. Chọn cách xử lý/);
const waiting = save({ ...goods2, difference: 'WAIT' }, 'PENDING');
assert.deepEqual([waiting.kind, waiting.amount, short(waiting).length, waiting.id], ['INPUT_INVOICE', 0, 0, 'hdv-MIG-0101234567-C26TAA-102']);
assert.equal(isOperatingExpense(waiting), false, 'bản theo dõi không thành phiếu chi');
assert.equal(buildGeneralLedger(entries, 'MIG').issues.some((i) => i.code === 'PENDING'), false, 'bản chờ không tính là chứng từ chờ duyệt');
refuse(goods2, /đang chờ sửa phiếu nhập/);
refuse({ ...goods2, difference: 'POST', differenceAccount: '1121' }, /Chọn tài khoản ghi chênh lệch/, context(stock, '2026-12-31', waiting.id));
const reopened = draftFromInvoice(readInputInvoices(entries).find((i) => i.id === waiting.id)!);
assert.deepEqual([reopened.number, reopened.receiptIds, reopened.taxes[0].net], ['102', ['v2'], 50_300 * K]);
const hd2 = save({ ...reopened, difference: 'POST' }, 'APPROVED', context(stock, '2026-12-31', waiting.id));
assert.deepEqual(short(hd2), ['632/331 300000', '1331/331 4024000']);
assert.deepEqual(readInputInvoices(entries).filter((i) => i.invoice.number === '102').map((i) => i.id), [hd2.id], 'ghi sổ xong thì bản chờ tự ẩn');

// --- 3. Dịch vụ, chi phí: 6.000.000 × 8% = 480.000 ---
const svc = { kind: 'SERVICE' as const, invoiceDate: '2026-12-14', series: 'C26TML', number: '7', supplier: MINH_LONG, taxId: '0309876543-001', taxes: [{ rate: '8%' as const, net: 6 * M, tax: 480 * K }] };
refuse({ ...svc, costs: [{ account: '152', amount: 6 * M, contractCode: '', note: '' }] }, /hàng nhập kho ghi bằng phiếu nhập/);
refuse({ ...svc, costs: [{ account: '6417', amount: 5 * M, contractCode: '', note: '' }] }, /5\.000\.000 đ phải bằng tiền hàng chưa thuế 6\.000\.000 đ/);
const hd3 = save({ ...svc, costs: [{ account: '6417', amount: 4 * M, contractCode: 'HD-01', note: 'Cước giao hàng' }, { account: '6277', amount: 2 * M, contractCode: '', note: '' }] });
assert.deepEqual(short(hd3), ['6417/331 4000000', '6277/331 2000000', '1331/331 480000']);

// --- 4. Tài sản cố định: 200.000.000 × 10% = 20.000.000, hạn trả 31/01/2027 ---
const hd4 = save({ kind: 'ASSET', invoiceDate: '2026-12-16', series: 'C26TNP', number: '12', supplier: NAM_PHAT, taxId: '0311112222', taxes: [{ rate: '10%', net: 200 * M, tax: 20 * M }], costs: [{ account: '2112', amount: 200 * M, contractCode: '', note: 'Máy CNC' }], dueDate: '2027-01-31' });
assert.deepEqual(short(hd4), ['2112/331 200000000', '1332/331 20000000']);
refuse({ kind: 'ASSET', series: 'C26TNP', number: '13', supplier: NAM_PHAT, taxId: '0311112222', taxes: [{ rate: '10%', net: M, tax: 100 * K }], costs: [{ account: '642', amount: M, contractCode: '', note: '' }] }, /642 không dùng cho hóa đơn tài sản cố định/);

// --- 5. Không được khấu trừ: thuế cộng vào chi phí, 3.000.000 + 240.000; chia hai dòng thì phần lẻ vào dòng cuối ---
const hd5 = save({ kind: 'SERVICE', invoiceDate: '2026-12-17', series: 'C26THS', number: '3', supplier: NHA_HANG, taxId: '0312345678', taxes: [{ rate: '8%', net: 3 * M, tax: 240 * K }], costs: [{ account: '6428', amount: 3 * M, contractCode: '', note: '' }], deductible: false });
assert.deepEqual(short(hd5), ['6428/331 3240000']);
// 1.000.000 và 2.000.000, thuế 240.001: dòng đầu floor(240.001/3) = 80.000, dòng cuối 160.001.
const split = plan({ kind: 'SERVICE', series: 'C26THS', number: '4', supplier: NHA_HANG, taxId: '0312345678', taxes: [{ rate: '8%', net: 3 * M, tax: 240_001 }], costs: [{ account: '6428', amount: M, contractCode: '', note: '' }, { account: '6418', amount: 2 * M, contractCode: '', note: '' }], deductible: false });
assert.deepEqual(split.lines.map((l) => l.amount), [1_080_000, 2_160_001]);

// --- 6. Hàng nhập khẩu: thuế 40.000.000 × 10% = 4.000.000, Nợ 1331 Có 33312, không vào công nợ ---
const hd6 = save({ kind: 'IMPORT', invoiceDate: '2026-12-19', number: '105123456789', supplier: SHENZHEN, taxes: [{ rate: '10%', net: 40 * M, tax: 4 * M }] });
assert.deepEqual(short(hd6), ['1331/33312 4000000']);

// --- 7. Hóa đơn về trước hàng: 9.000.000 × 8% = 720.000 ---
const hd7 = save({ invoiceDate: '2026-12-28', series: 'C26TBB', number: '55', supplier: BAO_BI, taxId: '0313334445', taxes: [{ rate: '8%', net: 9 * M, tax: 720 * K }] });
assert.deepEqual(short(hd7), ['1331/331 720000']);

// --- Kiểm tra dữ liệu nhập ---
const base = { kind: 'SERVICE' as const, series: 'C27TXX', number: '1', supplier: 'Công ty X', taxId: '0101112223', costs: [{ account: '6427', amount: M, contractCode: '', note: '' }] };
refuse({ ...base, taxId: '12345', taxes: [{ rate: '10%', net: M, tax: 100 * K }] }, /10 số, hoặc 13 số/);
refuse({ ...base, taxId: '001090012345', taxes: [{ rate: '10%', net: M, tax: 100 * K }] }, /hộ, cá nhân kinh doanh/);
assert.deepEqual(plan({ ...base, taxId: '001090012345', taxes: [{ rate: 'KKKNT', net: M, tax: 0 }] }).lines.map((l) => l.amount), [M]);
refuse({ ...base, invoiceDate: '2026-12-31', entryDate: '2026-12-30', taxes: [{ rate: '10%', net: M, tax: 100 * K }] }, /hạch toán không được trước ngày hóa đơn/);
// Thuế suất theo ngày HÓA ĐƠN: hóa đơn 31/12/2026 hạch toán tháng 1/2027 vẫn 8%; hóa đơn 01/01/2027 thì không.
plan({ ...base, invoiceDate: '2026-12-31', entryDate: '2027-01-15', taxes: [{ rate: '8%', net: M, tax: 80 * K }] });
refuse({ ...base, invoiceDate: '2027-01-01', entryDate: '2027-01-15', taxes: [{ rate: '8%', net: M, tax: 80 * K }] }, /từ 01\/01\/2027 dùng thuế suất 10%/);
plan({ ...base, invoiceDate: '2027-01-05', entryDate: '2027-01-15', deliveryDate: '2026-12-31', taxes: [{ rate: '8%', net: M, tax: 80 * K }] });
// Làm tròn: cho lệch tới 10 đồng, lệch 11 đồng thì chặn.
plan({ ...base, taxes: [{ rate: '10%', net: M, tax: 100_010 }] });
refuse({ ...base, taxes: [{ rate: '10%', net: M, tax: 100_011 }] }, /tính ra 100\.000 đ, đang nhập 100\.011 đ/);
refuse({ ...base, taxes: [{ rate: 'KCT', net: M, tax: 1 }] }, /không có tiền thuế/);
// Hai thuế suất trên một hóa đơn: 600.000 × 8% + 400.000 × 10% = 48.000 + 40.000.
assert.deepEqual(plan({ ...base, invoiceDate: '2026-12-30', taxes: [{ rate: '8%', net: 600 * K, tax: 48 * K }, { rate: '10%', net: 400 * K, tax: 40 * K }] }).lines.map((l) => l.amount), [M, 88 * K]);
// Tên khác tên trên phiếu nhập làm tách đôi công nợ.
refuse({ ...goods1, number: '300', supplier: 'Á Châu', taxes: [{ rate: '8%', net: 4 * M, tax: 320 * K }], receiptIds: ['v3'] }, /Phiếu nhập ghi nhà cung cấp "Công ty Bao Bì Sài Gòn"/);
refuse({ ...goods1, number: '301', receiptIds: ['v1'] }, /đã có đủ hóa đơn/);
refuse({ ...goods1, number: '302', receiptIds: ['v9'] }, /quyết toán tạm ứng/, context([...stock, voucherDoc('v9', 'PN-9', '2026-12-21', A_CHAU, [M], { counterAccount: '141' })]));
assert.equal(nameUsedForTaxId(readInputInvoices(entries), '0101234567', 'Cty Á Châu'), A_CHAU);
assert.equal(nameUsedForTaxId(readInputInvoices(entries), '0101234567', A_CHAU.toUpperCase()), '');
// Phiếu nhập chưa lên sổ thì nhắc, không chặn.
const loose = voucherDoc('v8', 'PN-2026-0008', '2026-12-22', A_CHAU, [M]);
assert.match(plan({ ...goods1, number: '303', taxes: [{ rate: '10%', net: M, tax: 100 * K }], receiptIds: ['v8'] }, context([...stock, loose])).notices.join(), /PN-2026-0008 chưa có trên sổ cái/);
assert.deepEqual([...bookedReceiptIds(entries)].sort(), ['v1', 'v2', 'v3']);
// Chứng từ thật ghi tay có tham chiếu dòng thẻ kho cũng là đã lên sổ.
assert.deepEqual([...bookedReceiptIds([journal('2026-12-22', '', [{ debitAccount: '152', creditAccount: '331', amount: M, ref: 'mv-vc-abc-12-1' }])])], ['vc-abc-12']);

// --- Hóa đơn không có thuế, tiền hàng khớp: không bút toán, chỉ theo dõi; sổ cái không báo chứng từ hỏng ---
{
  const keep = entries;
  const none = save({ invoiceDate: '2026-12-20', series: 'C26MHK', number: '9', supplier: BAO_BI, taxId: '001090012345', taxes: [{ rate: 'KKKNT', net: 4 * M, tax: 0 }], receiptIds: ['v3'] });
  assert.deepEqual([none.kind, none.amount], ['INPUT_INVOICE', 0]);
  assert.equal(buildGeneralLedger(entries, 'MIG').issues.some((i) => i.code === 'BAD_JOURNAL'), false);
  assert.equal(receiptGaps(purchaseReceipts(stock), readInputInvoices(entries), DEC).length, 0);
  entries = keep;
}

// --- Phiếu chi ---
const cashPay = payment('2026-12-15', '1111', 6_480 * K, MINH_LONG);
const wrongName = payment('2026-12-26', '1121', 5 * M, 'Cty linh kien A Chau');
entries.push(cashPay, payment('2026-12-25', '1121', 80 * M, A_CHAU), wrongName);

// --- Công nợ phải trả từ sổ cái 331, đáp án tính tay ---
const ledger = buildGeneralLedger(entries, 'MIG');
const invoices = readInputInvoices(entries, 'MIG');
const report = buildPayables(ledger, DEC, { dueDates: dueDatesOf(invoices) });
const of = (name: string) => report.suppliers.find((s) => s.name === name)!;
// Á Châu: đầu 30; tăng 100 + 8 + 50 + 0,3 + 4,024 = 162,324; trả 80; cuối 112,324.
assert.deepEqual([of(A_CHAU).openingPayable, of(A_CHAU).increase, of(A_CHAU).decrease, of(A_CHAU).closingPayable], [30 * M, 162_324 * K, 80 * M, 112_324 * K]);
assert.equal(of(A_CHAU).lines.at(-1)!.balance, 112_324 * K);
// Trả 80 trừ 30 đầu kỳ, 8 thuế hóa đơn 101 và 42 của phiếu nhập 1 (ngày 05/12): còn 58 của phiếu nhập 1, rồi hóa đơn 102 (0,3 + 4,024), phiếu nhập 2.
assert.deepEqual(of(A_CHAU).openItems.map((i) => [i.voucherNo, i.amount]), [['PN-2026-0001', 58 * M], ['HDV-C26TAA-102', 4_324 * K], ['PN-2026-0002', 50 * M]]);
assert.deepEqual([of(KHUON).openingPrepaid, of(KHUON).closingPrepaid, of(KHUON).closingPayable], [10 * M, 10 * M, 0]);
assert.deepEqual([of(MINH_LONG).increase, of(MINH_LONG).decrease, of(MINH_LONG).closingPayable], [6_480 * K, 6_480 * K, 0]);
assert.equal(of(NHA_HANG).closingPayable, 3_240 * K);
assert.equal(of(BAO_BI).closingPayable, 4_720 * K); // 4 + 0,72
assert.deepEqual([of(NAM_PHAT).closingPayable, of(NAM_PHAT).buckets.NOT_DUE], [220 * M, 220 * M]);
assert.equal(of('Cty linh kien A Chau').closingPrepaid, 5 * M);
// Tổng phải trả 112,324 + 220 + 3,24 + 4,72 = 340,284; trả trước 10 + 5 = 15. Khớp mã 311, 132 của B01 và sổ cái.
assert.deepEqual([report.totals.closingPayable, report.totals.closingPrepaid], [340_284 * K, 15 * M]);
const b01 = buildFinancialReport(entries, 'MIG', DEC, 'Tháng 12/2026');
const code = (c: string) => b01.balanceSheet.rows.find((r) => r.code === c)!.current;
assert.deepEqual([code('311'), code('132')], [340_284 * K, 15 * M]);
assert.equal(-netOf(computeBalances(ledger, DEC), ['331']), 325_284 * K);

// Tuổi nợ ngày 10/01/2027: 05/12 là 36 ngày (50 + 8), 12/12 là 29 ngày (54,324). Ngày 15/02/2027 máy CNC quá hạn 15 ngày.
const jan = buildPayables(ledger, { from: '2027-01-01', to: '2027-01-10' }, { dueDates: dueDatesOf(invoices) }).suppliers.find((s) => s.name === A_CHAU)!;
assert.deepEqual([jan.openingPayable, jan.buckets.D31_60, jan.buckets.D0_30], [112_324 * K, 58 * M, 54_324 * K]);
const feb = buildPayables(ledger, { from: '2027-02-01', to: '2027-02-28' }, { asOf: '2027-02-15', dueDates: dueDatesOf(invoices) });
assert.deepEqual([feb.asOf, feb.suppliers.find((s) => s.name === NAM_PHAT)!.buckets.D0_30], ['2027-02-15', 220 * M]);
assert.deepEqual(['2026-12-31', '2027-01-01', '2027-01-31'].map((due) => payableBucket('2026-10-01', due, '2026-12-31')), ['NOT_DUE', 'NOT_DUE', 'NOT_DUE']);
assert.deepEqual(['2026-12-01', '2026-11-30', '2026-10-31', '2026-10-02', '2026-10-01'].map((d) => payableBucket(d, '', '2026-12-31')), ['D0_30', 'D31_60', 'D61_90', 'D61_90', 'D90']);

// --- Tên trên phiếu chi khác danh bạ: gợi ý đúng tên; sửa bằng trường partner thì công nợ gộp lại ---
const known = [A_CHAU, KHUON, BAO_BI, MINH_LONG];
assert.deepEqual(unknownPayees(ledger, DEC, known).map((u) => [u.docId, u.amount, u.suggestion]), [[wrongName.id, 5 * M, A_CHAU]]);
assert.equal(similarSupplier('Công ty Hoàn Toàn Khác', known), '');
const fixed = entries.map((e) => (e.id === wrongName.id ? ({ ...e, partner: A_CHAU } as StoredJournalDoc) : e));
const merged = buildPayables(buildGeneralLedger(fixed, 'MIG'), DEC);
assert.deepEqual([merged.totals.closingPayable, merged.totals.closingPrepaid], [335_284 * K, 10 * M]);

// --- Việc còn thiếu ---
const receipts = purchaseReceipts(stock);
assert.deepEqual(receiptGaps(receipts, invoices, DEC).map((g) => [g.receipt.code, g.remaining]), [['PN-2026-0003', 4 * M]]);
assert.deepEqual(invoiceGaps(entries, invoices, DEC.to).map((g) => [g.item.code, g.remaining]), [['HDV-C26TBB-55', 9 * M]]);
assert.deepEqual(paidWithoutInvoice(ledger, invoices, DEC.to).map((p) => [p.name, p.missing]), [[KHUON, 10 * M], ['Cty linh kien A Chau', 5 * M]]);

// --- Tiền mặt từ 5 triệu (từ 01/07/2025), trước đó 20 triệu; cộng các hóa đơn cùng người bán trong ngày ---
assert.deepEqual(cashPaidInvoices(ledger, invoices, DEC.to).map((c) => [c.item.code, c.amount, c.vouchers]), [['HDV-C26TML-7', 6_480 * K, [cashPay.code]]]);
assert.deepEqual([cashLimitOn('2025-06-30'), cashLimitOn('2025-07-01')], [20 * M, 5 * M]);
const small = { ...invoices.find((i) => i.id === hd5.id)!.invoice, total: 2 * M };
assert.equal(needsBankPayment(small), false);
assert.equal(needsBankPayment(small, [invoices.find((i) => i.id === hd5.id)!]), true); // 2.000.000 + 3.240.000

// --- Bảng kê mua vào khớp phát sinh Nợ 133 ---
// 10%: 200 + 40 = 240, thuế 24. 8%: 100 + 50,3 + 6 + 3 + 9 = 168,3, thuế 13,464, được khấu trừ 13,224.
const vat = buildInputVat(entries, ledger, DEC);
assert.deepEqual(vat.byRate, [
  { rate: '10%', net: 240 * M, tax: 24 * M, deductibleTax: 24 * M },
  { rate: '8%', net: 168_300 * K, tax: 13_464 * K, deductibleTax: 13_224 * K }
]);
assert.deepEqual([vat.deductibleTax, vat.ledgerDebit, vat.othersTotal, vat.difference], [37_224 * K, 37_224 * K, 0, 0]);
// Thuế ghi thẳng bằng phiếu chi: bảng kê không có, nêu riêng.
const direct = [...entries, payment('2026-12-29', '1111', 100 * K, 'Cửa hàng', '1331')];
const vat2 = buildInputVat(direct, buildGeneralLedger(direct, 'MIG'), DEC);
assert.deepEqual([vat2.ledgerDebit, vat2.othersTotal, vat2.difference], [37_324 * K, 100 * K, 0]);
assert.ok(purchaseIssues(direct, buildGeneralLedger(direct, 'MIG'), DEC).some((i) => i.code === 'INPUT_VAT_MANUAL' && i.amount === 100 * K));

// --- Khấu trừ cuối kỳ: đầu ra của kỳ 50 − 2 = 48; đầu vào 37,224 → 37,224 = 1331 17,224 + 1332 20 ---
const offset = buildVatOffset(ledger, DEC);
assert.deepEqual([offset.outputInPeriod, offset.output, offset.input, offset.amount], [48 * M, 48 * M, 37_224 * K, 37_224 * K]);
assert.deepEqual(offset.lines.map((l) => [l.debitAccount, l.creditAccount, l.amount]), [['3331', '1331', 17_224 * K], ['3331', '1332', 20 * M]]);
assert.ok(purchaseIssues(entries, ledger, DEC).some((i) => i.code === 'VAT_OFFSET_MISSING' && i.amount === 37_224 * K));
// Đầu ra của kỳ chỉ 20: khấu trừ 20, không đụng 8 triệu thuế tháng 11 chưa nộp.
const lowSales = entries.map((e) => (e.purpose === 'INVOICE' ? ({ ...e, lines: [{ debitAccount: '131', creditAccount: '3331', amount: 22 * M, partner: 'Khách A' }] } as StoredJournalDoc) : e));
assert.equal(buildVatOffset(buildGeneralLedger(lowSales, 'MIG'), DEC).amount, 20 * M);
// Thuế hàng nhập khẩu phải nộp bằng tiền, không khấu trừ vào đầu ra.
assert.ok(offset.lines.every((l) => l.debitAccount !== '33312'));
// Đầu ra ghi ở TK con 33311 thì ghi Nợ đúng 33311.
const sub = entries.map((e) => (e.purpose === 'INVOICE' ? ({ ...e, lines: (e.lines as StoredJournalLine[]).map((l) => (l.creditAccount === '3331' ? { ...l, creditAccount: '33311' } : l)) } as StoredJournalDoc) : e));
assert.ok(buildVatOffset(buildGeneralLedger(sub, 'MIG'), DEC).lines.some((l) => l.debitAccount === '33311'));

assert.equal(vatOffsetBlocked(entries, 'MIG', offset), '');
const offsetDoc = vatOffsetPayload(entries, 'MIG', offset, 'Tháng 12/2026', 'Kế toán') as unknown as StoredJournalDoc;
assert.deepEqual([offsetDoc.id, offsetDoc.purpose, offsetDoc.status, offsetDoc.entryDate], ['gj-vat-MIG-2026-12', VAT_OFFSET_PURPOSE, 'PENDING', '2026-12-31']);
assert.match(vatOffsetBlocked([...entries, offsetDoc], 'MIG', offset), /đang chờ duyệt/);
assert.equal(vatOffsetOverrun(ledger, offsetDoc), false);
const done = [...entries, { ...offsetDoc, status: 'APPROVED' } as StoredJournalDoc];
const doneLedger = buildGeneralLedger(done, 'MIG');
const after = buildVatOffset(doneLedger, DEC);
assert.deepEqual([after.amount, after.input, after.alreadyOffset], [0, 0, 37_224 * K]);
assert.match(vatOffsetBlocked(done, 'MIG', after), /đã khấu trừ xong/);
assert.equal(vatOffsetOverrun(doneLedger, offsetDoc), true, 'duyệt lần hai là khấu trừ quá');
// Còn phải nộp: 8 + 48 − 37,224 = 18,776 ở 3331 và 4 ở 33312. Duyệt đè lần hai thì 133 âm và báo lỗi.
assert.equal(-netOf(computeBalances(doneLedger, DEC), ['3331']), 22_776 * K);
assert.equal(purchaseIssues(done, doneLedger, DEC).some((i) => i.code === 'VAT_OFFSET_MISSING' || i.code === 'INPUT_VAT_NEGATIVE'), false);
const twice = [...done, { ...offsetDoc, id: 'gj-vat-MIG-2026-12-2', status: 'APPROVED' } as StoredJournalDoc];
assert.ok(purchaseIssues(twice, buildGeneralLedger(twice, 'MIG'), DEC).some((i) => i.code === 'INPUT_VAT_NEGATIVE' && i.amount === -37_224 * K));
// Bị từ chối thì lập lại được, id mới.
assert.equal(vatOffsetPayload([...entries, { ...offsetDoc, status: 'REJECTED' } as StoredJournalDoc], 'MIG', offset, '', 'x').id, 'gj-vat-MIG-2026-12-2');
// Tháng sau đã khấu trừ rồi mới lập cho tháng trước: không khấu trừ quá số còn lại.
const laterOffset = [...entries, journal('2027-01-31', 'Bán', [{ debitAccount: '131', creditAccount: '3331', amount: 30 * M, partner: 'Khách A' }]), journal('2027-01-31', 'Khấu trừ', [{ debitAccount: '3331', creditAccount: '1331', amount: 10 * M }], VAT_OFFSET_PURPOSE)];
assert.equal(buildVatOffset(buildGeneralLedger(laterOffset, 'MIG'), DEC).amount, 27_224 * K);
assert.equal(buildVatOffset(buildGeneralLedger(laterOffset, 'MIG'), { from: '2027-01-01', to: '2027-01-31' }).priorOpen, true);

// --- Gắn phiếu nhập về sau: hóa đơn 9.000.000, hàng về 8.500.000, lệch 500.000 ghi 632 ---
const pn4 = purchaseReceipts([voucherDoc('v4', 'PN-2027-0001', '2027-01-05', BAO_BI, [8_500 * K])]);
const item7 = () => readInputInvoices(entries, 'MIG').find((i) => i.id === hd7.id)!;
assert.equal(openGoods(item7(), entries), 9 * M);
const attachInput = { item: item7(), entries, receipts: pn4, differenceAccount: '632', entryDate: '2027-01-05', knownAccount: () => true, preparedBy: 'Kế toán' };
const undecided = planAttach({ ...attachInput, difference: '' });
assert.ok(!undecided.ok && /lệch 500\.000 đ/.test(undecided.error));
const attach = planAttach({ ...attachInput, difference: 'POST' });
assert.ok(attach.ok && attach.journal);
if (attach.ok && attach.journal && attach.update) {
  assert.deepEqual(short(attach.journal as unknown as StoredJournalDoc), ['632/331 500000']);
  assert.equal(attach.journal.id, `${hd7.id}-cl`);
  assert.deepEqual([attach.update.amount, attach.update.status, attach.update.lines], [hd7.amount, hd7.status, hd7.lines], 'gắn phiếu không đổi số tiền, trạng thái, bút toán');
  entries = [...entries.filter((e) => e.id !== hd7.id), attach.update as unknown as StoredJournalDoc, attach.journal as unknown as StoredJournalDoc];
}
assert.equal(openGoods(item7(), entries), 0);
// Chênh lệch bị Kế toán trưởng từ chối thì 500.000 lại hiện là chưa xử lý.
const refused = entries.map((e) => (e.id === `${hd7.id}-cl` ? ({ ...e, status: 'REJECTED' } as StoredJournalDoc) : e));
assert.equal(openGoods(item7(), refused), 500 * K);
// Phiếu nhập đã gắn đủ nên không còn phiếu để chọn: lập lại riêng phần lệch, id mới, không đụng hóa đơn.
const retry = planAttach({ ...attachInput, item: item7(), entries: refused, receipts: [], difference: 'POST' });
assert.ok(retry.ok && retry.journal && retry.update === null);
if (retry.ok && retry.journal) {
  assert.deepEqual([retry.journal.id, ...short(retry.journal as unknown as StoredJournalDoc)], [`${hd7.id}-cl-2`, '632/331 500000']);
  const again = [...refused, retry.journal as unknown as StoredJournalDoc];
  assert.equal(openGoods(item7(), again), 0);
  // Đã xử lý xong thì bấm lại không ghi lần hai.
  const twice = planAttach({ ...attachInput, item: item7(), entries: again, receipts: [], difference: 'POST' });
  assert.ok(!twice.ok && /không còn lệch/.test(twice.error));
}
// Hóa đơn chưa gắn phiếu nhập nào thì không ghi lệch suông.
assert.ok(!planAttach({ ...attachInput, receipts: [], difference: 'POST' }).ok);
// Gắn phiếu xong mà chứng từ chênh lệch chưa lưu được: phần lệch vẫn còn để lập lại, không có chứng từ thừa.
if (attach.ok && attach.update) assert.equal(openGoods(item7(), entries.filter((e) => e.id !== `${hd7.id}-cl`)), 500 * K);
// Hóa đơn thấp hơn phiếu nhập: 8.000.000 so với 8.500.000, ghi Nợ 331 Có 632.
{
  const low = { ...attachInput.item, invoice: { ...attachInput.item.invoice, net: 8 * M } };
  const down = planAttach({ ...attachInput, entries: [low.doc], item: low, difference: 'POST' });
  assert.ok(down.ok && down.journal);
  if (down.ok && down.journal) assert.deepEqual(short(down.journal as unknown as StoredJournalDoc), ['331/632 500000']);
}

// --- Một phiếu nhập hai hóa đơn: 4.000.000 = 1.500.000 + 2.500.000 ---
const part = { supplier: BAO_BI, taxId: '0313334445', series: 'C26TBB', receiptIds: ['v3'] };
save({ ...part, invoiceDate: '2026-12-21', number: '60', taxes: [{ rate: '8%', net: 1_500 * K, tax: 120 * K }], difference: 'PARTIAL' });
assert.deepEqual(receiptGaps(receipts, readInputInvoices(entries), DEC).map((g) => [g.covered, g.remaining]), [[1_500 * K, 2_500 * K]]);
const second = save({ ...part, invoiceDate: '2026-12-22', number: '61', taxes: [{ rate: '8%', net: 2_500 * K, tax: 200 * K }] });
assert.deepEqual(receiptGaps(receipts, readInputInvoices(entries), DEC), []);

// --- Bị từ chối thì nhập lại được với id mới, phiếu nhập được trả lại ---
entries = entries.map((e) => (e.id === second.id ? ({ ...e, status: 'REJECTED' } as StoredJournalDoc) : e));
assert.equal(findDuplicate(entries, readInputInvoices(entries).find((i) => i.id === second.id)!.invoice), undefined);
const again = save({ ...part, invoiceDate: '2026-12-22', number: '61', taxes: [{ rate: '8%', net: 2_500 * K, tax: 200 * K }] }, 'PENDING');
assert.equal(again.id, `${second.id}-2`);
assert.deepEqual(duplicateInvoices(readInputInvoices(entries)), []);
assert.equal(buildInputVat(entries, buildGeneralLedger(entries, 'MIG'), DEC).pending.length, 1);

// --- Duyệt, từ chối ở danh sách Chứng từ tổng hợp qua cùng kiểm tra với tab Mua hàng ---
{
  const book = () => buildGeneralLedger(entries, 'MIG');
  const offset = buildVatOffset(book(), DEC);
  const doc = (amount: number) =>
    ({ id: 'gj-vat-thu', kind: 'GENERAL_JOURNAL', purpose: 'VAT_OFFSET', status: 'PENDING', entity: 'MIG', entryDate: DEC.to, sourceRef: `${DEC.from}_${DEC.to}`, lines: [{ debitAccount: '33311', creditAccount: '1331', amount }] }) as unknown as StoredJournalDoc;
  assert.match(purchaseApprovalBlock(entries, doc(offset.amount + 1), book), /đã đổi từ lúc lập/);
  assert.equal(purchaseApprovalBlock(entries, doc(offset.amount), book), '');
  const invoice = { id: 'gj-hdv-a', kind: 'GENERAL_JOURNAL', purpose: 'INPUT_INVOICE', status: 'APPROVED' } as StoredJournalDoc;
  const diff = (id: string, status: string) => ({ id, kind: 'GENERAL_JOURNAL', purpose: 'INPUT_INVOICE_DIFF', status, sourceRef: 'gj-hdv-a' }) as StoredJournalDoc;
  const set = [invoice, diff('d1', 'PENDING'), diff('d2', 'APPROVED'), diff('d3', 'REJECTED'), { ...diff('d4', 'PENDING'), sourceRef: 'gj-hdv-b' }];
  assert.deepEqual(rejectedTogether(set, invoice).map((e) => e.id), ['d1', 'd2']);
  assert.deepEqual(rejectedTogether(set, set[1]), []);
  assert.equal(purchaseApprovalBlock(set, set[1], book), '');
  assert.match(purchaseApprovalBlock([{ ...invoice, status: 'REJECTED' }, set[1]], set[1], book), /đã bị từ chối/);
  assert.match(purchaseApprovalBlock(entries.map((e) => (e.id === second.id ? { ...e, status: 'APPROVED' } : e)), entries.find((e) => e.id === again.id)!, book), /đã có chứng từ khác/);
  assert.equal(purchaseApprovalBlock(entries, { id: 'x', kind: 'GENERAL_JOURNAL', purpose: 'MANUAL' } as StoredJournalDoc, () => assert.fail('không cần dựng sổ')), '');
}

// --- Kỳ 2025 theo Thông tư 200: cùng bút toán, ngưỡng tiền mặt cũ ---
const y25 = plan({ ...svc, invoiceDate: '2025-03-10', number: '8', costs: [{ account: '6417', amount: 6 * M, contractCode: '', note: '' }] }, context(stock, '2025-03-10'));
assert.deepEqual(y25.lines.map((l) => [l.debitAccount, l.amount]), [['6417', 6 * M], ['1331', 480 * K]]);
assert.equal(needsBankPayment(y25.invoice), false);

// --- Dữ liệu cũ thiếu trường vẫn đọc được; chứng từ tay không bị coi là hóa đơn ---
const old = readInputInvoices([{ id: 'gj-x', kind: 'GENERAL_JOURNAL', purpose: 'INPUT_INVOICE', status: 'APPROVED', inputInvoice: {} } as unknown as StoredJournalDoc, { id: 'gj-y', kind: 'GENERAL_JOURNAL', purpose: 'INPUT_INVOICE', status: 'APPROVED' } as StoredJournalDoc]);
assert.deepEqual([old.length, old[0].invoice.kind, old[0].invoice.net, old[0].entity], [1, 'SERVICE', 0, 'MIG']);

// --- Excel mở được, có dòng tổng ---
void (async () => {
  const { Workbook } = await import('exceljs').then((m) => (m as unknown as { default?: typeof m }).default || m);
  const text = async (bytes: Uint8Array) => {
    const book = new Workbook();
    await book.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    return book.worksheets.map((s) => JSON.stringify(s.getSheetValues())).join('\n');
  };
  const ap = await text(await buildPayablesXlsx(report, 'MIG', 'Tháng 12/2026'));
  assert.ok(ap.includes('340284000') && ap.includes('15000000') && ap.includes('PN-2026-0001'));
  const list = await text(await buildInputVatXlsx(vat, 'MIG', 'Tháng 12/2026'));
  assert.ok(list.includes('37224000') && list.includes('0309876543-001') && list.includes('C26TAA'));
  console.log('purchase.test: ok');
})();
