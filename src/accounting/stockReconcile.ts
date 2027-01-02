/**
 * Đối chiếu kho với sổ cái: giá trị tồn từng TK 152, 153, 155, 156 so với số dư sổ cái, tách phần chênh theo nguyên nhân
 * (các phần cộng lại đúng bằng số chênh), đơn bị ghi giá vốn hai lần, doanh thu chưa có giá vốn, và các cảnh báo về kho
 * trong phần kiểm tra báo cáo tài chính. Chỉ đọc và báo, không ghi sổ.
 */
import { STOCK_ACCOUNTS } from '../../functions/src/stock';
import { viFromIso } from './bankCatalogue';
import { computeBalances, netOf, partnerKey, type GeneralLedger, type JournalLine, type LedgerIssue, type StoredJournalDoc } from './generalLedger';
import { referencedIssueIds } from './materialIssues';
import { COSTING_PURPOSE } from './productCosting';
import { isStockJournal, monthNames, provisionalMonths, STOCK_PURPOSE, type StockLine, type StockSettings } from './stockLedger';
import type { CompanyEntity, DateRange } from './types';

const fmt = (n: number) => n.toLocaleString('vi-VN');
const few = (list: readonly string[], max = 5) => `${list.slice(0, max).join(', ')}${list.length > max ? ` và ${list.length - max} chứng từ khác` : ''}`;

export type StockGapReason = 'OPENING' | 'FINISHED' | 'OLD_DOC' | 'CASH_VOUCHER' | 'OTHER_DOC' | 'NOT_POSTED';

export interface StockGap {
  reason: StockGapReason;
  /** Phần của số chênh (sổ cái − kho). */
  amount: number;
  text: string;
}

export interface StockAccountRow {
  account: string;
  /** Giá trị tồn trên kho cuối ngày `to`. */
  stock: number;
  /** Số dư sổ cái cuối ngày `to`. */
  ledger: number;
  /** Sổ cái − kho. */
  diff: number;
  gaps: StockGap[];
}

const effect = (line: JournalLine, account: string) =>
  (line.debitAccount.startsWith(account) ? line.amount : 0) - (line.creditAccount.startsWith(account) ? line.amount : 0);

