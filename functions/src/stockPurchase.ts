/**
 * Mua hàng (phân hệ 08): đề nghị mua → duyệt → đơn mua hàng (PO) gửi nhà cung cấp → nhận hàng nhập kho theo PO.
 * Căn cứ: P. Mua hàng – XNK "tiếp nhận nhu cầu, lập kế hoạch và tổ chức mua sắm; quản lý hợp đồng và đơn đặt hàng (PO);
 * theo dõi tiến độ giao hàng, kiểm soát giá mua, số lượng; kiểm đếm, bàn giao cho kho" (ô O11, I3/J3, F17), lưu đồ VI
 * (chốt BOM → P. Mua hàng phối hợp mua, chuẩn bị NVL).
 *
 * - Đề nghị mua (kind PR): lập từ BOM đã chốt của hợp đồng (số BOM − đã xuất − đang giữ − tồn còn trống − đề nghị đang
 *   chờ/đã duyệt), hoặc lập tay. Trình duyệt tạo tờ trình erp_approvals id apr-stk-<đề nghị>-<lần> (máy chủ sở hữu,
 *   rules không cho trình duyệt sửa); duyệt / từ chối đi qua hàm máy chủ (prDecide), kể cả khi bấm ở màn Phê duyệt.
 *   Tuyến duyệt: dưới ngưỡng (mặc định 50 triệu, Ban TGĐ đổi được) Trưởng P. Mua hàng; từ ngưỡng: Ban TGĐ.
 * - PO (kind PO): mỗi dòng phải lấy từ dòng đề nghị đã duyệt, không vượt số đã duyệt. Nhà cung cấp từ danh bạ erp_suppliers;
 *   đơn giá có thể lấy từ báo giá đầu vào trên cơ hội (erp_leads.inputQuotes) của hợp đồng.
 * - Nhận hàng: phiếu nhập kho mục đích MUA_HANG (TK 331), đơn giá theo PO (chưa VAT), ghi số theo PO và chênh lệch thiếu/thừa.
 *   Nhận thừa phải ghi lý do. PO thiếu hàng có thể đóng (phần chưa giao trả lại đề nghị để đặt nơi khác).
 * Lõi thuần, không phụ thuộc firebase-admin.
 */
import { headOf, isBoard, memberOf, whoName, type Who } from './orderFlow';
import { REDUCED_VAT_ENDED, vatPercentOn, vietnamIsoDay } from './vatRate';
import {
  canKeepStock,
  dateIssue,
  DEPT,
  entityOf,
  itemCodeIssue,
  itemKey,
  money,
  r3,
  type Doc,
  type Entity,
  type StockResult,
  type StockWrite,
} from './stock';
import { orderEntities } from './stockOrders';
import { isActive, entityOk } from './orderFlow';

export const APPROVAL_COLLECTION = 'erp_approvals';
export const SUPPLIER_COLLECTION = 'erp_suppliers';
export const LEAD_COLLECTION = 'erp_leads';
export const PR_THRESHOLD_DEFAULT = 50_000_000;
export const PR_LINES_MAX = 100;
const HISTORY_MAX = 60;

const str = (v: unknown): v is string => typeof v === 'string';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown): string => (str(v) ? v : '');
const n0 = (v: unknown): number => (num(v) ? v : 0);
const clip = (v: unknown, max: number): string => text(v).trim().slice(0, max);

const deny = (message: string): StockResult => ({ ok: false, code: 'permission-denied', message });
const bad = (message: string): StockResult => ({ ok: false, code: 'invalid-argument', message });
const pre = (message: string): StockResult => ({ ok: false, code: 'failed-precondition', message });
const missing = (message: string): StockResult => ({ ok: false, code: 'not-found', message });
const stale = (): StockResult => ({ ok: false, code: 'aborted', message: 'Phiếu vừa được người khác cập nhật. Tải lại rồi thử lại.' });

export const PR_STATUS = {
  NHAP: 'Nháp',
  CHO_DUYET: 'Chờ duyệt',
  DA_DUYET: 'Đã duyệt',
  TU_CHOI: 'Bị từ chối',
  DA_DAT_HANG: 'Đã đặt hàng đủ',
  HUY: 'Đã hủy',
} as const;
export type PrStatus = keyof typeof PR_STATUS;

export const PO_STATUS = {
  MOI: 'Mới lập',
  DA_GUI: 'Đã gửi NCC',
  NHAN_MOT_PHAN: 'Nhận một phần',
  DA_NHAN_DU: 'Đã nhận đủ',
  DONG: 'Đã đóng (thiếu hàng)',
  HUY: 'Đã hủy',
} as const;
export type PoStatus = keyof typeof PO_STATUS;

export const ROUTES = { TRUONG_PHONG_MH: 'Trưởng P. Mua hàng', BAN_TONG_GIAM_DOC: 'Ban Tổng Giám đốc' } as const;
export type Route = keyof typeof ROUTES;

function history(prev: unknown, w: Who, now: string, action: string, note = ''): Doc[] {
  const list = Array.isArray(prev) ? (prev as Doc[]) : [];
  return [...list, { at: now, byUid: w.uid, by: whoName(w), action, note: note.slice(0, 1000) }].slice(-HISTORY_MAX);
}

