/**
 * Việc còn thiếu của phần mua hàng: phiếu nhập chưa có hóa đơn, hóa đơn chưa có phiếu nhập, đã trả tiền mà chưa có hóa đơn,
 * hóa đơn lớn trả bằng tiền mặt. Và cảnh báo mua hàng, thuế đầu vào cho phần kiểm tra của báo cáo tài chính.
 */
import { viFromIso } from './bankCatalogue';
import { computeBalances, netOf, parseJournalLines, partnerKey, type GeneralLedger, type LedgerIssue, type StoredJournalDoc } from './generalLedger';
import { invoiceKey, invoiceLabel, isEnteredInvoice, isLiveInvoice, openGoods, readInputInvoices, receiptCoverage, PAYABLE_ACCOUNT, type PurchaseReceipt, type StoredInputInvoice } from './inputInvoice';
import { buildInputVat, buildVatOffset } from './inputVat';
import type { DateRange } from './types';

const fmt = (n: number) => n.toLocaleString('vi-VN');

/** Từ 01/07/2025 (Luật Thuế GTGT 2024, Nghị định 181/2025/NĐ-CP): từ 5 triệu đồng gồm thuế; trước đó 20 triệu đồng. */
export function cashLimitOn(invoiceDate: string): number {
  return invoiceDate >= '2025-07-01' ? 5_000_000 : 20_000_000;
}

/** Hóa đơn tới mức phải trả qua ngân hàng mới được khấu trừ. Nhiều hóa đơn của một người bán trong cùng ngày thì cộng lại. */
export function needsBankPayment(invoice: Pick<StoredInputInvoice['invoice'], 'kind' | 'taxId' | 'supplier' | 'invoiceDate' | 'total'>, others: readonly StoredInputInvoice[] = []): boolean {
  if (invoice.kind === 'IMPORT') return false;
  const sameDay = others
    .filter((o) => o.invoice.kind !== 'IMPORT' && o.invoice.invoiceDate === invoice.invoiceDate && (o.invoice.taxId && invoice.taxId ? o.invoice.taxId === invoice.taxId : partnerKey(o.invoice.supplier) === partnerKey(invoice.supplier)))
    .reduce((s, o) => s + o.invoice.total, 0);
  return invoice.total + sameDay >= cashLimitOn(invoice.invoiceDate);
}

export interface ReceiptGap {
  receipt: PurchaseReceipt;
  covered: number;
  /** Tiền hàng chưa có hóa đơn. Âm: phiếu nhập đã giảm giá trị sau khi gắn hóa đơn. */
  remaining: number;
  /** Đã có hóa đơn nhập vào nhưng đang chờ sửa phiếu nhập. */
  waitingInvoice: string;
}

export interface InvoiceGap {
  item: StoredInputInvoice;
  /** Tiền hàng trên hóa đơn chưa có phiếu nhập. */
  remaining: number;
}

export interface PaidGap {
  key: string;
  name: string;
  paid: number;
  invoiced: number;
  missing: number;
  /** Nợ 331 đã ghi bằng chứng từ tổng hợp tay, không có số hóa đơn. */
  manual: number;
  vouchers: string[];
}

export interface CashPaid {
  item: StoredInputInvoice;
  amount: number;
  vouchers: string[];
}

function startOf(ledger: GeneralLedger): string {
  return ledger.opening?.date || '';
}

export function receiptGaps(receipts: readonly PurchaseReceipt[], invoices: readonly StoredInputInvoice[], range: { from: string; to: string }): ReceiptGap[] {
  const coverage = receiptCoverage(invoices);
  const waiting = new Map<string, string>();
  for (const item of invoices) {
    if (isLiveInvoice(item) && item.invoice.waiting) for (const link of item.invoice.receipts) waiting.set(link.id, invoiceLabel(item.invoice));
  }
  return receipts
    .filter((r) => r.date >= range.from && r.date <= range.to)
    .map((receipt) => {
      const covered = coverage.get(receipt.id) || 0;
      return { receipt, covered, remaining: receipt.total - covered, waitingInvoice: waiting.get(receipt.id) || '' };
    })
    .filter((gap) => gap.remaining !== 0);
}

export function invoiceGaps(entries: readonly StoredJournalDoc[], invoices: readonly StoredInputInvoice[], to: string): InvoiceGap[] {
  return invoices
    .filter((item) => isEnteredInvoice(item) && item.invoice.kind === 'GOODS' && item.entryDate <= to)
    .map((item) => ({ item, remaining: openGoods(item, entries) }))
    .filter((gap) => gap.remaining !== 0);
}

/**
 * Đã trả người bán nhiều hơn hóa đơn đã nhập, tính đến ngày `to`. Nợ đầu kỳ coi như đã có hóa đơn;
 * tiền trả trước đầu kỳ coi như chưa có.
 */