export function reconcileStock(input: {
  lines: readonly StockLine[];
  /** Chứng từ đã ghép phần kho. */
  entries: readonly StoredJournalDoc[];
  ledger: GeneralLedger;
  to: string;
}): StockAccountRow[] {
  const { ledger, to } = input;
  const opened = ledger.opening?.date || '';
  const balances = computeBalances(ledger, { from: to, to });
  const used = referencedIssueIds(input.entries.filter((entry) => !isStockJournal(entry)));
  const stock = input.lines.filter((line) => line.date <= to);
  const ids = new Set(input.lines.map((line) => line.moveId));
  const booked = ledger.lines.filter((line) => line.date <= to && (!opened || line.date >= opened));

  return STOCK_ACCOUNTS.map((account) => {
    const mine = stock.filter((line) => line.account.startsWith(account));
    const total = (pick: (line: StockLine) => boolean) => mine.reduce((sum, line) => sum + (pick(line) ? line.value : 0), 0);
    const counted = (line: StockLine) => !opened || line.date >= opened;
    const own = booked.filter((line) => effect(line, account));
    const split: Record<'costing' | 'old' | 'cash' | 'other', JournalLine[]> = { costing: [], old: [], cash: [], other: [] };
    for (const line of own) {
      if (line.purpose === STOCK_PURPOSE) continue;
      if (line.source === 'VOUCHER') split.cash.push(line);
      else if (line.ref && ids.has(line.ref)) split.old.push(line);
      else if (line.purpose === COSTING_PURPOSE) split.costing.push(line);
      else split.other.push(line);
    }
    const sum = (lines: readonly JournalLine[]) => lines.reduce((s, line) => s + effect(line, account), 0);
    const names = (lines: readonly JournalLine[]) => [...new Set(lines.map((line) => line.voucherNo || line.docId))];

    const gaps: StockGap[] = [];
    const add = (reason: StockGapReason, amount: number, text: string) => {
      if (amount) gaps.push({ reason, amount, text });
    };
    const openingBook = ledger.opening && opened <= to ? ledger.opening.lines.reduce((s, l) => s + (l.account.startsWith(account) ? l.debit - l.credit : 0), 0) : 0;
    const openingStock = total((line) => !counted(line) || line.posting === 'OPENING');
    add(
      'OPENING',
      openingBook - openingStock,
      !opened
        ? `Chưa nhập số dư đầu kỳ TK ${account} (kho có tồn đầu ${fmt(openingStock)} đ). Nhập ở tab Số dư đầu kỳ.`
        : opened > to
        ? `Tháng này trước ngày số dư đầu kỳ ${viFromIso(opened)} nên sổ cái chưa tính.`
        : `Số dư đầu kỳ TK ${account} trên sổ là ${fmt(openingBook)} đ, tồn đầu trên kho là ${fmt(openingStock)} đ.`
    );
    const costed = sum(split.costing);
    const received = total((line) => counted(line) && line.posting === 'FINISHED');
    add(
      'FINISHED',
      costed - received,
      `Giá thành nhập kho trên sổ là ${fmt(costed)} đ, phiếu nhập thành phẩm trên kho là ${fmt(received)} đ. Duyệt chứng từ giá thành rồi bấm Cập nhật giá nhập kho thành phẩm.`
    );
    add(
      'OLD_DOC',
      sum(split.old) - total((line) => counted(line) && line.posting === 'POSTED' && used.has(line.moveId)),
      `Chứng từ ghi sổ xuất kho lập tay trước đây còn chờ duyệt, ghi ở tháng khác, hoặc giá trên kho đã đổi.${split.old.length ? ` Đã vào sổ: ${few(names(split.old))}.` : ''} Xử lý ở tab Giá thành.`
    );
    add(
      'CASH_VOUCHER',
      sum(split.cash),
      `Phiếu thu, phiếu chi ghi thẳng TK ${account}: ${few(names(split.cash))}. Hàng nhập kho đã tự ghi Có 331, phiếu chi trả tiền hàng cần định khoản Nợ 331.`
    );
    add('OTHER_DOC', sum(split.other), `Chứng từ tổng hợp ghi thẳng TK ${account}: ${few(names(split.other))}. Hàng đó đã có phiếu kho thì đang ghi hai lần, cần chứng từ đảo; chưa có thì lập phiếu kho.`);
    const bad = mine.filter((line) => counted(line) && line.posting === 'BAD');
    add('NOT_POSTED', -bad.reduce((s, line) => s + line.value, 0), `Phiếu kho thiếu tài khoản nên chưa lên sổ: ${few([...new Set(bad.map((line) => line.code))])}.`);

    const onStock = total(() => true);
    const onLedger = netOf(balances, [account]);
    return { account, stock: onStock, ledger: onLedger, diff: onLedger - onStock, gaps };
  });
}

export interface DoubleCost {
  contractCode: string;
  /** Giá thành kết chuyển thẳng: Nợ 632 / Có 154. */
  direct: number;
  /** Giá vốn theo phiếu xuất bán: Nợ 632 / Có 155, 156. */
  stock: number;
}

/** Đơn vừa kết chuyển giá thành thẳng vào 632 vừa có phiếu xuất bán: giá vốn bị ghi hai lần. */
export function doubleCosts(ledger: GeneralLedger, to: string): DoubleCost[] {
  const rows = new Map<string, DoubleCost>();
  for (const line of ledger.lines) {
    if (line.date > to || !line.contractCode) continue;
    const forward = line.debitAccount.startsWith('632');
    if (!forward && !line.creditAccount.startsWith('632')) continue;
    const contra = forward ? line.creditAccount : line.debitAccount;
    if (contra.startsWith('911') || contra.startsWith('632')) continue;
    const amount = forward ? line.amount : -line.amount;
    const row = rows.get(line.contractCode) || { contractCode: line.contractCode, direct: 0, stock: 0 };
    if (line.purpose === STOCK_PURPOSE) row.stock += amount;
    // Chứng từ tổng hợp ghi Có 632 để đảo phần thừa thì trừ khỏi phần kết chuyển thẳng.
    else if (contra.startsWith('154') || !forward) row.direct += amount;
    rows.set(line.contractCode, row);
  }
  return [...rows.values()].filter((row) => row.direct > 0 && row.stock > 0).sort((a, b) => a.contractCode.localeCompare(b.contractCode));
}

export interface RevenueGap {
  rows: Array<{ contractCode: string; partner: string; revenue: number }>;
  /** Giá vốn từ phiếu xuất bán trong kỳ không ghi mã hợp đồng. */
  unlinkedCost: number;
}

