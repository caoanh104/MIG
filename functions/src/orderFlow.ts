/**
 * Lưu đồ V10.03, giai đoạn VI–VII (đơn MIG/MVN) và VII–IX (đơn R&D): chốt BOM, phiếu bàn giao nội bộ,
 * phiếu chuyển giao thiết kế R&D, trạng thái mốc kế hoạch R&D.
 *
 * Tất cả ghi vào erp_order_flow qua hàm máy chủ writeOrderFlow (orderFlowCallables.ts), đọc qua readOrderFlow.
 * Không thêm dòng nào vào firestore.rules (rules sát giới hạn 256.000 byte): collection này không có khối
 * match nên trình duyệt không đọc/ghi trực tiếp được.
 *
 * File này là lõi thuần (không phụ thuộc firebase-admin) để giao diện dùng lại được và test chạy không cần emulator.
 */
import { isDeptHead, isDeptMember } from './extraDepartments';

export const ORDER_FLOW_COLLECTION = 'erp_order_flow';
export const CONTRACT_COLLECTION = 'erp_contracts';
export const PLAN_COLLECTION = 'erp_execution_plans';
export const LOT_COLLECTION = 'erp_order_lots';
export const ECN_COLLECTION = 'erp_ecn';

export const BOM_MAX_LINES = 300;
export const BOM_MAX_VERSIONS = 20;
export const HISTORY_MAX = 60;
export const DOCS_MAX = 20;
export const NOTE_MAX = 2000;
export const REASON_MIN = 5;

export type Entity = 'MIG' | 'MVN' | 'MSG';
export type Doc = Record<string, unknown>;

export type FlowResult<T = Doc> =
  | { ok: true; id: string; data: T }
  | { ok: false; code: 'invalid-argument' | 'permission-denied' | 'failed-precondition' | 'not-found' | 'aborted'; message: string };

const deny = (message = 'Không có quyền thực hiện thao tác này.'): FlowResult<never> => ({ ok: false, code: 'permission-denied', message });
const bad = (message: string): FlowResult<never> => ({ ok: false, code: 'invalid-argument', message });
const pre = (message: string): FlowResult<never> => ({ ok: false, code: 'failed-precondition', message });
const missing = (message: string): FlowResult<never> => ({ ok: false, code: 'not-found', message });

// ---- Người gọi ----

export interface Who {
  uid: string;
  /** Token quản trị đã đối chiếu hồ sơ (resolveOrderIdentity). */
  admin: boolean;
  /** Hồ sơ erp_users; null khi không xác định được. */
  actor: Doc | null;
}

const str = (v: unknown): v is string => typeof v === 'string';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown): string => (str(v) ? v : '');

function profile(w: Who): Doc {
  return w.actor || {};
}

export function isActive(w: Who): boolean {
  if (w.admin) return true;
  const p = w.actor;
  if (!p) return false;
  return text(p.accountKind) !== 'CUSTOMER' && text(p.role) !== '' &&
    (p.status === undefined || p.status === 'ACTIVE') && p.authPasswordResetRequired !== true;
}

export function isBoard(w: Who): boolean {
  if (w.admin) return true;
  const p = profile(w);
  return p.role === 'SUPREME_ADMIN' || p.departmentCode === 'BAN_TONG_GIAM_DOC';
}

export function entityOk(w: Who, entity: unknown): boolean {
  if (isBoard(w)) return true;
  const own = text(profile(w).entity);
  return own === 'ALL' || (own !== '' && own === entity);
}

/** Thành viên phòng (cả kiêm nhiệm còn hạn). */
export function memberOf(w: Who, dept: string, nowMs: number): boolean {
  return isDeptMember(profile(w) as { departmentCode?: unknown; extraDeptUntil?: unknown }, dept, nowMs);
}

/** Trưởng phòng: phòng chính, hoặc kiêm nhiệm có quyền trưởng phòng còn hạn (như activeDeptHead của rules). */
export function headOf(w: Who, dept: string, nowMs: number): boolean {
  return isDeptHead(profile(w) as { role?: unknown; departmentCode?: unknown; extraDeptHeadUntil?: unknown }, dept, nowMs);
}

