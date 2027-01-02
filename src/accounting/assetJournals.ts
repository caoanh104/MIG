/**
 * Chứng từ tổng hợp của tài sản: trích khấu hao (`DEPRECIATION`), phân bổ TK 242 (`PREPAID_ALLOCATION`) theo tháng,
 * và ghi giảm (`ASSET_DISPOSAL`). Lập ở trạng thái chờ duyệt; Kế toán trưởng duyệt mới vào sổ.
 *
 * Id cố định theo tháng và pháp nhân (`gj-kh-MIG-2026-12`), nên bấm hai lần hay hai người cùng bấm chỉ ra một chứng từ.
 * Chứng từ bị từ chối giữ nguyên làm dấu vết: lần lập lại dùng id có số lần (`…-2`), vì máy chủ không cho đổi số tiền
 * của chứng từ đã lưu.
 */
import {
  assetCards,
  chargeLines,
  creditAccountOf,
  disposalLines,
  groupChargeLines,
  isMonth,
  isPrepaidType,
  monthEnd,
  monthFromIndex,
  monthIndex,
  monthText,
  type AssetCard,
  type AssetGroup
} from './depreciation';
import { isIsoDate, viFromIso } from './bankCatalogue';
import { isGeneralJournal, MAX_JOURNAL_LINES, parseJournalLines, validateJournalLines, type StoredJournalDoc, type StoredJournalLine } from './generalLedger';
import { journalPayload, journalTotal } from './journalDocs';
import { asCompanyEntity } from './posting';
import type { CompanyEntity } from './types';

export const DEPRECIATION_PURPOSE = 'DEPRECIATION';
export const PREPAID_PURPOSE = 'PREPAID_ALLOCATION';
export const DISPOSAL_PURPOSE = 'ASSET_DISPOSAL';
export const ASSET_GROUPS: readonly AssetGroup[] = [DEPRECIATION_PURPOSE, PREPAID_PURPOSE];

const GROUP_VERB: Readonly<Record<AssetGroup, string>> = { DEPRECIATION: 'khấu hao', PREPAID_ALLOCATION: 'phân bổ' };
const GROUP_CODE: Readonly<Record<AssetGroup, string>> = { DEPRECIATION: 'kh', PREPAID_ALLOCATION: 'pb' };
export const GROUP_LABEL: Readonly<Record<AssetGroup, string>> = {
  DEPRECIATION: 'khấu hao tài sản cố định',
  PREPAID_ALLOCATION: 'phân bổ công cụ dụng cụ, chi phí chờ phân bổ'
};

const fmt = (n: number) => n.toLocaleString('vi-VN');

export type JournalDraft = { id: string } & Record<string, unknown>;
export type JournalResult = { ok: true; value: JournalDraft } | { ok: false; message: string };

/** Chứng từ cùng loại, cùng nguồn (tháng hoặc thẻ), kể cả đã từ chối. */
function docsOf(entries: readonly StoredJournalDoc[], entity: CompanyEntity, purpose: string, sourceRef: string): StoredJournalDoc[] {
  return entries.filter(
    (entry) => isGeneralJournal(entry) && asCompanyEntity(entry.entity) === entity && entry.purpose === purpose && entry.sourceRef === sourceRef
  );
}

/** Chứng từ đang có hiệu lực (chờ duyệt hoặc đã vào sổ) của tháng. */
export function monthDoc(entries: readonly StoredJournalDoc[], entity: CompanyEntity, group: AssetGroup, month: string): StoredJournalDoc | undefined {
  const docs = docsOf(entries, entity, group, month).filter((doc) => doc.status !== 'REJECTED');
  return docs.find((doc) => doc.status === 'APPROVED') || docs[0];
}

export function disposalDoc(entries: readonly StoredJournalDoc[], card: AssetCard): StoredJournalDoc | undefined {
  const docs = docsOf(entries, card.entity, DISPOSAL_PURPOSE, card.id).filter((doc) => doc.status !== 'REJECTED');
  return docs.find((doc) => doc.status === 'APPROVED') || docs[0];
}