/** Hợp đồng có doanh thu trong kỳ mà đến cuối kỳ chưa có đồng giá vốn nào. */
export function revenueWithoutCost(ledger: GeneralLedger, period: DateRange): RevenueGap {
  const revenue = new Map<string, { contractCode: string; partner: string; revenue: number }>();
  const cost = new Map<string, number>();
  let unlinkedCost = 0;
  for (const line of ledger.lines) {
    if (line.date > period.to || line.debitAccount.startsWith('911') || line.creditAccount.startsWith('911')) continue;
    const inPeriod = line.date >= period.from;
    const sale = (line.creditAccount.startsWith('511') ? line.amount : 0) - (line.debitAccount.startsWith('511') ? line.amount : 0);
    if (sale && inPeriod && line.contractCode) {
      const row = revenue.get(line.contractCode) || { contractCode: line.contractCode, partner: line.partner, revenue: 0 };
      row.revenue += sale;
      revenue.set(line.contractCode, row);
    }
    const spent = (line.debitAccount.startsWith('632') ? line.amount : 0) - (line.creditAccount.startsWith('632') ? line.amount : 0);
    if (!spent) continue;
    if (line.contractCode) cost.set(line.contractCode, (cost.get(line.contractCode) || 0) + spent);
    else if (inPeriod && line.purpose === STOCK_PURPOSE) unlinkedCost += spent;
  }
  return {
    rows: [...revenue.values()].filter((row) => row.revenue > 0 && !((cost.get(row.contractCode) || 0) > 0)).sort((a, b) => b.revenue - a.revenue),
    unlinkedCost
  };
}

/** Phiếu kho chọn tiền mặt / tiền gửi làm TK đối ứng, mà người bán vẫn còn dư Có 331: chưa lập phiếu chi. */
export function cashStockVouchers(lines: readonly StockLine[], ledger: GeneralLedger, period: DateRange): Array<{ code: string; date: string; partner: string; counter: string; amount: number }> {
  const opened = ledger.opening?.date || '';
  const owed = new Map<string, number>();
  for (const [code, node] of computeBalances(ledger, period).leaves) {
    if (!code.startsWith('331') || !node.partnerClosing) continue;
    for (const [name, value] of node.partnerClosing) owed.set(name, (owed.get(name) || 0) + value);
  }
  const rows = new Map<string, { code: string; date: string; partner: string; counter: string; amount: number }>();
  for (const line of lines) {
    if (!line.cash || line.posting !== 'POSTED' || line.date < period.from || line.date > period.to || (opened && line.date < opened)) continue;
    // Nhập hàng trả tiền ngay: có phiếu chi đủ thì hết dư Có. Trả lại hàng thu tiền: có phiếu thu đủ thì hết dư Nợ.
    const rest = owed.get(partnerKey(line.partner)) || 0;
    if (line.counter.startsWith('331') && (line.value > 0 ? rest >= 0 : rest <= 0)) continue;
    const row = rows.get(line.voucherId) || { code: line.code, date: line.date, partner: line.partner, counter: line.counter, amount: 0 };
    row.amount += Math.abs(line.value);
    rows.set(line.voucherId, row);
  }
  // Đã có phiếu chi / phiếu thu cho đúng người đó, số tiền bằng tiền hàng hoặc tiền hàng cộng thuế (tối đa 10%): coi là đã ghi.
  const paid = ledger.lines.filter((line) => line.source === 'VOUCHER' && (line.debitAccount.startsWith('331') || line.creditAccount.startsWith('331')));
  return [...rows.values()].filter((row) => {
    const index = paid.findIndex((line) => partnerKey(line.partner) === partnerKey(row.partner) && line.amount >= row.amount && line.amount <= row.amount * 1.1 + 10);
    if (index < 0) return true;
    paid.splice(index, 1);
    return false;
  });
}

export type StockStatus = 'loading' | 'ready' | 'denied' | 'failed';

/** Phần kho mà báo cáo đang có. */
export interface StockSource {
  status: StockStatus;
  /** Chưa đọc hết phiếu kho. */
  truncated: boolean;
  settings: StockSettings;
  lines: readonly StockLine[];
}