export function whoName(w: Who): string {
  const p = profile(w);
  return (text(p.fullName) || text(p.email) || (w.admin ? 'Quản trị' : w.uid)).slice(0, 120);
}

function entityOf(v: unknown): Entity | null {
  return v === 'MIG' || v === 'MVN' || v === 'MSG' ? v : null;
}

function history(prev: unknown, entry: { at: string; byUid: string; by: string; action: string; note?: string }): Doc[] {
  const list = Array.isArray(prev) ? (prev as Doc[]) : [];
  return [...list, { ...entry, note: (entry.note || '').slice(0, NOTE_MAX) }].slice(-HISTORY_MAX);
}

const RD_ORDER_TYPES = ['NGHIEN_CUU_PHAT_TRIEN', 'DON_PHAT_TRIEN'];
export function isRdOrder(orderType: unknown): boolean {
  return RD_ORDER_TYPES.includes(text(orderType));
}

const DEPT = {
  CN: 'KHOI_RD_CONG_NGHE',
  SX: 'KHOI_SAN_XUAT_MES',
  KD: 'PHONG_KINH_DOANH',
} as const;

// ---- BOM ----

export interface BomLine {
  id: string;
  itemCode: string;
  description: string;
  unit: string;
  quantity: number;
  unitCost: number | null;
}

export function bomDocId(contractId: string): string {
  return `bom-${contractId}`;
}

function cleanLines(raw: unknown): BomLine[] | string {
  if (!Array.isArray(raw)) return 'Danh sách BOM không hợp lệ.';
  if (raw.length === 0) return 'BOM chưa có dòng nguyên vật liệu nào.';
  if (raw.length > BOM_MAX_LINES) return `BOM tối đa ${BOM_MAX_LINES} dòng.`;
  const out: BomLine[] = [];
  const ids = new Set<string>();
  for (let i = 0; i < raw.length; i += 1) {
    const r = (raw[i] && typeof raw[i] === 'object' ? raw[i] : {}) as Doc;
    const itemCode = text(r.itemCode).trim();
    const label = itemCode || `dòng ${i + 1}`;
    if (!itemCode || itemCode.length > 64) return `Mã vật tư ở dòng ${i + 1} phải có, tối đa 64 ký tự.`;
    const quantity = r.quantity;
    if (!num(quantity) || quantity <= 0 || quantity > 1e9) return `Số lượng BOM của ${label} phải lớn hơn 0.`;
    const cost = r.unitCost;
    if (cost !== null && cost !== undefined && (!num(cost) || cost < 0 || cost > 1e12)) return `Đơn giá BOM của ${label} không hợp lệ.`;
    let id = text(r.id).trim().slice(0, 64) || `l${i + 1}`;
    while (ids.has(id)) id = `${id}-${i + 1}`;
    ids.add(id);
    out.push({
      id,
      itemCode,
      description: text(r.description).trim().slice(0, 300) || itemCode,
      unit: text(r.unit).trim().slice(0, 20) || 'Cái',
      quantity,
      unitCost: num(cost) ? cost : null,
    });
  }
  return out;
}

export function bomTotal(lines: BomLine[]): number {
  return lines.reduce((sum, l) => sum + (num(l.unitCost) && l.unitCost > 0 ? l.unitCost * l.quantity : 0), 0);
}

/** Ai soạn BOM nháp: Ban Công nghệ (cả kiêm nhiệm) hoặc Ban TGĐ. */
export function canEditBom(w: Who, entity: unknown, nowMs: number): boolean {
  return isActive(w) && entityOk(w, entity) && (isBoard(w) || memberOf(w, DEPT.CN, nowMs));
}

/** Ai chốt / mở phiên bản BOM mới: Trưởng Ban Công nghệ hoặc Ban TGĐ. */
export function canLockBom(w: Who, entity: unknown, nowMs: number): boolean {
  return isActive(w) && entityOk(w, entity) && (isBoard(w) || headOf(w, DEPT.CN, nowMs));
}

function contractEntity(contract: Doc | null): Entity | null {
  return contract ? entityOf(contract.entity) : null;
}