// ---- Quyền ----

/** Lập đề nghị mua: phòng có nhu cầu (Mua hàng, SX, Ban CN, KD, TC-KT, QA) hoặc Ban TGĐ, đúng pháp nhân. */
export function canRequestPurchase(w: Who, entity: unknown, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, entity)) return false;
  return isBoard(w) || Object.values(DEPT).some((d) => memberOf(w, d, nowMs));
}

/** Lập, gửi, hủy PO: P. Mua hàng – XNK, Ban TGĐ; MVN thêm P. KH-SX-KD (mã PHONG_KINH_DOANH). */
export function canBuy(w: Who, entity: unknown, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, entity)) return false;
  return isBoard(w) || memberOf(w, DEPT.MH, nowMs) || (entity === 'MVN' && memberOf(w, DEPT.KD, nowMs));
}

export function canDecidePr(w: Who, pr: Doc, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, pr.entity)) return false;
  if (pr.createdByUid === w.uid) return false;
  if (isBoard(w)) return true;
  if (pr.routeTo !== 'TRUONG_PHONG_MH') return false;
  return headOf(w, DEPT.MH, nowMs) || (pr.entity === 'MVN' && headOf(w, DEPT.KD, nowMs));
}

export function thresholdOf(settings: Doc | null): number {
  const t = settings ? settings.prThresholdVnd : undefined;
  return num(t) && t >= 0 ? t : PR_THRESHOLD_DEFAULT;
}

export function routeFor(total: number, settings: Doc | null): Route {
  return total < thresholdOf(settings) ? 'TRUONG_PHONG_MH' : 'BAN_TONG_GIAM_DOC';
}

// ---- Đề nghị mua ----

export interface PrLine {
  itemKey: string;
  itemCode: string;
  name: string;
  unit: string;
  qty: number;
  estUnitPrice: number;
  orderedQty: number;
  note: string;
  /** Lập từ BOM: số BOM, đã xuất, đang giữ, tồn còn trống, đề nghị khác đang mở lúc lập (để người duyệt đọc). */
  bomQty?: number;
  issuedQty?: number;
  reservedQty?: number;
  freeQty?: number;
  openPrQty?: number;
}

function cleanPrLines(raw: unknown, items: Record<string, Doc | null>, entity: Entity, keepOrdered: Record<string, PrLine>): PrLine[] | string {
  if (!Array.isArray(raw) || raw.length === 0) return 'Đề nghị chưa có dòng vật tư nào.';
  if (raw.length > PR_LINES_MAX) return `Một đề nghị tối đa ${PR_LINES_MAX} dòng.`;
  const out: PrLine[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i += 1) {
    const r = (raw[i] && typeof raw[i] === 'object' ? raw[i] : {}) as Doc;
    const code = clip(r.itemCode, 64);
    if (itemCodeIssue(code)) return `Dòng ${i + 1}: chọn vật tư.`;
    const key = itemKey(code);
    if (seen.has(key)) return `Vật tư ${code} bị lặp. Gộp thành một dòng.`;
    seen.add(key);
    const item = items[key];
    if (!item || item.entity !== entity) return `Vật tư ${code} chưa có trong danh mục của ${entity}. Thêm vào danh mục trước.`;
    if (!num(r.qty) || r.qty <= 0 || r.qty > 1e9) return `Số lượng của ${code} phải lớn hơn 0.`;
    const price = r.estUnitPrice === undefined || r.estUnitPrice === null || r.estUnitPrice === '' ? n0(item.lastCost) : r.estUnitPrice;
    if (!num(price) || price < 0 || price > 1e12) return `Đơn giá dự kiến của ${code} không hợp lệ.`;
    const prev = keepOrdered[key];
    const extra: Partial<PrLine> = {};
    for (const f of ['bomQty', 'issuedQty', 'reservedQty', 'freeQty', 'openPrQty'] as const) if (num(r[f])) extra[f] = r[f] as number;
    out.push({
      itemKey: key,
      itemCode: text(item.code),
      name: text(item.name),
      unit: text(item.unit),
      qty: r3(r.qty),
      estUnitPrice: price,
      orderedQty: prev ? prev.orderedQty : 0,
      note: clip(r.note, 300),
      ...extra,
    });
  }
  return out;
}

export function prTotal(lines: PrLine[]): number {
  return lines.reduce((s, l) => s + money(l.qty * l.estUnitPrice), 0);
}

const OPEN_PR: PrStatus[] = ['NHAP', 'CHO_DUYET', 'DA_DUYET'];
const OPEN_PO: PoStatus[] = ['MOI', 'DA_GUI', 'NHAN_MOT_PHAN'];

/**
 * Tính dòng đề nghị từ BOM đã chốt. Mua = số BOM − đã xuất − đang giữ − tồn còn trống − đang lo
 * (đề nghị đang mở chưa đặt + PO đang chờ hàng của hợp đồng). Trả dòng (có thể rỗng) và mã chưa có trong danh mục.
 */