/** Cảnh báo về phần kho, ghép vào danh sách kiểm tra của báo cáo tài chính. */
export function stockLedgerIssues(input: {
  source: StockSource | undefined;
  entries: readonly StoredJournalDoc[];
  ledger: GeneralLedger;
  entity: CompanyEntity;
  period: DateRange;
}): LedgerIssue[] {
  const { source, ledger, entity, period } = input;
  if (!source) return [];
  if (source.status === 'loading') return [{ level: 'warning', code: 'STOCK_LOADING', message: 'Đang đọc phiếu kho. Số liệu dưới đây chưa gồm phần kho.' }];
  if (source.status !== 'ready') {
    const why = source.status === 'denied' ? `tài khoản của bạn không được xem kho của ${entity}` : 'không đọc được phiếu kho (mạng lỗi), bấm Đọc lại kho để thử lại';
    return [{ level: 'error', code: 'STOCK_MISSING', message: `Báo cáo này chưa gồm phần kho vì ${why}: thiếu giá vốn, chi phí vật tư, hàng tồn kho và công nợ người bán từ phiếu nhập xuất. Không dùng để nộp hoặc ký.` }];
  }
  const issues: LedgerIssue[] = [];
  if (source.truncated) {
    issues.push({ level: 'error', code: 'STOCK_CAP', message: `Kho có nhiều phiếu hơn mức phần mềm đọc được, báo cáo này thiếu một phần phiếu kho. Không dùng để nộp hoặc ký. Báo quản trị.` });
  }
  if (!source.lines.some((line) => line.date <= period.to)) return issues;
  const opened = ledger.opening?.date || '';
  const inBook = source.lines.filter((line) => !opened || line.date >= opened);
  const open = provisionalMonths(inBook, source.settings, period.to);
  if (open.length) {
    issues.push({
      level: 'warning',
      code: 'STOCK_OPEN',
      message: `Kho tháng ${monthNames(open)} chưa khóa sổ: giá xuất kho đang là giá tạm, giá vốn, chi phí và hàng tồn kho sẽ đổi khi khóa. Khóa ở phân hệ 09 Kho, tab Khóa sổ.`
    });
  }
  const bad = inBook.filter((line) => line.posting === 'BAD' && line.date <= period.to);
  if (bad.length) {
    issues.push({
      level: 'error',
      code: 'STOCK_BAD',
      message: `Phiếu kho thiếu hoặc sai tài khoản nên chưa lên sổ: ${few([...new Set(bad.map((line) => line.code))])}.`,
      count: bad.length,
      amount: bad.reduce((sum, line) => sum + Math.abs(line.value), 0)
    });
  }
  const cash = cashStockVouchers(source.lines, ledger, period);
  if (cash.length) {
    issues.push({
      level: 'warning',
      code: 'STOCK_CASH',
      message: `${cash.length} phiếu kho chọn tiền mặt hoặc tiền gửi làm tài khoản đối ứng (${few(cash.map((row) => row.code))}). Phần hàng đã lên sổ qua TK 331 theo tên trên phiếu; phần tiền chưa ghi. Lập phiếu chi Nợ 331 (hoặc phiếu thu Có 331 nếu trả lại hàng) cho đúng người đó.`,
      count: cash.length,
      amount: cash.reduce((sum, row) => sum + row.amount, 0)
    });
  }
  const gaps = reconcileStock({ lines: source.lines, entries: input.entries, ledger, to: period.to }).filter((row) => row.diff);
  if (gaps.length) {
    issues.push({
      level: 'warning',
      code: 'STOCK_GAP',
      message: `Sổ cái và kho lệch nhau: ${gaps.map((row) => `TK ${row.account} sổ cái ${row.diff > 0 ? 'nhiều hơn' : 'ít hơn'} ${fmt(Math.abs(row.diff))} đ`).join('; ')}. Xem nguyên nhân ở tab Kho lên sổ.`
    });
  }
  const twice = doubleCosts(ledger, period.to);
  if (twice.length) {
    issues.push({
      level: 'error',
      code: 'COST_TWICE',
      message: `Giá vốn ghi hai lần ở đơn ${few(twice.map((row) => row.contractCode))}: vừa kết chuyển giá thành thẳng vào 632, vừa có phiếu xuất bán từ kho. Xem tab Kho lên sổ.`,
      count: twice.length,
      amount: twice.reduce((sum, row) => sum + Math.min(row.direct, row.stock), 0)
    });
  }
  const missing = revenueWithoutCost(ledger, period).rows;
  if (missing.length) {
    issues.push({
      level: 'info',
      code: 'REVENUE_NO_COST',
      message: `${missing.length} hợp đồng có doanh thu trong kỳ mà chưa có giá vốn: ${few(missing.map((row) => row.contractCode))}. Xem tab Kho lên sổ.`,
      count: missing.length
    });
  }
  return issues;
}
