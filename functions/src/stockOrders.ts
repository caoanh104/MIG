/**
 * Kho gắn đơn hàng (lưu đồ giai đoạn VI: chốt BOM → chuẩn bị NVL → sản xuất).
 * - Giữ chỗ tồn cho đơn theo BOM đã chốt (erp_order_flow/bom-<hợp đồng>, status LOCKED): tài liệu RESERVATION.
 *   Tồn khả dụng = tồn − tổng giữ chỗ (ITEM.reservedQty). Phiếu xuất khác không lấy vào phần đã giữ.
 * - Xuất sản xuất theo đơn (mục đích SX_DON, TK 621) gắn hợp đồng và lô (erp_order_lots): dùng phần giữ chỗ của đơn,
 *   cộng số đã xuất cho đơn. Sản xuất trả lại vật tư thừa (TRA_LAI_SX) trừ số đã xuất.
 * - Nhập thành phẩm sản xuất xong (SX_HOAN_THANH, TK 154) gắn hợp đồng / lô.
 * Lõi thuần, không phụ thuộc firebase-admin.
 */
import { type Who } from './orderFlow';
import {
  canKeepStock,
  entityOf,
  itemKey,
  r3,
  type Doc,
  type Entity,
  type StockResult,
  type StockWrite,
} from './stock';
import { whoName } from './orderFlow';

export const RESERVE_HISTORY_MAX = 60;

const str = (v: unknown): v is string => typeof v === 'string';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown): string => (str(v) ? v : '');
const n0 = (v: unknown): number => (num(v) ? v : 0);

const deny = (message: string): StockResult => ({ ok: false, code: 'permission-denied', message });
const bad = (message: string): StockResult => ({ ok: false, code: 'invalid-argument', message });
const pre = (message: string): StockResult => ({ ok: false, code: 'failed-precondition', message });
const missing = (message: string): StockResult => ({ ok: false, code: 'not-found', message });

/** BOM của hợp đồng phải đã chốt (lưu đồ VI: Ban Công nghệ chốt BOM trước khi chuẩn bị NVL). '' khi được. */
export function bomStockGate(bom: Doc | null, contractCode: string): string {
  const code = contractCode ? ` ${contractCode}` : '';
  if (!bom) return `Hợp đồng${code} chưa có BOM. Ban Công nghệ lập và chốt BOM trước khi giữ hoặc xuất vật tư cho đơn.`;
  if (bom.status !== 'LOCKED') return `BOM của hợp đồng${code} (phiên bản ${String(bom.version ?? 1)}) chưa chốt. Chờ Ban Công nghệ chốt BOM.`;
  return '';
}

export function reservationDocId(entity: Entity, contractId: string): string {
  return `rsv-${entity}-${contractId}`;
}

/** Pháp nhân được giữ kho cho hợp đồng: đơn vị ký và đơn vị thực hiện (vd. MVN sản xuất cho hợp đồng MIG). */
export function orderEntities(contract: Doc | null): Entity[] {
  if (!contract) return [];
  const list = [contract.entity, ...(Array.isArray(contract.executingEntities) ? contract.executingEntities : [])]
    .map(entityOf)
    .filter((e): e is Entity => !!e);
  return [...new Set(list)];
}

export interface ReserveLine {
  itemKey: string;
  itemCode: string;
  name: string;
  unit: string;
  /** Số theo BOM đã chốt (cả đơn). 0: dòng không còn trong BOM hoặc xuất ngoài BOM. */
  need: number;
  reserved: number;
  issued: number;
}

function linesOf(reservation: Doc | null): Record<string, ReserveLine> {
  const raw = (reservation && reservation.lines && typeof reservation.lines === 'object' ? reservation.lines : {}) as Record<string, Doc>;
  const out: Record<string, ReserveLine> = {};
  for (const [k, l] of Object.entries(raw)) {
    out[k] = {
      itemKey: k,
      itemCode: text(l.itemCode) || k,
      name: text(l.name),
      unit: text(l.unit),
      need: n0(l.need),
      reserved: n0(l.reserved),
      issued: n0(l.issued),
    };
  }
  return out;
}

function history(prev: unknown, entry: Doc): Doc[] {
  const list = Array.isArray(prev) ? (prev as Doc[]) : [];
  return [...list, entry].slice(-RESERVE_HISTORY_MAX);
}

