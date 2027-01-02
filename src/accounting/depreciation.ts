/**
 * Thẻ kế toán của tài sản và cách tính khấu hao tài sản cố định, phân bổ công cụ dụng cụ, chi phí chờ phân bổ (TK 242).
 *
 * Thẻ lưu trong `erp_finance_entries` với `kind: FIXED_ASSET`, id `fa-…`. `amount` luôn bằng 0 và nguyên giá nằm ở trường
 * riêng, để màn nào chưa biết loại này cũng không cộng nhầm vào chi phí. Thẻ không phải chứng từ ghi sổ (isStoredCatalogue).
 *
 * Cách tính: đường thẳng, tròn tháng. Mỗi tháng = (nguyên giá − hao mòn đã có) / số tháng còn phải trích, tháng cuối nhận
 * phần lẻ để tổng khớp đúng nguyên giá. Ghi giảm trong tháng nào thì tháng đó vẫn trích, từ tháng sau thôi.
 */
import { isIsoDate, viFromIso } from './bankCatalogue';
import type { StoredJournalLine } from './generalLedger';
import { asCompanyEntity } from './posting';
import type { CompanyEntity } from './types';

export const FIXED_ASSET_KIND = 'FIXED_ASSET';

/** Dưới mức này thường theo dõi là công cụ dụng cụ, không phải tài sản cố định. */
export const FIXED_ASSET_MIN_COST = 30_000_000;
export const MAX_ASSET_MONTHS = 1200;

export type AssetCardType = 'TANGIBLE' | 'INTANGIBLE' | 'TOOL' | 'PREPAID';

export const ASSET_TYPE_LABELS: Readonly<Record<AssetCardType, string>> = {
  TANGIBLE: 'Tài sản cố định hữu hình',
  INTANGIBLE: 'Tài sản cố định vô hình',
  TOOL: 'Công cụ dụng cụ',
  PREPAID: 'Chi phí chờ phân bổ'
};

/** Nâng cấp, sửa chữa lớn hoặc đổi thời gian dùng, tính từ tháng `month`. */
export interface AssetCardChange {
  /** YYYY-MM */
  month: string;
  /** Nguyên giá mới (không phải phần tăng thêm). */
  originalCost: number;
  /** Số tháng còn phải trích, tính cả tháng `month`. */
  remainingMonths: number;
  /** Id chứng từ ghi tăng của lần nâng cấp, nếu có. */
  sourceRef: string;
  note: string;
}