export function suggestFromBom(
  bom: Doc,
  reservation: Doc | null,
  items: Record<string, Doc | null>,
  prs: Doc[],
  pos: Doc[],
  entity: Entity,
  contractId: string
): { lines: Array<Record<string, unknown>>; notInCatalog: string[] } {
  const need: Record<string, { code: string; qty: number; cost: number | null }> = {};
  for (const l of Array.isArray(bom.lines) ? (bom.lines as Doc[]) : []) {
    const code = text(l.itemCode).trim();
    if (!code || code.includes('/')) continue;
    const k = itemKey(code);
    const prev = need[k];
    need[k] = { code, qty: r3((prev ? prev.qty : 0) + n0(l.quantity)), cost: num(l.unitCost) ? l.unitCost : prev ? prev.cost : null };
  }
  const rl = (reservation && reservation.lines && typeof reservation.lines === 'object' ? reservation.lines : {}) as Record<string, Doc>;
  const open: Record<string, number> = {};
  const add = (k: string, q: number) => {
    if (q > 0) open[k] = r3((open[k] || 0) + q);
  };
  for (const pr of prs) {
    if (pr.contractId !== contractId || !OPEN_PR.includes(text(pr.status) as PrStatus)) continue;
    for (const l of Array.isArray(pr.lines) ? (pr.lines as Doc[]) : []) add(text(l.itemKey), r3(n0(l.qty) - n0(l.orderedQty)));
  }
  for (const po of pos) {
    if (!OPEN_PO.includes(text(po.status) as PoStatus)) continue;
    for (const l of Array.isArray(po.lines) ? (po.lines as Doc[]) : []) {
      if (l.contractId === contractId) add(text(l.itemKey), r3(n0(l.qty) - n0(l.receivedQty)));
    }
  }
  const lines: Array<Record<string, unknown>> = [];
  const notInCatalog: string[] = [];
  for (const [k, w] of Object.entries(need)) {
    const item = items[k];
    if (!item || item.entity !== entity) {
      notInCatalog.push(w.code);
      continue;
    }
    const issued = n0(rl[k]?.issued);
    const reserved = n0(rl[k]?.reserved);
    const free = Math.max(0, r3(n0(item.qty) - n0(item.reservedQty)));
    const openQty = open[k] || 0;
    const buy = r3(w.qty - issued - reserved - free - openQty);
    if (buy <= 0) continue;
    lines.push({
      itemCode: text(item.code),
      qty: buy,
      estUnitPrice: w.cost ?? n0(item.lastCost),
      bomQty: w.qty,
      issuedQty: issued,
      reservedQty: reserved,
      freeQty: free,
      openPrQty: openQty,
    });
  }
  return { lines, notInCatalog };
}

export interface PrSaveLook {
  pr: Doc | null;
  contract: Doc | null;
  items: Record<string, Doc | null>;
  counter: Doc | null;
}

/** Lưu đề nghị (tạo mới hoặc sửa nháp / bị từ chối). */
export function savePr(
  w: Who,
  input: { entity: Entity; contractId?: string; lines: unknown; neededBy?: unknown; reason?: unknown; source?: string; ifMatch?: unknown; bomVersion?: number; notInCatalog?: string[] },
  look: PrSaveLook,
  now: string,
  newId: string
): StockResult {
  const nowMs = Date.parse(now);
  const { entity } = input;
  if (!canRequestPurchase(w, entity, nowMs)) return deny('Phòng của bạn không lập đề nghị mua cho pháp nhân này.');
  const prev = look.pr;
  if (prev) {
    if (prev.entity !== entity) return bad('Đề nghị thuộc pháp nhân khác.');
    if (str(input.ifMatch) && prev.updatedAt !== input.ifMatch) return stale();
    if (prev.status !== 'NHAP' && prev.status !== 'TU_CHOI') return pre('Chỉ sửa đề nghị ở trạng thái nháp hoặc bị từ chối.');
    if (prev.createdByUid !== w.uid && !canBuy(w, entity, nowMs)) return deny('Chỉ người lập hoặc P. Mua hàng sửa đề nghị.');
  }
  let contractCode = '';
  const contractId = input.contractId || (prev ? text(prev.contractId) : '');
  if (contractId) {
    if (!look.contract) return missing('Không tìm thấy hợp đồng.');
    if (!orderEntities(look.contract).includes(entity)) return bad(`Hợp đồng ${text(look.contract.code)} không do ${entity} ký hoặc thực hiện.`);
    contractCode = text(look.contract.code).slice(0, 64);
  }
  const keep: Record<string, PrLine> = {};
  for (const l of Array.isArray(prev?.lines) ? (prev!.lines as PrLine[]) : []) keep[l.itemKey] = l;
  const lines = cleanPrLines(input.lines, look.items, entity, keep);
  if (typeof lines === 'string') return bad(lines);
  let neededBy = '';
  if (input.neededBy) {
    neededBy = text(input.neededBy);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(neededBy)) return bad('Ngày cần hàng không hợp lệ.');
  }
  const id = prev ? text(prev.id) : newId;
  const year = new Date(Date.parse(now) + 7 * 3600 * 1000).toISOString().slice(0, 4);
  const writes: StockWrite[] = [];
  let code = prev ? text(prev.code) : '';
  if (!prev) {
    const seq = n0(look.counter?.seq) + 1;
    code = `DN-${year}-${String(seq).padStart(4, '0')}`;
    const cid = `ctr-${entity}-DN-${year}`;
    writes.push({ id: cid, data: { kind: 'COUNTER', id: cid, entity, prefix: 'DN', year, seq, updatedAt: now } });
  }
  const by = whoName(w);
  writes.unshift({
    id,
    data: {
      ...(prev || {}),
      kind: 'PR',
      id,
      code,
      entity,
      source: prev ? text(prev.source) : input.source === 'BOM' ? 'BOM' : 'TAY',
      contractId,
      contractCode,
      bomVersion: input.bomVersion ?? (prev ? n0(prev.bomVersion) : 0),
      notInCatalog: input.notInCatalog ?? (prev && Array.isArray(prev.notInCatalog) ? prev.notInCatalog : []),
      lines,
      total: prTotal(lines),
      neededBy,
      reason: clip(input.reason, 1000),
      status: 'NHAP',
      routeTo: '',
      approvalId: prev ? text(prev.approvalId) : '',
      submitCount: prev ? n0(prev.submitCount) : 0,
      createdAt: prev ? text(prev.createdAt) : now,
      createdBy: prev ? text(prev.createdBy) : by,
      createdByUid: prev ? text(prev.createdByUid) : w.uid,
      requesterProfileId: prev ? text(prev.requesterProfileId) : text(w.actor?.id) || w.uid,
      history: history(prev?.history, w, now, prev ? 'SUA' : 'LAP', input.source === 'BOM' ? `Từ BOM ${contractCode}` : ''),
      updatedAt: now,
    },
  });
  return { ok: true, id, writes };
}

