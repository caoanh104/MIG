import type { ERPUserAccount } from '../types/erp';
import { isAccountActive, isExecutiveUser, isRulesDeptHeadOf } from './dutyRoles';

type PriceActor =
  | (Pick<ERPUserAccount, 'role' | 'departmentCode' | 'entity' | 'status'> & {
      accountKind?: ERPUserAccount['accountKind'];
    })
  | null
  | undefined;

export interface Kd04PriceEdits {
  canEditListPrice: boolean;
  canEditCostPrice: boolean;
  canEditDiscountCap: boolean;
}

const noEdits = (): Kd04PriceEdits => ({
  canEditListPrice: false,
  canEditCostPrice: false,
  canEditDiscountCap: false
});

/**
 * Quyền sửa KD04, tách khỏi quyền xem giá vốn.
 * R&D (nhóm KHOI_RD_CONG_NGHE; tại MVN hiển thị P. Kỹ thuật) sửa đơn giá niêm yết.
 * TCKT sửa giá vốn. Trưởng phòng Kinh doanh sửa trần chiết khấu.
 * Ban TGĐ và quản trị sửa cả ba. NVKD chỉ xem niêm yết và trần chiết khấu.
 */
export function kd04PriceEdits(user: PriceActor): Kd04PriceEdits {
  if (!isAccountActive(user) || !user || user.accountKind === 'CUSTOMER') return noEdits();
  if (isExecutiveUser(user)) {
    return { canEditListPrice: true, canEditCostPrice: true, canEditDiscountCap: true };
  }
  const dept = user.departmentCode;
  return {
    canEditListPrice: dept === 'KHOI_RD_CONG_NGHE',
    canEditCostPrice: dept === 'PHONG_TAI_CHINH_KE_TOAN',
    // Trưởng phòng KD chính hoặc kiêm nhiệm (rules: isDeptHeadOf('PHONG_KINH_DOANH') trên erp_price_policies).
    canEditDiscountCap: isRulesDeptHeadOf(user, 'PHONG_KINH_DOANH')
  };
}

export interface Kd04StoredPrices {
  basePrice?: number | null;
  listPrice?: number | null;
  costPrice?: number | null;
  maxDiscountPercentWithoutApproval?: number | null;
  maxAutoDiscountPercent?: number | null;
}

export interface Kd04TypedPrices {
  listPrice: number;
  costPrice: number;
  discountCap: number;
}

export interface Kd04CommittedPrices {
  basePrice: number;
  listPrice: number;
  costPrice: number;
  maxDiscountPercentWithoutApproval: number;
  maxAutoDiscountPercent: number;
}

const finiteNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const keepNumber = (primary: unknown, alternate: unknown): number =>
  finiteNumber(primary) ?? finiteNumber(alternate) ?? 0;

/**
 * Ghi lại đúng số đã lưu cho trường người dùng không được sửa.
 * Không thay bằng đơn giá 1850000, trần 8%, hay ghi đè giá vốn bằng 0.
 */
export function kd04CommittedPrices(
  edits: Kd04PriceEdits,
  typed: Kd04TypedPrices,
  existing?: Kd04StoredPrices | null
): Kd04CommittedPrices {
  const typedList = finiteNumber(typed.listPrice) ?? keepNumber(existing?.basePrice, existing?.listPrice);
  const typedCost = finiteNumber(typed.costPrice) ?? finiteNumber(existing?.costPrice) ?? 0;
  const typedCap = finiteNumber(typed.discountCap) ?? keepNumber(existing?.maxDiscountPercentWithoutApproval, existing?.maxAutoDiscountPercent);
  return {
    basePrice: edits.canEditListPrice ? typedList : keepNumber(existing?.basePrice, existing?.listPrice),
    listPrice: edits.canEditListPrice ? typedList : keepNumber(existing?.listPrice, existing?.basePrice),
    costPrice: edits.canEditCostPrice ? typedCost : (finiteNumber(existing?.costPrice) ?? 0),
    maxDiscountPercentWithoutApproval: edits.canEditDiscountCap
      ? typedCap
      : keepNumber(existing?.maxDiscountPercentWithoutApproval, existing?.maxAutoDiscountPercent),
    maxAutoDiscountPercent: edits.canEditDiscountCap
      ? typedCap
      : keepNumber(existing?.maxAutoDiscountPercent, existing?.maxDiscountPercentWithoutApproval)
  };
}
