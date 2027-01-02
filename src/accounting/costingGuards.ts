/**
 * Chốt chặn trước khi lập chứng từ giá thành:
 *  - Đang có chứng từ kết chuyển giá thành chờ duyệt thì không lập thêm: hai chứng từ cùng nội dung được duyệt
 *    sẽ kết chuyển 621, 622, 627 hai lần và nhân đôi giá vốn.
 *  - Kho mở lại kỳ rồi khóa lại thì giá xuất đổi, trong khi dòng kho đã ghi sổ theo giá cũ. Tính phần chênh lệch
 *    để lập chứng từ điều chỉnh, cho TK 621, 627 và TK kho khớp lại với thẻ kho.
 */
import { parseJournalLines, type StoredJournalDoc, type StoredJournalLine } from './generalLedger';
import { issueJournalLines, type MaterialIssue } from './materialIssues';
import { COSTING_PURPOSE } from './productCosting';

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