export interface BomSaveInput {
  contractId: string;
  lines: unknown;
  orderQuantity: unknown;
  /** version đang thấy; bỏ trống khi tạo mới. */
  expectVersion?: unknown;
}

export function saveBom(w: Who, input: BomSaveInput, look: { contract: Doc | null; bom: Doc | null }, now: string): FlowResult {
  const entity = contractEntity(look.contract);
  if (!look.contract || !entity) return missing('Không tìm thấy hợp đồng.');
  if (!canEditBom(w, entity, Date.parse(now))) return deny('Chỉ Ban Công nghệ hoặc Ban TGĐ soạn BOM.');
  const lines = cleanLines(input.lines);
  if (typeof lines === 'string') return bad(lines);
  const qty = input.orderQuantity;
  if (!num(qty) || qty < 0 || qty > 1e9) return bad('Số lượng đặt hàng không hợp lệ.');
  const id = bomDocId(input.contractId);
  const prev = look.bom;
  if (prev) {
    if (num(input.expectVersion) && input.expectVersion !== prev.version) {
      return { ok: false, code: 'aborted', message: 'BOM vừa đổi phiên bản. Tải lại rồi thử lại.' };
    }
    if (prev.status === 'LOCKED') {
      return pre(`BOM phiên bản ${String(prev.version)} đã chốt, không sửa được. Muốn sửa phải mở phiên bản mới có lý do.`);
    }
  }
  const by = whoName(w);
  return {
    ok: true,
    id,
    data: {
      ...(prev || {}),
      id,
      kind: 'BOM',
      entity,
      contractId: input.contractId,
      contractCode: text(look.contract.code).slice(0, 64),
      version: prev ? prev.version : 1,
      status: 'DRAFT',
      lines,
      orderQuantity: qty,
      total: bomTotal(lines),
      lockedBy: '',
      lockedByUid: '',
      lockedAt: '',
      reopenReason: prev ? text(prev.reopenReason) : '',
      ecnId: prev ? text(prev.ecnId) : '',
      versions: prev && Array.isArray(prev.versions) ? prev.versions : [],
      history: history(prev?.history, { at: now, byUid: w.uid, by, action: prev ? 'SUA_NHAP' : 'TAO_NHAP' }),
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

export function lockBom(
  w: Who,
  input: { contractId: string; expectVersion?: unknown; note?: unknown },
  look: { contract: Doc | null; bom: Doc | null },
  now: string
): FlowResult {
  const bom = look.bom;
  if (!bom) return missing('Chưa có BOM nháp để chốt.');
  const entity = entityOf(bom.entity);
  if (!canLockBom(w, entity, Date.parse(now))) return deny('Chỉ Trưởng Ban Công nghệ hoặc Ban TGĐ được chốt BOM.');
  if (num(input.expectVersion) && input.expectVersion !== bom.version) {
    return { ok: false, code: 'aborted', message: 'BOM vừa đổi phiên bản. Tải lại rồi thử lại.' };
  }
  if (bom.status === 'LOCKED') return pre('BOM đã chốt rồi.');
  const lines = cleanLines(bom.lines);
  if (typeof lines === 'string') return pre(lines);
  if (!num(bom.orderQuantity) || bom.orderQuantity <= 0) return pre('Nhập số lượng đặt hàng trước khi chốt BOM (để tính giá vốn một sản phẩm).');
  const by = whoName(w);
  return {
    ok: true,
    id: text(bom.id),
    data: {
      ...bom,
      status: 'LOCKED',
      lines,
      total: bomTotal(lines),
      lockedBy: by,
      lockedByUid: w.uid,
      lockedAt: now,
      history: history(bom.history, { at: now, byUid: w.uid, by, action: 'CHOT', note: text(input.note) }),
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

export function reopenBom(
  w: Who,
  input: { contractId: string; reason?: unknown; ecnId?: unknown; expectVersion?: unknown },
  look: { contract: Doc | null; bom: Doc | null; ecn: Doc | null },
  now: string
): FlowResult {
  const bom = look.bom;
  if (!bom) return missing('Chưa có BOM.');
  const entity = entityOf(bom.entity);
  if (!canLockBom(w, entity, Date.parse(now))) return deny('Chỉ Trưởng Ban Công nghệ hoặc Ban TGĐ được mở phiên bản BOM mới.');
  if (num(input.expectVersion) && input.expectVersion !== bom.version) {
    return { ok: false, code: 'aborted', message: 'BOM vừa đổi phiên bản. Tải lại rồi thử lại.' };
  }
  if (bom.status !== 'LOCKED') return pre('BOM đang là bản nháp, sửa trực tiếp được, không cần mở phiên bản mới.');
  const reason = text(input.reason).trim();
  if (reason.length < REASON_MIN || reason.length > NOTE_MAX) return bad('Cần ghi lý do thay đổi kỹ thuật (ít nhất 5 ký tự).');
  const ecnId = text(input.ecnId).trim();
  if (ecnId) {
    const ecn = look.ecn;
    if (!ecn) return missing('Không tìm thấy phiếu thay đổi kỹ thuật (ECN) đã chọn.');
    const kind = ecn.recordKind;
    if (kind !== undefined && kind !== null && kind !== '') return bad('Hồ sơ đã chọn không phải phiếu ECN.');
    if (ecn.entity !== entity) return bad('Phiếu ECN thuộc pháp nhân khác.');
    if (ecn.status !== 'APPROVED') return pre('Phiếu ECN chưa được duyệt. Chỉ mở phiên bản BOM mới theo ECN đã duyệt.');
  }
  const by = whoName(w);
  const snapshot = {
    version: bom.version,
    lockedAt: text(bom.lockedAt),
    lockedBy: text(bom.lockedBy),
    lockedByUid: text(bom.lockedByUid),
    total: num(bom.total) ? bom.total : 0,
    orderQuantity: num(bom.orderQuantity) ? bom.orderQuantity : 0,
    lines: Array.isArray(bom.lines) ? bom.lines : [],
    reopenReason: text(bom.reopenReason),
    ecnId: text(bom.ecnId),
  };
  const versions = [...(Array.isArray(bom.versions) ? (bom.versions as Doc[]) : []), snapshot].slice(-BOM_MAX_VERSIONS);
  const nextVersion = (num(bom.version) ? bom.version : 1) + 1;
  return {
    ok: true,
    id: text(bom.id),
    data: {
      ...bom,
      version: nextVersion,
      status: 'DRAFT',
      lockedBy: '',
      lockedByUid: '',
      lockedAt: '',
      reopenReason: reason,
      reopenedBy: by,
      reopenedByUid: w.uid,
      reopenedAt: now,
      ecnId,
      versions,
      history: history(bom.history, {
        at: now,
        byUid: w.uid,
        by,
        action: 'MO_PHIEN_BAN',
        note: `Phiên bản ${nextVersion}: ${reason}${ecnId ? ` (ECN ${ecnId})` : ''}`,
      }),
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

/** Chặn lập lô sản xuất khi BOM của hợp đồng chưa chốt (dùng ở writeOrderLots). */
export function bomLockedGate(bom: Doc | null | undefined, contractCode = ''): { ok: true } | { ok: false; message: string } {
  const code = contractCode ? ` ${contractCode}` : '';
  if (!bom) return { ok: false, message: `Hợp đồng${code} chưa có BOM. Ban Công nghệ cần lập và chốt BOM trước khi lập lô sản xuất.` };
  if (bom.status !== 'LOCKED') {
    return {
      ok: false,
      message: `BOM của hợp đồng${code} (phiên bản ${String(bom.version ?? 1)}) chưa chốt. Ban Công nghệ chốt BOM rồi mới lập lô sản xuất.`,
    };
  }
  return { ok: true };
}

// ---- Phiếu bàn giao ----

export type HandoverType = 'SX_KD' | 'RD_TRANSFER';
export type HandoverStatus = 'SENT' | 'RECEIVED' | 'ACCEPTED' | 'RETURNED';

export interface HandoverDocRef {
  name: string;
  link: string;
}

function cleanDocs(raw: unknown): HandoverDocRef[] | string {
  if (!Array.isArray(raw)) return 'Danh sách tài liệu không hợp lệ.';
  const out: HandoverDocRef[] = [];
  for (const item of raw) {
    const r = (item && typeof item === 'object' ? item : {}) as Doc;
    const name = text(r.name).trim();
    const link = text(r.link).trim();
    if (!name && !link) continue;
    if (!name || name.length > 200) return 'Tên tài liệu phải có, tối đa 200 ký tự.';
    if (link && (link.length > 500 || !/^https?:\/\//i.test(link))) return `Đường link của "${name.slice(0, 40)}" phải bắt đầu bằng https://`;
    out.push({ name, link });
  }
  if (out.length === 0) return 'Cần ít nhất một tài liệu bàn giao (tài liệu kỹ thuật, hướng dẫn sử dụng, lắp đặt...).';
  if (out.length > DOCS_MAX) return `Tối đa ${DOCS_MAX} tài liệu một phiếu.`;
  return out;
}

export interface HandoverCreateInput {
  type: unknown;
  contractId: string;
  planId: unknown;
  product: unknown;
  documents: unknown;
  lotIds?: unknown;
  quantityPassed?: unknown;
  quantityFailed?: unknown;
  designVersion?: unknown;
  toDept?: unknown;
  note?: unknown;
}

export interface HandoverLook {
  contract: Doc | null;
  plan: Doc | null;
  /** Mọi lô của hợp đồng (erp_order_lots where contractId). */
  lots: Doc[];
  /** Mọi phiếu bàn giao của hợp đồng. */
  handovers: Doc[];
}

const qtyOk = (v: unknown): v is number => num(v) && v >= 0 && v <= 1e12 && Math.floor(v) === v;

export function canSendHandover(w: Who, type: HandoverType, entity: unknown, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, entity)) return false;
  if (isBoard(w)) return true;
  if (type === 'RD_TRANSFER') return memberOf(w, DEPT.CN, nowMs);
  return memberOf(w, DEPT.SX, nowMs) || memberOf(w, DEPT.CN, nowMs);
}

export function createHandover(w: Who, input: HandoverCreateInput, look: HandoverLook, now: string, newId: string): FlowResult {
  const type = input.type === 'SX_KD' || input.type === 'RD_TRANSFER' ? (input.type as HandoverType) : null;
  if (!type) return bad('Loại phiếu bàn giao không hợp lệ.');
  const entity = contractEntity(look.contract);
  if (!look.contract || !entity) return missing('Không tìm thấy hợp đồng.');
  const nowMs = Date.parse(now);
  if (!canSendHandover(w, type, entity, nowMs)) {
    return deny(type === 'RD_TRANSFER'
      ? 'Chỉ Ban Công nghệ (R&D) hoặc Ban TGĐ lập phiếu chuyển giao thiết kế.'
      : 'Chỉ Sản xuất, Ban Công nghệ hoặc Ban TGĐ lập phiếu bàn giao sang Kinh doanh.');
  }
  const plan = look.plan;
  if (!plan || plan.contractId !== input.contractId) return missing('Không tìm thấy kế hoạch của hợp đồng.');
  if (plan.status !== 'APPROVED') return pre('Kế hoạch chưa được duyệt, chưa bàn giao được.');
  const product = text(input.product).trim();
  if (!product || product.length > 300) return bad('Ghi tên sản phẩm bàn giao (tối đa 300 ký tự).');
  const documents = cleanDocs(input.documents);
  if (typeof documents === 'string') return bad(documents);
  const note = text(input.note).trim();
  if (note.length > NOTE_MAX) return bad(`Ghi chú tối đa ${NOTE_MAX} ký tự.`);
  const by = whoName(w);
  const base: Doc = {
    id: newId,
    kind: 'HANDOVER',
    type,
    entity,
    contractId: input.contractId,
    contractCode: text(look.contract.code).slice(0, 64),
    planId: text(plan.id),
    product,
    documents,
    note,
    status: 'SENT',
    sentBy: by,
    sentByUid: w.uid,
    sentAt: now,
    fromDept: text(profile(w).departmentCode) || (w.admin ? 'QUAN_TRI' : ''),
    receivedBy: '',
    receivedByUid: '',
    receivedAt: '',
    returnReason: '',
    history: history([], { at: now, byUid: w.uid, by, action: 'GUI' }),
    updatedAt: now,
    updatedByUid: w.uid,
  };

  if (type === 'RD_TRANSFER') {
    const designVersion = text(input.designVersion).trim();
    if (!designVersion || designVersion.length > 64) return bad('Ghi phiên bản thiết kế chuyển giao (ví dụ Rev B, v1.2).');
    const toDept = input.toDept === DEPT.SX || input.toDept === DEPT.CN ? input.toDept : '';
    if (!toDept) return bad('Chọn đơn vị nhận: Ban Công nghệ hoặc Sản xuất.');
    return { ok: true, id: newId, data: { ...base, designVersion, toDept, lotIds: [], quantityPassed: 0, quantityFailed: 0 } };
  }

  // SX_KD: số lượng lấy từ lô đã được Ban TGĐ duyệt chất lượng; đơn không có lô thì nhập tay.
  const lots = look.lots.filter((l) => l.contractId === input.contractId && l.entity === entity);
  let lotIds: string[] = [];
  let passed = 0;
  let failed = 0;
  if (lots.length > 0) {
    if (!Array.isArray(input.lotIds) || input.lotIds.length === 0) return bad('Chọn lô bàn giao (lô đã được Ban TGĐ duyệt chất lượng).');
    if (input.lotIds.length > 50) return bad('Tối đa 50 lô một phiếu.');
    const taken = new Set<string>();
    for (const h of look.handovers) {
      if (h.type === 'SX_KD' && h.status !== 'RETURNED' && Array.isArray(h.lotIds)) {
        (h.lotIds as unknown[]).forEach((id) => str(id) && taken.add(id));
      }
    }
    for (const raw of input.lotIds) {
      const id = text(raw);
      if (lotIds.includes(id)) continue;
      const lot = lots.find((l) => l.id === id);
      if (!lot) return bad('Có lô không thuộc hợp đồng này.');
      const code = text(lot.lotCode) || id;
      if (!lot.boardQuality) return pre(`Lô ${code} chưa được Ban TGĐ duyệt chất lượng, chưa bàn giao được.`);
      if (taken.has(id)) return pre(`Lô ${code} đã nằm trong một phiếu bàn giao khác.`);
      lotIds.push(id);
      passed += num(lot.quantityAccepted) ? lot.quantityAccepted : 0;
      failed += num(lot.quantityRejected) ? lot.quantityRejected : 0;
    }
  } else {
    if (!qtyOk(input.quantityPassed) || !qtyOk(input.quantityFailed)) return bad('Số lượng đạt và lỗi phải là số nguyên không âm.');
    passed = input.quantityPassed;
    failed = input.quantityFailed;
    if (passed + failed <= 0) return bad('Cần số lượng bàn giao lớn hơn 0.');
    lotIds = [];
  }
  return {
    ok: true,
    id: newId,
    data: {
      ...base,
      lotIds,
      quantityPassed: passed,
      quantityFailed: failed,
      designVersion: '',
      toDept: DEPT.KD,
      acceptSales: null,
      acceptTech: null,
    },
  };
}

export function canReceiveHandover(w: Who, h: Doc, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, h.entity)) return false;
  if (h.sentByUid === w.uid) return false;
  if (isBoard(w)) return true;
  if (h.type === 'RD_TRANSFER') return memberOf(w, text(h.toDept), nowMs);
  return memberOf(w, DEPT.KD, nowMs);
}

export function receiveHandover(
  w: Who,
  input: { decision?: unknown; reason?: unknown },
  h: Doc | null,
  now: string
): FlowResult {
  if (!h || h.kind !== 'HANDOVER') return missing('Không tìm thấy phiếu bàn giao.');
  if (h.status !== 'SENT') return pre('Phiếu đã được xử lý.');
  if (!canReceiveHandover(w, h, Date.parse(now))) {
    return deny(h.type === 'RD_TRANSFER'
      ? 'Chỉ đơn vị nhận (khác người giao) xác nhận phiếu chuyển giao.'
      : 'Chỉ Phòng Kinh doanh (khác người giao) xác nhận nhận hàng.');
  }
  const by = whoName(w);
  if (input.decision === 'RETURN') {
    const reason = text(input.reason).trim();
    if (reason.length < REASON_MIN || reason.length > NOTE_MAX) return bad('Ghi lý do trả lại phiếu (ít nhất 5 ký tự).');
    return {
      ok: true,
      id: text(h.id),
      data: {
        ...h,
        status: 'RETURNED',
        returnReason: reason,
        receivedBy: by,
        receivedByUid: w.uid,
        receivedAt: now,
        history: history(h.history, { at: now, byUid: w.uid, by, action: 'TRA_LAI', note: reason }),
        updatedAt: now,
        updatedByUid: w.uid,
      },
    };
  }
  if (input.decision !== 'RECEIVE') return bad('Quyết định không hợp lệ.');
  return {
    ok: true,
    id: text(h.id),
    data: {
      ...h,
      status: 'RECEIVED',
      receivedBy: by,
      receivedByUid: w.uid,
      receivedAt: now,
      history: history(h.history, { at: now, byUid: w.uid, by, action: 'DA_NHAN', note: text(input.reason).trim() }),
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

export type AcceptSide = 'SALES' | 'TECH';

export function canAcceptSide(w: Who, h: Doc, side: AcceptSide, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, h.entity)) return false;
  if (isBoard(w)) return true;
  return memberOf(w, side === 'SALES' ? DEPT.KD : DEPT.CN, nowMs);
}

/** Kinh doanh và Ban Công nghệ cùng nghiệm thu nội bộ (hai người khác nhau) trước khi giao khách. */
export function acceptHandover(
  w: Who,
  input: { side?: unknown; note?: unknown },
  h: Doc | null,
  now: string
): FlowResult {
  if (!h || h.kind !== 'HANDOVER') return missing('Không tìm thấy phiếu bàn giao.');
  if (h.type !== 'SX_KD') return bad('Phiếu chuyển giao thiết kế không có bước nghiệm thu nội bộ.');
  if (h.status !== 'RECEIVED') return pre('Kinh doanh phải xác nhận đã nhận rồi mới nghiệm thu nội bộ.');
  const side = input.side === 'SALES' || input.side === 'TECH' ? (input.side as AcceptSide) : null;
  if (!side) return bad('Chọn bên nghiệm thu.');
  if (!canAcceptSide(w, h, side, Date.parse(now))) {
    return deny(side === 'SALES' ? 'Chỉ Phòng Kinh doanh nghiệm thu phần Kinh doanh.' : 'Chỉ Ban Công nghệ nghiệm thu phần Công nghệ.');
  }
  const field = side === 'SALES' ? 'acceptSales' : 'acceptTech';
  const other = (side === 'SALES' ? h.acceptTech : h.acceptSales) as Doc | null | undefined;
  if (h[field]) return pre('Bên này đã nghiệm thu.');
  if (other && other.byUid === w.uid) return pre('Hai bên nghiệm thu phải là hai người khác nhau.');
  const note = text(input.note).trim();
  if (note.length > NOTE_MAX) return bad(`Ý kiến tối đa ${NOTE_MAX} ký tự.`);
  const by = whoName(w);
  const stamp = { by, byUid: w.uid, at: now, note };
  const done = Boolean(other);
  return {
    ok: true,
    id: text(h.id),
    data: {
      ...h,
      [field]: stamp,
      status: done ? 'ACCEPTED' : 'RECEIVED',
      history: history(h.history, {
        at: now,
        byUid: w.uid,
        by,
        action: side === 'SALES' ? 'NGHIEM_THU_KD' : 'NGHIEM_THU_CN',
        note,
      }),
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

// ---- Mốc kế hoạch R&D ----

export const RD_PHASES = ['THIET_KE', 'MAU', 'THU_NGHIEM', 'HOAN_THIEN', 'CHUYEN_GIAO'] as const;
export type RdPhase = (typeof RD_PHASES)[number];
export const RD_STEP_STATUSES = ['CHUA_BAT_DAU', 'DANG_LAM', 'VUONG', 'XONG'] as const;
export type RdStepStatus = (typeof RD_STEP_STATUSES)[number];

export function rdProgressId(planId: string): string {
  return `rdp-${planId}`;
}

export function canUpdateRdStep(w: Who, plan: Doc, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, plan.entity)) return false;
  return isBoard(w) || memberOf(w, DEPT.CN, nowMs) || memberOf(w, DEPT.KD, nowMs);
}

export function setRdStep(
  w: Who,
  input: { planId: string; milestoneId?: unknown; status?: unknown; note?: unknown },
  look: { plan: Doc | null; progress: Doc | null; handovers: Doc[] },
  now: string
): FlowResult {
  const plan = look.plan;
  if (!plan) return missing('Không tìm thấy kế hoạch.');
  if (!isRdOrder(plan.orderType)) return bad('Kế hoạch này không phải đơn nghiên cứu, phát triển.');
  if (plan.status !== 'APPROVED') return pre('Kế hoạch R&D chưa được duyệt.');
  if (!canUpdateRdStep(w, plan, Date.parse(now))) return deny('Chỉ Ban Công nghệ, Kinh doanh hoặc Ban TGĐ cập nhật tiến độ mốc R&D.');
  const milestones = Array.isArray(plan.milestones) ? (plan.milestones as Doc[]) : [];
  const milestoneId = text(input.milestoneId);
  const target = milestones.find((m) => m.id === milestoneId);
  if (!target) return missing('Không tìm thấy mốc trong kế hoạch đã duyệt.');
  const status = (RD_STEP_STATUSES as readonly string[]).includes(text(input.status)) ? (input.status as RdStepStatus) : null;
  if (!status) return bad('Trạng thái mốc không hợp lệ.');
  const note = text(input.note).trim();
  if (note.length > NOTE_MAX) return bad(`Ghi chú tối đa ${NOTE_MAX} ký tự.`);
  if (status === 'VUONG' && note.length < REASON_MIN) return bad('Mốc vướng cần ghi rõ vướng gì (ít nhất 5 ký tự).');
  const prev = look.progress;
  const steps = { ...((prev?.steps && typeof prev.steps === 'object' ? prev.steps : {}) as Record<string, Doc>) };
  const phase = text(target.phase);
  if (status === 'XONG' && (RD_PHASES as readonly string[]).includes(phase)) {
    const order = RD_PHASES.indexOf(phase as RdPhase);
    for (const m of milestones) {
      const mp = text(m.phase);
      const idx = RD_PHASES.indexOf(mp as RdPhase);
      if (idx >= 0 && idx < order && m.id !== target.id && steps[text(m.id)]?.status !== 'XONG') {
        return pre(`Mốc "${text(m.title) || mp}" chưa xong. Các mốc R&D đi theo thứ tự thiết kế, mẫu, thử nghiệm, hoàn thiện, chuyển giao.`);
      }
    }
    if (phase === 'CHUYEN_GIAO') {
      const received = look.handovers.some((h) => h.type === 'RD_TRANSFER' && h.status === 'RECEIVED' && h.contractId === plan.contractId);
      if (!received) return pre('Mốc chuyển giao chỉ xong khi có phiếu chuyển giao thiết kế đã được đơn vị nhận xác nhận.');
    }
  }
  const by = whoName(w);
  steps[milestoneId] = { status, note, by, byUid: w.uid, at: now };
  const id = rdProgressId(text(plan.id));
  return {
    ok: true,
    id,
    data: {
      ...(prev || {}),
      id,
      kind: 'RD_PROGRESS',
      entity: plan.entity,
      planId: plan.id,
      contractId: text(plan.contractId),
      contractCode: text(plan.contractCode).slice(0, 64),
      steps,
      history: history(prev?.history, { at: now, byUid: w.uid, by, action: `MOC_${status}`, note: `${text(target.title)}${note ? `: ${note}` : ''}` }),
      updatedAt: now,
      updatedByUid: w.uid,
    },
  };
}

// ---- Đọc ----

export function canReadFlow(w: Who, entity: unknown): boolean {
  return isActive(w) && entityOk(w, entity);
}
