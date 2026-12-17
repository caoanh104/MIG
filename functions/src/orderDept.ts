/**
 * Lưu đồ thực hiện đơn hàng MIG (V10.03): việc của P. Văn phòng và P. Đầu tư gắn với đơn.
 * Căn cứ sheet "Cấu trúc phòng ban" (B11, B17: Văn phòng; Q11, P16, P17: Đầu tư).
 *
 * P. Văn phòng
 * - Pháp chế rà soát hợp đồng (B11 "rà soát hợp đồng, văn bản pháp lý"): Kinh doanh đề nghị, Văn phòng ghi ý kiến.
 *   Người đề nghị không tự ghi ý kiến.
 * - Lưu trữ hồ sơ đơn khi đơn đã xong (B17 "văn thư, lưu trữ, hồ sơ pháp lý"): Kinh doanh bàn giao danh mục,
 *   Văn phòng nhận, ghi nơi lưu và hạn lưu (hoặc trả lại khi thiếu).
 * - Đóng dấu, vào sổ văn bản đến/đi của đơn dùng sổ Công văn & Con dấu sẵn có (erp_office_registers), không ở đây.
 *
 * P. Đầu tư
 * - Đề xuất đầu tư gắn với đơn (P17.2, P17.3, P17.5): nhu cầu, số tiền, hiệu quả dự kiến, thời gian hoàn vốn;
 *   Tài chính – Kế toán cho ý kiến nguồn vốn; Ban TGĐ duyệt (người lập / người trình không tự duyệt);
 *   P. Đầu tư theo dõi triển khai (tiến độ, số đã chi).
 *
 * Lưu ở erp_order_flow (không có khối rules: trình duyệt không đọc/ghi trực tiếp), qua writeOrderDept / readOrderDept.
 * Lõi thuần, không phụ thuộc firebase-admin.
 */
import {
  entityOk,
  isActive,
  isBoard,
  memberOf,
  whoName,
  type Doc,
  type Entity,
  type FlowResult,
  type Who,
} from './orderFlow';

export const DEPT_KINDS = ['LEGAL_REVIEW', 'ARCHIVE', 'INVEST'] as const;
export type DeptKind = (typeof DEPT_KINDS)[number];

/** Hồ sơ của P. Văn phòng / P. Đầu tư: readOrderFlow không trả các loại này (đọc qua readOrderDept). */
export function isDeptStepDoc(d: Doc): boolean {
  return (DEPT_KINDS as readonly string[]).includes(String(d.kind));
}

export const DEPT = {
  VP: 'PHONG_HANH_CHINH_NHAN_SU',
  KD: 'PHONG_KINH_DOANH',
  SX: 'KHOI_SAN_XUAT_MES',
  CN: 'KHOI_RD_CONG_NGHE',
  TC: 'PHONG_TAI_CHINH_KE_TOAN',
} as const;

/**
 * Phần mềm chưa có nhóm quyền "Đầu tư" (orgStructure: permissionDept null). Nhân sự P. Đầu tư theo sơ đồ
 * là hai Phó TGĐ (Ban TGĐ). Ngoài Ban TGĐ, tài khoản có tên đơn vị (departmentName) là một trong các tên dưới
 * cũng được lập đề xuất. Đổi danh sách ở đây khi có nhóm quyền riêng.
 */
export const INVEST_UNIT_NAMES = ['đầu tư', 'p. đầu tư', 'phòng đầu tư'];

/** Trạng thái hợp đồng coi là đã xong, được bàn giao hồ sơ lưu trữ. */
export const ARCHIVE_CONTRACT_STATUSES = ['completed', 'liquidated', 'terminated'];

/** Hạn lưu mặc định (năm) và giới hạn. */
export const ARCHIVE_DEFAULT_YEARS = 10;
export const ARCHIVE_MAX_YEARS = 50;

