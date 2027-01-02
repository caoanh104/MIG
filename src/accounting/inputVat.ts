/**
 * Bảng kê hóa đơn mua vào trong kỳ (khớp phát sinh Nợ TK 133 trên sổ cái) và bút toán khấu trừ thuế GTGT cuối kỳ
 * Nợ 3331 (33311) / Có 133.
 */
import { entryDateIso } from './bankLedger';
import { TAX_RATES, type TaxRate } from './eInvoice';
import { computeBalances, netOf, parseJournalLines, type GeneralLedger, type JournalLine, type StoredJournalDoc, type StoredJournalLine } from './generalLedger';
import { freeDocId, IMPORT_VAT_ACCOUNT, isLiveInvoice, readInputInvoices, type StoredInputInvoice } from './inputInvoice';
import { journalPayload } from './journalDocs';
import { asCompanyEntity } from './posting';
import type { CompanyEntity, DateRange } from './types';

export const VAT_OFFSET_PURPOSE = 'VAT_OFFSET';
const INPUT_VAT = '133';
const OUTPUT_VAT = '3331';

export interface InputVatRow {
  item: StoredInputInvoice;
  rate: TaxRate;
  net: number;
  tax: number;
  /** Thuế được khấu trừ của dòng này (0 khi không được khấu trừ). */
  deductibleTax: number;
}

export interface InputVatLedger {
  period: DateRange;
  rows: InputVatRow[];
  byRate: Array<{ rate: TaxRate; net: number; tax: number; deductibleTax: number }>;
  net: number;
  tax: number;
  deductibleTax: number;
  /** Phát sinh Nợ 133 trên sổ cái trong kỳ. */
  ledgerDebit: number;
  /** Nợ 133 không đi từ hóa đơn đầu vào (phiếu chi, chứng từ tổng hợp ghi tay). */
  others: JournalLine[];
  othersTotal: number;
  /** ledgerDebit − (bảng kê + ghi tay). Khác 0 là bút toán của hóa đơn bị sửa. */
  difference: number;
  /** Hóa đơn hạch toán trong kỳ chưa duyệt, chưa vào sổ. */
  pending: StoredInputInvoice[];
}

export function buildInputVat(entries: readonly StoredJournalDoc[], ledger: GeneralLedger, period: DateRange): InputVatLedger {
  const invoices = readInputInvoices(entries, ledger.entity).filter(isLiveInvoice);
  const start = ledger.opening?.date || '';
  const inPeriod = (date: string) => date >= period.from && date <= period.to && date >= start;
  const rows: InputVatRow[] = [];
  const pending: StoredInputInvoice[] = [];
  const groups = new Map<TaxRate, { rate: TaxRate; net: number; tax: number; deductibleTax: number }>();
  for (const item of invoices) {
    if (!inPeriod(item.entryDate) || item.invoice.waiting) continue;
    if (item.status !== 'APPROVED') {
      pending.push(item);
      continue;
    }
    for (const part of item.invoice.taxes) {
      const row = { item, ...part, deductibleTax: item.invoice.deductible ? part.tax : 0 };
      rows.push(row);
      const g = groups.get(part.rate) || { rate: part.rate, net: 0, tax: 0, deductibleTax: 0 };
      g.net += row.net;
      g.tax += row.tax;
      g.deductibleTax += row.deductibleTax;
      groups.set(part.rate, g);
    }
  }
  rows.sort((a, b) => a.item.invoice.invoiceDate.localeCompare(b.item.invoice.invoiceDate) || a.item.code.localeCompare(b.item.code, 'vi'));
  const ids = new Set(invoices.map((item) => item.id));
  const debits = ledger.lines.filter((l) => inPeriod(l.date) && l.debitAccount.startsWith(INPUT_VAT) && !l.creditAccount.startsWith(INPUT_VAT));
  const others = debits.filter((l) => !ids.has(l.docId));
  const byRate = TAX_RATES.filter((rate) => groups.has(rate)).map((rate) => groups.get(rate)!);
  const sum = (pick: (g: { net: number; tax: number; deductibleTax: number }) => number) => byRate.reduce((s, g) => s + pick(g), 0);
  const ledgerDebit = debits.reduce((s, l) => s + l.amount, 0);
  const othersTotal = others.reduce((s, l) => s + l.amount, 0);
  const deductibleTax = sum((g) => g.deductibleTax);
  return { period, rows, byRate, net: sum((g) => g.net), tax: sum((g) => g.tax), deductibleTax, ledgerDebit, others, othersTotal, difference: ledgerDebit - deductibleTax - othersTotal, pending };
}