function baseReservation(entity: Entity, contract: Doc, contractId: string, prev: Doc | null, now: string): Doc {
  const id = reservationDocId(entity, contractId);
  return {
    ...(prev || {}),
    kind: 'RESERVATION',
    id,
    entity,
    contractId,
    contractCode: text(contract.code).slice(0, 64),
    contractEntity: text(contract.entity),
    createdAt: prev ? text(prev.createdAt) : now,
    updatedAt: now,
  };
}

export interface ReserveLook {
  contract: Doc | null;
  bom: Doc | null;
  reservation: Doc | null;
  /** Theo itemKey của các dòng BOM và dòng đang giữ. */
  items: Record<string, Doc | null>;
}

/** Khóa vật tư cần đọc khi giữ chỗ theo BOM. */
export function reserveKeys(bom: Doc | null, reservation: Doc | null): string[] {
  const keys = new Set<string>(Object.keys(linesOf(reservation)));
  for (const l of Array.isArray(bom?.lines) ? (bom!.lines as Doc[]) : []) {
    const code = text(l.itemCode).trim();
    if (code && !code.includes('/')) keys.add(itemKey(code));
  }
  return [...keys];
}

/**
 * Giữ chỗ theo BOM đã chốt: mỗi vật tư giữ tới (số BOM − đã xuất cho đơn), trong giới hạn tồn khả dụng.
 * Gọi lại sau khi nhập thêm hàng để giữ phần còn thiếu; BOM đổi phiên bản thì giữ lại theo số mới (thừa thì nhả).
 */
export function reserveFromBom(w: Who, input: { entity: Entity; contractId: string }, look: ReserveLook, now: string): StockResult {
  const { entity, contractId } = input;
  const contract = look.contract;
  if (!contract) return missing('Không tìm thấy hợp đồng.');
  if (!orderEntities(contract).includes(entity)) return bad(`Hợp đồng ${text(contract.code)} không do ${entity} ký hoặc thực hiện.`);
  if (!canKeepStock(w, entity, Date.parse(now))) return deny('Chỉ P. Mua hàng, khối Sản xuất, P. TC-KT hoặc Ban TGĐ giữ chỗ tồn kho cho đơn.');
  const gate = bomStockGate(look.bom, text(contract.code));
  if (gate) return pre(gate);
  const bom = look.bom as Doc;

  const need: Record<string, { code: string; qty: number; desc: string; unit: string }> = {};
  for (const l of Array.isArray(bom.lines) ? (bom.lines as Doc[]) : []) {
    const code = text(l.itemCode).trim();
    if (!code || code.includes('/')) continue;
    const k = itemKey(code);
    const prev = need[k];
    need[k] = { code, qty: r3((prev ? prev.qty : 0) + n0(l.quantity)), desc: text(l.description), unit: text(l.unit) };
  }
  const lines = linesOf(look.reservation);
  const itemWrites: Record<string, Doc> = {};
  const notInCatalog: string[] = [];
  let changed = 0;
  for (const k of new Set([...Object.keys(need), ...Object.keys(lines)])) {
    const want = need[k];
    const line: ReserveLine = lines[k] || { itemKey: k, itemCode: want?.code || k, name: want?.desc || '', unit: want?.unit || '', need: 0, reserved: 0, issued: 0 };
    line.need = want ? want.qty : 0;
    const found = look.items[k];
    if (!found || found.entity !== entity) {
      if (want) notInCatalog.push(want.code);
      lines[k] = line;
      continue;
    }
    const item = (itemWrites[k] ||= { ...found });
    line.itemCode = text(item.code);
    line.name = text(item.name);
    line.unit = text(item.unit);
    const target = Math.max(0, r3(line.need - line.issued));
    let delta = r3(target - line.reserved);
    if (delta > 0) {
      const free = r3(n0(item.qty) - n0(item.reservedQty));
      delta = Math.max(0, Math.min(delta, free));
    }
    if (delta !== 0) {
      line.reserved = r3(line.reserved + delta);
      item.reservedQty = Math.max(0, r3(n0(item.reservedQty) + delta));
      item.updatedAt = now;
      changed += 1;
    } else {
      delete itemWrites[k];
    }
    lines[k] = line;
  }
  const id = reservationDocId(entity, contractId);
  const shortTotal = Object.values(lines).filter((l) => l.need - l.issued - l.reserved > 1e-9).length;
  const data: Doc = {
    ...baseReservation(entity, contract, contractId, look.reservation, now),
    bomVersion: n0(bom.version),
    lines,
    notInCatalog,
    shortCount: shortTotal,
    history: history(look.reservation?.history, { at: now, byUid: w.uid, by: whoName(w), action: 'GIU_THEO_BOM', note: `BOM phiên bản ${n0(bom.version)}; đổi ${changed} mã` }),
  };
  const writes: StockWrite[] = [{ id, data }, ...Object.values(itemWrites).map((it) => ({ id: text(it.id), data: it }))];
  return { ok: true, id, writes };
}