/** Ban TGĐ chỉ duyệt khi Tài chính – Kế toán đã cho ý kiến nguồn vốn (P17.3). Đặt false nếu không bắt buộc. */
export const INVEST_REQUIRE_FINANCE = true;

export const NOTE_MAX = 2000;
export const REASON_MIN = 5;
const HISTORY_MAX = 60;
const ITEMS_MAX = 40;
const PROGRESS_MAX = 60;
const MONEY_MAX = 1e13;

const str = (v: unknown): v is string => typeof v === 'string';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown): string => (str(v) ? v : '');
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const deny = (message = 'Không có quyền thực hiện thao tác này.'): FlowResult<never> => ({ ok: false, code: 'permission-denied', message });
const bad = (message: string): FlowResult<never> => ({ ok: false, code: 'invalid-argument', message });
const pre = (message: string): FlowResult<never> => ({ ok: false, code: 'failed-precondition', message });
const missing = (message: string): FlowResult<never> => ({ ok: false, code: 'not-found', message });

function entityOf(v: unknown): Entity | null {
  return v === 'MIG' || v === 'MVN' || v === 'MSG' ? v : null;
}

function history(prev: unknown, entry: { at: string; byUid: string; by: string; action: string; note?: string }): Doc[] {
  const list = Array.isArray(prev) ? (prev as Doc[]) : [];
  return [...list, { ...entry, note: (entry.note || '').slice(0, NOTE_MAX) }].slice(-HISTORY_MAX);
}

function note(v: unknown): string | null {
  const s = text(v).trim();
  return s.length > NOTE_MAX ? null : s;
}

function reason(v: unknown): string | null {
  const s = text(v).trim();
  return s.length < REASON_MIN || s.length > NOTE_MAX ? null : s;
}

// ---- Ai làm gì ----

function normName(v: unknown): string {
  return text(v).trim().toLowerCase().replace(/\s+/g, ' ');
}

export function isOfficeStaff(w: Who, nowMs: number): boolean {
  return isActive(w) && (w.admin || memberOf(w, DEPT.VP, nowMs));
}

/** P. Đầu tư: Ban TGĐ (hai Phó TGĐ phụ trách) hoặc tài khoản thuộc đơn vị Đầu tư. */
export function isInvestStaff(w: Who): boolean {
  if (!isActive(w)) return false;
  if (isBoard(w)) return true;
  return INVEST_UNIT_NAMES.includes(normName((w.actor || {}).departmentName));
}

export function isFinanceStaff(w: Who, nowMs: number): boolean {
  return isActive(w) && memberOf(w, DEPT.TC, nowMs);
}

/** Người của đơn: Kinh doanh, Sản xuất, Ban Công nghệ (cả kiêm nhiệm) hoặc Ban TGĐ. */
export function isOrderStaff(w: Who, nowMs: number): boolean {
  return isActive(w) && (isBoard(w) || [DEPT.KD, DEPT.SX, DEPT.CN].some((d) => memberOf(w, d, nowMs)));
}

function isSales(w: Who, nowMs: number): boolean {
  return isActive(w) && (isBoard(w) || memberOf(w, DEPT.KD, nowMs));
}

/** Ai xem đề xuất đầu tư: Ban TGĐ, P. Đầu tư, Tài chính – Kế toán, người lập, người của đơn (cùng pháp nhân). */
export function canReadInvest(w: Who, d: Doc, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, d.entity)) return false;
  return isInvestStaff(w) || isFinanceStaff(w, nowMs) || d.createdByUid === w.uid || isOrderStaff(w, nowMs);
}

export function canReadDeptDoc(w: Who, d: Doc, nowMs: number): boolean {
  if (d.kind === 'INVEST') return canReadInvest(w, d, nowMs);
  return isActive(w) && entityOk(w, d.entity);
}

// ---- Hợp đồng ----

export interface ContractInfo {
  id: string;
  entity: Entity;
  code: string;
  status: string;
}

