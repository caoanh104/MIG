/**
 * Chốt chặn trước khi lập chứng từ giá thành:
 *  - Đang có chứng từ kết chuyển giá thành chờ duyệt thì không lập thêm: hai chứng từ cùng nội dung được duyệt
 *    sẽ kết chuyển 621, 622, 627 hai lần và nhân đôi giá vốn.
 *  - Kho mở lại kỳ rồi khóa lại thì giá xuất đổi, trong khi dòng kho đã ghi sổ theo giá cũ. Tính phần chênh lệch
 *    để lập chứng từ điều chỉnh, cho TK 621, 627 và TK kho khớp lại với thẻ kho. Chỉ áp cho chứng từ ghi sổ xuất kho
 *    lập tay trước kia: phần kho tự lên sổ (stockLedger.ts) luôn theo giá hiện tại.
 *  - Kho chưa khóa sổ thì giá vật tư xuất còn là giá tạm: chưa lập giá thành.
 */
import { parseJournalLines, type StoredJournalDoc, type StoredJournalLine } from './generalLedger';
import { issueJournalLines, MATERIAL_ISSUE_PURPOSE, type MaterialIssue } from './materialIssues';
import { COSTING_PURPOSE, type OrderCostInput } from './productCosting';
import { FINISHED_GOODS_PURPOSE, monthNames, provisionalMonths, type StockLine } from './stockLedger';
import type { StockSource } from './stockReconcile';
import type { DateRange } from './types';

/** Chứng từ kết chuyển giá thành của pháp nhân đang chờ duyệt. */
export function pendingCosting(entries: readonly StoredJournalDoc[], entity: string): StoredJournalDoc[] {
  return entries.filter(
    (entry) => entry.purpose === COSTING_PURPOSE && entry.entity === entity && entry.status !== 'APPROVED' && entry.status !== 'REJECTED'
  );
}

export interface RepricedIssue {
  issue: MaterialIssue;
  /** Giá trị đã ghi sổ (kể cả chứng từ đang chờ duyệt). */
  posted: number;
  /** Giá trị hiện tại trên thẻ kho trừ giá trị đã ghi sổ. */
  diff: number;
}

/** Dòng kho đã ghi sổ nhưng giá trên thẻ kho nay đã khác (kho khóa lại kỳ). Đến hết ngày `to` (nếu có). */
export function repricedIssues(
  issues: readonly MaterialIssue[],
  entries: readonly StoredJournalDoc[],
  entity: string,
  to = '9999-12-31'
): RepricedIssue[] {
  const byId = new Map(issues.filter((i) => i.costFinal && i.entity === entity && i.date <= to).map((i) => [i.id, i]));
  const posted = new Map<string, number>();
  for (const entry of entries) {
    if (entry.status === 'REJECTED') continue;
    for (const line of parseJournalLines(entry.lines)) {
      const issue = line.ref ? byId.get(line.ref) : undefined;
      if (!issue) continue;
      // Chiều thuận của dòng kho: xuất là Nợ chi phí, trả lại là Có chi phí. Dòng điều chỉnh giảm ghi ngược.
      const forward = line.debitAccount === (issue.outbound ? issue.costAccount : issue.stockAccount);
      const amount = Math.round(Number(line.amount) || 0);
      posted.set(issue.id, (posted.get(issue.id) || 0) + (forward ? amount : -amount));
    }
  }
  const out: RepricedIssue[] = [];
  for (const [id, amount] of posted) {
    const issue = byId.get(id)!;
    const diff = issue.amount - amount;
    if (diff !== 0) out.push({ issue, posted: amount, diff });
  }
  return out;
}

/** Dòng chứng từ điều chỉnh theo phần chênh lệch, giữ mã đơn và tham chiếu dòng thẻ kho. */
export function repricedLines(rows: readonly RepricedIssue[]): StoredJournalLine[] {
  return rows.map(({ issue, diff }) => {
    const [line] = issueJournalLines([{ ...issue, amount: Math.abs(diff), outbound: diff > 0 ? issue.outbound : !issue.outbound }]);
    return { ...line, note: `Điều chỉnh giá xuất kho ${issue.issueNo}${issue.itemName ? ` · ${issue.itemName}` : ''}` };
  });
}