/** Trình duyệt: tạo tờ trình (máy chủ sở hữu) và khóa đề nghị. */
export function submitPr(w: Who, pr: Doc | null, settings: Doc | null, now: string): StockResult {
  if (!pr) return missing('Không tìm thấy đề nghị.');
  const nowMs = Date.parse(now);
  if (pr.createdByUid !== w.uid && !canBuy(w, pr.entity, nowMs)) return deny('Chỉ người lập hoặc P. Mua hàng trình đề nghị.');
  if (!canRequestPurchase(w, pr.entity, nowMs)) return deny('Tài khoản không còn quyền lập đề nghị.');
  if (pr.status !== 'NHAP' && pr.status !== 'TU_CHOI') return pre('Đề nghị đã trình hoặc đã xử lý.');
  const total = n0(pr.total);
  const route = routeFor(total, settings);
  const count = n0(pr.submitCount) + 1;
  const approvalId = `apr-stk-${text(pr.id)}-${count}`;
  const lines = Array.isArray(pr.lines) ? (pr.lines as PrLine[]) : [];
  const brief = lines.slice(0, 8).map((l) => `${l.itemCode} × ${l.qty} ${l.unit}`).join('; ') + (lines.length > 8 ? `; và ${lines.length - 8} mã khác` : '');
  return {
    ok: true,
    id: text(pr.id),
    writes: [
      {
        id: text(pr.id),
        data: { ...pr, status: 'CHO_DUYET', routeTo: route, approvalId, submitCount: count, submittedAt: now, history: history(pr.history, w, now, 'TRINH', ROUTES[route]), updatedAt: now },
      },
      {
        id: approvalId,
        collection: APPROVAL_COLLECTION,
        data: {
          id: approvalId,
          title: `Đề nghị mua ${text(pr.code)}${pr.contractCode ? ` – HĐ ${text(pr.contractCode)}` : ''}`.slice(0, 300),
          brief: `${brief}. Tổng dự kiến ${Math.round(total).toLocaleString('vi-VN')} đ.`.slice(0, 2000),
          dept: 'PHONG_MUA_HANG_KHO',
          requester: text(pr.createdBy).slice(0, 120),
          requesterUid: text(pr.requesterProfileId) || text(pr.createdByUid),
          createdByUid: text(pr.createdByUid),
          entity: pr.entity,
          amount: total,
          status: 'Chờ phê duyệt',
          createdAt: new Date(Date.parse(now) + 7 * 3600 * 1000).toISOString().slice(0, 10).split('-').reverse().join('/'),
          updatedAt: now,
          sourceType: 'erp_stock',
          sourceId: text(pr.id),
          moduleCode: '08_MUA_HANG_GIA_CONG',
          kind: 'PURCHASE_REQUEST',
          routeTo: route,
        },
      },
    ],
  };
}