export function contractInfo(id: string, c: Doc | null): ContractInfo | null {
  if (!c) return null;
  const entity = entityOf(c.entity);
  if (!entity) return null;
  return { id, entity, code: text(c.code).slice(0, 64), status: text(c.status) };
}

export function legalDocId(contractId: string): string {
  return `lgr-${contractId}`;
}

export function archiveDocId(contractId: string): string {
  return `arc-${contractId}`;
}

// ---- Pháp chế rà soát hợp đồng ----

export function requestLegalReview(w: Who, input: { note?: unknown }, ct: ContractInfo | null, cur: Doc | null, now: string): FlowResult {
  if (!ct) return missing('Không tìm thấy hợp đồng.');
  const nowMs = Date.parse(now);
  if (!isSales(w, nowMs) || !entityOk(w, ct.entity)) return deny('Chỉ Phòng Kinh doanh hoặc Ban TGĐ gửi đề nghị rà soát hợp đồng.');
  if (cur && cur.status === 'REQUESTED') return pre('Đã gửi đề nghị, đang chờ Văn phòng rà soát.');
  const n = note(input.note);
  if (n === null) return bad(`Ghi chú tối đa ${NOTE_MAX} ký tự.`);
  const by = whoName(w);
  const round = (num(cur?.round) ? (cur?.round as number) : 0) + 1;
  return {
    ok: true,
    id: legalDocId(ct.id),
    data: {
      ...(cur || {}),
      id: legalDocId(ct.id),
      kind: 'LEGAL_REVIEW',
      entity: ct.entity,
      contractId: ct.id,
      contractCode: ct.code,
      status: 'REQUESTED',
      round,
      requestNote: n,
      requestedBy: by,
      requestedByUid: w.uid,
      requestedAt: now,
      result: '',
      reviewNote: '',
      reviewedBy: '',
      reviewedByUid: '',
      reviewedAt: '',
      history: history(cur?.history, { at: now, byUid: w.uid, by, action: 'DE_NGHI_RA_SOAT', note: n }),
      createdAt: text(cur?.createdAt) || now,
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

export function reviewLegal(w: Who, input: { result?: unknown; note?: unknown }, cur: Doc | null, now: string): FlowResult {
  if (!cur || cur.kind !== 'LEGAL_REVIEW') return missing('Chưa có đề nghị rà soát hợp đồng.');
  if (cur.status !== 'REQUESTED') return pre('Đề nghị đã được rà soát. Kinh doanh gửi lại nếu cần rà soát tiếp.');
  if (!isOfficeStaff(w, Date.parse(now)) || !entityOk(w, cur.entity)) return deny('Chỉ P. Văn phòng (pháp chế) ghi ý kiến rà soát.');
  if (cur.requestedByUid === w.uid) return deny('Người đề nghị không tự ghi ý kiến rà soát.');
  const result = input.result === 'OK' || input.result === 'FIX' ? input.result : null;
  if (!result) return bad('Chọn kết quả rà soát.');
  const n = result === 'FIX' ? reason(input.note) : note(input.note);
  if (n === null) return bad(result === 'FIX' ? 'Ghi điểm cần sửa (ít nhất 5 ký tự).' : `Ý kiến tối đa ${NOTE_MAX} ký tự.`);
  const by = whoName(w);
  return {
    ok: true,
    id: text(cur.id),
    data: {
      ...cur,
      status: result === 'OK' ? 'OK' : 'FIX',
      result,
      reviewNote: n,
      reviewedBy: by,
      reviewedByUid: w.uid,
      reviewedAt: now,
      history: history(cur.history, { at: now, byUid: w.uid, by, action: result === 'OK' ? 'DAT' : 'CAN_SUA', note: n }),
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

// ---- Lưu trữ hồ sơ đơn ----

export type ArchiveForm = 'GOC' | 'SAO' | 'DIEN_TU';

export interface ArchiveItem {
  key: string;
  label: string;
  form: ArchiveForm;
  copies: number;
}

/** Danh mục gợi ý theo lưu đồ (đổi ở đây). Kinh doanh bỏ mục không có, thêm mục khác. */
export const ARCHIVE_CHECKLIST: Array<{ key: string; label: string }> = [
  { key: 'HOP_DONG', label: 'Hợp đồng / PO đã ký và phụ lục' },
  { key: 'BAO_GIA', label: 'Báo giá đã gửi khách, tờ trình giá đã duyệt' },
  { key: 'KE_HOACH', label: 'Kế hoạch thực hiện đã duyệt' },
  { key: 'TAI_LIEU_KT', label: 'Tài liệu kỹ thuật bàn giao (BOM, hướng dẫn)' },
  { key: 'BB_NGHIEM_THU', label: 'Biên bản nghiệm thu, bàn giao hàng' },
  { key: 'HOA_DON', label: 'Hóa đơn GTGT, chứng từ giao hàng' },
  { key: 'DOI_CHIEU', label: 'Biên bản đối chiếu công nợ' },
  { key: 'THANH_LY', label: 'Biên bản thanh lý hợp đồng' },
];

const FORMS: ArchiveForm[] = ['GOC', 'SAO', 'DIEN_TU'];

function cleanItems(raw: unknown): ArchiveItem[] | string {
  if (!Array.isArray(raw) || raw.length === 0) return 'Danh mục hồ sơ chưa có mục nào.';
  if (raw.length > ITEMS_MAX) return `Danh mục tối đa ${ITEMS_MAX} mục.`;
  const out: ArchiveItem[] = [];
  const keys = new Set<string>();
  for (let i = 0; i < raw.length; i += 1) {
    const r = (raw[i] && typeof raw[i] === 'object' ? raw[i] : {}) as Doc;
    const label = text(r.label).trim();
    if (!label || label.length > 200) return `Tên hồ sơ ở dòng ${i + 1} phải có, tối đa 200 ký tự.`;
    const form = FORMS.includes(r.form as ArchiveForm) ? (r.form as ArchiveForm) : null;
    if (!form) return `Chọn bản gốc, bản sao hoặc bản điện tử ở dòng ${i + 1}.`;
    const copies = r.copies === undefined ? 1 : r.copies;
    if (!num(copies) || !Number.isInteger(copies) || copies < 1 || copies > 100) return `Số bản ở dòng ${i + 1} từ 1 đến 100.`;
    let key = text(r.key).trim().slice(0, 40) || `m${i + 1}`;
    while (keys.has(key)) key = `${key}-${i + 1}`;
    keys.add(key);
    out.push({ key, label, form, copies });
  }
  return out;
}

export function addYears(iso: string, years: number): string {
  const d = new Date(iso);
  d.setUTCFullYear(d.getUTCFullYear() + years);
  return d.toISOString().slice(0, 10);
}

export function handoverArchive(w: Who, input: { items?: unknown; note?: unknown }, ct: ContractInfo | null, cur: Doc | null, now: string): FlowResult {
  if (!ct) return missing('Không tìm thấy hợp đồng.');
  if (!isSales(w, Date.parse(now)) || !entityOk(w, ct.entity)) return deny('Chỉ Phòng Kinh doanh hoặc Ban TGĐ bàn giao hồ sơ đơn cho Văn phòng.');
  if (!ARCHIVE_CONTRACT_STATUSES.includes(ct.status)) return pre('Hợp đồng chưa hoàn thành, thanh lý hoặc chấm dứt nên chưa bàn giao lưu trữ.');
  if (cur && cur.status !== 'RETURNED') return pre(cur.status === 'ARCHIVED' ? 'Hồ sơ đơn đã lưu trữ.' : 'Đã bàn giao, đang chờ Văn phòng nhận.');
  const items = cleanItems(input.items);
  if (typeof items === 'string') return bad(items);
  const n = note(input.note);
  if (n === null) return bad(`Ghi chú tối đa ${NOTE_MAX} ký tự.`);
  const by = whoName(w);
  const id = archiveDocId(ct.id);
  return {
    ok: true,
    id,
    data: {
      ...(cur || {}),
      id,
      kind: 'ARCHIVE',
      entity: ct.entity,
      contractId: ct.id,
      contractCode: ct.code,
      status: 'HANDED',
      items,
      handoverNote: n,
      handedBy: by,
      handedByUid: w.uid,
      handedAt: now,
      returnReason: '',
      location: '',
      electronicRef: '',
      retentionYears: 0,
      retainUntil: '',
      archivedBy: '',
      archivedByUid: '',
      archivedAt: '',
      history: history(cur?.history, { at: now, byUid: w.uid, by, action: 'BAN_GIAO', note: n }),
      createdAt: text(cur?.createdAt) || now,
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

export function receiveArchive(
  w: Who,
  input: { decision?: unknown; location?: unknown; electronicRef?: unknown; retentionYears?: unknown; reason?: unknown },
  cur: Doc | null,
  now: string
): FlowResult {
  if (!cur || cur.kind !== 'ARCHIVE') return missing('Chưa có phiếu bàn giao hồ sơ đơn.');
  if (cur.status !== 'HANDED') return pre('Phiếu không ở trạng thái chờ nhận.');
  if (!isOfficeStaff(w, Date.parse(now)) || !entityOk(w, cur.entity)) return deny('Chỉ P. Văn phòng nhận và lưu hồ sơ đơn.');
  if (cur.handedByUid === w.uid) return deny('Người bàn giao không tự nhận lưu.');
  const by = whoName(w);
  if (input.decision === 'RETURN') {
    const r = reason(input.reason);
    if (r === null) return bad('Ghi hồ sơ còn thiếu hoặc lý do trả lại (ít nhất 5 ký tự).');
    return {
      ok: true,
      id: text(cur.id),
      data: {
        ...cur,
        status: 'RETURNED',
        returnReason: r,
        history: history(cur.history, { at: now, byUid: w.uid, by, action: 'TRA_LAI', note: r }),
        updatedAt: now,
        updatedByUid: w.uid,
      },
    };
  }
  if (input.decision !== 'ACCEPT') return bad('Quyết định không hợp lệ.');
  const location = text(input.location).trim();
  if (location.length < 2 || location.length > 300) return bad('Ghi nơi lưu (tủ, kệ, hộp hoặc thư mục).');
  const electronicRef = text(input.electronicRef).trim();
  if (electronicRef.length > 300) return bad('Mã hoặc đường dẫn bản điện tử tối đa 300 ký tự.');
  const years = input.retentionYears === undefined || input.retentionYears === '' ? ARCHIVE_DEFAULT_YEARS : input.retentionYears;
  if (!num(years) || !Number.isInteger(years) || years < 1 || years > ARCHIVE_MAX_YEARS) return bad(`Hạn lưu từ 1 đến ${ARCHIVE_MAX_YEARS} năm.`);
  return {
    ok: true,
    id: text(cur.id),
    data: {
      ...cur,
      status: 'ARCHIVED',
      location,
      electronicRef,
      retentionYears: years,
      retainUntil: addYears(now, years),
      archivedBy: by,
      archivedByUid: w.uid,
      archivedAt: now,
      history: history(cur.history, { at: now, byUid: w.uid, by, action: 'LUU_TRU', note: `${location}; ${years} năm` }),
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

// ---- Đề xuất đầu tư ----

export type InvestStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'IMPLEMENTING' | 'DONE' | 'CANCELLED';
export const INVEST_CATEGORIES = ['THIET_BI', 'MAY_MOC', 'MO_RONG_CONG_SUAT', 'CONG_NGHE', 'KHAC'] as const;
export const INVEST_SOURCES = ['CONG_SUAT', 'THIET_BI_TRUNG', 'NHAN_LUC', 'KHAC'] as const;

/** Thời gian hoàn vốn (tháng, 1 chữ số thập phân). null khi chưa có lợi ích / tháng. */
export function paybackMonths(amount: unknown, monthlyBenefit: unknown): number | null {
  if (!num(amount) || amount <= 0 || !num(monthlyBenefit) || monthlyBenefit <= 0) return null;
  return Math.round((amount / monthlyBenefit) * 10) / 10;
}

export interface InvestSaveInput {
  id?: unknown;
  contractId?: unknown;
  planId?: unknown;
  source?: unknown;
  category?: unknown;
  title?: unknown;
  need?: unknown;
  amount?: unknown;
  monthlyBenefit?: unknown;
  benefitNote?: unknown;
  risk?: unknown;
  expectedStart?: unknown;
  expectedDone?: unknown;
}

function money(v: unknown, label: string, allowZero: boolean): number | string {
  const x = v === undefined || v === null || v === '' ? 0 : v;
  if (!num(x) || x < 0 || x > MONEY_MAX || (!allowZero && x === 0)) return `${label} không hợp lệ.`;
  return Math.round(x);
}

function dayOrEmpty(v: unknown): string | null {
  const s = text(v).trim();
  if (!s) return '';
  return DAY_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? s : null;
}

/** Ai sửa phương án: P. Đầu tư, hoặc người lập khi còn nháp / bị trả lại. */
export function canEditInvest(w: Who, d: Doc, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, d.entity)) return false;
  if (d.status !== 'DRAFT' && d.status !== 'REJECTED') return false;
  return isInvestStaff(w) || (d.createdByUid === w.uid && isOrderStaff(w, nowMs));
}

export function saveInvest(
  w: Who,
  input: InvestSaveInput,
  look: { contract: ContractInfo | null; cur: Doc | null; plan: Doc | null },
  now: string,
  newId: string
): FlowResult {
  const nowMs = Date.parse(now);
  const cur = look.cur;
  if (cur && cur.kind !== 'INVEST') return missing('Không tìm thấy đề xuất đầu tư.');
  if (!cur) {
    if (!look.contract) return missing('Không tìm thấy hợp đồng.');
    if (!(isInvestStaff(w) || isOrderStaff(w, nowMs)) || !entityOk(w, look.contract.entity)) {
      return deny('Chỉ P. Đầu tư, Ban TGĐ hoặc người của đơn (Kinh doanh, Sản xuất, Ban Công nghệ) báo nhu cầu đầu tư.');
    }
  } else if (!canEditInvest(w, cur, nowMs)) {
    return cur.status === 'DRAFT' || cur.status === 'REJECTED'
      ? deny('Chỉ P. Đầu tư hoặc người lập sửa đề xuất.')
      : pre('Đề xuất đã trình hoặc đã duyệt, không sửa được.');
  }
  const title = text(input.title).trim();
  if (title.length < 3 || title.length > 200) return bad('Tên đề xuất từ 3 đến 200 ký tự.');
  const need = text(input.need).trim();
  if (need.length < REASON_MIN || need.length > NOTE_MAX) return bad('Mô tả nhu cầu đầu tư (ít nhất 5 ký tự).');
  const category = (INVEST_CATEGORIES as readonly string[]).includes(text(input.category)) ? text(input.category) : null;
  if (!category) return bad('Chọn loại đầu tư.');
  const source = (INVEST_SOURCES as readonly string[]).includes(text(input.source)) ? text(input.source) : 'KHAC';
  const amount = money(input.amount, 'Số tiền đầu tư', true);
  if (typeof amount === 'string') return bad(amount);
  const monthlyBenefit = money(input.monthlyBenefit, 'Lợi ích dự kiến mỗi tháng', true);
  if (typeof monthlyBenefit === 'string') return bad(monthlyBenefit);
  const benefitNote = note(input.benefitNote);
  const risk = note(input.risk);
  if (benefitNote === null || risk === null) return bad(`Ghi chú hiệu quả, rủi ro tối đa ${NOTE_MAX} ký tự.`);
  const expectedStart = dayOrEmpty(input.expectedStart);
  const expectedDone = dayOrEmpty(input.expectedDone);
  if (expectedStart === null || expectedDone === null) return bad('Ngày dự kiến chưa đúng (năm-tháng-ngày).');
  if (expectedStart && expectedDone && expectedDone < expectedStart) return bad('Ngày xong không được trước ngày bắt đầu.');
  let planId = text(input.planId).trim();
  if (!cur && planId) {
    if (!look.plan || look.plan.contractId !== look.contract?.id) return bad('Kế hoạch không thuộc hợp đồng này.');
  } else if (cur) {
    planId = text(cur.planId);
  }
  const by = whoName(w);
  const base: Doc = cur
    ? { ...cur }
    : {
        id: newId,
        kind: 'INVEST',
        entity: look.contract!.entity,
        contractId: look.contract!.id,
        contractCode: look.contract!.code,
        planId,
        status: 'DRAFT',
        createdBy: by,
        createdByUid: w.uid,
        createdAt: now,
        submittedBy: '',
        submittedByUid: '',
        submittedAt: '',
        finance: null,
        decision: null,
        progress: [],
        spent: 0,
        history: [],
      };
  return {
    ok: true,
    id: text(base.id),
    data: {
      ...base,
      source,
      category,
      title,
      need,
      amount,
      monthlyBenefit,
      paybackMonths: paybackMonths(amount, monthlyBenefit),
      benefitNote,
      risk,
      expectedStart,
      expectedDone,
      history: history(base.history, { at: now, byUid: w.uid, by, action: cur ? 'SUA' : 'LAP' }),
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

export function submitInvest(w: Who, cur: Doc | null, now: string): FlowResult {
  if (!cur || cur.kind !== 'INVEST') return missing('Không tìm thấy đề xuất đầu tư.');
  if (!isInvestStaff(w) || !entityOk(w, cur.entity)) return deny('Chỉ P. Đầu tư trình Ban TGĐ.');
  if (cur.status !== 'DRAFT' && cur.status !== 'REJECTED') return pre('Đề xuất đã trình.');
  if (!num(cur.amount) || cur.amount <= 0) return bad('Nhập số tiền đầu tư trước khi trình.');
  if (!text(cur.benefitNote).trim() && !(num(cur.monthlyBenefit) && cur.monthlyBenefit > 0)) {
    return bad('Ghi hiệu quả dự kiến (lợi ích mỗi tháng hoặc mô tả) trước khi trình.');
  }
  const by = whoName(w);
  return {
    ok: true,
    id: text(cur.id),
    data: {
      ...cur,
      status: 'SUBMITTED',
      submittedBy: by,
      submittedByUid: w.uid,
      submittedAt: now,
      finance: null,
      decision: null,
      history: history(cur.history, { at: now, byUid: w.uid, by, action: 'TRINH' }),
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

export function financeInvest(w: Who, input: { verdict?: unknown; note?: unknown }, cur: Doc | null, now: string): FlowResult {
  if (!cur || cur.kind !== 'INVEST') return missing('Không tìm thấy đề xuất đầu tư.');
  if (cur.status !== 'SUBMITTED') return pre('Chỉ cho ý kiến khi đề xuất đang chờ duyệt.');
  if (!isFinanceStaff(w, Date.parse(now)) || !entityOk(w, cur.entity)) return deny('Chỉ Phòng Tài chính – Kế toán cho ý kiến nguồn vốn.');
  if (cur.submittedByUid === w.uid || cur.createdByUid === w.uid) return deny('Người lập hoặc người trình không tự cho ý kiến.');
  const verdict = input.verdict === 'OK' || input.verdict === 'CONCERN' ? input.verdict : null;
  if (!verdict) return bad('Chọn ý kiến: đủ nguồn vốn hoặc cần lưu ý.');
  const n = reason(input.note);
  if (n === null) return bad('Ghi ý kiến nguồn vốn, kế hoạch giải ngân (ít nhất 5 ký tự).');
  const by = whoName(w);
  return {
    ok: true,
    id: text(cur.id),
    data: {
      ...cur,
      finance: { verdict, note: n, by, byUid: w.uid, at: now },
      history: history(cur.history, { at: now, byUid: w.uid, by, action: verdict === 'OK' ? 'TCKT_DONG_Y' : 'TCKT_LUU_Y', note: n }),
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

export function decideInvest(w: Who, input: { decision?: unknown; note?: unknown }, cur: Doc | null, now: string): FlowResult {
  if (!cur || cur.kind !== 'INVEST') return missing('Không tìm thấy đề xuất đầu tư.');
  if (cur.status !== 'SUBMITTED') return pre('Đề xuất không ở trạng thái chờ duyệt.');
  if (!isBoard(w) || !isActive(w) || !entityOk(w, cur.entity)) return deny('Chỉ Ban TGĐ duyệt đề xuất đầu tư.');
  if (cur.createdByUid === w.uid || cur.submittedByUid === w.uid) return deny('Người lập hoặc người trình không tự duyệt.');
  const approve = input.decision === 'APPROVE';
  if (!approve && input.decision !== 'REJECT') return bad('Quyết định không hợp lệ.');
  if (approve && INVEST_REQUIRE_FINANCE && !cur.finance) return pre('Chờ Tài chính – Kế toán cho ý kiến nguồn vốn trước khi duyệt.');
  const n = approve ? note(input.note) : reason(input.note);
  if (n === null) return bad(approve ? `Ý kiến tối đa ${NOTE_MAX} ký tự.` : 'Ghi lý do không duyệt (ít nhất 5 ký tự).');
  const by = whoName(w);
  return {
    ok: true,
    id: text(cur.id),
    data: {
      ...cur,
      status: approve ? 'APPROVED' : 'REJECTED',
      decision: { approved: approve, note: n, by, byUid: w.uid, at: now },
      history: history(cur.history, { at: now, byUid: w.uid, by, action: approve ? 'DUYET' : 'KHONG_DUYET', note: n }),
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

const NEXT: Record<string, InvestStatus[]> = {
  APPROVED: ['IMPLEMENTING', 'DONE', 'CANCELLED'],
  IMPLEMENTING: ['IMPLEMENTING', 'DONE', 'CANCELLED'],
};

/** P. Đầu tư ghi tiến độ triển khai, số đã chi (cộng dồn), đưa vào sử dụng hoặc dừng. */
export function progressInvest(w: Who, input: { status?: unknown; note?: unknown; spent?: unknown }, cur: Doc | null, now: string): FlowResult {
  if (!cur || cur.kind !== 'INVEST') return missing('Không tìm thấy đề xuất đầu tư.');
  if (!isInvestStaff(w) || !entityOk(w, cur.entity)) return deny('Chỉ P. Đầu tư cập nhật triển khai.');
  const allowed = NEXT[text(cur.status)] || [];
  if (!allowed.length) return pre('Chỉ cập nhật triển khai cho đề xuất đã được duyệt.');
  const status = text(input.status) as InvestStatus;
  if (!allowed.includes(status)) return bad('Trạng thái triển khai không hợp lệ.');
  const n = reason(input.note);
  if (n === null) return bad('Ghi nội dung tiến độ (ít nhất 5 ký tự).');
  const add = money(input.spent, 'Số đã chi thêm', true);
  if (typeof add === 'string') return bad(add);
  const spent = (num(cur.spent) ? cur.spent : 0) + add;
  const by = whoName(w);
  const list = Array.isArray(cur.progress) ? (cur.progress as Doc[]) : [];
  return {
    ok: true,
    id: text(cur.id),
    data: {
      ...cur,
      status,
      spent,
      progress: [...list, { at: now, by, byUid: w.uid, status, note: n, spent: add }].slice(-PROGRESS_MAX),
      history: history(cur.history, { at: now, byUid: w.uid, by, action: status, note: n }),
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}
