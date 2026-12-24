/**
 * Xác nhận đã nhận hàng đối tác cấp (hợp đồng hợp tác làm sản phẩm, phần "Đối tác cấp" trên erp_contracts).
 * Chỉ hàm máy chủ confirmPartnerGoods (partnerGoodsCallables.ts) ghi. Rules chặn trình duyệt ghi trường
 * partnerReceipts (match /erp_contracts, contractEditOk).
 *
 * Bằng chứng đã nhận là contract.partnerReceipts[itemId] (người, giờ, số lượng). Trạng thái DA_NHAN trên
 * collaboration.items chỉ để hiển thị, cổng lập lô (orderLotsContractGate.ts) không tin trường đó nữa.
 *
 * Nối kho: không tự lập phiếu nhập kho. Hàng đối tác cấp thường không phải tài sản của công ty và không có
 * giá mua, lập phiếu nhập có giá sẽ làm sai giá bình quân và sổ 152/331. Người nhận có thể ghi số phiếu nhập
 * kho đã lập ở phân hệ Kho (nếu công ty có nhập kho phần đó); máy chủ kiểm phiếu có thật, đúng pháp nhân,
 * là phiếu nhập đã ghi, chưa gắn với hợp đồng khác, rồi lưu liên kết.
 *
 * Lõi thuần, không phụ thuộc firebase-admin.
 */
import { entityOk, isActive, isBoard, memberOf, whoName, type Who } from './orderFlow';

export type Doc = Record<string, unknown>;

/**
 * Phòng được xác nhận nhận hàng đối tác (giả định, đổi được ở đây):
 * P. Mua hàng – Kho, P. QA/QC của đúng pháp nhân; với MVN thêm P. KH-SX-KD (mã PHONG_KINH_DOANH, giữ kho MVN).
 * Ban TGĐ và quản trị luôn được.
 */
export const PARTNER_RECEIVE_DEPTS = ['PHONG_MUA_HANG_KHO', 'PHONG_QA_QC'];
export const PARTNER_RECEIVE_DEPTS_BY_ENTITY: Record<string, string[]> = { MVN: ['PHONG_KINH_DOANH'] };

export const QTY_MAX = 1e9;
export const UNIT_MAX = 20;
export const NOTE_MAX = 500;

export type PartnerReceiptResult =
  | { ok: true; fields: Doc }
  | { ok: false; code: 'invalid-argument' | 'permission-denied' | 'failed-precondition' | 'not-found'; message: string };

const str = (v: unknown): v is string => typeof v === 'string';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown): string => (str(v) ? v : '');
const isMap = (v: unknown): v is Doc => !!v && typeof v === 'object' && !Array.isArray(v);

export function canConfirmPartnerGoods(w: Who, entity: unknown, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, entity)) return false;
  if (isBoard(w)) return true;
  const depts = [...PARTNER_RECEIVE_DEPTS, ...(PARTNER_RECEIVE_DEPTS_BY_ENTITY[text(entity)] || [])];
  return depts.some((d) => memberOf(w, d, nowMs));
}

/** Biên nhận hợp lệ: có người và giờ nhận do máy chủ ghi. */
export function receiptOf(contract: Doc | null | undefined, itemId: string): Doc | null {
  const all = contract && isMap(contract.partnerReceipts) ? contract.partnerReceipts : null;
  const r = all && isMap(all[itemId]) ? (all[itemId] as Doc) : null;
  if (!r) return null;
  return str(r.byUid) && r.byUid !== '' && str(r.at) && r.at !== '' ? r : null;
}

export interface PartnerReceiptInput {
  itemId: unknown;
  qty: unknown;
  unit?: unknown;
  note?: unknown;
  stockVoucherCode?: unknown;
}

/**
 * vouchers: phiếu erp_stock (kind VOUCHER) có code = stockVoucherCode của đúng pháp nhân (rỗng nếu không ghi số phiếu).
 * Trả các trường cần cập nhật trên hợp đồng (partnerReceipts, collaboration, updatedAt).
 */
