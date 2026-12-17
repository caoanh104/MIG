/**
 * Lớp chuyển đổi phiếu xuất kho sản xuất → chi phí NVL trực tiếp (TK 621) theo đơn / lô.
 *
 * CHỖ NỐI VỚI PHÂN HỆ KHO: phân hệ Kho thật đang làm ở nhánh `claude/flow-purchasing-stock`. Khi có collection phiếu xuất
 * kho, chỉ cần đọc các bản ghi đó và đưa qua `adaptStockIssue` (sửa ánh xạ tên trường trong hàm này nếu khác), rồi truyền
 * mảng kết quả vào `CostingPanel` qua prop `materialIssues`. Logic giá thành không phải sửa.
 *
 * Khi chưa có dữ liệu kho, kế toán ghi Nợ 621 / Có 152 bằng chứng từ tổng hợp, điền mã đơn ở cột "Mã hợp đồng".
 */
import { parseJournalLines, type StoredJournalDoc, type StoredJournalLine } from './generalLedger';

export const MATERIAL_ISSUE_PURPOSE = 'MATERIAL_ISSUE';

export interface MaterialIssue {
  /** Id bản ghi gốc của kho, dùng chống ghi sổ hai lần. */
  id: string;
  issueNo: string;
  /** YYYY-MM-DD */
  date: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  /** Mã đơn / hợp đồng nhận chi phí. */
  contractCode: string;
  lotCode: string;
  itemCode: string;
  itemName: string;
  quantity: number;
  /** Giá trị xuất kho VNĐ (giá xuất theo phương pháp tính giá của kho). */
  amount: number;
  /** TK hàng tồn kho bị ghi Có: 152 (NVL), 153 (CCDC)… */
  creditAccount: string;
}

function str(value: unknown, max = 200): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : typeof value === 'number' ? String(value) : '';
}

function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Đọc một phiếu xuất kho có hình dạng chưa biết. Nhận nhiều tên trường thường gặp; thiếu mã đơn hoặc giá trị thì bỏ.
 * Chỉ lấy phiếu xuất cho sản xuất (purpose / reason chứa PRODUCTION hoặc "sản xuất"; không có trường thì coi là sản xuất).
 */
export function adaptStockIssue(raw: unknown): MaterialIssue | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const purpose = `${str(r.purpose)} ${str(r.reason)} ${str(r.issueType)}`.toLowerCase();
  if (purpose.trim() && !/production|sản xuất|san xuat|sx/.test(purpose)) return null;
  const id = str(r.id, 120);
  const contractCode = str(r.contractCode, 64) || str(r.orderCode, 64);
  const amount = Math.round(num(r.amount ?? r.totalValue ?? r.value));
  const date = str(r.entryDate, 10) || str(r.issueDate, 10) || str(r.date, 10);
  if (!id || !contractCode || !(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const entity = r.entity === 'MVN' || r.entity === 'MSG' ? r.entity : 'MIG';
  return {
    id,
    issueNo: str(r.code, 64) || str(r.issueNo, 64) || id,
    date,
    entity,
    contractCode,
    lotCode: str(r.lotCode, 64),
    itemCode: str(r.itemCode, 64) || str(r.sku, 64),
    itemName: str(r.itemName) || str(r.name),
    quantity: num(r.quantity ?? r.qty),
    amount,
    creditAccount: str(r.creditAccount, 20) || '152'
  };
}

/** Id phiếu kho đã có dòng ghi sổ (kể cả chứng từ đang chờ duyệt), để không lập trùng. */
export function referencedIssueIds(entries: readonly StoredJournalDoc[]): Set<string> {
  const ids = new Set<string>();
  for (const entry of entries) {
    if (entry.status === 'REJECTED') continue;
    for (const line of parseJournalLines(entry.lines)) if (line.ref) ids.add(line.ref);
  }
  return ids;
}

export function unpostedIssues(issues: readonly MaterialIssue[], entries: readonly StoredJournalDoc[], entity: string): MaterialIssue[] {
  const used = referencedIssueIds(entries);
  return issues.filter((issue) => issue.entity === entity && !used.has(issue.id));
}

/** Nợ 621 / Có 152 (hoặc TK kho của phiếu) cho từng phiếu, gắn mã đơn và tham chiếu phiếu. */
export function issueJournalLines(issues: readonly MaterialIssue[], materialAccount = '621'): StoredJournalLine[] {
  return issues.map((issue) => ({
    debitAccount: materialAccount,
    creditAccount: issue.creditAccount,
    amount: issue.amount,
    contractCode: issue.contractCode,
    note: `Xuất kho ${issue.issueNo}${issue.itemName ? ` · ${issue.itemName}` : ''}${issue.lotCode ? ` · lô ${issue.lotCode}` : ''}`,
    ref: issue.id
  }));
}
