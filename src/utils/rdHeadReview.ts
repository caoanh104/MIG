/**
 * Lưu đồ đơn hàng V10.03, giai đoạn II "Xác nhận thực hiện dự án" cho đơn R&D:
 * Kinh doanh lập hồ sơ (sau khi Ban Công nghệ đánh giá khả thi) → Trưởng phòng KD đánh giá khả thi/rủi ro
 * → Ban TGĐ quyết định.
 *
 * Đơn R&D = phân loại NGHIEN_CUU_PHAT_TRIEN (MIG/MSG) hoặc DON_PHAT_TRIEN (MVN).
 * - Phiếu FEASIBILITY của đơn R&D chỉ được trình khi đã có đánh giá của Ban Công nghệ (`ptech-`).
 * - Trưởng phòng KD ghi `headReview` (đồng ý/không + nhận xét rủi ro). Ban TGĐ được ghi thay (ghi rõ tư cách).
 *   Người trình là Trưởng phòng KD vẫn phải ghi bước này, và ghi được ngay.
 * - Đồng ý: phiếu chờ Ban TGĐ duyệt. Không đồng ý: phiếu dừng, Kinh doanh sửa và trình lại (đánh giá bị xóa).
 * - Ban TGĐ chỉ "Duyệt" được khi đã có đánh giá đồng ý; "Trả lại" vẫn được.
 * Đơn không phải R&D giữ luồng cũ.
 *
 * File này chỉ để hiện/ẩn nút và báo lỗi tiếng Việt. Quyết định thật nằm ở firestore.rules
 * (headReviewOk, rdFeas, priceDecisionOk, nhánh tạo phiếu bán hàng).
 */
import type { ERPApprovalRequest, FeasibilityHeadReview } from '../types/erp';
import { isAccountActive, isExecutiveUser } from './dutyRoles';

export const RD_ORDER_TYPES = ['NGHIEN_CUU_PHAT_TRIEN', 'DON_PHAT_TRIEN'] as const;

export const HEAD_REVIEW_ROLE_LABELS: Record<FeasibilityHeadReview['role'], string> = {
  TRUONG_PHONG_KD: 'Trưởng phòng KD',
  BAN_TGD: 'Ban TGĐ ghi thay'
};

type ReviewUser = {
  id?: string;
  role?: string;
  departmentCode?: string;
  entity?: string;
  status?: string;
} | null | undefined;

type ReviewItem = Pick<ERPApprovalRequest, 'kind' | 'orderType' | 'status' | 'entity'> & Partial<Pick<ERPApprovalRequest, 'requesterUid'>> & {
  headReview?: FeasibilityHeadReview | null;
};

export function isRdOrderType(orderType: string | undefined): boolean {
  return (RD_ORDER_TYPES as readonly string[]).includes(orderType || '');
}

/** Phiếu duyệt nhận làm đơn của đơn R&D: cần bước Trưởng phòng KD. */
export function headReviewRequired(item: Pick<ReviewItem, 'kind' | 'orderType'> | null | undefined): boolean {
  return Boolean(item && item.kind === 'FEASIBILITY' && isRdOrderType(item.orderType));
}

/** Ban TGĐ chưa được duyệt: đơn R&D chưa có đánh giá đồng ý của Trưởng phòng KD. */
export function headReviewBlocksApproval(item: ReviewItem | null | undefined): boolean {
  return headReviewRequired(item) && item?.headReview?.agree !== true;
}

/** Trưởng phòng KD không đồng ý: phiếu còn chờ nhưng trả về Kinh doanh sửa và trình lại. */
export function headReviewReturned(item: { status?: string; headReview?: { agree?: boolean } | null } | null | undefined): boolean {
  return Boolean(item && item.status === 'Chờ phê duyệt' && item.headReview?.agree === false);
}

const legalOf = (entity: string | undefined) => (entity === 'MVN' || entity === 'MSG' ? entity : 'MIG');

/** Tư cách ghi đánh giá: Trưởng phòng KD đúng pháp nhân, hoặc Ban TGĐ / quản trị ghi thay. */
export function headReviewRoleOf(user: ReviewUser, entity: string | undefined): FeasibilityHeadReview['role'] | null {
  if (!user || !isAccountActive(user as never)) return null;
  const salesHead =
    user.role === 'DEPT_HEAD' &&
    user.departmentCode === 'PHONG_KINH_DOANH' &&
    (user.entity === 'ALL' || user.entity === legalOf(entity));
  if (salesHead) return 'TRUONG_PHONG_KD';
  if (isExecutiveUser(user as never)) return 'BAN_TGD';
  return null;
}

/** Hiện ô ghi đánh giá: phiếu R&D còn chờ, chưa có đánh giá, người dùng đúng tư cách (kể cả là người trình). */
export function canRecordHeadReview(user: ReviewUser, item: ReviewItem | null | undefined): boolean {
  if (!item || !headReviewRequired(item) || item.status !== 'Chờ phê duyệt' || item.headReview) return false;
  return headReviewRoleOf(user, item.entity) !== null;
}

export function headReviewIssue(note: string): string {
  const text = note.trim();
  if (!text) return 'Ghi nhận xét khả thi và rủi ro trước khi lưu.';
  if (text.length > 2000) return 'Nhận xét tối đa 2000 ký tự.';
  return '';
}

export function buildHeadReview(input: {
  by: string;
  byUid: string;
  agree: boolean;
  note: string;
  role: FeasibilityHeadReview['role'];
  now?: Date;
}): FeasibilityHeadReview {
  return {
    by: (input.by || 'Không rõ tên').slice(0, 120),
    byUid: input.byUid,
    at: (input.now || new Date()).toISOString(),
    agree: input.agree,
    note: input.note.trim(),
    role: input.role
  };
}

/** Dòng trạng thái của bước Trưởng phòng KD trên phiếu. Rỗng khi phiếu không cần bước này. */
export function headReviewStatusText(item: ReviewItem | null | undefined): string {
  if (!headReviewRequired(item)) return '';
  const review = item?.headReview;
  if (!review) return 'Chờ Trưởng phòng KD đánh giá khả thi và rủi ro (đơn R&D) trước khi Ban TGĐ duyệt.';
  const who = `${review.by} (${HEAD_REVIEW_ROLE_LABELS[review.role] || 'Trưởng phòng KD'})`;
  return review.agree
    ? `${who} đồng ý: ${review.note}`
    : `${who} không đồng ý: ${review.note}. Kinh doanh sửa và trình lại.`;
}

/** Đơn R&D chỉ trình duyệt nhận làm đơn khi Ban Công nghệ đã đánh giá khả thi (phân hệ 06). */
export function rdTechGateIssue(orderType: string | undefined, techAssessment: unknown): string {
  if (!isRdOrderType(orderType) || techAssessment) return '';
  return 'Đơn R&D: Ban Công nghệ chưa đánh giá khả thi cho cơ hội này (phân hệ 06). Có đánh giá rồi mới trình duyệt nhận làm đơn.';
}
