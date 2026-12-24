/**
 * Duyệt / từ chối đề nghị thanh toán và biên bản nghiệm thu của hợp đồng (KD06) qua hàm máy chủ decideContractPaper.
 *
 * Vì sao có hàm này: rules cho Kế toán trưởng chốt tờ trình (erp_approvals) nhưng không cho hồ sơ pháp nhân "ALL"
 * ghi hợp đồng (chủ ý, vì họ không lập / sửa hợp đồng). Trình duyệt ghi hai bước nên tờ trình đóng lại mà giấy tờ trên
 * hợp đồng vẫn chờ. Hàm làm cả hai trong một giao dịch và chỉ đổi trạng thái duyệt của đúng một giấy.
 *
 * Trình duyệt chỉ gửi mã tờ trình, quyết định và lý do. Lõi thuần, không phụ thuộc firebase-admin.
 */
import { entityOk, whoName, type Doc, type Who } from './orderFlow';
import { canPostReceipt, entityOf } from './receiptPosting';

export const APPROVAL_COLLECTION = 'erp_approvals';
export const PAPER_SOURCES = ['payment_request', 'acceptance'] as const;
export type PaperSource = (typeof PAPER_SOURCES)[number];
export const PAPER_DECISIONS = ['Đã phê duyệt', 'Từ chối'] as const;
const PENDING = 'Chờ phê duyệt';
const REASON_MAX = 2000;

type ErrorCode = 'invalid-argument' | 'permission-denied' | 'failed-precondition' | 'not-found';
export type PaperPlan =
  | { ok: true; already: boolean; approval: Doc | null; contract: Doc | null }
  | { ok: false; code: ErrorCode; message: string };

const fail = (code: ErrorCode, message: string): PaperPlan => ({ ok: false, code, message });
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const isMap = (v: unknown): v is Doc => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

export function isPaperSource(v: unknown): v is PaperSource {
  return (PAPER_SOURCES as readonly unknown[]).includes(v);
}

/** Tờ trình ghi nguồn là "mã hợp đồng/mã giấy". */
export function paperRef(approval: Doc | null): { contractId: string; paperId: string } | null {
  if (!approval || !isPaperSource(approval.sourceType)) return null;
  const parts = str(approval.sourceId).split('/');
  return parts.length === 2 && parts[0] && parts[1] ? { contractId: parts[0], paperId: parts[1] } : null;
}

const listKey = (source: PaperSource) => (source === 'payment_request' ? 'paymentRequests' : 'acceptances');

/** Trường cần đổi trên giấy; null là không phải đổi gì. */
function paperPatch(source: PaperSource, paper: Doc, approved: boolean): Doc | null {
  if (source === 'acceptance') {
    // Không ký thay: Kế toán không có quyền đóng dấu Bên B.
    return approved ? { approvalStatus: 'APPROVED' } : { approvalStatus: 'REJECTED', status: 'PENDING' };
  }
  // Tiền đã về trước khi duyệt: giữ nguyên "đã thu".
  return str(paper.status) === 'PAID' ? null : { status: approved ? 'APPROVED' : 'REJECTED' };
}

function isUndecided(source: PaperSource, paper: Doc): boolean {
  return ['', 'PENDING'].includes(str(source === 'acceptance' ? paper.approvalStatus : paper.status));
}

export function planPaperDecision(
  w: Who,
  input: { decision?: unknown; reason?: unknown },
  approval: Doc | null,
  contract: Doc | null,
  now: string
): PaperPlan {
  if (!(PAPER_DECISIONS as readonly unknown[]).includes(input.decision)) return fail('invalid-argument', 'Quyết định không hợp lệ.');
  // Cùng quyền với xác nhận tiền về: Kế toán trưởng, Ban TGĐ, quản trị. Kế toán viên không có quyền này.
  if (!canPostReceipt(w)) {
    return fail('permission-denied', 'Chỉ Kế toán trưởng, Ban Tổng Giám đốc hoặc quản trị được duyệt giấy tờ này. Tờ trình vẫn đang chờ.');
  }
  const approved = input.decision === 'Đã phê duyệt';
  const reason = str(input.reason);
  if (!approved && !reason) return fail('invalid-argument', 'Cần nhập lý do từ chối.');
  if (reason.length > REASON_MAX) return fail('invalid-argument', `Ý kiến dài quá ${REASON_MAX} ký tự.`);
  if (!approval) return fail('not-found', 'Không tìm thấy tờ trình. Tải lại trang rồi thử lại.');
  const ref = paperRef(approval);
  if (!ref || !isPaperSource(approval.sourceType)) return fail('failed-precondition', 'Tờ trình này không phải đề nghị thanh toán hay biên bản nghiệm thu.');
  const source = approval.sourceType;
  if (!contract) return fail('not-found', 'Không tìm thấy hợp đồng của tờ trình. Tờ trình vẫn đang chờ.');
  const entity = entityOf(contract);
  if (entityOf(approval) !== entity) return fail('failed-precondition', `Tờ trình của ${entityOf(approval)} nhưng hợp đồng của ${entity}. Kiểm tra lại tờ trình.`);
  if (!entityOk(w, entity)) return fail('permission-denied', `Bạn không phụ trách hợp đồng của ${entity}.`);
  const mine = [w.uid, str(w.actor?.id)].filter(Boolean);
  if (mine.includes(str(approval.requesterUid)) || mine.includes(str(approval.createdByUid))) {
    return fail('permission-denied', 'Không tự duyệt hồ sơ do mình lập.');
  }
  const status = str(approval.status);
  const already = status === input.decision;
  if (status !== PENDING && !already) return fail('failed-precondition', 'Tờ trình đã được xử lý trước đó. Tải lại trang để xem kết quả.');

  const key = listKey(source);
  const list = Array.isArray(contract[key]) ? (contract[key] as unknown[]) : [];
  const paper = list.find((item) => isMap(item) && item.id === ref.paperId) as Doc | undefined;
  if (!paper) return fail('not-found', 'Không thấy giấy này trên hợp đồng. Tờ trình vẫn đang chờ.');
  if (!already && !approved && source === 'payment_request' && str(paper.status) === 'PAID') {
    return fail('failed-precondition', 'Đề nghị này đã thu tiền, không từ chối được.');
  }
  // Tờ trình đã chốt mà giấy còn chờ (lần trước ghi dở): chỉ hoàn tất giấy, không đổi người và giờ duyệt.
  const patch = already && !isUndecided(source, paper) ? null : paperPatch(source, paper, approved);
  const by = whoName(w);
  return {
    ok: true,
    already,
    approval: already
      ? null
      : {
          status: input.decision as string,
          ...(approved ? {} : { rejectReason: reason }),
          ...(reason ? { decisionComment: reason } : {}),
          approvedBy: by,
          approvedByUid: w.uid,
          approverEntity: str(w.actor?.entity),
          approverDept: str(w.actor?.departmentCode),
          approvedAt: new Date(now).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
          decidedByUid: w.uid,
          updatedAt: now
        },
    contract: patch
      ? { [key]: list.map((item) => (item === paper ? { ...paper, ...patch } : item)), updatedAt: now }
      : null
  };
}

/** Trạng thái thật sau giao dịch để màn hình chép lại: chỉ danh sách giấy vừa duyệt. */
export function paperView(approval: Doc, contract: Doc, plan: { contract: Doc | null }): Doc {
  const key = listKey(approval.sourceType as PaperSource);
  const now: Doc = { ...contract, ...(plan.contract || {}) };
  return { [key]: now[key] ?? [], ...(now.updatedAt === undefined ? {} : { updatedAt: now.updatedAt }) };
}