/** Id và số chứng từ: lần đầu là id gốc, sau mỗi lần bị từ chối thì thêm số lần. */
function fixedKeys(base: string, code: string, earlier: readonly StoredJournalDoc[], skipApproved = false): { id: string; code: string } {
  const rejected = new Set(earlier.filter((doc) => doc.status === 'REJECTED' || (skipApproved && doc.status === 'APPROVED')).map((doc) => doc.id));
  let turn = 1;
  const idOf = (n: number) => (n === 1 ? base : `${base}-${n}`);
  while (rejected.has(idOf(turn))) turn += 1;
  return { id: idOf(turn), code: turn === 1 ? code : `${code}-${turn}` };
}

/**
 * Đọc lại chứng từ trên máy chủ ngay trước khi ghi. Trả câu báo nếu không được ghi đè, '' nếu ghi được.
 * Chờ duyệt mà số tiền bằng nhau thì ghi đè chính nó.
 */
export function journalConflict(stored: Record<string, unknown> | null, next: Record<string, unknown>): string {
  if (!stored) return '';
  const code = String(stored.code || next.code || '');
  if (stored.status === 'PENDING') {
    return Number(stored.amount) === Number(next.amount)
      ? ''
      : `Chứng từ ${code} đang chờ duyệt với số tiền ${fmt(Number(stored.amount) || 0)} đ, khác số tính lại. Nhờ Kế toán trưởng từ chối chứng từ đó rồi lập lại.`;
  }
  return stored.status === 'REJECTED'
    ? `Chứng từ ${code} vừa bị từ chối. Đợi màn hình cập nhật rồi bấm lập lại.`
    : `Chứng từ ${code} đã duyệt, không lập lại.`;
}

function finish(input: {
  entity: CompanyEntity;
  date: string;
  note: string;
  lines: StoredJournalLine[];
  purpose: string;
  sourceRef: string;
  keys: { id: string; code: string };
  actorName: string;
  knownAccount: (code: string) => boolean;
  now?: number;
}): JournalResult {
  const error = validateJournalLines(input.lines, input.knownAccount);
  if (error) {
    const index = Number(/^Dòng (\d+)/.exec(error)?.[1] || 0) - 1;
    const about = input.lines[index]?.note;
    return { ok: false, message: about ? `${about}. ${error}` : error };
  }
  const payload = journalPayload({
    entity: input.entity,
    date: input.date,
    note: input.note,
    lines: input.lines,
    purpose: input.purpose,
    sourceRef: input.sourceRef,
    preparedBy: input.actorName,
    now: input.now
  });
  return { ok: true, value: { ...payload, id: input.keys.id, code: input.keys.code, entryCode: input.keys.code } };
}

/** Chứng từ trích của một tháng. `null`: tháng này nhóm này không có gì để trích. */
export function buildMonthJournal(input: {
  entries: readonly StoredJournalDoc[];
  cards: readonly AssetCard[];
  entity: CompanyEntity;
  month: string;
  group: AssetGroup;
  actorName: string;
  knownAccount: (code: string) => boolean;
  now?: number;
}): JournalResult | null {
  const { entity, month, group } = input;
  const detail = chargeLines(input.cards, month, group);
  if (!detail.length) return null;
  const active = monthDoc(input.entries, entity, group, month);
  if (active) {
    const conflict = journalConflict(active as Record<string, unknown>, { amount: journalTotal(detail) });
    if (conflict) return { ok: false, message: conflict };
  }
  const code = GROUP_CODE[group];
  const keys = active
    ? { id: active.id || '', code: active.code || '' }
    : fixedKeys(`gj-${code}-${entity}-${month}`, `${code.toUpperCase()}-${entity}-${month}`, docsOf(input.entries, entity, group, month));
  const label = group === 'DEPRECIATION' ? 'Trích khấu hao tài sản cố định' : 'Phân bổ công cụ dụng cụ, chi phí chờ phân bổ';
  return finishCharges({ ...input, date: monthEnd(month), note: `${label} tháng ${monthText(month)}`, lines: detail, purpose: group, sourceRef: month, keys });
}

/** Số thẻ tối đa ghi kèm một chứng từ gộp dòng: lớp lưu cắt danh sách dài hơn. */
const MAX_CARD_CHARGES = 1000;

