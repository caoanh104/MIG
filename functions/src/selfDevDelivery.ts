/**
 * Phiếu xuất bán (mục đích BAN_HANG) gắn hợp đồng và đợt đặt hàng, ghi qua writeStock (voucherPost).
 * - Hợp đồng sản phẩm tự phát triển, phân phối: bắt buộc chọn đợt; chỉ giao sản phẩm đã duyệt phân phối của đúng đợt,
 *   không quá số lượng đợt; đợt giá thấp hơn giá duyệt phải có lý do và hợp đồng đã được Ban TGĐ duyệt lại
 *   (selfDevDeliveryGate trong selfDevProduct.ts).
 * - Loại hình khác: gắn hợp đồng để theo dõi; chọn đợt thì đợt phải có trên hợp đồng.
 * Không thêm rules: erp_stock chỉ máy chủ ghi. Lõi thuần, không phụ thuộc firebase-admin.
 */
import type { Who } from './orderFlow';
import { canKeepStock, postVoucher, type CleanVoucher, type Doc, type StockResult, type VoucherLook } from './stock';
import { orderEntities } from './stockOrders';
import {
  approvedProducts,
  APPROVED_READ_MAX,
  contractEntities,
  deliveredQty,
  ECN_COLLECTION,
  HANDOVER_KIND,
  isSelfDevContract,
  PLAN_KIND,
  PRICE_POLICY_COLLECTION,
  priceFloor,
  productKey,
  selfDevDeliveryGate,
} from './selfDevProduct';

export type SaleQuery = (collection: string, equals: Record<string, string>, max: number) => Promise<Doc[]>;

const text = (v: unknown): string => (typeof v === 'string' ? v : '');

export async function planSaleDelivery(
  w: Who,
  v: CleanVoucher,
  look: VoucherLook,
  link: { contractId: string; callOffId: string },
  read: (path: string) => Promise<Doc | null>,
  query: SaleQuery,
  now: string,
  voucherId: string
): Promise<StockResult> {
  // Xét quyền trước để người không giữ kho không đọc được thông tin hợp đồng qua thông báo lỗi.
  if (!canKeepStock(w, v.entity, Date.parse(now))) {
    return { ok: false, code: 'permission-denied', message: 'Chỉ P. Mua hàng, khối Sản xuất, P. TC-KT hoặc Ban TGĐ ghi phiếu kho.' };
  }
  const contract = await read(`erp_contracts/${link.contractId}`);
  if (!contract) return { ok: false, code: 'not-found', message: 'Không tìm thấy hợp đồng.' };
  const code = text(contract.code);
  if (!orderEntities(contract).includes(v.entity)) {
    return { ok: false, code: 'invalid-argument', message: `Hợp đồng ${code} không do ${v.entity} ký hoặc thực hiện.` };
  }
  const callOffs = Array.isArray(contract.callOffs) ? (contract.callOffs as Doc[]) : [];
  const callOff = link.callOffId ? callOffs.find((c) => c && c.id === link.callOffId) : undefined;
  if (link.callOffId && !callOff) return { ok: false, code: 'invalid-argument', message: `Không tìm thấy đợt đặt hàng trên hợp đồng ${code}.` };

  if (isSelfDevContract(contract)) {
    if (!callOff) return { ok: false, code: 'invalid-argument', message: `Hợp đồng ${code} giao theo đợt. Chọn đợt đặt hàng.` };
    const entities = contractEntities(contract);
    const key = productKey(callOff.productCode);
    const [handovers, plans, policies, vouchers] = await Promise.all([
      query(ECN_COLLECTION, { recordKind: HANDOVER_KIND, status: 'APPROVED' }, APPROVED_READ_MAX),
      query(ECN_COLLECTION, { recordKind: PLAN_KIND, status: 'APPROVED' }, APPROVED_READ_MAX),
      key ? query(PRICE_POLICY_COLLECTION, { productCode: text(callOff.productCode).trim() }, 50) : Promise.resolve([]),
      query('erp_stock', { entity: v.entity, kind: 'VOUCHER', contractId: link.contractId, callOffId: link.callOffId }, 500),
    ]);
    const approved = approvedProducts(handovers, entities);
    const gate = selfDevDeliveryGate({
      contract,
      callOffId: link.callOffId,
      lines: v.lines.map((l) => ({ itemCode: l.itemCode, qty: l.qty })),
      approved,
      delivered: deliveredQty(vouchers, link.contractId, link.callOffId, key),
      floor: priceFloor(approved.get(key), plans, policies, entities),
    });
    if (!gate.ok) return { ok: false, code: 'failed-precondition', message: gate.message };
  }

  const posted = postVoucher(w, v, look, now, voucherId, {
    links: { contractId: link.contractId, contractCode: code.slice(0, 64) },
  });
  if (!posted.ok) return posted;
  const voucher = posted.writes[0].data;
  voucher.callOffId = link.callOffId;
  voucher.callOffPoCode = callOff ? text(callOff.poCode).slice(0, 64) : '';
  return posted;
}