export function decidePr(
  w: Who,
  input: { decision: unknown; note: unknown },
  look: { pr: Doc | null; approval: Doc | null },
  now: string
): StockResult {
  const pr = look.pr;
  if (!pr) return missing('Không tìm thấy đề nghị.');
  if (pr.status !== 'CHO_DUYET') return pre('Đề nghị không ở trạng thái chờ duyệt.');
  if (!canDecidePr(w, pr, Date.parse(now))) {
    if (pr.createdByUid === w.uid) return deny('Không tự duyệt đề nghị do mình lập.');
    return deny(pr.routeTo === 'BAN_TONG_GIAM_DOC' ? 'Đề nghị từ ngưỡng phải do Ban TGĐ duyệt.' : 'Đề nghị do Trưởng P. Mua hàng hoặc Ban TGĐ duyệt.');
  }
  const approve = input.decision === 'approve';
  if (!approve && input.decision !== 'reject') return bad('Chọn duyệt hoặc từ chối.');
  const note = clip(input.note, 2000);
  if (!approve && note.length < 3) return bad('Ghi lý do từ chối.');
  const by = whoName(w);
  const writes: StockWrite[] = [
    {
      id: text(pr.id),
      data: {
        ...pr,
        status: approve ? 'DA_DUYET' : 'TU_CHOI',
        decidedBy: by,
        decidedByUid: w.uid,
        decidedAt: now,
        decisionNote: note,
        history: history(pr.history, w, now, approve ? 'DUYET' : 'TU_CHOI', note),
        updatedAt: now,
      },
    },
  ];
  const a = look.approval;
  if (a) {
    writes.push({
      id: text(a.id),
      collection: APPROVAL_COLLECTION,
      data: {
        ...a,
        status: approve ? 'Đã phê duyệt' : 'Từ chối',
        decisionComment: note,
        rejectReason: approve ? '' : note,
        approvedBy: by,
        approvedByUid: w.uid,
        decidedByUid: w.uid,
        approvedAt: now,
        updatedAt: now,
      },
    });
  }
  return { ok: true, id: text(pr.id), writes };
}

export function cancelPr(w: Who, input: { reason: unknown }, look: { pr: Doc | null; approval: Doc | null }, now: string): StockResult {
  const pr = look.pr;
  if (!pr) return missing('Không tìm thấy đề nghị.');
  if (pr.createdByUid !== w.uid && !canBuy(w, pr.entity, Date.parse(now))) return deny('Chỉ người lập hoặc P. Mua hàng hủy đề nghị.');
  const lines = Array.isArray(pr.lines) ? (pr.lines as PrLine[]) : [];
  if (pr.status === 'HUY' || pr.status === 'DA_DAT_HANG') return pre('Đề nghị đã hủy hoặc đã đặt hàng đủ.');
  if (lines.some((l) => l.orderedQty > 0)) return pre('Đề nghị đã có PO. Hủy PO trước.');
  const reason = clip(input.reason, 1000);
  if (reason.length < 3) return bad('Ghi lý do hủy.');
  const writes: StockWrite[] = [{ id: text(pr.id), data: { ...pr, status: 'HUY', history: history(pr.history, w, now, 'HUY', reason), updatedAt: now } }];
  if (look.approval && look.approval.status === 'Chờ phê duyệt') {
    writes.push({
      id: text(look.approval.id),
      collection: APPROVAL_COLLECTION,
      data: { ...look.approval, status: 'Từ chối', rejectReason: `Người lập hủy đề nghị: ${reason}`, decisionComment: `Người lập hủy đề nghị: ${reason}`, decidedByUid: w.uid, updatedAt: now },
    });
  }
  return { ok: true, id: text(pr.id), writes };
}

// ---- PO ----

export interface PoLineInput {
  prId: unknown;
  itemCode: unknown;
  qty: unknown;
  unitPrice?: unknown;
  leadId?: unknown;
  quoteId?: unknown;
}

export interface PoLook {
  supplier: Doc | null;
  /** Theo id đề nghị. */
  prs: Record<string, Doc | null>;
  /** Theo id cơ hội (báo giá đầu vào). */
  leads: Record<string, Doc | null>;
  warehouse: Doc | null;
  counter: Doc | null;
}