/** Chốt chứng từ trích hoặc điều chỉnh. Gộp dòng thì ghi kèm số của từng thẻ để sau này đối chiếu được. */
function finishCharges(input: Parameters<typeof finish>[0]): JournalResult {
  const detail = input.lines;
  const label = input.note;
  const lines = groupChargeLines(detail, MAX_JOURNAL_LINES, label);
  if (lines.length > MAX_JOURNAL_LINES || detail.length > MAX_CARD_CHARGES) {
    return {
      ok: false,
      message: `${label}: có ${detail.length} thẻ thuộc quá nhiều tài khoản và mã đơn, không gói được trong một chứng từ ${MAX_JOURNAL_LINES} dòng. Gộp bớt thẻ nhỏ hoặc bỏ mã đơn ở thẻ dùng chung rồi lập lại.`
    };
  }
  const made = finish({ ...input, lines });
  if (made.ok) made.value.cardCharges = detail.length > MAX_JOURNAL_LINES ? detail.map((line) => ({ id: line.ref || '', amount: signedCharge(line) })) : null;
  return made;
}

/** Dòng trích ghi Có 214, 242 là số dương; dòng điều chỉnh giảm ghi ngược là số âm. */
function signedCharge(line: StoredJournalLine): number {
  return /^(214|242)/.test(line.creditAccount || '') ? line.amount || 0 : -(line.amount || 0);
}

/** Chứng từ ghi giảm của một thẻ đã có ngày ghi giảm. `null`: không còn số nào phải ghi (CCDC đã phân bổ hết). */
export function buildDisposalJournal(input: {
  entries: readonly StoredJournalDoc[];
  card: AssetCard;
  actorName: string;
  knownAccount: (code: string) => boolean;
  now?: number;
}): JournalResult | null {
  const { card } = input;
  const lines = disposalLines(card);
  if (!lines.length) return null;
  const active = disposalDoc(input.entries, card);
  if (active) {
    const conflict = journalConflict(active as Record<string, unknown>, { amount: journalTotal(lines) });
    if (conflict) return { ok: false, message: conflict };
  }
  const key = card.id.replace(/^fa-/, '');
  const keys = active
    ? { id: active.id || '', code: active.code || '' }
    : fixedKeys(`gj-gg-${key}`, `GG-${card.assetCode}`.slice(0, 56), docsOf(input.entries, card.entity, DISPOSAL_PURPOSE, card.id));
  const reason = card.disposalReason ? `: ${card.disposalReason}` : '';
  return finish({
    ...input,
    entity: card.entity,
    date: card.disposalDate,
    note: `Ghi giảm ${card.assetCode} ${card.assetName}${reason}`,
    lines,
    purpose: DISPOSAL_PURPOSE,
    sourceRef: card.id,
    keys
  });
}

// ---------------------------------------------------------------------------
// Tháng chưa lập
// ---------------------------------------------------------------------------

export interface MonthCharge {
  month: string;
  group: AssetGroup;
  /** Số phải trích tính theo thẻ. */
  amount: number;
  state: 'NONE' | 'PENDING' | 'POSTED';
  docCode: string;
  /** Chứng từ chờ duyệt không còn khớp thẻ: phải từ chối rồi lập lại. */
  stale: boolean;
}

/** Chứng từ trích theo tháng đang có hiệu lực, mỗi tháng mỗi nhóm một chứng từ. */
function monthDocs(entries: readonly StoredJournalDoc[], entity: CompanyEntity): Map<string, StoredJournalDoc> {
  const out = new Map<string, StoredJournalDoc>();
  for (const entry of entries) {
    if (!isChargeDoc(entry, entity) || !isMonth(entry.sourceRef || '')) continue;
    const key = `${entry.purpose}|${entry.sourceRef}`;
    if (!out.has(key) || entry.status === 'APPROVED') out.set(key, entry);
  }
  return out;
}

function isChargeDoc(entry: StoredJournalDoc, entity: CompanyEntity): boolean {
  return isGeneralJournal(entry) && entry.status !== 'REJECTED' && ASSET_GROUPS.includes(entry.purpose as AssetGroup) && asCompanyEntity(entry.entity) === entity;
}

/** Số đã ghi của từng thẻ trên một chứng từ. Dòng ghi ngược (điều chỉnh giảm) là số âm. */
function bookedByCard(doc: StoredJournalDoc): Map<string, number> {
  const out = new Map<string, number>();
  const add = (id: string, amount: number) => out.set(id, (out.get(id) || 0) + amount);
  const grouped = (doc as { cardCharges?: unknown }).cardCharges;
  if (Array.isArray(grouped)) {
    for (const item of grouped as Array<{ id?: unknown; amount?: unknown }>) if (item && typeof item.id === 'string') add(item.id, Math.round(Number(item.amount)) || 0);
    return out;
  }
  for (const line of parseJournalLines(doc.lines)) add(line.ref || '', signedCharge(line));
  return out;
}

