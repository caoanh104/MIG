/**
 * Lưu đồ thực hiện đơn hàng MIG (V10.03), bước II: Phòng Tài chính - Kế toán kiểm soát giá thành, biên lợi
 * nhuận, điều khoản thanh toán và XÁC NHẬN giá bán Kinh doanh đưa ra, rồi Ban TGĐ mới duyệt giá bán.
 * Bước IV: hợp đồng do Ban TGĐ duyệt.
 *
 * File này chỉ để hiện hoặc ẩn nút. Quyết định thật nằm ở firestore.rules
 * (priceConfirmUpdateOk, nhánh TCKT trả phiếu trên erp_approvals, priceDecisionOk).
 * TCKT được trả tờ trình về Kinh doanh khi phiếu còn chờ (cả MIG, MVN, MSG).
 */
import type { ERPApprovalRequest, PriceFinanceConfirm } from '../types/erp';
import { isAccountActive } from './dutyRoles';

type ConfirmUser = {
  id?: string;
  role?: string;
  departmentCode?: string;
  entity?: string;
  status?: string;
} | null | undefined;

type PriceItem = Pick<ERPApprovalRequest, 'kind' | 'status' | 'financeConfirm' | 'entity' | 'requesterUid' | 'createdByUid'>;

export const FINANCE_DEPT = 'PHONG_TAI_CHINH_KE_TOAN';

/** Tờ trình giá đang chờ mà Kế toán chưa xác nhận giá bán. */
export function needsPriceConfirm(item: Pick<ERPApprovalRequest, 'kind' | 'status' | 'financeConfirm'>): boolean {
  return item.kind === 'PRICE_SHEET' && item.status === 'Chờ phê duyệt' && !item.financeConfirm;
}

/** Nhân sự Phòng Tài chính - Kế toán đúng pháp nhân, không phải người lập tờ trình. */
export function canConfirmPrice(user: ConfirmUser, item: PriceItem, authUid?: string): boolean {
  if (!user || !isAccountActive(user as never)) return false;
  if (!needsPriceConfirm(item)) return false;
  if (user.departmentCode !== FINANCE_DEPT) return false;
  const mine = [user.id, authUid].filter(Boolean);
  if (mine.some((id) => item.requesterUid === id || item.createdByUid === id)) return false;
  const itemEntity = item.entity === 'MVN' || item.entity === 'MSG' ? item.entity : 'MIG';
  return user.entity === 'ALL' || user.entity === itemEntity;
}

export function priceConfirmIssue(note: string): string {
  if (note.trim().length > 2000) return 'Ý kiến tối đa 2000 ký tự.';
  return '';
}

export function buildPriceConfirm(by: string, byUid: string, note: string, now: Date = new Date()): PriceFinanceConfirm {
  return { by: by.slice(0, 120) || 'Kế toán', byUid, at: now.toISOString(), note: note.trim().slice(0, 2000) };
}

/** Tờ trình giá còn chờ: TCKT đúng pháp nhân trả về Kinh doanh, trước hoặc sau khi đã xác nhận, trước khi duyệt. */
export function canRejectPrice(user: ConfirmUser, item: PriceItem, authUid?: string): boolean {
  if (!user || !isAccountActive(user as never)) return false;
  if (item.kind !== 'PRICE_SHEET' || item.status !== 'Chờ phê duyệt') return false;
  if (user.departmentCode !== FINANCE_DEPT) return false;
  const mine = [user.id, authUid].filter(Boolean);
  if (mine.some((id) => item.requesterUid === id || item.createdByUid === id)) return false;
  const itemEntity = item.entity === 'MVN' || item.entity === 'MSG' ? item.entity : 'MIG';
  return user.entity === 'ALL' || user.entity === itemEntity;
}

export function priceRejectIssue(reason: string): string {
  const text = reason.trim();
  if (!text) return 'Cần nhập lý do trả lại.';
  if (text.length > 2000) return 'Lý do tối đa 2000 ký tự.';
  return '';
}

/** Giữ nguyên giá và xác nhận. Rules chỉ cho đổi trạng thái, lý do và thời điểm. */
export function buildPriceRejection(item: ERPApprovalRequest, reason: string, now: Date = new Date()): ERPApprovalRequest {
  const text = reason.trim().slice(0, 2000);
  return {
    ...item,
    status: 'Từ chối',
    rejectReason: text,
    decisionComment: text,
    updatedAt: now.toISOString()
  };
}

/** Phiếu trình duyệt hợp đồng (KD06): chỉ Ban TGĐ duyệt. */
export function isContractApproval(item: Pick<ERPApprovalRequest, 'sourceType'>): boolean {
  return item.sourceType === 'erp_contracts';
}
