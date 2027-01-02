/**
 * Tiền trả nhà cung cấp qua TK 331 để mua tài sản cố định thuộc mã 21 của B03, không phải mã 02.
 *
 * Chỉ tách khi chắc chắn từ sổ: đến cuối kỳ, mọi phát sinh Có 331 của đúng đối tượng đó đều đối ứng 211, 212, 213, 217,
 * 241 (kèm thuế GTGT 133), và đối tượng không có nợ cũ trong số dư đầu kỳ. Khi đó số đã trả, tính từ đầu sổ, được xếp mã 21
 * cho đến khi đủ giá mua sau khi trừ phần giảm không qua tiền (trả lại, chiết khấu, bù trừ công nợ). Đối tượng vừa bán tài sản vừa bán hàng, không ghi tên, có nợ đầu kỳ, hoặc phần trả quá giá mua
 * thì để nguyên mã 02 và báo ra.
 */
import { isCashAccount, partnerKey, type GeneralLedger, type JournalLine } from './generalLedger';
import type { DateRange } from './types';

const CAPITAL = ['211', '212', '213', '217', '241'];

export interface SupplierPaymentDoubt {
  partner: string;
  amount: number;
}

const startsWithAny = (code: string, prefixes: readonly string[]) => prefixes.some((prefix) => code.startsWith(prefix));

export function splitSupplierPayments(
  ledger: GeneralLedger,
  period: DateRange
): { capital: Map<JournalLine, number>; doubts: SupplierPaymentDoubt[] } {
  const start = ledger.opening?.date || '';
  const lines = ledger.lines.filter((line) => line.date <= period.to && line.date >= start);
  const bought = new Map<string, { capital: number; vat: number; other: boolean }>();
  for (const line of lines) {
    if (!line.creditAccount.startsWith('331')) continue;
    const key = partnerKey(line.partner);
    const item = bought.get(key) || { capital: 0, vat: 0, other: false };
    if (startsWithAny(line.debitAccount, CAPITAL)) item.capital += line.amount;
    else if (line.debitAccount.startsWith('133')) item.vat += line.amount;
    else item.other = true;
    bought.set(key, item);
  }
  for (const line of ledger.opening?.lines || []) {
    const item = line.account.startsWith('331') && line.credit ? bought.get(partnerKey(line.partner)) : undefined;
    if (item) item.other = true;
  }
  const reduced = new Map<string, number>();
  for (const line of lines) {
    if (!line.debitAccount.startsWith('331') || line.creditAccount.startsWith('331') || isCashAccount(line.creditAccount)) continue;
    const key = partnerKey(line.partner);
    reduced.set(key, (reduced.get(key) || 0) + line.amount);
  }
  const left = new Map<string, number>();
  for (const [key, item] of bought) {
    if (item.capital) left.set(key, key && !item.other ? Math.max(0, item.capital + item.vat - (reduced.get(key) || 0)) : 0);
  }

  const capital = new Map<JournalLine, number>();
  const doubts = new Map<string, SupplierPaymentDoubt>();
  for (const line of lines) {
    if (!line.debitAccount.startsWith('331') || !isCashAccount(line.creditAccount)) continue;
    const key = partnerKey(line.partner);
    const rest = left.get(key);
    if (rest === undefined) continue;
    const part = Math.min(rest, line.amount);
    left.set(key, rest - part);
    if (line.date < period.from) continue;
    if (part) capital.set(line, part);
    if (line.amount > part) {
      const doubt = doubts.get(key) || { partner: line.partner, amount: 0 };
      doubt.amount += line.amount - part;
      doubts.set(key, doubt);
    }
  }
  return { capital, doubts: [...doubts.values()] };
}