/** Chứng từ còn đúng với các dòng tính lại: cùng số của từng thẻ, cùng TK Nợ, TK Có và mã đơn. */
function sameCharges(doc: StoredJournalDoc, lines: readonly StoredJournalLine[]): boolean {
  const left = bookedByCard(doc);
  for (const line of lines) left.set(line.ref || '', (left.get(line.ref || '') || 0) - signedCharge(line));
  return [...left.values()].every((value) => value === 0) && sameAccounts(parseJournalLines(doc.lines), lines);
}

/** Hai bộ dòng cộng theo cặp TK và mã đơn có bằng nhau không. Chứng từ gộp dòng vẫn so được. */
function sameAccounts(left: readonly StoredJournalLine[], right: readonly StoredJournalLine[]): boolean {
  const sums = new Map<string, number>();
  for (const [lines, sign] of [[left, 1], [right, -1]] as const) {
    for (const line of lines) {
      const key = [line.debitAccount, line.creditAccount, line.contractCode || ''].join('|');
      sums.set(key, (sums.get(key) || 0) + sign * (line.amount || 0));
    }
  }
  return [...sums.values()].every((value) => value === 0);
}

/**
 * Mọi tháng có số phải trích từ tháng đầu của thẻ đến hết `through`. Tháng kết thúc trước ngày số dư đầu kỳ không xét:
 * phần đó đã nằm trong số dư.
 */