export function createPo(
  w: Who,
  input: { entity: Entity; supplierId: unknown; warehouseCode: unknown; expectedDate: unknown; vatRate: unknown; terms?: unknown; note?: unknown; lines: unknown },
  look: PoLook,
  now: string,
  newId: string
): StockResult {
  const { entity } = input;
  if (!canBuy(w, entity, Date.parse(now))) return deny('Chỉ P. Mua hàng – XNK hoặc Ban TGĐ lập đơn mua hàng.');
  const sup = look.supplier;
  if (!sup) return missing('Không tìm thấy nhà cung cấp trong danh bạ.');
  if (entityOf(sup.entity) && sup.entity !== entity) return bad('Nhà cung cấp thuộc danh bạ pháp nhân khác.');
  const wh = look.warehouse;
  if (!wh || wh.entity !== entity || wh.active === false) return bad('Chọn kho nhận hàng.');
  const expectedDate = text(input.expectedDate);
  if (expectedDate && !/^\d{4}-\d{2}-\d{2}$/.test(expectedDate)) return bad('Ngày giao dự kiến không hợp lệ.');
  const vat = input.vatRate === undefined || input.vatRate === null || input.vatRate === '' ? 10 : input.vatRate;
  if (!num(vat) || ![0, 5, 8, 10].includes(vat)) return bad('Thuế GTGT chỉ nhận 0, 5, 8 hoặc 10%.');
  if (vatPercentOn(vat, vietnamIsoDay(now)) !== vat) return bad(REDUCED_VAT_ENDED);
  if (!Array.isArray(input.lines) || input.lines.length === 0) return bad('PO chưa có dòng nào.');
  if (input.lines.length > PR_LINES_MAX) return bad(`Một PO tối đa ${PR_LINES_MAX} dòng.`);

  const prs: Record<string, Doc> = {};
  const lines: Doc[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < input.lines.length; i += 1) {
    const r = (input.lines[i] && typeof input.lines[i] === 'object' ? input.lines[i] : {}) as PoLineInput;
    const prId = text(r.prId);
    const found = look.prs[prId];
    if (!found) return missing(`Dòng ${i + 1}: không tìm thấy đề nghị mua.`);
    const pr = (prs[prId] ||= { ...found, lines: (found.lines as PrLine[]).map((l) => ({ ...l })) });
    if (pr.entity !== entity) return bad(`Đề nghị ${text(pr.code)} thuộc pháp nhân khác.`);
    if (pr.status !== 'DA_DUYET') return pre(`Đề nghị ${text(pr.code)} chưa được duyệt hoặc đã đặt hàng đủ.`);
    const key = itemKey(text(r.itemCode));
    if (seen.has(`${prId}|${key}`)) return bad(`Dòng ${text(r.itemCode)} của ${text(pr.code)} bị lặp.`);
    seen.add(`${prId}|${key}`);
    const pl = (pr.lines as PrLine[]).find((l) => l.itemKey === key);
    if (!pl) return bad(`${text(r.itemCode)} không có trong đề nghị ${text(pr.code)}.`);
    if (!num(r.qty) || r.qty <= 0) return bad(`Số lượng đặt ${pl.itemCode} phải lớn hơn 0.`);
    const remain = r3(pl.qty - pl.orderedQty);
    if (r.qty > remain + 1e-9) return pre(`${pl.itemCode}: đề nghị ${text(pr.code)} còn ${remain} ${pl.unit} chưa đặt, không đặt vượt số đã duyệt.`);
    let quotePrice: number | null = null;
    let quoteSupplier = '';
    const leadId = text(r.leadId);
    const quoteId = text(r.quoteId);
    if (quoteId) {
      const lead = look.leads[leadId];
      const quotes = Array.isArray(lead?.inputQuotes) ? (lead!.inputQuotes as Doc[]) : [];
      const q = quotes.find((x) => x.id === quoteId);
      if (!lead || !q) return missing(`Không tìm thấy báo giá đầu vào đã chọn cho ${pl.itemCode}.`);
      if (lead.entity && lead.entity !== entity) return bad('Báo giá đầu vào thuộc pháp nhân khác.');
      if (text(q.supplierId) && q.supplierId !== sup.id) return bad(`Báo giá đã chọn cho ${pl.itemCode} là của nhà cung cấp khác.`);
      quotePrice = n0(q.unitPriceVnd);
      quoteSupplier = text(q.supplierName);
    }
    const unitPrice = r.unitPrice === undefined || r.unitPrice === null || r.unitPrice === '' ? quotePrice : r.unitPrice;
    if (!num(unitPrice) || unitPrice < 0 || unitPrice > 1e12) return bad(`Nhập đơn giá mua (chưa VAT) của ${pl.itemCode}.`);
    const qty = r3(r.qty);
    pl.orderedQty = r3(pl.orderedQty + qty);
    lines.push({
      itemKey: key,
      itemCode: pl.itemCode,
      name: pl.name,
      unit: pl.unit,
      qty,
      unitPrice,
      amount: money(qty * unitPrice),
      receivedQty: 0,
      prId,
      prCode: text(pr.code),
      contractId: text(pr.contractId),
      contractCode: text(pr.contractCode),
      leadId: quoteId ? leadId : '',
      quoteId,
      quotePrice,
      quoteSupplier,
    });
  }
  const subtotal = lines.reduce((s, l) => s + n0(l.amount), 0);
  const vatAmount = money((subtotal * vat) / 100);
  const year = new Date(Date.parse(now) + 7 * 3600 * 1000).toISOString().slice(0, 4);
  const seq = n0(look.counter?.seq) + 1;
  const code = `PO-${year}-${String(seq).padStart(4, '0')}`;
  const cid = `ctr-${entity}-PO-${year}`;
  const by = whoName(w);
  const writes: StockWrite[] = [
    {
      id: newId,
      data: {
        kind: 'PO',
        id: newId,
        code,
        entity,
        supplierId: text(sup.id),
        supplierName: text(sup.name).slice(0, 300),
        supplierContact: text(sup.contact).slice(0, 500),
        warehouseCode: text(wh.code),
        expectedDate,
        vatRate: vat,
        terms: clip(input.terms, 1000),
        note: clip(input.note, 1000),
        lines,
        subtotal,
        vatAmount,
        total: subtotal + vatAmount,
        prIds: Object.keys(prs),
        contractIds: [...new Set(lines.map((l) => text(l.contractId)).filter(Boolean))],
        status: 'MOI',
        receiptIds: [],
        createdAt: now,
        createdBy: by,
        createdByUid: w.uid,
        history: history([], w, now, 'LAP'),
        updatedAt: now,
      },
    },
    { id: cid, data: { kind: 'COUNTER', id: cid, entity, prefix: 'PO', year, seq, updatedAt: now } },
  ];
  for (const pr of Object.values(prs)) {
    const full = (pr.lines as PrLine[]).every((l) => l.orderedQty >= l.qty - 1e-9);
    writes.push({ id: text(pr.id), data: { ...pr, status: full ? 'DA_DAT_HANG' : 'DA_DUYET', history: history(pr.history, w, now, 'DAT_HANG', code), updatedAt: now } });
  }
  return { ok: true, id: newId, writes };
}