export function paidWithoutInvoice(ledger: GeneralLedger, invoices: readonly StoredInputInvoice[], to: string): PaidGap[] {
  const rows = new Map<string, PaidGap>();
  const row = (name: string) => {
    const key = partnerKey(name);
    const found = rows.get(key) || { key, name: name || '(Chưa ghi nhà cung cấp)', paid: 0, invoiced: 0, missing: 0, manual: 0, vouchers: [] };
    rows.set(key, found);
    return found;
  };
  const start = startOf(ledger);
  if (ledger.opening && start <= to) {
    for (const line of ledger.opening.lines) {
      if (!line.account.startsWith(PAYABLE_ACCOUNT)) continue;
      const r = row(line.partner);
      r.paid += line.debit;
      r.invoiced += line.credit;
      if (line.debit) r.vouchers.push('Trả trước đầu kỳ');
    }
  }
  for (const line of ledger.lines) {
    if (line.date > to || line.date < start) continue;
    if (line.source === 'VOUCHER' && line.debitAccount.startsWith(PAYABLE_ACCOUNT)) {
      const r = row(line.partner);
      r.paid += line.amount;
      r.vouchers.push(line.voucherNo);
    }
    if (line.source === 'GENERAL' && line.purpose === 'MANUAL' && line.creditAccount.startsWith(PAYABLE_ACCOUNT)) row(line.partner).manual += line.amount;
  }
  for (const item of invoices) {
    if (!isEnteredInvoice(item) || item.entryDate > to || item.entryDate < start) continue;
    row(item.invoice.supplier).invoiced += item.invoice.kind === 'IMPORT' ? item.invoice.receipts.reduce((s, r) => s + r.amount, 0) : item.invoice.total;
  }
  return [...rows.values()]
    .map((r) => ({ ...r, missing: r.paid - r.invoiced }))
    .filter((r) => r.missing > 0 && r.paid > 0)
    .sort((a, b) => b.missing - a.missing);
}

/**
 * Hóa đơn lớn có phần trả bằng tiền mặt. Phiếu chi không ghi trả cho hóa đơn nào nên ghép theo số tiền đúng bằng
 * hóa đơn trước, còn lại trừ vào hóa đơn cũ nhất.
 */
export function cashPaidInvoices(ledger: GeneralLedger, invoices: readonly StoredInputInvoice[], to: string): CashPaid[] {
  const start = startOf(ledger);
  const live = invoices.filter((i) => isEnteredInvoice(i) && i.invoice.kind !== 'IMPORT' && i.entryDate <= to);
  const suppliers = new Set(live.map((i) => partnerKey(i.invoice.supplier)));
  const out: CashPaid[] = [];
  for (const key of suppliers) {
    const openingDebt = (ledger.opening?.lines || []).filter((l) => l.account.startsWith(PAYABLE_ACCOUNT) && partnerKey(l.partner) === key).reduce((s, l) => s + l.credit, 0);
    const own = live.filter((i) => partnerKey(i.invoice.supplier) === key).sort((a, b) => a.invoice.invoiceDate.localeCompare(b.invoice.invoiceDate) || a.code.localeCompare(b.code, 'vi'));
    const slots: Array<{ item: StoredInputInvoice | null; left: number; cash: number; vouchers: string[] }> = [
      { item: null, left: openingDebt, cash: 0, vouchers: [] },
      ...own.map((item) => ({ item, left: item.invoice.total, cash: 0, vouchers: [] as string[] }))
    ];
    const payments = ledger.lines
      .filter((l) => l.source === 'VOUCHER' && l.debitAccount.startsWith(PAYABLE_ACCOUNT) && partnerKey(l.partner) === key && l.date >= start && l.date <= to)
      .map((l) => ({ amount: l.amount, cash: l.creditAccount.startsWith('111'), no: l.voucherNo }));
    const pay = (slot: (typeof slots)[number], payment: (typeof payments)[number]) => {
      const part = Math.min(slot.left, payment.amount);
      slot.left -= part;
      payment.amount -= part;
      if (part && payment.cash) {
        slot.cash += part;
        slot.vouchers.push(payment.no);
      }
    };
    for (const payment of payments) {
      const exact = slots.find((slot) => slot.item && slot.left === payment.amount && slot.left === slot.item.invoice.total);
      if (exact) pay(exact, payment);
    }
    for (const payment of payments) for (const slot of slots) if (payment.amount > 0) pay(slot, payment);
    for (const slot of slots) {
      if (slot.item && slot.cash > 0 && needsBankPayment(slot.item.invoice, own.filter((o) => o.id !== slot.item!.id))) {
        out.push({ item: slot.item, amount: slot.cash, vouchers: slot.vouchers });
      }
    }
  }
  return out;
}