export function monthCharges(entries: readonly StoredJournalDoc[], entity: CompanyEntity, through: string, openingDate = ''): MonthCharge[] {
  const cards = assetCards(entries, entity);
  const booked = monthDocs(entries, entity);
  const out: MonthCharge[] = [];
  let first = monthIndex(through) + 1;
  for (const card of cards) if (card.startMonth) first = Math.min(first, monthIndex(card.startMonth));
  // Thẻ bị hủy có thể còn nằm trên chứng từ chờ duyệt của tháng sớm hơn mọi thẻ còn lại.
  for (const doc of booked.values()) first = Math.min(first, monthIndex(doc.sourceRef || ''));
  for (let index = first; index <= monthIndex(through); index += 1) {
    const month = monthFromIndex(index);
    if (openingDate && monthEnd(month) < openingDate) continue;
    for (const group of ASSET_GROUPS) {
      const doc = booked.get(`${group}|${month}`);
      const lines = chargeLines(cards, month, group);
      if (!doc && !lines.length) continue;
      const state = !doc ? 'NONE' : doc.status === 'APPROVED' ? 'POSTED' : 'PENDING';
      out.push({ month, group, amount: journalTotal(lines), state, docCode: doc?.code || '', stale: state === 'PENDING' && !sameCharges(doc!, lines) });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Số đã ghi sổ khác số tính lại
// ---------------------------------------------------------------------------

export interface ChargeDrift {
  card: AssetCard;
  group: AssetGroup;
  /** Cộng mọi tháng đã vào sổ và các lần điều chỉnh. */
  booked: number;
  /** Tính lại theo thẻ cho đúng các tháng đó. */
  computed: number;
  /** computed − booked. Dương: sổ ghi thiếu. */
  diff: number;
}

/**
 * Thẻ sửa sau khi đã ghi sổ (đổi nguyên giá, số tháng, thêm thẻ vào tháng đã trích) thì tổng đã ghi khác tổng tính lại.
 * Xét lũy kế mọi tháng đã vào sổ, cộng chứng từ điều chỉnh, nên lập điều chỉnh xong là hết báo lệch.
 */
export function chargeDrift(entries: readonly StoredJournalDoc[], entity: CompanyEntity): ChargeDrift[] {
  const cards = assetCards(entries, entity, true);
  const sums = new Map<string, { booked: number; computed: number }>();
  const add = (group: AssetGroup, id: string, field: 'booked' | 'computed', value: number) => {
    const key = `${group}|${id}`;
    const found = sums.get(key) || { booked: 0, computed: 0 };
    found[field] += value;
    sums.set(key, found);
  };
  for (const doc of monthDocs(entries, entity).values()) {
    if (doc.status !== 'APPROVED') continue;
    const group = doc.purpose as AssetGroup;
    for (const line of chargeLines(cards, doc.sourceRef || '', group)) add(group, line.ref || '', 'computed', line.amount || 0);
    for (const [id, amount] of bookedByCard(doc)) add(group, id, 'booked', amount);
  }
  for (const doc of adjustDocs(entries, entity)) {
    if (doc.status === 'REJECTED') continue;
    for (const [id, amount] of bookedByCard(doc)) add(doc.purpose as AssetGroup, id, 'booked', amount);
  }
  const out: ChargeDrift[] = [];
  for (const group of ASSET_GROUPS) {
    for (const card of cards) {
      const sum = sums.get(`${group}|${card.id}`);
      if (sum && sum.booked !== sum.computed) out.push({ card, group, ...sum, diff: sum.computed - sum.booked });
    }
  }
  return out;
}

const ADJUST_REF = 'DC-';

/** Chứng từ điều chỉnh phần lệch, ghi vào cuối tháng `month`. `null`: nhóm này không lệch. */
export function buildAdjustJournal(input: {
  entries: readonly StoredJournalDoc[];
  entity: CompanyEntity;
  month: string;
  group: AssetGroup;
  actorName: string;
  knownAccount: (code: string) => boolean;
  now?: number;
}): JournalResult | null {
  const { entries, entity, month, group } = input;
  const rows = chargeDrift(entries, entity).filter((row) => row.group === group);
  if (!rows.length) return null;
  const earlier = adjustDocs(entries, entity).filter((doc) => doc.purpose === group);
  const waiting = earlier.find((doc) => doc.status === 'PENDING');
  if (waiting) return { ok: false, message: `Chứng từ điều chỉnh ${waiting.code || ''} đang chờ duyệt. Duyệt hoặc từ chối chứng từ đó rồi mới lập tiếp.` };
  const lines = rows.map(({ card, diff }): StoredJournalLine => {
    const wear = creditAccountOf(card);
    return {
      debitAccount: diff > 0 ? card.expenseAccount : wear,
      creditAccount: diff > 0 ? wear : card.expenseAccount,
      amount: Math.abs(diff),
      contractCode: card.contractCode,
      note: `Điều chỉnh ${GROUP_VERB[group]} đã ghi sổ: ${card.assetCode} ${card.assetName}`.trim(),
      ref: card.id
    };
  });
  // Số chứng từ theo lần điều chỉnh, không theo tháng: hai người cùng bấm mà chọn hai tháng khác nhau vẫn chỉ ra một chứng từ.
  const code = GROUP_CODE[group];
  const keys = fixedKeys(`gj-${code}-${entity}-dc`, `${code.toUpperCase()}-${entity}-DC`, earlier, true);
  return finishCharges({ ...input, date: monthEnd(month), note: `Điều chỉnh ${GROUP_LABEL[group]} theo thẻ tài sản`, lines, purpose: group, sourceRef: `${ADJUST_REF}${month}`, keys });
}

/** Chứng từ điều chỉnh của pháp nhân, kể cả đã từ chối. */
function adjustDocs(entries: readonly StoredJournalDoc[], entity: CompanyEntity): StoredJournalDoc[] {
  return entries.filter(
    (entry) =>
      isGeneralJournal(entry) && asCompanyEntity(entry.entity) === entity && ASSET_GROUPS.includes(entry.purpose as AssetGroup) && (entry.sourceRef || '').startsWith(ADJUST_REF)
  );
}

/** Thẻ đã có số trên chứng từ trích hoặc điều chỉnh chưa bị từ chối: không được hủy thẻ. */
export function cardBooked(entries: readonly StoredJournalDoc[], card: AssetCard): boolean {
  return entries.some((entry) => isChargeDoc(entry, card.entity) && bookedByCard(entry).has(card.id));
}

/** Hai thẻ còn dùng cùng gắn một tài sản: thường do hai người cùng lập. */
export function doubleLinked(cards: readonly AssetCard[]): AssetCard[][] {
  const groups = new Map<string, AssetCard[]>();
  for (const card of cards) if (card.assetId && !card.disposalDate) groups.set(card.assetId, [...(groups.get(card.assetId) || []), card]);
  return [...groups.values()].filter((group) => group.length > 1);
}

/**
 * Tháng cuối cùng thẻ này đã có trong chứng từ chờ duyệt hoặc đã duyệt, '' nếu chưa. Thẻ lập muộn được ghi bù bằng
 * chứng từ điều chỉnh thì tính mọi tháng đã vào sổ mà thẻ phải trích.
 */
export function lastBookedMonth(entries: readonly StoredJournalDoc[], card: AssetCard): string {
  const adjusted = adjustDocs(entries, card.entity).some((doc) => doc.status !== 'REJECTED' && bookedByCard(doc).has(card.id));
  let last = '';
  for (const doc of monthDocs(entries, card.entity).values()) {
    const month = doc.sourceRef || '';
    if (month <= last) continue;
    if (bookedByCard(doc).has(card.id) || (adjusted && doc.status === 'APPROVED' && chargeLines([card], month, doc.purpose as AssetGroup).length)) last = month;
  }
  return last;
}

/** Lỗi khi ghi giảm vào ngày `date`, '' nếu được. */
export function disposalError(input: { entries: readonly StoredJournalDoc[]; card: AssetCard; date: string; reason: string; today: string; openingDate?: string }): string {
  const { card, date } = input;
  if (!isIsoDate(date)) return 'Chọn ngày ghi giảm.';
  if (date > input.today) return 'Ngày ghi giảm không được sau hôm nay.';
  if (card.increaseDate && date < card.increaseDate) return `Ngày ghi giảm không được trước ngày ghi tăng ${viFromIso(card.increaseDate)}.`;
  if (input.openingDate && date < input.openingDate) return `Ngày ghi giảm không được trước ngày số dư đầu kỳ ${viFromIso(input.openingDate)}.`;
  if (!input.reason.trim()) return 'Nhập lý do ghi giảm.';
  const booked = lastBookedMonth(input.entries, card);
  if (booked > date.slice(0, 7)) {
    return `Thẻ này đã trích đến tháng ${monthText(booked)}. Chọn ngày ghi giảm từ tháng đó trở đi, hoặc nhờ Kế toán trưởng từ chối chứng từ các tháng sau nếu còn chờ duyệt.`;
  }
  return '';
}

/**
 * Lý do không duyệt được chứng từ trích, điều chỉnh, ghi giảm; '' nếu duyệt được hoặc không phải chứng từ của tài sản.
 * Thẻ đổi hoặc bị hủy sau lúc lập thì chứng từ mang số cũ, duyệt vào là sổ lệch thẻ.
 */
export function assetApprovalBlock(entries: readonly StoredJournalDoc[], doc: StoredJournalDoc): string {
  const entity = asCompanyEntity(doc.entity);
  const source = doc.sourceRef || '';
  const old = 'Không duyệt được: thẻ tài sản đã đổi từ lúc lập chứng từ này. Từ chối rồi lập lại ở tab Tài sản, khấu hao.';
  if (doc.purpose === DISPOSAL_PURPOSE) {
    const card = assetCards(entries, entity).find((item) => item.id === source);
    if (!card || !card.disposalDate) return 'Không duyệt được: thẻ tài sản đã hủy hoặc đã bỏ ghi giảm. Từ chối chứng từ này.';
    if (docsOf(entries, entity, DISPOSAL_PURPOSE, source).some((other) => other.id !== doc.id && other.status === 'APPROVED')) {
      return `Không duyệt được: ${card.assetCode} đã có chứng từ ghi giảm vào sổ. Từ chối chứng từ này.`;
    }
    return doc.entryDate === card.disposalDate && sameAccounts(parseJournalLines(doc.lines), disposalLines(card)) ? '' : old;
  }
  if (!ASSET_GROUPS.includes(doc.purpose as AssetGroup)) return '';
  const group = doc.purpose as AssetGroup;
  if (isMonth(source)) {
    if (docsOf(entries, entity, group, source).some((other) => other.id !== doc.id && other.status === 'APPROVED')) {
      return `Không duyệt được: tháng ${monthText(source)} đã có chứng từ ${GROUP_LABEL[group]} vào sổ. Từ chối chứng từ này.`;
    }
    return sameCharges(doc, chargeLines(assetCards(entries, entity), source, group)) ? '' : old;
  }
  if (source.startsWith(ADJUST_REF)) {
    // Phần lệch đã cộng cả chứng từ này: còn lệch ở thẻ nó ghi nghĩa là số điều chỉnh không còn đúng.
    const mine = bookedByCard(doc);
    return chargeDrift(entries, entity).some((row) => row.group === group && mine.has(row.card.id)) ? old : '';
  }
  return '';
}
