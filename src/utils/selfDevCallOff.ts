/**
 * Đợt đặt hàng của hợp đồng "Sản phẩm tự phát triển, phân phối" (giao diện).
 * Quy tắc dùng chung với máy chủ ở functions/src/selfDevProduct.ts (sản phẩm đã duyệt, giá sàn, số đã giao).
 * - Chọn sản phẩm trong danh mục đã duyệt phân phối (phiếu chuyển giao Chi nhánh 1 đã chốt).
 * - Đơn giá mặc định = giá sàn. Thấp hơn giá sàn phải ghi lý do; hợp đồng đã duyệt thì về chờ Ban TGĐ duyệt lại.
 * - Thiếu tồn kho: chỉ cảnh báo và gợi ý số cần bổ sung, không chặn.
 */
import type { ContractCallOff } from '../types/erp';
import { buildCallOff } from './contractModel';
import { productKey, type ApprovedProduct, type PriceFloor } from '../../functions/src/selfDevProduct';

type Gate<T> = { ok: true; value: T } | { ok: false; message: string };

export const PRICE_REASON_MIN = 5;
export const PRICE_REASON_MAX = 500;

export interface SelfDevCallOffInput {
  id: string;
  poCode: string;
  productKey: string;
  quantity: number;
  unitPriceVnd: number;
  deliveryDate: string;
  priceReason: string;
  uid: string;
  now: string;
}

/** Đơn giá thấp hơn giá sàn (chỉ xét khi có giá sàn). */
export function belowFloor(unitPriceVnd: number, floor: PriceFloor): boolean {
  return floor.floorVnd > 0 && Number.isFinite(unitPriceVnd) && unitPriceVnd < floor.floorVnd;
}

export function buildSelfDevCallOff(
  input: SelfDevCallOffInput,
  approved: Map<string, ApprovedProduct>,
  floor: PriceFloor
): Gate<{ callOff: ContractCallOff; belowFloor: boolean }> {
  const product = approved.get(productKey(input.productKey));
  if (!product) return { ok: false, message: 'Chọn sản phẩm trong danh mục đã duyệt phân phối.' };
  const base = buildCallOff({
    id: input.id,
    poCode: input.poCode,
    description: `${product.code} – ${product.name}${product.version ? ` (${product.version})` : ''}`.slice(0, 300),
    quantity: input.quantity,
    unitPriceVnd: input.unitPriceVnd,
    deliveryDate: input.deliveryDate,
    uid: input.uid,
    now: input.now
  });
  if (!base.ok) return base;
  const below = belowFloor(base.value.unitPriceVnd, floor);
  const reason = input.priceReason.trim();
  if (below && reason.length < PRICE_REASON_MIN) {
    return { ok: false, message: 'Đơn giá thấp hơn giá duyệt. Ghi lý do (ít nhất 5 ký tự).' };
  }
  if (reason.length > PRICE_REASON_MAX) return { ok: false, message: 'Lý do tối đa 500 ký tự.' };
  return {
    ok: true,
    value: {
      belowFloor: below,
      callOff: {
        ...base.value,
        productCode: product.code,
        handoverId: product.handoverId,
        floorPriceVnd: floor.floorVnd,
        floorSource: floor.source,
        ...(below ? { priceReason: reason } : {})
      }
    }
  };
}

/** Trường ghi lên hợp đồng khi thêm đợt: đợt giá thấp trên hợp đồng đã duyệt thì về chờ duyệt lại. */
export function callOffWriteFields(
  contract: { approvalStatus?: string },
  merged: ContractCallOff[],
  below: boolean
): { fields: Record<string, unknown>; reapproval: boolean } {
  if (below && contract.approvalStatus === 'APPROVED') {
    return { fields: { callOffs: merged, approvalStatus: 'PENDING' }, reapproval: true };
  }
  return { fields: { callOffs: merged }, reapproval: false };
}

export interface CallOffStock {
  delivered: number;
  remaining: number;
  available: number;
  /** Số cần bổ sung để giao hết phần còn lại (0: đủ hàng). */
  shortage: number;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Còn phải giao, tồn khả dụng (tồn − giữ chỗ) và số thiếu của một đợt. */
export function callOffStock(callOff: Pick<ContractCallOff, 'quantity'>, delivered: number, available: number): CallOffStock {
  const remaining = Math.max(0, r3(callOff.quantity - delivered));
  const free = Math.max(0, r3(available));
  return { delivered: r3(delivered), remaining, available: free, shortage: Math.max(0, r3(remaining - free)) };
}

/** Tồn khả dụng theo mã sản phẩm từ danh mục kho (ITEM: qty − reservedQty). */
export function availableByKey(items: ReadonlyArray<Record<string, unknown>>): Map<string, number> {
  const out = new Map<string, number>();
  for (const it of items) {
    if (it.active === false) continue;
    const qty = typeof it.qty === 'number' ? it.qty : 0;
    const reserved = typeof it.reservedQty === 'number' ? it.reservedQty : 0;
    out.set(productKey(it.code), r3(qty - reserved));
  }
  return out;
}

/** Dữ liệu gửi writeStock (prSave) để đề nghị bổ sung hàng cho đợt thiếu. */
export function replenishRequest(
  entity: string,
  contractId: string,
  callOff: Pick<ContractCallOff, 'poCode' | 'productCode' | 'deliveryDate'>,
  shortage: number
): Record<string, unknown> & { action: string; entity: string } {
  return {
    action: 'prSave',
    entity,
    contractId,
    neededBy: callOff.deliveryDate,
    reason: `Bổ sung hàng cho đợt ${callOff.poCode}: thiếu ${shortage} ${callOff.productCode || ''}`.trim().slice(0, 1000),
    lines: [{ itemCode: callOff.productCode || '', qty: shortage }]
  };
}

/** Dữ liệu gửi writeStock (voucherPost) để xuất kho giao đợt. */
export function deliveryVoucher(input: {
  entity: string;
  contractId: string;
  callOff: Pick<ContractCallOff, 'id' | 'poCode' | 'productCode'>;
  warehouseCode: string;
  qty: number;
  date: string;
  partner: string;
}): Gate<Record<string, unknown> & { action: string; entity: string }> {
  if (!input.warehouseCode) return { ok: false, message: 'Chọn kho xuất.' };
  if (!Number.isFinite(input.qty) || input.qty <= 0) return { ok: false, message: 'Số lượng giao phải lớn hơn 0.' };
  if (!input.callOff.productCode) return { ok: false, message: 'Đợt chưa có mã sản phẩm.' };
  return {
    ok: true,
    value: {
      action: 'voucherPost',
      entity: input.entity,
      type: 'XUAT',
      purpose: 'BAN_HANG',
      date: input.date,
      warehouseCode: input.warehouseCode,
      contractId: input.contractId,
      callOffId: input.callOff.id,
      partner: input.partner.slice(0, 300),
      reason: `Giao đợt ${input.callOff.poCode}`,
      refNo: input.callOff.poCode.slice(0, 100),
      lines: [{ itemCode: input.callOff.productCode, qty: input.qty }]
    }
  };
}