/** Hai hóa đơn còn hiệu lực trùng người bán, ký hiệu, số. */
export function duplicateInvoices(invoices: readonly StoredInputInvoice[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const item of invoices) {
    if (!isEnteredInvoice(item)) continue;
    const key = invoiceKey(item.invoice);
    if (seen.has(key)) dup.add(`${invoiceLabel(item.invoice)} của ${item.invoice.supplier}`);
    seen.add(key);
  }
  return [...dup];
}

/** Cảnh báo cho phần kiểm tra của báo cáo tài chính. Chỉ dùng chứng từ trên sổ (gồm chứng từ kho tự sinh). */
export function purchaseIssues(entries: readonly StoredJournalDoc[], ledger: GeneralLedger, period: DateRange): LedgerIssue[] {
  const issues: LedgerIssue[] = [];
  const invoices = readInputInvoices(entries, ledger.entity);
  const input = netOf(computeBalances(ledger, period), ['133']);
  if (input < 0) {
    issues.push({
      level: 'error',
      code: 'INPUT_VAT_NEGATIVE',
      message: `Thuế GTGT được khấu trừ (TK 133) âm ${fmt(-input)} đ cuối kỳ: đã khấu trừ nhiều hơn thuế đầu vào trên sổ. Xem tab Mua hàng, phải trả, mục Thuế GTGT mua vào.`,
      amount: input
    });
  }
  const offset = buildVatOffset(ledger, period);
  if (offset.amount > 0) {
    issues.push({
      level: 'warning',
      code: 'VAT_OFFSET_MISSING',
      message: `Chưa lập bút toán khấu trừ thuế GTGT ${fmt(offset.amount)} đ của kỳ này: thuế phải nộp và thuế được khấu trừ đang cùng bị cao. Vào tab Mua hàng, phải trả, mục Thuế GTGT mua vào.`,
      amount: offset.amount
    });
  }
  for (const text of duplicateInvoices(invoices)) {
    issues.push({ level: 'error', code: 'INPUT_INVOICE_DUPLICATE', message: `Hóa đơn đầu vào ${text} đang có hai chứng từ. Từ chối hoặc hủy ghi sổ một chứng từ.` });
  }
  if (invoices.some(isLiveInvoice)) {
    const vat = buildInputVat(entries, ledger, period);
    if (vat.othersTotal) {
      issues.push({
        level: 'info',
        code: 'INPUT_VAT_MANUAL',
        message: `${fmt(vat.othersTotal)} đ thuế đầu vào (Nợ 133) ghi thẳng bằng phiếu chi hoặc chứng từ tổng hợp, chưa có trên bảng kê hóa đơn mua vào.`,
        count: vat.others.length,
        amount: vat.othersTotal
      });
    }
    if (vat.difference) {
      issues.push({
        level: 'error',
        code: 'INPUT_VAT_MISMATCH',
        message: `Bảng kê hóa đơn mua vào lệch ${fmt(vat.difference)} đ so với phát sinh Nợ 133. Có hóa đơn đầu vào bị sửa bút toán.`,
        amount: vat.difference
      });
    }
  }
  const coverage = receiptCoverage(invoices);
  const start = startOf(ledger);
  let missing = 0;
  let missingAmount = 0;
  for (const entry of entries) {
    if (entry.purpose !== 'STOCK' || entry.status !== 'APPROVED' || entry.entity !== ledger.entity) continue;
    const date = entry.entryDate || '';
    if (date < start || date > period.to) continue;
    const bought = parseJournalLines(entry.lines).reduce((s, l) => s + (l.creditAccount?.startsWith(PAYABLE_ACCOUNT) ? Number(l.amount) || 0 : 0), 0);
    const left = bought - (coverage.get(entry.sourceRef || '') || 0);
    if (bought && left > 0) {
      missing += 1;
      missingAmount += left;
    }
  }
  if (missing) {
    issues.push({
      level: 'info',
      code: 'RECEIPT_NO_INVOICE',
      message: `${missing} phiếu nhập mua (${fmt(missingAmount)} đ tiền hàng) chưa có hóa đơn đầu vào đến ngày ${viFromIso(period.to)}.`,
      count: missing,
      amount: missingAmount
    });
  }
  const cash = cashPaidInvoices(ledger, invoices, period.to);
  if (cash.length) {
    issues.push({
      level: 'warning',
      code: 'CASH_LARGE_INVOICE',
      message: `${cash.length} hóa đơn đầu vào từ mức phải chuyển khoản trở lên có phần trả bằng tiền mặt (${cash
        .slice(0, 3)
        .map((c) => invoiceLabel(c.item.invoice))
        .join(', ')}${cash.length > 3 ? '…' : ''}): phần thuế này có thể không được khấu trừ.`,
      count: cash.length,
      amount: cash.reduce((s, c) => s + c.amount, 0)
    });
  }
  return issues;
}