// ---------------------------------------------------------------------------
// Khấu trừ cuối kỳ
// ---------------------------------------------------------------------------

const isOutput = (code: string) => code.startsWith(OUTPUT_VAT) && !code.startsWith(IMPORT_VAT_ACCOUNT);
const isInput = (code: string) => code.startsWith(INPUT_VAT);

export interface VatOffset {
  period: DateRange;
  /** Thuế đầu ra phát sinh trong kỳ (đã trừ hàng trả lại, giảm giá). */
  outputInPeriod: number;
  /** Đã khấu trừ trong kỳ. */
  alreadyOffset: number;
  /** Thuế đầu ra của kỳ còn phải nộp. Thuế các kỳ trước chưa nộp không khấu trừ bằng hóa đơn kỳ này. */
  output: number;
  /** Thuế đầu vào còn được khấu trừ, gồm số kỳ trước chuyển sang. */
  input: number;
  /** Số nhỏ hơn giữa hai số trên. */
  amount: number;
  lines: StoredJournalLine[];
  /** Đầu kỳ vẫn còn cả thuế đầu ra lẫn đầu vào: kỳ trước chưa lập bút toán khấu trừ. */
  priorOpen: boolean;
}

function sideBalances(ledger: GeneralLedger, date: string, pick: (code: string) => boolean, sign: 1 | -1): Array<[string, number]> {
  return [...computeBalances(ledger, { from: date, to: date }).leaves.values()]
    .filter((n) => pick(n.code) && sign * n.closing > 0)
    .map((n): [string, number] => [n.code, sign * n.closing])
    .sort(([a], [b]) => a.localeCompare(b));
}

function netSide(ledger: GeneralLedger, date: string, pick: (code: string) => boolean): number {
  let total = 0;
  for (const n of computeBalances(ledger, { from: date, to: date }).leaves.values()) if (pick(n.code)) total += n.closing;
  return total;
}

export function buildVatOffset(ledger: GeneralLedger, period: DateRange): VatOffset {
  const start = ledger.opening?.date || '';
  let outputInPeriod = 0;
  let alreadyOffset = 0;
  // Các lần khấu trừ sau kỳ này đã dùng bớt số dư: xét cả số dư tại những ngày đó để không khấu trừ quá.
  const days = new Set([period.to]);
  for (const line of ledger.lines) {
    if (start && line.date < start) continue;
    const offset = isOutput(line.debitAccount) && isInput(line.creditAccount);
    if (offset && line.date > period.to) days.add(line.date);
    if (line.date < period.from || line.date > period.to) continue;
    if (offset) alreadyOffset += line.amount;
    else if (isOutput(line.creditAccount) && !isOutput(line.debitAccount) && !isInput(line.debitAccount)) outputInPeriod += line.amount;
    // Nộp thuế bằng tiền không làm giảm thuế đầu ra của kỳ; hàng trả lại, giảm giá thì có.
    else if (isOutput(line.debitAccount) && !isOutput(line.creditAccount) && !/^11[123]/.test(line.creditAccount)) outputInPeriod -= line.amount;
  }
  let owed = Infinity;
  let input = Infinity;
  for (const day of days) {
    owed = Math.min(owed, -netSide(ledger, day, isOutput));
    input = Math.min(input, netSide(ledger, day, isInput));
  }
  const output = Math.max(0, Math.min(owed, outputInPeriod - alreadyOffset));
  input = Math.max(0, input);
  const amount = Math.min(output, input);
  const lines: StoredJournalLine[] = [];
  const debits = sideBalances(ledger, period.to, isOutput, -1);
  const credits = sideBalances(ledger, period.to, isInput, 1);
  let left = amount;
  for (let d = 0, c = 0; left > 0 && d < debits.length && c < credits.length; ) {
    const part = Math.min(left, debits[d][1], credits[c][1]);
    lines.push({ debitAccount: debits[d][0], creditAccount: credits[c][0], amount: part, note: 'Khấu trừ thuế GTGT đầu vào với thuế đầu ra' });
    left -= part;
    debits[d][1] -= part;
    credits[c][1] -= part;
    if (!debits[d][1]) d += 1;
    if (!credits[c][1]) c += 1;
  }
  const opening = computeBalances(ledger, { from: period.from, to: period.from });
  const openInput = netOf(opening, [INPUT_VAT], 'opening');
  const openOutput = -(netOf(opening, [OUTPUT_VAT], 'opening') - netOf(opening, [IMPORT_VAT_ACCOUNT], 'opening'));
  return { period, outputInPeriod, alreadyOffset, output, input, amount, lines, priorOpen: openInput > 0 && openOutput > 0 };
}