/** Đánh dấu đã gửi NCC / hủy / đóng PO. Hủy và đóng trả phần chưa nhận về đề nghị để đặt lại. */
export function updatePo(
  w: Who,
  input: { op: unknown; reason?: unknown; ifMatch?: unknown },
  look: { po: Doc | null; prs: Record<string, Doc | null> },
  now: string
): StockResult {
  const po = look.po;
  if (!po) return missing('Không tìm thấy PO.');
  if (!canBuy(w, po.entity, Date.parse(now))) return deny('Chỉ P. Mua hàng – XNK hoặc Ban TGĐ cập nhật PO.');
  if (str(input.ifMatch) && po.updatedAt !== input.ifMatch) return stale();
  const op = text(input.op);
  const lines = (Array.isArray(po.lines) ? po.lines : []) as Doc[];
  if (op === 'send') {
    if (po.status !== 'MOI') return pre('PO đã gửi hoặc đã xử lý.');
    return { ok: true, id: text(po.id), writes: [{ id: text(po.id), data: { ...po, status: 'DA_GUI', sentAt: now, history: history(po.history, w, now, 'GUI_NCC'), updatedAt: now } }] };
  }
  if (op !== 'cancel' && op !== 'close') return bad('Thao tác không hợp lệ.');
  const reason = clip(input.reason, 1000);
  if (reason.length < 3) return bad(op === 'cancel' ? 'Ghi lý do hủy PO.' : 'Ghi lý do đóng PO khi chưa nhận đủ.');
  const received = lines.some((l) => n0(l.receivedQty) > 0);
  if (op === 'cancel') {
    if (received) return pre('PO đã nhận hàng, không hủy được. Dùng "Đóng PO" cho phần chưa giao.');
    if (po.status === 'HUY' || po.status === 'DONG' || po.status === 'DA_NHAN_DU') return pre('PO đã kết thúc.');
  } else if (po.status !== 'NHAN_MOT_PHAN' && po.status !== 'DA_GUI' && po.status !== 'MOI') {
    return pre('Chỉ đóng PO đang chờ hàng.');
  }
  // Trả phần chưa nhận về đề nghị.
  const prs: Record<string, Doc> = {};
  for (const l of lines) {
    const left = r3(n0(l.qty) - n0(l.receivedQty));
    if (left <= 0) continue;
    const found = look.prs[text(l.prId)];
    if (!found) continue;
    const pr = (prs[text(found.id)] ||= { ...found, lines: (found.lines as PrLine[]).map((x) => ({ ...x })) });
    const pl = (pr.lines as PrLine[]).find((x) => x.itemKey === l.itemKey);
    if (pl) pl.orderedQty = Math.max(0, r3(pl.orderedQty - left));
  }
  const writes: StockWrite[] = [{
    id: text(po.id),
    data: { ...po, status: op === 'cancel' ? 'HUY' : 'DONG', closedAt: now, closeReason: reason, history: history(po.history, w, now, op === 'cancel' ? 'HUY' : 'DONG', reason), updatedAt: now },
  }];
  for (const pr of Object.values(prs)) {
    const status = pr.status === 'DA_DAT_HANG' || pr.status === 'DA_DUYET' ? 'DA_DUYET' : pr.status;
    writes.push({ id: text(pr.id), data: { ...pr, status, history: history(pr.history, w, now, 'TRA_LAI_SO_CHUA_DAT', text(po.code)), updatedAt: now } });
  }
  return { ok: true, id: text(po.id), writes };
}

/**
 * Nhận hàng theo PO: dựng dữ liệu phiếu nhập (MUA_HANG, đơn giá PO) và số theo chứng từ. Lớp gọi ghi phiếu bằng postVoucher.
 * Trả lỗi, hoặc { voucher, docQty, links, poAfter } để ghép.
 */
