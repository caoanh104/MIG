/**
 * Biên bản duyệt chuyển giai đoạn (go/no-go) của Ban Công nghệ
 * (bản mô tả nhiệm vụ Ban Công nghệ, việc 27 và 48): review hồ sơ và bằng chứng sẵn sàng tại các mốc
 * thiết kế, mẫu, trial, sản xuất hàng loạt, release dịch vụ; quyết định trong thẩm quyền hoặc trình BTGĐ.
 *
 * Lưu trong `erp_ecn` với `recordKind: 'GATE_REVIEW'`, đi cùng luồng duyệt của ECN nên firestore.rules
 * hiện có đã bảo đảm: chỉ Trưởng Ban Công nghệ hoặc Ban Tổng Giám đốc duyệt/từ chối, từ chối phải có lý do,
 * biên bản đã duyệt thì khóa. "Trình BTGĐ" (needsBoard) mới chỉ kiểm ở giao diện.
 */
import type { EcnRecord } from './qualityLifecycle';
import { canApproveEcn, isExecutiveUser } from './dutyRoles';

export const GATE_REVIEW_KIND = 'GATE_REVIEW';

export type GateMilestone = 'THIET_KE' | 'MAU' | 'TRIAL' | 'HANG_LOAT' | 'RELEASE_DV';
export type GateProposal = 'GO' | 'GO_CO_DIEU_KIEN' | 'NO_GO';

export const GATE_MILESTONES: Array<{ code: GateMilestone; label: string }> = [
  { code: 'THIET_KE', label: 'Thiết kế' },
  { code: 'MAU', label: 'Mẫu thử' },
  { code: 'TRIAL', label: 'Sản xuất thử (trial)' },
  { code: 'HANG_LOAT', label: 'Sản xuất hàng loạt' },
  { code: 'RELEASE_DV', label: 'Release dịch vụ' }
];

export const GATE_PROPOSALS: Array<{ code: GateProposal; label: string }> = [
  { code: 'GO', label: 'Go – đủ điều kiện' },
  { code: 'GO_CO_DIEU_KIEN', label: 'Go có điều kiện' },
  { code: 'NO_GO', label: 'No-go – chưa đủ điều kiện' }
];

export interface GateReview extends EcnRecord {
  recordKind: typeof GATE_REVIEW_KIND;
  milestone: GateMilestone;
  /** Tên sản phẩm / dự án được review. Mã sản phẩm nằm ở productCode. */
  subject: string;
  /** Đề xuất của người lập biên bản. */
  proposal: GateProposal;
  /** Điều kiện còn mở, người chịu trách nhiệm và hạn đóng. */
  conditions: string;
  /** true: vượt thẩm quyền Ban Công nghệ, trình Ban Tổng Giám đốc quyết định. */
  needsBoard: boolean;
  /** Ghi khi duyệt: Go hay Go có điều kiện. */
  decision?: 'GO' | 'GO_CO_DIEU_KIEN';
}

export const isGateReviewRecord = (item: unknown): boolean =>
  Boolean(item) && (item as { recordKind?: unknown }).recordKind === GATE_REVIEW_KIND;

export const gateMilestoneLabel = (code: unknown): string =>
  GATE_MILESTONES.find((m) => m.code === code)?.label || String(code || '');

export const gateProposalLabel = (code: unknown): string =>
  GATE_PROPOSALS.find((p) => p.code === code)?.label || String(code || '');

export const gateTitle = (milestone: GateMilestone, subject: string): string =>
  `Duyệt chuyển giai đoạn ${gateMilestoneLabel(milestone)}: ${subject.trim()}`.slice(0, 300);

/** Kết quả hiển thị của biên bản theo trạng thái lưu. */
export function gateOutcomeLabel(record: Pick<GateReview, 'status' | 'decision'>): string {
  if (record.status === 'APPROVED') return record.decision === 'GO_CO_DIEU_KIEN' ? 'Go có điều kiện' : 'Go';
  if (record.status === 'REJECTED') return 'No-go';
  if (record.status === 'PENDING_APPROVAL') return 'Chờ quyết định';
  return 'Nháp';
}

/** Điều kiện tối thiểu để lập / trình biên bản. */
export function gateDraftIssue(input: {
  subject?: string;
  description?: string;
  proposal?: string;
  conditions?: string;
}): string | null {
  if (!String(input.subject ?? '').trim()) return 'Cần nhập sản phẩm hoặc dự án được review.';
  if (!String(input.description ?? '').trim()) return 'Cần ghi hồ sơ, bằng chứng sẵn sàng đã review.';
  if (input.proposal === 'GO_CO_DIEU_KIEN' && !String(input.conditions ?? '').trim()) {
    return 'Đề xuất Go có điều kiện thì phải ghi điều kiện, người chịu trách nhiệm và hạn đóng.';
  }
  return null;
}

type Decider = Parameters<typeof canApproveEcn>[0];

/**
 * Ai được quyết định biên bản này: trình BTGĐ thì chỉ Ban Tổng Giám đốc; còn lại theo quyền duyệt ECN.
 * Người lập biên bản không tự quyết định biên bản của mình (giống hộp phê duyệt).
 */
export const canDecideGate = (
  user: Decider,
  record: Pick<GateReview, 'needsBoard'> & { requestedByUid?: string },
  actorUid = ''
): boolean => {
  if (actorUid && record.requestedByUid === actorUid) return false;
  return record.needsBoard ? isExecutiveUser(user) : canApproveEcn(user);
};