export interface AssetCard {
  id: string;
  entity: CompanyEntity;
  assetType: AssetCardType;
  assetCode: string;
  assetName: string;
  /** Thẻ bên quản lý tài sản (erp_assets), nếu có. */
  assetId: string;
  /** TK nguyên giá: 211x, 213x hoặc 242. */
  costAccount: string;
  /** TK hao mòn: 2141, 2143. TK 242 thì để trống. */
  wearAccount: string;
  expenseAccount: string;
  originalCost: number;
  /** Đã trích hoặc phân bổ trước tháng `startMonth`. */
  openingAccumulated: number;
  /** Ngày ghi tăng trên sổ, YYYY-MM-DD. */
  increaseDate: string;
  /** Tháng đầu tiên phần mềm trích, YYYY-MM. */
  startMonth: string;
  /** Số tháng còn phải trích kể từ `startMonth`. 0: không trích. */
  months: number;
  department: string;
  contractCode: string;
  /** Id và số chứng từ mua, ghi tăng tài sản. */
  sourceRef: string;
  sourceCode: string;
  changes: AssetCardChange[];
  /** YYYY-MM-DD, trống là còn dùng. */
  disposalDate: string;
  disposalReason: string;
  /** Thẻ lập nhầm, không tính nữa. */
  voided: boolean;
  note: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Tháng
// ---------------------------------------------------------------------------

export function isMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function monthIndex(month: string): number {
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
}

export function monthFromIndex(index: number): string {
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}

export function addMonths(month: string, count: number): string {
  return monthFromIndex(monthIndex(month) + count);
}

export function monthEnd(month: string): string {
  const day = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return `${month}-${String(day).padStart(2, '0')}`;
}

/** 2026-12 thành 12/2026. */
export function monthText(month: string): string {
  return isMonth(month) ? `${month.slice(5, 7)}/${month.slice(0, 4)}` : month;
}

// ---------------------------------------------------------------------------
// Đọc và ghi thẻ
// ---------------------------------------------------------------------------

function text(value: unknown, max = 300): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function whole(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function asType(value: unknown, costAccount: string): AssetCardType {
  if (value === 'TANGIBLE' || value === 'INTANGIBLE' || value === 'TOOL' || value === 'PREPAID') return value;
  if (costAccount.startsWith('213')) return 'INTANGIBLE';
  return costAccount.startsWith('242') ? 'PREPAID' : 'TANGIBLE';
}

/** TK 242 phân bổ thẳng, không có TK hao mòn. */
export function isPrepaidType(type: AssetCardType): boolean {
  return type === 'TOOL' || type === 'PREPAID';
}

export function isAssetCardEntry(entry: { id?: string; kind?: string }): boolean {
  return entry.kind === FIXED_ASSET_KIND || (entry.id || '').startsWith('fa-');
}

export function parseAssetCard(entry: { id?: string; kind?: string }): AssetCard | null {
  if (!isAssetCardEntry(entry)) return null;
  const row = entry as Record<string, unknown>;
  const costAccount = text(row.costAccount, 20);
  const assetType = asType(row.assetType, costAccount);
  const increaseDate = text(row.increaseDate, 10);
  const startMonth = text(row.startMonth, 7);
  const changes: AssetCardChange[] = [];
  for (const item of Array.isArray(row.changes) ? row.changes : []) {
    if (!item || typeof item !== 'object') continue;
    const change = item as Record<string, unknown>;
    const month = text(change.month, 7);
    if (!isMonth(month)) continue;
    changes.push({
      month,
      originalCost: whole(change.originalCost),
      remainingMonths: whole(change.remainingMonths),
      sourceRef: text(change.sourceRef, 128),
      note: text(change.note, 500)
    });
  }
  changes.sort((a, b) => a.month.localeCompare(b.month));
  const start = isMonth(startMonth) ? startMonth : isIsoDate(increaseDate) ? increaseDate.slice(0, 7) : '';
  return {
    id: text(row.id, 128),
    entity: asCompanyEntity(text(row.entity, 10)),
    assetType,
    assetCode: text(row.assetCode, 64) || text(row.code, 64),
    assetName: text(row.assetName),
    assetId: text(row.assetId, 128),
    costAccount,
    wearAccount: isPrepaidType(assetType) ? '' : text(row.wearAccount, 20),
    expenseAccount: text(row.expenseAccount, 20),
    originalCost: whole(row.originalCost),
    openingAccumulated: whole(row.openingAccumulated),
    increaseDate: isIsoDate(increaseDate) ? increaseDate : start ? `${start}-01` : '',
    startMonth: start,
    months: Math.min(MAX_ASSET_MONTHS, whole(row.months)),
    department: text(row.department),
    contractCode: text(row.contractCode, 64),
    sourceRef: text(row.sourceRef, 128),
    sourceCode: text(row.sourceCode, 64),
    changes,
    disposalDate: isIsoDate(text(row.disposalDate, 10)) ? text(row.disposalDate, 10) : '',
    disposalReason: text(row.disposalReason, 500),
    voided: row.voided === true,
    note: text(row.note, 2000),
    updatedAt: text(row.updatedAt, 64)
  };
}

/** Thẻ của một pháp nhân, xếp theo mã. Mặc định bỏ thẻ đã hủy. */
export function assetCards(entries: readonly { id?: string; kind?: string; entity?: string }[], entity: CompanyEntity, withVoided = false): AssetCard[] {
  return entries
    .map(parseAssetCard)
    .filter((card): card is AssetCard => card !== null && card.entity === entity && (withVoided || !card.voided))
    .sort((a, b) => a.assetCode.localeCompare(b.assetCode, 'vi') || a.id.localeCompare(b.id));
}

function codeHash(value: string): string {
  let hash = 2166136261;
  for (const char of value) {
    hash ^= char.codePointAt(0) || 0;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash.toString(36);
}

/** Cùng một mã tài sản dù khác hoa thường hay dấu cách thừa. */
export function assetCodeKey(code: string): string {
  return code.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleUpperCase('vi');
}

/** Id suy từ pháp nhân và mã: hai người cùng lập thẻ một mã thì người sau bị chặn, không thành hai thẻ. */
export function assetCardId(entity: CompanyEntity, code: string): string {
  const key = assetCodeKey(code);
  const slug = key.replace(/[^A-Z0-9_-]/g, '_').slice(0, 60);
  return `fa-${entity}-${slug}-${codeHash(key)}`;
}

/** Bản ghi lưu. Ghi đủ mọi trường vì lớp lưu ghi gộp: trường bỏ đi sẽ giữ giá trị cũ. */
export function assetCardPayload(card: AssetCard): { id: string } & Record<string, unknown> {
  return {
    ...card,
    kind: FIXED_ASSET_KIND,
    code: card.assetCode,
    entryCode: card.assetCode,
    amount: 0,
    status: 'PENDING',
    wearAccount: isPrepaidType(card.assetType) ? '' : card.wearAccount
  };
}

// ---------------------------------------------------------------------------
// Tính
// ---------------------------------------------------------------------------

export interface DepreciationRow {
  month: string;
  /** Nguyên giá đang dùng để tính trong tháng. */
  cost: number;
  /** Lũy kế đầu tháng. */
  opening: number;
  charge: number;
  /** Lũy kế cuối tháng. */
  accumulated: number;
  remaining: number;
}

/** Số trích mỗi tháng trừ tháng cuối. Làm tròn đến đồng, không để tháng cuối bị âm. */
export function monthlyCharge(base: number, months: number): number {
  if (!(base > 0) || !(months > 0)) return 0;
  const rounded = Math.round(base / months);
  return rounded * (months - 1) <= base ? rounded : Math.floor(base / months);
}

/** Từng tháng từ tháng bắt đầu trích đến hết tháng `through`. */
export function depreciationSchedule(card: AssetCard, through: string): DepreciationRow[] {
  const rows: DepreciationRow[] = [];
  if (!isMonth(card.startMonth) || !isMonth(through)) return rows;
  const last = monthIndex(through);
  const stop = card.disposalDate ? monthIndex(card.disposalDate) : Number.POSITIVE_INFINITY;
  let cost = card.originalCost;
  let accumulated = card.openingAccumulated;
  let left = card.months;
  let monthly = monthlyCharge(cost - accumulated, left);
  let next = 0;
  for (let index = monthIndex(card.startMonth); index <= last; index += 1) {
    while (next < card.changes.length && monthIndex(card.changes[next].month) <= index && index <= stop) {
      cost = card.changes[next].originalCost;
      left = card.changes[next].remainingMonths;
      monthly = monthlyCharge(cost - accumulated, left);
      next += 1;
    }
    const opening = accumulated;
    const base = Math.max(0, cost - accumulated);
    let charge = 0;
    if (index <= stop && left > 0 && base > 0) {
      charge = left === 1 ? base : Math.min(monthly, base);
      left -= 1;
    }
    accumulated += charge;
    rows.push({ month: monthFromIndex(index), cost, opening, charge, accumulated, remaining: Math.max(0, cost - accumulated) });
  }
  return rows;
}

/** Bảng đã tính của từng thẻ: xét nhiều tháng liền không phải tính lại từ đầu. Thẻ không bị sửa tại chỗ. */
const computed = new WeakMap<AssetCard, DepreciationRow[]>();

/** Số liệu của thẻ tại một tháng. Trước tháng bắt đầu trích thì chỉ có hao mòn mang sang. */
export function positionAt(card: AssetCard, month: string): DepreciationRow {
  const at = isMonth(card.startMonth) && isMonth(month) ? monthIndex(month) - monthIndex(card.startMonth) : -1;
  let rows = computed.get(card) || [];
  if (at >= rows.length) {
    rows = depreciationSchedule(card, addMonths(month, 12));
    computed.set(card, rows);
  }
  return (
    (at >= 0 && rows[at]) || {
      month,
      cost: card.originalCost,
      opening: card.openingAccumulated,
      charge: 0,
      accumulated: card.openingAccumulated,
      remaining: Math.max(0, card.originalCost - card.openingAccumulated)
    }
  );
}

/** Tháng cuối cùng còn trích, '' nếu thẻ không trích. Dùng để hiện cho kế toán soát lúc nhập. */
export function lastChargeMonth(card: AssetCard): string {
  if (!isMonth(card.startMonth)) return '';
  const reach = Math.max(card.months, ...card.changes.map((c) => monthIndex(c.month) - monthIndex(card.startMonth) + c.remainingMonths));
  const rows = depreciationSchedule(card, addMonths(card.startMonth, Math.max(0, reach)));
  for (let i = rows.length - 1; i >= 0; i -= 1) if (rows[i].charge > 0) return rows[i].month;
  return '';
}

/** Thẻ có mặt trên bảng tính của tháng: đã ghi tăng, và chưa ghi giảm trước tháng này. */
export function inMonth(card: AssetCard, month: string): boolean {
  if (card.voided || !card.increaseDate || card.increaseDate.slice(0, 7) > month) return false;
  return !card.disposalDate || card.disposalDate.slice(0, 7) >= month;
}

export interface AssetMonthRow extends DepreciationRow {
  card: AssetCard;
}

export function monthRows(cards: readonly AssetCard[], month: string): AssetMonthRow[] {
  return cards.filter((card) => inMonth(card, month)).map((card) => ({ card, ...positionAt(card, month) }));
}

export type AssetGroup = 'DEPRECIATION' | 'PREPAID_ALLOCATION';

export function groupOf(card: AssetCard): AssetGroup {
  return isPrepaidType(card.assetType) ? 'PREPAID_ALLOCATION' : 'DEPRECIATION';
}

/** TK ghi Có khi trích: 2141, 2143, hoặc chính TK 242. */
export function creditAccountOf(card: AssetCard): string {
  return isPrepaidType(card.assetType) ? card.costAccount : card.wearAccount;
}

/** Dòng định khoản trích trong tháng, mỗi thẻ một dòng. `ref` là id thẻ. */
export function chargeLines(cards: readonly AssetCard[], month: string, group: AssetGroup): StoredJournalLine[] {
  const verb = group === 'DEPRECIATION' ? 'Khấu hao' : 'Phân bổ';
  return monthRows(cards.filter((card) => groupOf(card) === group), month)
    .filter((row) => row.charge > 0)
    .map(({ card, charge }) => ({
      debitAccount: card.expenseAccount,
      creditAccount: creditAccountOf(card),
      amount: charge,
      contractCode: card.contractCode,
      note: `${verb} tháng ${monthText(month)}: ${card.assetCode} ${card.assetName}`.trim(),
      ref: card.id
    }));
}

/** Quá số dòng cho phép thì gộp theo cặp TK và mã đơn. */
export function groupChargeLines(lines: readonly StoredJournalLine[], month: string, group: AssetGroup, max: number): StoredJournalLine[] {
  if (lines.length <= max) return [...lines];
  const groups = new Map<string, StoredJournalLine & { count: number }>();
  for (const line of lines) {
    const key = [line.debitAccount, line.creditAccount, line.contractCode || ''].join('|');
    const found = groups.get(key);
    if (found) {
      found.amount = (found.amount || 0) + (line.amount || 0);
      found.count += 1;
    } else groups.set(key, { debitAccount: line.debitAccount, creditAccount: line.creditAccount, contractCode: line.contractCode, amount: line.amount, count: 1 });
  }
  const verb = group === 'DEPRECIATION' ? 'Khấu hao' : 'Phân bổ';
  return [...groups.values()].map(({ count, ...line }) => ({ ...line, note: `${verb} tháng ${monthText(month)}, gộp ${count} thẻ` }));
}

/** Ghi giảm: xóa nguyên giá và hao mòn, phần còn lại vào 811; TK 242 thì phần còn lại vào chi phí. */
export function disposalLines(card: AssetCard): StoredJournalLine[] {
  if (!card.disposalDate) return [];
  const at = positionAt(card, card.disposalDate.slice(0, 7));
  const note = `Ghi giảm ${card.assetCode} ${card.assetName}`.trim();
  const base = { creditAccount: card.costAccount, contractCode: card.contractCode, note, ref: card.id };
  if (isPrepaidType(card.assetType)) return at.remaining > 0 ? [{ ...base, debitAccount: card.expenseAccount, amount: at.remaining }] : [];
  const lines: StoredJournalLine[] = [];
  if (at.accumulated > 0) lines.push({ ...base, debitAccount: card.wearAccount, amount: at.accumulated });
  if (at.remaining > 0) lines.push({ ...base, debitAccount: '811', amount: at.remaining });
  return lines;
}

// ---------------------------------------------------------------------------
// Kiểm tra lúc nhập
// ---------------------------------------------------------------------------

export function costAccountFits(type: AssetCardType, code: string): boolean {
  if (type === 'TANGIBLE') return code.startsWith('211');
  if (type === 'INTANGIBLE') return code.startsWith('213');
  return code.startsWith('242');
}

/** TK hao mòn đi cùng loại tài sản. */
export function wearAccountFits(type: AssetCardType, code: string): boolean {
  if (isPrepaidType(type)) return !code;
  return code.startsWith(type === 'INTANGIBLE' ? '2143' : '2141');
}

const EXPENSE_PREFIXES: readonly string[] = ['154', '241', '621', '622', '623', '627', '632', '635', '641', '642', '811'];

export function expenseAccountFits(code: string): boolean {
  return EXPENSE_PREFIXES.some((prefix) => code.startsWith(prefix));
}

/** Gợi ý, không chặn. */
export function smallAssetHint(card: Pick<AssetCard, 'assetType' | 'originalCost'>): string {
  if (isPrepaidType(card.assetType) || !(card.originalCost > 0) || card.originalCost >= FIXED_ASSET_MIN_COST) return '';
  return 'Nguyên giá dưới 30 triệu đồng: thường theo dõi là công cụ dụng cụ (TK 242) thay vì tài sản cố định. Vẫn lưu được nếu công ty muốn theo dõi riêng.';
}

/** Lỗi đầu tiên của thẻ, '' nếu hợp lệ. */
export function assetCardError(
  card: AssetCard,
  context: {
    /** Mọi thẻ của pháp nhân, kể cả chính thẻ đang sửa. */
    cards: readonly AssetCard[];
    /** TK đang mở của pháp nhân. */
    knownAccount: (code: string) => boolean;
    /** Ngày số dư đầu kỳ đã duyệt, '' nếu chưa có. */
    openingDate?: string;
  }
): string {
  const others = context.cards.filter((other) => other.id !== card.id && !other.voided);
  if (!card.assetCode) return 'Nhập mã tài sản.';
  if (!card.assetName) return 'Nhập tên tài sản.';
  if (others.some((other) => assetCodeKey(other.assetCode) === assetCodeKey(card.assetCode))) return `Mã ${card.assetCode} đã có thẻ kế toán.`;
  const linked = card.assetId ? others.find((other) => other.assetId === card.assetId && !other.disposalDate) : undefined;
  if (linked) return `Tài sản này đã có thẻ kế toán ${linked.assetCode}.`;
  if (!costAccountFits(card.assetType, card.costAccount)) return 'Chọn tài khoản nguyên giá đúng với loại tài sản.';
  if (!wearAccountFits(card.assetType, card.wearAccount)) return 'Chọn tài khoản hao mòn đúng với loại tài sản.';
  if (!expenseAccountFits(card.expenseAccount)) return 'Chọn tài khoản chi phí.';
  const unknown = [card.costAccount, card.wearAccount, card.expenseAccount].find((code) => code && !context.knownAccount(code));
  if (unknown) return `Tài khoản ${unknown} không dùng được cho thời gian này. Chọn tài khoản khác.`;
  if (!(card.originalCost > 0)) return 'Nhập nguyên giá lớn hơn 0.';
  if (card.openingAccumulated > card.originalCost) return 'Số đã trích trước đó không được lớn hơn nguyên giá.';
  if (!isIsoDate(card.increaseDate)) return 'Chọn ngày ghi tăng.';
  if (!isMonth(card.startMonth)) return 'Chọn tháng bắt đầu trích.';
  if (card.startMonth < card.increaseDate.slice(0, 7)) return 'Tháng bắt đầu trích không được trước tháng ghi tăng.';
  if (!Number.isInteger(card.months) || card.months < 0 || card.months > MAX_ASSET_MONTHS) return `Số tháng từ 0 đến ${MAX_ASSET_MONTHS}.`;
  const opening = context.openingDate || '';
  if (opening && monthEnd(card.startMonth) < opening) {
    return `Số dư đầu kỳ nhập tại ngày ${viFromIso(opening)}. Tháng bắt đầu trích phải từ ${monthText(opening.slice(0, 7))}; phần đã trích trước đó ghi vào ô Đã trích trước đó.`;
  }
  let previous = '';
  for (const change of card.changes) {
    const when = monthText(change.month);
    if (change.month < card.startMonth) return `Điều chỉnh tháng ${when} trước tháng bắt đầu trích.`;
    if (change.month === previous) return `Tháng ${when} đã có một lần điều chỉnh.`;
    previous = change.month;
    const before = positionAt({ ...card, changes: card.changes.filter((c) => c.month < change.month), disposalDate: '' }, change.month).opening;
    if (!(change.originalCost > 0)) return `Điều chỉnh tháng ${when}: nhập nguyên giá mới.`;
    if (change.originalCost < before) return `Điều chỉnh tháng ${when}: nguyên giá mới không được nhỏ hơn số đã trích ${before.toLocaleString('vi-VN')} đ.`;
    if (change.remainingMonths > MAX_ASSET_MONTHS) return `Số tháng còn lại tối đa ${MAX_ASSET_MONTHS}.`;
    if (!(change.remainingMonths > 0) && change.originalCost > before) return `Điều chỉnh tháng ${when}: nhập số tháng còn phải trích.`;
  }
  return '';
}