export function planPoReceipt(
  w: Who,
  input: { entity: Entity; date: unknown; warehouseCode?: unknown; refNo?: unknown; reason?: unknown; lines: unknown },
  po: Doc | null,
  now: string
): { ok: false; result: StockResult } | { ok: true; voucher: Record<string, unknown>; docQty: Record<string, number>; links: Record<string, string>; poAfter: Doc } {
  const fail = (r: StockResult) => ({ ok: false as const, result: r });
  if (!po) return fail(missing('Không tìm thấy PO.'));
  if (po.entity !== input.entity) return fail(bad('PO thuộc pháp nhân khác.'));
  if (!canKeepStock(w, po.entity, Date.parse(now))) return fail(deny('Chỉ P. Mua hàng, khối Sản xuất, P. TC-KT hoặc Ban TGĐ nhận hàng nhập kho.'));
  if (!['MOI', 'DA_GUI', 'NHAN_MOT_PHAN'].includes(text(po.status))) return fail(pre('PO đã nhận đủ, đã đóng hoặc đã hủy.'));
  const date = text(input.date);
  const dIssue = dateIssue(date, now);
  if (dIssue) return fail(bad(dIssue));
  if (!Array.isArray(input.lines) || input.lines.length === 0) return fail(bad('Nhập số thực nhận ít nhất một dòng.'));
  const poLines = ((po.lines as Doc[]) || []).map((l) => ({ ...l }));
  const reason = clip(input.reason, 1000);
  const vLines: Array<Record<string, unknown>> = [];
  const docQty: Record<string, number> = {};
  for (const raw of input.lines) {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Doc;
    const key = itemKey(text(r.itemCode));
    // Một mã có thể nằm trên nhiều dòng PO (gom từ nhiều đề nghị mua): cộng số còn phải giao của mọi dòng cùng mã.
    const same = poLines.filter((l) => l.itemKey === key);
    const pl = same[0];
    if (!pl) return fail(bad(`${text(r.itemCode)} không có trong PO.`));
    if (docQty[key] !== undefined) return fail(bad(`${text(r.itemCode)} bị lặp.`));
    if (!num(r.qty) || r.qty < 0) return fail(bad(`Số thực nhận của ${text(pl.itemCode)} không hợp lệ.`));
    const qty = r3(r.qty);
    const openOf = (l: Doc) => Math.max(0, r3(n0(l.qty) - n0(l.receivedQty)));
    const remain = r3(same.reduce((s, l) => s + openOf(l), 0));
    // Số trên chứng từ (PO) còn phải giao; thực nhận khác thì ghi lệch.
    docQty[key] = remain;
    if (qty > remain + 1e-9 && reason.length < 5) {
      return fail(bad(`${text(pl.itemCode)}: nhận ${qty}, PO còn ${remain}. Nhận thừa phải ghi lý do (ít nhất 5 ký tự).`));
    }
    if (qty === 0) continue;
    // Chia số nhận lần lượt cho các dòng cùng mã; phần thừa ghi vào dòng cuối.
    let left = qty;
    let amount = 0;
    same.forEach((l, i) => {
      const take = i === same.length - 1 ? left : Math.min(left, openOf(l));
      if (take <= 0) return;
      l.receivedQty = r3(n0(l.receivedQty) + take);
      left = r3(left - take);
      amount += take * n0(l.unitPrice);
    });
    vLines.push({ itemCode: pl.itemCode, qty, unitCost: same.length === 1 ? n0(pl.unitPrice) : amount / qty });
  }
  if (vLines.length === 0) return fail(bad('Chưa có dòng nào thực nhận lớn hơn 0.'));
  const full = poLines.every((l) => n0(l.receivedQty) >= n0(l.qty) - 1e-9);
  const contracts = [...new Set(poLines.map((l) => text(l.contractId)).filter(Boolean))];
  const codes = [...new Set(poLines.map((l) => text(l.contractCode)).filter(Boolean))];
  return {
    ok: true,
    voucher: {
      entity: po.entity,
      type: 'NHAP',
      purpose: 'MUA_HANG',
      date,
      warehouseCode: text(input.warehouseCode) || text(po.warehouseCode),
      refNo: clip(input.refNo, 100),
      partner: text(po.supplierName),
      reason: reason || `Nhận hàng theo ${text(po.code)}`,
      lines: vLines,
    },
    docQty,
    links: {
      poId: text(po.id),
      poCode: text(po.code),
      supplierId: text(po.supplierId),
      contractId: contracts.length === 1 ? contracts[0] : '',
      contractCode: codes.length === 1 ? codes[0] : '',
    },
    poAfter: { ...po, lines: poLines, status: full ? 'DA_NHAN_DU' : 'NHAN_MOT_PHAN', updatedAt: now },
  };
}

export function savePurchaseSettings(w: Who, input: { entity: Entity; prThresholdVnd: unknown }, prev: Doc | null, now: string): StockResult {
  if (!isActive(w) || !isBoard(w)) return deny('Chỉ Ban TGĐ đổi ngưỡng duyệt đề nghị mua.');
  const t = input.prThresholdVnd;
  if (!num(t) || t < 0 || t > 1e13) return bad('Ngưỡng không hợp lệ.');
  const id = `set-${input.entity}`;
  return {
    ok: true,
    id,
    writes: [{ id, data: { kind: 'SETTINGS', id, entity: input.entity, lastClosedPeriod: '', firstPeriod: '', ...(prev || {}), prThresholdVnd: Math.round(t), updatedAt: now } }],
  };
}