export function planPartnerReceipt(
  w: Who,
  contract: Doc | null,
  input: PartnerReceiptInput,
  vouchers: Doc[],
  now: string
): PartnerReceiptResult {
  if (!contract) return { ok: false, code: 'not-found', message: 'Không tìm thấy hợp đồng.' };
  const entity = contract.entity === undefined ? 'MIG' : contract.entity;
  if (!canConfirmPartnerGoods(w, entity, Date.parse(now))) {
    return {
      ok: false,
      code: 'permission-denied',
      message: 'Chỉ P. Mua hàng – Kho, P. QA/QC của đơn vị ký, Ban TGĐ hoặc quản trị xác nhận nhận hàng đối tác.',
    };
  }
  const itemId = text(input.itemId);
  const collab = isMap(contract.collaboration) ? contract.collaboration : null;
  const items = collab && Array.isArray(collab.items) ? (collab.items as unknown[]) : [];
  const item = items.find((raw) => isMap(raw) && raw.id === itemId) as Doc | undefined;
  if (!itemId || !item) return { ok: false, code: 'not-found', message: 'Không tìm thấy phần việc trên hợp đồng.' };
  if (item.owner !== 'DOI_TAC') return { ok: false, code: 'failed-precondition', message: 'Chỉ xác nhận nhận hàng với phần đối tác cấp.' };
  if (receiptOf(contract, itemId)) return { ok: false, code: 'failed-precondition', message: 'Phần này đã được xác nhận đã nhận.' };
  if (!num(input.qty) || input.qty <= 0 || input.qty > QTY_MAX) {
    return { ok: false, code: 'invalid-argument', message: 'Nhập số lượng đã nhận, lớn hơn 0.' };
  }
  const qty = Math.round(input.qty * 1000) / 1000;
  if (qty <= 0) return { ok: false, code: 'invalid-argument', message: 'Nhập số lượng đã nhận, lớn hơn 0.' };
  const unit = text(input.unit).trim().slice(0, UNIT_MAX);
  const note = text(input.note).trim().slice(0, NOTE_MAX);
  const code = text(input.stockVoucherCode).trim();
  let stockVoucherId = '';
  if (code) {
    const found = vouchers.filter((v) => v.kind === 'VOUCHER' && v.code === code && v.entity === entity);
    if (found.length !== 1) {
      return { ok: false, code: 'not-found', message: `Không tìm thấy phiếu nhập kho ${code} của ${text(entity)}.` };
    }
    const v = found[0];
    if (v.type !== 'NHAP' || v.status !== 'POSTED') {
      return { ok: false, code: 'failed-precondition', message: `Phiếu ${code} không phải phiếu nhập kho đã ghi.` };
    }
    const linked = text(v.contractId);
    if (linked && linked !== text(contract.id)) {
      return { ok: false, code: 'failed-precondition', message: `Phiếu ${code} đã gắn với hợp đồng khác.` };
    }
    const all = isMap(contract.partnerReceipts) ? Object.values(contract.partnerReceipts) : [];
    if (all.some((r) => isMap(r) && r.stockVoucherCode === code)) {
      return { ok: false, code: 'failed-precondition', message: `Phiếu ${code} đã dùng cho phần đối tác cấp khác.` };
    }
    stockVoucherId = text(v.id);
  }
  const by = whoName(w);
  const receipt: Doc = {
    itemId,
    scope: text(item.scope).slice(0, 300),
    qty,
    unit,
    note,
    by,
    byUid: w.uid,
    at: now,
    stockVoucherId,
    stockVoucherCode: stockVoucherId ? code : '',
  };
  const prev = isMap(contract.partnerReceipts) ? contract.partnerReceipts : {};
  // Bản hiển thị trên collaboration.items (giao diện cũ đọc status). Cổng lập lô chỉ tin partnerReceipts.
  const nextItems = items.map((raw) =>
    isMap(raw) && raw.id === itemId
      ? { ...raw, status: 'DA_NHAN', receivedAt: now, receivedByUid: w.uid, receivedQty: qty }
      : raw
  );
  return {
    ok: true,
    fields: {
      partnerReceipts: { ...prev, [itemId]: receipt },
      collaboration: { ...collab, items: nextItems },
      updatedAt: now,
    },
  };
}
