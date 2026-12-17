/**
 * Tạo chứng từ kế toán tổng hợp và số dư đầu kỳ để ghi vào `erp_finance_entries` (collection sẵn có).
 * Kế toán viên lập ở trạng thái PENDING; Kế toán trưởng / Ban TGĐ duyệt thành APPROVED thì mới vào sổ.
 */
import { viFromIso } from './bankCatalogue';
import {
  GENERAL_JOURNAL_KIND,
  OPENING_BALANCE_KIND,
  openingDocId,
  openingTotals,
  type OpeningLine,
  type StoredJournalLine
} from './generalLedger';
import type { CompanyEntity } from './types';

export interface JournalDocInput {
  entity: CompanyEntity;
  /** YYYY-MM-DD */
  date: string;
  note: string;
  lines: readonly StoredJournalLine[];
  purpose?: string;
  sourceRef?: string;
  preparedBy: string;
  now?: number;
}

export function journalTotal(lines: readonly { amount?: number }[]): number {
  return lines.reduce((sum, line) => sum + Math.max(0, Math.round(Number(line.amount) || 0)), 0);
}

export function journalCode(date: string, now = Date.now()): string {
  return `TH-${date.slice(0, 4)}-${now.toString(36).toUpperCase()}`.slice(0, 64);
}

function cleanLine(line: StoredJournalLine): StoredJournalLine {
  const out: StoredJournalLine = {
    debitAccount: (line.debitAccount || '').trim(),
    creditAccount: (line.creditAccount || '').trim(),
    amount: Math.round(Number(line.amount) || 0)
  };
  if (line.partner?.trim()) out.partner = line.partner.trim().slice(0, 300);
  if (line.contractCode?.trim()) out.contractCode = line.contractCode.trim().slice(0, 64);
  if (line.note?.trim()) out.note = line.note.trim().slice(0, 500);
  if (line.ref?.trim()) out.ref = line.ref.trim().slice(0, 120);
  return out;
}

export function journalPayload(input: JournalDocInput): { id: string } & Record<string, unknown> {
  const now = input.now ?? Date.now();
  const code = journalCode(input.date, now);
  const lines = input.lines.map(cleanLine);
  return {
    id: `gj-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    kind: GENERAL_JOURNAL_KIND,
    code,
    entryCode: code,
    entity: input.entity,
    entryDate: input.date,
    date: viFromIso(input.date),
    note: input.note.trim().slice(0, 2000),
    lines,
    amount: journalTotal(lines),
    status: 'PENDING',
    purpose: input.purpose || 'MANUAL',
    sourceRef: (input.sourceRef || '').slice(0, 200),
    preparedBy: input.preparedBy.slice(0, 200),
    approvedBy: ''
  };
}

export function openingPayload(input: {
  entity: CompanyEntity;
  date: string;
  lines: readonly OpeningLine[];
  preparedBy: string;
}): { id: string } & Record<string, unknown> {
  const id = openingDocId(input.entity);
  const lines = input.lines
    .filter((line) => line.account.trim() && (line.debit || line.credit))
    .map((line) => {
      const row: Record<string, unknown> = {
        account: line.account.trim(),
        debit: Math.max(0, Math.round(line.debit || 0)),
        credit: Math.max(0, Math.round(line.credit || 0))
      };
      if (line.partner.trim()) row.partner = line.partner.trim().slice(0, 300);
      return row;
    });
  const totals = openingTotals(lines as unknown as OpeningLine[]);
  return {
    id,
    kind: OPENING_BALANCE_KIND,
    code: `SDDK-${input.entity}`,
    entryCode: `SDDK-${input.entity}`,
    entity: input.entity,
    entryDate: input.date,
    date: viFromIso(input.date),
    note: `Số dư đầu kỳ ${input.entity} tại ${viFromIso(input.date)}`,
    lines,
    amount: totals.debit,
    status: 'PENDING',
    preparedBy: input.preparedBy.slice(0, 200),
    approvedBy: ''
  };
}

/** Lỗi số dư đầu kỳ trước khi lưu (null nếu hợp lệ). */
export function validateOpening(lines: readonly OpeningLine[], knownAccount: (code: string) => boolean): string | null {
  const used = lines.filter((line) => line.account.trim() || line.debit || line.credit);
  if (!used.length) return 'Nhập ít nhất một tài khoản.';
  for (let i = 0; i < used.length; i += 1) {
    const line = used[i];
    if (!knownAccount(line.account.trim())) return `Dòng ${i + 1}: tài khoản không có trong hệ thống tài khoản.`;
    if (line.debit < 0 || line.credit < 0 || !Number.isFinite(line.debit) || !Number.isFinite(line.credit)) {
      return `Dòng ${i + 1}: số dư không hợp lệ.`;
    }
    if (line.debit && line.credit) return `Dòng ${i + 1}: chỉ ghi một bên Nợ hoặc Có.`;
  }
  const totals = openingTotals(used);
  if (!totals.balanced) {
    return `Tổng dư Nợ ${totals.debit.toLocaleString('vi-VN')} phải bằng tổng dư Có ${totals.credit.toLocaleString('vi-VN')}.`;
  }
  return null;
}