/** Các bút toán khấu trừ của pháp nhân có ngày trong kỳ (kể cả chờ duyệt, bị từ chối). */
export function vatOffsetDocs(entries: readonly StoredJournalDoc[], entity: CompanyEntity, period: DateRange): StoredJournalDoc[] {
  return entries.filter((e) => {
    const date = entryDateIso(e) || '';
    return e.purpose === VAT_OFFSET_PURPOSE && asCompanyEntity(e.entity) === entity && date >= period.from && date <= period.to;
  });
}

/** Lý do chưa lập được bút toán khấu trừ; '' nếu lập được. */
export function vatOffsetBlocked(entries: readonly StoredJournalDoc[], entity: CompanyEntity, offset: VatOffset): string {
  const waiting = entries.find(
    (e) => e.purpose === VAT_OFFSET_PURPOSE && asCompanyEntity(e.entity) === entity && e.status !== 'APPROVED' && e.status !== 'REJECTED'
  );
  if (waiting) return `Bút toán khấu trừ thuế ${waiting.code || ''} đang chờ duyệt. Duyệt hoặc từ chối trước khi lập thêm.`;
  if (offset.amount > 0) return '';
  if (offset.alreadyOffset > 0) return 'Kỳ này đã khấu trừ xong, không còn số cần lập.';
  if (!(offset.output > 0)) return 'Kỳ này không có thuế đầu ra còn phải nộp, thuế đầu vào chuyển sang kỳ sau.';
  return 'Không còn thuế đầu vào được khấu trừ trên sổ.';
}

/** Chứng từ khấu trừ của kỳ. Id cố định theo tháng cuối kỳ; bản trước đã duyệt hoặc bị từ chối thì thêm số thứ tự. */
export function vatOffsetPayload(entries: readonly StoredJournalDoc[], entity: CompanyEntity, offset: VatOffset, label: string, preparedBy: string): { id: string } & Record<string, unknown> {
  const month = offset.period.to.slice(0, 7);
  const id = freeDocId(entries, `gj-vat-${entity}-${month}`);
  const code = `KT-GTGT-${month}${id.slice(`gj-vat-${entity}-${month}`.length)}`;
  return {
    ...journalPayload({ entity, date: offset.period.to, note: `Khấu trừ thuế GTGT ${label}`, lines: offset.lines, purpose: VAT_OFFSET_PURPOSE, sourceRef: `${offset.period.from}_${offset.period.to}`, preparedBy }),
    id,
    code,
    entryCode: code
  };
}

/** Duyệt bút toán này có làm khấu trừ quá số còn lại không (chứng từ trong kỳ đã đổi từ lúc lập). */
export function vatOffsetOverrun(ledger: GeneralLedger, doc: StoredJournalDoc): boolean {
  const match = /^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/.exec(doc.sourceRef || '');
  const to = entryDateIso(doc) || '';
  const period = match ? { from: match[1], to: match[2] } : { from: `${to.slice(0, 7)}-01`, to };
  const amount = parseJournalLines(doc.lines).reduce((s, l) => s + (Number(l.amount) || 0), 0);
  return amount > buildVatOffset(ledger, period).amount;
}