/** Chứng từ ghi sổ xuất kho lập tay còn chờ duyệt: các dòng kho trong đó chưa vào sổ ở cả hai đường. */
export function pendingMaterialDocs(entries: readonly StoredJournalDoc[], entity: string): StoredJournalDoc[] {
  return entries.filter(
    (entry) => entry.purpose === MATERIAL_ISSUE_PURPOSE && entry.entity === entity && entry.status !== 'APPROVED' && entry.status !== 'REJECTED'
  );
}

/** Vì sao chưa được lập bút toán giá thành ('' khi được). Không có quyền xem kho thì chỉ nhắc ở màn hình, không chặn. */
export function stockCostingBlock(stock: Pick<StockSource, 'status' | 'truncated' | 'settings' | 'lines'>, to: string): string {
  if (stock.status === 'loading') return 'Đang đọc phiếu kho, chờ xong mới lập được bút toán giá thành.';
  if (stock.status === 'failed') return 'Chưa đọc được phiếu kho nên chi phí vật tư đang thiếu. Bấm Đọc lại kho rồi lập bút toán giá thành.';
  if (stock.truncated) return 'Chưa đọc hết phiếu kho nên chi phí vật tư có thể thiếu. Báo quản trị trước khi lập bút toán giá thành.';
  const open = provisionalMonths(stock.lines, stock.settings, to, ['621', '627', '154']);
  if (!open.length) return '';
  return `Kho tháng ${monthNames(open)} chưa khóa sổ nên giá vật tư xuất cho sản xuất còn là giá tạm. Khóa sổ kho (phân hệ 09, tab Khóa sổ) rồi mới lập bút toán giá thành. Số dưới đây chỉ để xem trước.`;
}

/** Mã đơn có hàng đi qua kho thành phẩm đến hết ngày `to`: có phiếu nhập thành phẩm hoặc phiếu xuất bán ghi mã đơn. */
export function warehouseOrders(lines: readonly StockLine[], to: string): Set<string> {
  return new Set(
    lines.filter((l) => l.contractCode && l.date <= to && (l.purpose === FINISHED_GOODS_PURPOSE || (l.type === 'XUAT' && l.purpose === 'BAN_HANG'))).map((l) => l.contractCode)
  );
}

/** Nhắc khi tài khoản nhận giá thành không khớp đường đi của hàng. */
export function stockDestinationNotes(orders: readonly OrderCostInput[], lines: readonly StockLine[], period: DateRange): string[] {
  const viaStock = warehouseOrders(lines, period.to);
  const receipts = lines.filter((l) => l.purpose === FINISHED_GOODS_PURPOSE && l.date <= period.to);
  const everReceived = new Set(receipts.map((l) => l.contractCode));
  const received = new Set(receipts.filter((l) => l.date >= period.from).map((l) => l.contractCode));
  const done = orders.filter((order) => order.status !== 'WIP');
  const direct = done.filter((order) => order.finishedAccount === '632' && viaStock.has(order.contractCode)).map((order) => order.contractCode);
  const toStock = done.filter((order) => order.finishedAccount === '155').map((order) => order.contractCode);
  const empty = toStock.filter((code) => !everReceived.has(code));
  const earlier = toStock.filter((code) => everReceived.has(code) && !received.has(code));
  const notes: string[] = [];
  if (direct.length) notes.push(`Đơn ${direct.join(', ')} có hàng đi qua kho thành phẩm. Chọn 155 Thành phẩm: phiếu xuất bán đã tự ghi giá vốn 632, kết chuyển thẳng vào 632 nữa là ghi hai lần.`);
  if (empty.length) notes.push(`Đơn ${empty.join(', ')} đưa giá thành vào 155 nhưng chưa có phiếu nhập kho "Thành phẩm sản xuất xong" nào ghi mã đơn này. Lập phiếu nhập kho, hoặc chọn 632 nếu giao thẳng cho khách.`);
  if (earlier.length) notes.push(`Đơn ${earlier.join(', ')} nhập kho thành phẩm từ trước kỳ này, trong kỳ không nhập thêm. Giá thành lập ở kỳ này không tự chia vào phiếu nhập cũ được: nên tính giá thành trong đúng tháng nhập kho.`);
  return notes;
}
