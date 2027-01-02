/**
 * Kho tự lên sổ kế toán: mỗi phiếu kho (`erp_stock`, kind VOUCHER) được đổi lúc đọc thành một chứng từ tổng hợp ảo, không
 * ghi vào Firestore. Sửa giá trên kho (khóa sổ, mở lại kỳ, cập nhật giá thành phẩm) thì sổ cái tự đổi theo.
 *
 *  - Nhập: Nợ TK kho (152, 153, 155, 156) / Có TK đối ứng (331, 3381…). Xuất: Nợ 632, 621, 627, 641, 642… / Có TK kho.
 *  - Kiểm kê: thừa Nợ TK kho / Có 3381; thiếu Nợ 1381 / Có TK kho.
 *  - Không lên sổ: điều chuyển kho (không đổi giá trị), tồn đầu kỳ (đã nằm trong số dư đầu kỳ), nhập thành phẩm sản xuất
 *    xong (Nợ 155 / Có 154 lấy từ chứng từ giá thành, ghi thêm từ kho là hai lần).
 *  - TK đối ứng 111, 112: tiền chỉ ghi qua phiếu thu, phiếu chi. Phiếu kho ghi qua 331 đúng tên nhà cung cấp, kế toán lập
 *    phiếu chi Nợ 331 sau.
 *  - Dòng kho đã có trong chứng từ thật chưa bị từ chối (cột `ref`) thì bỏ qua, không ghi hai lần.
 *
 * Dòng thẻ kho (kind MOVE) có id `mv-<phiếu>-<dòng>`, cùng số tiền với dòng trên phiếu, nên chỉ cần đọc phiếu.
 */
import { DEFAULT_COST_METHOD, PURPOSES, STOCK_ACCOUNTS, VOUCHER_TYPES, type CostMethod, type VoucherType } from '../../functions/src/stock';
import { viFromIso } from './bankCatalogue';
import { GENERAL_JOURNAL_KIND, type StoredJournalDoc, type StoredJournalLine } from './generalLedger';
import { referencedIssueIds } from './materialIssues';

export const STOCK_PURPOSE = 'STOCK';
export const STOCK_DOC_PREFIX = 'stk-';
export const FINISHED_GOODS_PURPOSE = 'SX_HOAN_THANH';

type Raw = Record<string, unknown>;

/** Vì sao một dòng kho lên sổ hay không. */
export type StockPosting =
  | 'POSTED'
  /** Tồn đầu kỳ: nằm trong số dư đầu kỳ. */
  | 'OPENING'
  /** Thành phẩm sản xuất xong: lấy từ chứng từ giá thành. */
  | 'FINISHED'
  /** Thiếu tài khoản hoặc tài khoản sai: kế toán phải xem. */
  | 'BAD';

export interface StockLine {
  /** Id dòng thẻ kho. */
  moveId: string;
  voucherId: string;
  code: string;
  /** YYYY-MM-DD */
  date: string;
  type: VoucherType;
  purpose: string;
  /** TK kho: 152, 153, 155, 156. */
  account: string;
  /** Giá trị tăng (+) hoặc giảm (−) của kho, đồng. */
  value: number;
  quantity: number;
  /** TK đối ứng đưa lên sổ. */
  counter: string;
  /** Phiếu chọn tiền mặt / tiền gửi làm TK đối ứng. */
  cash: boolean;
  partner: string;
  contractCode: string;
  lotCode: string;
  itemCode: string;
  itemName: string;
  unit: string;
  posting: StockPosting;
}

const str = (v: unknown, max = 300): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

function counterOf(type: VoucherType, purpose: string, raw: string, inbound: boolean): { counter: string; cash: boolean } {
  if (type === 'KIEM_KE') return { counter: inbound ? '3381' : '1381', cash: false };
  const fallback = (type === 'NHAP' || type === 'XUAT') && PURPOSES[type][purpose] ? PURPOSES[type][purpose].counter : '';
  const counter = raw || fallback;
  if (!/^11[123]/.test(counter)) return { counter, cash: false };
  // Xuất bán, xuất dùng, sản xuất trả lại vẫn phải vào giá vốn, chi phí; chỉ mua hàng và nhập, xuất khác đi qua 331.
  if (purpose !== 'MUA_HANG' && purpose !== 'KHAC' && fallback) return { counter: fallback, cash: true };
  return { counter: '331', cash: true };
}

