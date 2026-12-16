import type { ERPAsset } from '../types/erp';
import { isOfficeAsset, isOfficeAssetManager } from './officeAssets';

interface Actor {
  role?: string;
  departmentCode?: string;
  entity?: string;
  accountKind?: string;
  status?: string;
}

/**
 * Duyệt biên bản bàn giao tài sản (Mục 19) phải ghi được kết quả lên thẻ tài sản (Mục 17).
 * Với thẻ tài sản văn phòng, rules chỉ cho Hành chính - Nhân sự, Ban Giám đốc và quản trị ghi.
 * Trả về câu báo lỗi tiếng Việt nếu người duyệt không ghi được, rỗng nếu được.
 * Gọi TRƯỚC khi chốt tờ trình để hai phía cùng thành công hoặc cùng dừng.
 */
export function handoverApprovalIssue(asset: Pick<ERPAsset, 'category' | 'entity'>, actor: Actor | null | undefined): string {
  if (!isOfficeAsset(asset)) return '';
  const entityOk = !!actor && (actor.entity === 'ALL' || (actor.entity || 'MIG') === (asset.entity || 'MIG'));
  if (isOfficeAssetManager(actor) && entityOk) return '';
  return 'Biên bản bàn giao tài sản văn phòng chỉ do Trưởng phòng Hành chính - Nhân sự hoặc Ban Giám đốc của đúng pháp nhân duyệt. Tờ trình vẫn đang chờ, chưa thay đổi gì.';
}

/** Đổi trạng thái duyệt của đúng một biên bản trong lịch sử bàn giao của thẻ. */
export function applyHandoverDecision(asset: ERPAsset, assignmentId: string, approved: boolean, nowIso: string): ERPAsset {
  return {
    ...asset,
    assignmentHistory: (asset.assignmentHistory || []).map((record) =>
      record.id === assignmentId
        ? { ...record, approvalStatus: approved ? 'APPROVED' : 'REJECTED' }
        : record
    ),
    updatedAt: nowIso,
  };
}
