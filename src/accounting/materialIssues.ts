/**
 * Lớp chuyển đổi dòng thẻ kho → chi phí sản xuất (TK 621, 627) theo đơn / lô.
 *
 * Nguồn: phân hệ Kho (PR #192, `functions/src/stock.ts`): tài liệu `erp_stock` có `kind: 'MOVE'` (dòng thẻ kho) với
 * `account` (152/153…), `counterAccount` (621, 627…), `direction` (OUT xuất / IN nhập), `amount`, `date`,
 * `contractCode`, `lotCode`, `costFinal` (true khi kho đã khóa sổ kỳ, giá bình quân đã chốt).
 *  - Xuất cho sản xuất trực tiếp (OUT, đối ứng 621)  → Nợ 621 / Có 152, gắn mã đơn.
 *  - Xuất dùng chung cho sản xuất (OUT, đối ứng 627) → Nợ 627 / Có 152 (không cần mã đơn, phân bổ sau).
 *  - Sản xuất trả lại vật tư thừa (IN, đối ứng 621)  → Nợ 152 / Có 621, gắn mã đơn.
 * Chỉ dòng `costFinal` mới ghi sổ (giá xuất chưa chốt thì chờ kho khóa sổ). Nhập kho thành phẩm (IN, đối ứng 154)
 * KHÔNG ghi từ đây: giá trị thành phẩm lấy từ bút toán giá thành (Nợ 155 / Có 154), tránh ghi hai lần.
 * Bản ghi kiểu cũ (phiếu xuất kho có `contractCode`, `amount`, `date`) vẫn đọc được như xuất cho 621.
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
  /** Mã đơn / hợp đồng nhận chi phí. Trống khi xuất dùng chung (627). */
  contractCode: string;
  lotCode: string;
  itemCode: string;
  itemName: string;
  quantity: number;
  /** Giá trị VNĐ (giá xuất theo phương pháp tính giá của kho). */
  amount: number;
  /** TK chi phí: 621 hoặc 627. */
  costAccount: string;
  /** TK kho: 152 (NVL), 153 (CCDC)… */
  stockAccount: string;
  /** true: xuất ra sản xuất; false: sản xuất trả lại kho. */
  outbound: boolean;
  /** Kho đã chốt giá kỳ này. */
  costFinal: boolean;
}

function str(value: unknown, max = 200): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : typeof value === 'number' ? String(value) : '';
}

function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

const COST_ACCOUNTS = ['621', '627'];

/** Đọc một dòng thẻ kho (MOVE) hoặc phiếu xuất kiểu cũ. Không liên quan sản xuất thì trả null. */
export function adaptStockIssue(raw: unknown): MaterialIssue | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id, 120);
  const date = str(r.date, 10) || str(r.entryDate, 10) || str(r.issueDate, 10);
  const amount = Math.round(Math.abs(num(r.amount ?? r.totalValue ?? r.value)));
  const entity = r.entity === 'MVN' || r.entity === 'MSG' ? r.entity : 'MIG';
  const contractCode = str(r.contractCode, 64) || str(r.orderCode, 64);
  if (!id || !(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  let costAccount = '621';
  let outbound = true;
  let costFinal = true;
  if (r.kind === 'MOVE') {
    costAccount = str(r.counterAccount, 20);
    if (!COST_ACCOUNTS.includes(costAccount)) return null;
    if (r.leg === 'TRANSFER') return null;
    outbound = r.direction !== 'IN';
    // Nhập lại kho chỉ có nghĩa với vật tư trả lại từ sản xuất trực tiếp.
    if (!outbound && costAccount !== '621') return null;
    costFinal = r.costFinal === true;
  } else {
    const purpose = `${str(r.purpose)} ${str(r.reason)} ${str(r.issueType)}`.toLowerCase();
    if (purpose.trim() && !/production|sản xuất|san xuat|sx/.test(purpose)) return null;
  }
  if (costAccount === '621' && !contractCode) return null;
  return {
    id,
    issueNo: str(r.voucherCode, 64) || str(r.code, 64) || str(r.issueNo, 64) || str(r.voucherId, 64) || id,
    date,
    entity,
    contractCode,
    lotCode: str(r.lotCode, 64),
    itemCode: str(r.itemCode, 64) || str(r.sku, 64),
    itemName: str(r.itemName) || str(r.name),
    quantity: num(r.qty ?? r.quantity),
    amount,
    costAccount,
    stockAccount: str(r.account, 20) || str(r.creditAccount, 20) || '152',
    outbound,
    costFinal
  };
}

export function adaptStockIssues(raw: readonly unknown[]): MaterialIssue[] {
  return raw.map(adaptStockIssue).filter((x): x is MaterialIssue => Boolean(x));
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

/** Dòng kho chưa ghi sổ của pháp nhân, đến hết ngày `to` (nếu có). */
export function unpostedIssues(issues: readonly MaterialIssue[], entries: readonly StoredJournalDoc[], entity: string, to = '9999-12-31'): MaterialIssue[] {
  const used = referencedIssueIds(entries);
  return issues.filter((issue) => issue.entity === entity && issue.date <= to && !used.has(issue.id));
}

/** Nợ 621 hoặc 627 / Có TK kho (xuất) hoặc ngược lại (trả lại), gắn mã đơn và tham chiếu dòng thẻ kho. */
export function issueJournalLines(issues: readonly MaterialIssue[]): StoredJournalLine[] {
  return issues.map((issue) => ({
    debitAccount: issue.outbound ? issue.costAccount : issue.stockAccount,
    creditAccount: issue.outbound ? issue.stockAccount : issue.costAccount,
    amount: issue.amount,
    ...(issue.contractCode ? { contractCode: issue.contractCode } : {}),
    note: `${issue.outbound ? 'Xuất kho' : 'Trả lại kho'} ${issue.issueNo}${issue.itemName ? ` · ${issue.itemName}` : ''}${issue.lotCode ? ` · lô ${issue.lotCode}` : ''}`,
    ref: issue.id
  }));
}