/** Nhả giữ chỗ: một mã (itemCode) hoặc cả đơn (bỏ trống). */
export function releaseReservation(
  w: Who,
  input: { entity: Entity; contractId: string; itemCode?: unknown; reason?: unknown },
  look: { reservation: Doc | null; items: Record<string, Doc | null> },
  now: string
): StockResult {
  const r = look.reservation;
  if (!r) return missing('Đơn này chưa giữ chỗ vật tư nào.');
  if (!canKeepStock(w, input.entity, Date.parse(now))) return deny('Chỉ P. Mua hàng, khối Sản xuất, P. TC-KT hoặc Ban TGĐ nhả giữ chỗ.');
  const only = str(input.itemCode) && input.itemCode.trim() ? itemKey(input.itemCode) : '';
  const lines = linesOf(r);
  if (only && !lines[only]) return missing('Mã này không có trong phần giữ chỗ của đơn.');
  const itemWrites: StockWrite[] = [];
  for (const [k, l] of Object.entries(lines)) {
    if (only && k !== only) continue;
    if (l.reserved <= 0) continue;
    const it = look.items[k];
    if (it) itemWrites.push({ id: text(it.id), data: { ...it, reservedQty: Math.max(0, r3(n0(it.reservedQty) - l.reserved)), updatedAt: now } });
    l.reserved = 0;
  }
  const reason = text(input.reason).trim().slice(0, 500);
  return {
    ok: true,
    id: text(r.id),
    writes: [
      {
        id: text(r.id),
        data: {
          ...r,
          lines,
          updatedAt: now,
          history: history(r.history, { at: now, byUid: w.uid, by: whoName(w), action: 'NHA_GIU', note: `${only || 'cả đơn'}${reason ? `: ${reason}` : ''}` }),
        },
      },
      ...itemWrites,
    ],
  };
}

/**
 * Sau khi ghi phiếu theo đơn: cập nhật phần giữ chỗ và số đã xuất của đơn, trừ giữ chỗ trên vật tư.
 * direction OUT (xuất SX_DON): dùng phần giữ trước. IN (TRA_LAI_SX): trừ số đã xuất.
 * writes là danh sách ghi của postVoucher (sửa tại chỗ tài liệu ITEM).
 */
export function applyOrderMovement(
  writes: StockWrite[],
  reservation: Doc | null,
  base: { entity: Entity; contract: Doc; contractId: string; voucherId: string; voucherCode: string },
  lines: Array<{ key: string; itemCode: string; qty: number }>,
  direction: 'OUT' | 'IN',
  w: Who,
  now: string
): StockWrite {
  const rl = linesOf(reservation);
  for (const l of lines) {
    const line = rl[l.key] || { itemKey: l.key, itemCode: l.itemCode, name: '', unit: '', need: 0, reserved: 0, issued: 0 };
    const itemW = writes.find((x) => x.data.kind === 'ITEM' && x.data.key === l.key);
    if (itemW) {
      line.name = text(itemW.data.name);
      line.unit = text(itemW.data.unit);
    }
    if (direction === 'OUT') {
      const used = Math.min(line.reserved, l.qty);
      line.reserved = r3(line.reserved - used);
      line.issued = r3(line.issued + l.qty);
      if (itemW && used > 0) itemW.data.reservedQty = Math.max(0, r3(n0(itemW.data.reservedQty) - used));
    } else {
      line.issued = Math.max(0, r3(line.issued - l.qty));
    }
    rl[l.key] = line;
  }
  const id = reservationDocId(base.entity, base.contractId);
  return {
    id,
    data: {
      ...baseReservation(base.entity, base.contract, base.contractId, reservation, now),
      lines: rl,
      shortCount: Object.values(rl).filter((x) => x.need - x.issued - x.reserved > 1e-9).length,
      history: history(reservation?.history, {
        at: now, byUid: w.uid, by: whoName(w), action: direction === 'OUT' ? 'XUAT_SX' : 'TRA_LAI', note: base.voucherCode,
      }),
    },
  };
}

/** Lượng giữ chỗ của chính đơn theo itemKey (cho postVoucher.ownReserved). */
export function ownReserved(reservation: Doc | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, l] of Object.entries(linesOf(reservation))) out[k] = l.reserved;
  return out;
}