/** Mọi dòng kho làm đổi giá trị tồn của pháp nhân (bỏ điều chuyển và dòng 0 đồng), xếp theo ngày và số phiếu. */
export function stockLines(vouchers: readonly Raw[], entity: string): StockLine[] {
  const out: StockLine[] = [];
  for (const v of vouchers) {
    const type = str(v.type) as VoucherType;
    if (v.kind !== 'VOUCHER' || v.entity !== entity || !(type in VOUCHER_TYPES) || type === 'DIEU_CHUYEN' || !Array.isArray(v.lines)) continue;
    const voucherId = str(v.id, 160);
    const purpose = str(v.purpose, 40);
    const date = str(v.date, 10);
    (v.lines as Raw[]).forEach((l, i) => {
      if (!l || typeof l !== 'object') return;
      const amount = Math.round(num(l.amount));
      if (!amount) return;
      // Dòng kiểm kê thiếu lưu số âm trên phiếu.
      const value = type === 'XUAT' ? -amount : amount;
      const account = str(l.account, 20);
      const { counter, cash } = counterOf(type, purpose, str(v.counterAccount, 20), value > 0);
      const finished = purpose === FINISHED_GOODS_PURPOSE || (type === 'NHAP' && account.startsWith('155') && counter.startsWith('154'));
      const known = (STOCK_ACCOUNTS as readonly string[]).includes(account.slice(0, 3)) && /^\d{4}-\d{2}-\d{2}$/.test(date);
      const posting: StockPosting =
        known && type === 'NHAP' && purpose === 'TON_DAU' ? 'OPENING' : known && type === 'NHAP' && finished ? 'FINISHED' : known && counter && counter !== account ? 'POSTED' : 'BAD';
      out.push({
        moveId: `mv-${voucherId}-${i + 1}`,
        voucherId,
        code: str(v.code, 64) || voucherId,
        date,
        type,
        purpose,
        account,
        value,
        quantity: type === 'KIEM_KE' ? Math.abs(num(l.diff)) : num(l.qty),
        counter,
        cash,
        partner: str(v.partner),
        contractCode: str(v.contractCode, 64),
        lotCode: str(v.lotCode, 64),
        itemCode: str(l.itemCode, 64),
        itemName: str(l.name),
        unit: str(l.unit, 20),
        posting
      });
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code, 'vi') || a.moveId.localeCompare(b.moveId, 'vi', { numeric: true }));
}

const LABELS: Record<string, string> = Object.fromEntries(
  (['NHAP', 'XUAT'] as const).flatMap((type) => Object.entries(PURPOSES[type]).map(([key, def]) => [`${type}:${key}`, def.label]))
);

/** Tên việc của dòng kho, để hiện trên sổ và danh sách. */
export function stockLineLabel(line: Pick<StockLine, 'type' | 'purpose' | 'value'>): string {
  if (line.type === 'KIEM_KE') return line.value > 0 ? 'Kiểm kê thừa' : 'Kiểm kê thiếu';
  return LABELS[`${line.type}:${line.purpose}`] || (line.type === 'NHAP' ? 'Nhập kho' : 'Xuất kho');
}

function journalLine(line: StockLine): StoredJournalLine {
  const goods = line.itemName || line.itemCode;
  const qty = line.quantity ? ` (${line.quantity.toLocaleString('vi-VN')}${line.unit ? ` ${line.unit}` : ''})` : '';
  return {
    debitAccount: line.value > 0 ? line.account : line.counter,
    creditAccount: line.value > 0 ? line.counter : line.account,
    amount: Math.abs(line.value),
    partner: line.partner,
    contractCode: line.contractCode,
    note: `${stockLineLabel(line)}${goods ? `: ${goods}${qty}` : ''}`,
    ref: line.moveId
  };
}

/** Chứng từ ảo của kho. Mỗi phiếu một chứng từ, đúng hợp đồng chung với các phần kế toán khác. */
export function stockJournals(lines: readonly StockLine[], vouchers: readonly Raw[], entity: string): StoredJournalDoc[] {
  const info = new Map(vouchers.map((v) => [str(v.id, 160), v]));
  const groups = new Map<string, StockLine[]>();
  for (const line of lines) {
    if (line.posting !== 'POSTED') continue;
    groups.set(line.voucherId, [...(groups.get(line.voucherId) || []), line]);
  }
  return [...groups].map(([voucherId, own]) => {
    const voucher = info.get(voucherId) || {};
    const label = VOUCHER_TYPES[own[0].type].label;
    const reason = str(voucher.reason, 1000);
    const rows = own.map(journalLine);
    return {
      id: `${STOCK_DOC_PREFIX}${voucherId}`,
      kind: GENERAL_JOURNAL_KIND,
      purpose: STOCK_PURPOSE,
      status: 'APPROVED',
      entity,
      entryDate: own[0].date,
      date: viFromIso(own[0].date),
      code: own[0].code,
      entryCode: own[0].code,
      sourceRef: voucherId,
      note: [label, own[0].type === 'KIEM_KE' ? '' : stockLineLabel(own[0]), reason].filter(Boolean).join(' · '),
      amount: rows.reduce((sum, row) => sum + (row.amount || 0), 0),
      lines: rows,
      preparedBy: str(voucher.createdBy, 200),
      approvedBy: 'Tự động từ kho'
    };
  });
}

/** Chứng từ do kho tự sinh (không có trên Firestore): không sửa, không duyệt, không xóa. */
export function isStockJournal(entry: { id?: string; purpose?: string }): boolean {
  return entry.purpose === STOCK_PURPOSE && (entry.id || '').startsWith(STOCK_DOC_PREFIX);
}

/**
 * Ghép chứng từ kho vào danh sách chứng từ của sổ. Dòng kho đã nằm trong chứng từ thật (chứng từ ghi sổ xuất kho lập trước
 * khi có phần tự động) thì bỏ, kể cả khi chứng từ đó còn chờ duyệt.
 */
export function mergeStockJournals(entries: readonly StoredJournalDoc[], journals: readonly StoredJournalDoc[]): StoredJournalDoc[] {
  if (!journals.length) return [...entries];
  const real = entries.filter((entry) => !isStockJournal(entry));
  const used = referencedIssueIds(real);
  const out = [...real];
  for (const doc of journals) {
    const lines = doc.lines as StoredJournalLine[];
    const keep = lines.filter((line) => !used.has(line.ref || ''));
    if (keep.length === lines.length) out.push(doc);
    else if (keep.length) out.push({ ...doc, lines: keep, amount: keep.reduce((sum, line) => sum + (line.amount || 0), 0) });
  }
  return out;
}

/** Dòng kho theo dạng thẻ kho, cho phần đối chiếu chứng từ ghi sổ xuất kho cũ (materialIssues.ts). */
export function stockMoves(lines: readonly StockLine[], entity: string, lastClosed: string): Raw[] {
  return lines.map((line) => ({
    kind: 'MOVE',
    id: line.moveId,
    entity,
    voucherId: line.voucherId,
    voucherCode: line.code,
    date: line.date,
    account: line.account,
    counterAccount: line.counter,
    direction: line.value > 0 ? 'IN' : 'OUT',
    amount: Math.abs(line.value),
    qty: line.quantity,
    contractCode: line.contractCode,
    lotCode: line.lotCode,
    itemCode: line.itemCode,
    itemName: line.itemName,
    leg: 'NORMAL',
    costFinal: Boolean(lastClosed) && line.date.slice(0, 7) <= lastClosed
  }));
}

export interface StockSettings {
  /** YYYY-MM, rỗng khi chưa khóa kỳ nào. */
  lastClosed: string;
  method: CostMethod;
}

export function stockSettings(raw: Raw | null | undefined): StockSettings {
  const method = raw?.costMethod;
  return {
    lastClosed: str(raw?.lastClosedPeriod, 7),
    method: method === 'BQ_TUC_THOI' || method === 'BQ_THANG' ? method : DEFAULT_COST_METHOD
  };
}

/**
 * Tháng (YYYY-MM) có phiếu xuất còn là giá tạm đến hết ngày `to`: kho chưa khóa và tính giá bình quân cả tháng.
 * Bình quân sau mỗi lần nhập thì giá lúc xuất là giá chính thức. `counters`: chỉ xét dòng xuất vào các TK này.
 */
export function provisionalMonths(lines: readonly StockLine[], settings: StockSettings, to: string, counters?: readonly string[]): string[] {
  if (settings.method !== 'BQ_THANG') return [];
  const months = new Set<string>();
  for (const line of lines) {
    const month = line.date.slice(0, 7);
    if (line.value >= 0 || line.date > to || (settings.lastClosed && month <= settings.lastClosed)) continue;
    if (counters && !counters.some((code) => line.counter.startsWith(code))) continue;
    months.add(month);
  }
  return [...months].sort();
}

/** "11/2026, 12/2026" */
export function monthNames(months: readonly string[]): string {
  return months.map((month) => month.split('-').reverse().join('/')).join(', ');
}
