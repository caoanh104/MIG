/**
 * Xử lý phát sinh sau giao hàng: giao thiếu, hàng lỗi, đổi trả.
 * Lưu đồ V10.03 giai đoạn VIII.1 (đơn MIG) / IX.1 (đơn R&D): "P.KD xử lý vấn đề phát sinh: giao thiếu hàng, hàng lỗi,...".
 *
 * Hồ sơ lưu ở erp_ecn với recordKind AFTERSALE_ISSUE (như ý tưởng sản phẩm / giá thành): rules hiện có cho nhân sự nội bộ
 * cùng pháp nhân tạo và sửa bản nháp, nên không sửa firestore.rules. Hồ sơ luôn ở status DRAFT; tiến trình xử lý nằm ở
 * `issueState`.
 *
 * Hướng "giảm trừ công nợ" đi qua tờ trình erp_approvals nguồn erp_finance_entries (như phiếu chi): chỉ Kế toán trưởng,
 * Ban TGĐ hoặc người có quyền xác nhận tiền duyệt. Số tiền giảm trừ lấy từ trường `amount` của tờ trình (rules khóa sau
 * khi duyệt), hợp đồng lấy từ `sourceId` (rules cũng khóa), không lấy từ hồ sơ còn sửa được.
 */
import { vietnamYear } from './vietnamYear';
import type { ERPApprovalRequest } from '../types/erp';
import type { ReceivableCredit } from './receivables';

export const AFTERSALE_KIND = 'AFTERSALE_ISSUE';

export type IssueType = 'SHORT_DELIVERY' | 'DEFECT' | 'RETURN';
export type IssueResolution = 'REDELIVER' | 'EXCHANGE' | 'REPAIR_WARRANTY' | 'CREDIT_NOTE';
export type IssueState = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

export const ISSUE_TYPE_LABELS: Record<IssueType, string> = {
  SHORT_DELIVERY: 'Giao thiếu hàng',
  DEFECT: 'Hàng lỗi',
  RETURN: 'Khách trả / đổi hàng'
};

export const RESOLUTION_LABELS: Record<IssueResolution, string> = {
  REDELIVER: 'Giao bù',
  EXCHANGE: 'Đổi hàng mới',
  REPAIR_WARRANTY: 'Sửa chữa theo bảo hành',
  CREDIT_NOTE: 'Giảm trừ công nợ'
};

export const ISSUE_STATE_LABELS: Record<IssueState, string> = {
  OPEN: 'Mới ghi nhận',
  IN_PROGRESS: 'Đang xử lý',
  RESOLVED: 'Đã xử lý xong',
  CLOSED: 'Đã đóng'
};

export interface IssueLogEntry {
  at: string;
  by: string;
  byUid: string;
  action: string;
  note: string;
}

export interface AfterSaleIssue {
  id: string;
  code: string;
  recordKind: typeof AFTERSALE_KIND;
  title: string;
  description: string;
  productCode: string;
  status: 'DRAFT';
  entity: 'MIG' | 'MVN' | 'MSG';
  contractId: string;
  contractCode: string;
  customerName: string;
  planId: string;
  lotId: string;
  lotCode: string;
  shipmentId: string;
  issueType: IssueType;
  quantity: number;
  cause: string;
  resolution: IssueResolution;
  /** Số tiền đề nghị giảm trừ (chỉ hướng CREDIT_NOTE). Số được tính là số trên tờ trình đã duyệt. */
  creditAmount: number;
  creditApprovalId: string;
  warrantyTicketId: string;
  ncrId: string;
  issueState: IssueState;
  resolutionNote: string;
  resolvedAt: string;
  requestedBy: string;
  requestedByUid: string;
  history: Array<{ at: string; by: string; byUid: string; from: string; to: string; comment: string }>;
  log: IssueLogEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface IssueDraft {
  issueType: IssueType;
  lotId: string;
  shipmentId: string;
  quantity: number | string;
  cause: string;
  resolution: IssueResolution;
  creditAmount: number | string;
  warrantyTicketId: string;
  ncrId: string;
}

type Gate<T> = { ok: true; value: T } | { ok: false; message: string };

const ISSUE_TYPES: IssueType[] = ['SHORT_DELIVERY', 'DEFECT', 'RETURN'];
const RESOLUTIONS: IssueResolution[] = ['REDELIVER', 'EXCHANGE', 'REPAIR_WARRANTY', 'CREDIT_NOTE'];

function num(value: number | string): number {
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

export function issueDraftProblem(draft: IssueDraft, maxCredit: number): string | null {
  if (!ISSUE_TYPES.includes(draft.issueType)) return 'Chọn loại phát sinh.';
  if (!RESOLUTIONS.includes(draft.resolution)) return 'Chọn hướng xử lý.';
  if (draft.issueType !== 'RETURN' && !draft.lotId) return 'Chọn lô hàng bị thiếu hoặc lỗi.';
  const qty = num(draft.quantity);
  if (!Number.isInteger(qty) || qty <= 0 || qty > 10_000_000) return 'Số lượng thiếu/lỗi phải là số nguyên dương.';
  const cause = draft.cause.trim();
  if (cause.length < 5 || cause.length > 2000) return 'Ghi nguyên nhân (5–2000 ký tự).';
  if (draft.resolution === 'CREDIT_NOTE') {
    const credit = num(draft.creditAmount);
    if (!Number.isFinite(credit) || credit <= 0) return 'Giảm trừ công nợ cần số tiền lớn hơn 0.';
    if (credit > maxCredit) return 'Số giảm trừ vượt số còn phải thu của hợp đồng.';
  }
  if (draft.resolution === 'REPAIR_WARRANTY' && !draft.warrantyTicketId) {
    return 'Sửa chữa theo bảo hành cần chọn phiếu bảo hành.';
  }
  return null;
}

export function newAfterSaleIssue(input: {
  draft: IssueDraft;
  contract: { id: string; code: string; entity: string; partnerName: string };
  planId: string;
  lot?: { id: string; lotCode: string; entity?: string; contractId?: string } | null;
  maxCredit: number;
  by: string;
  byUid: string;
  now?: string;
}): Gate<AfterSaleIssue> {
  const entity = input.contract.entity;
  if (entity !== 'MIG' && entity !== 'MVN' && entity !== 'MSG') return { ok: false, message: 'Pháp nhân không hợp lệ.' };
  if (!input.byUid) return { ok: false, message: 'Phiên đăng nhập không hợp lệ.' };
  const problem = issueDraftProblem(input.draft, input.maxCredit);
  if (problem) return { ok: false, message: problem };
  if (input.draft.lotId && (!input.lot || input.lot.id !== input.draft.lotId)) return { ok: false, message: 'Không tìm thấy lô.' };
  if (input.lot && input.lot.contractId && input.lot.contractId !== input.contract.id) {
    return { ok: false, message: 'Lô không thuộc hợp đồng này.' };
  }
  const now = input.now || new Date().toISOString();
  const stamp = Date.parse(now) || Date.now();
  const tail = String(stamp).slice(-6);
  const qty = num(input.draft.quantity);
  const type = input.draft.issueType;
  const credit = input.draft.resolution === 'CREDIT_NOTE' ? Math.round(num(input.draft.creditAmount)) : 0;
  const title = `${ISSUE_TYPE_LABELS[type]} ${qty} — ${input.contract.code}${input.lot ? ` / lô ${input.lot.lotCode}` : ''}`.slice(0, 300);
  const by = input.by.slice(0, 120);
  return {
    ok: true,
    value: {
      id: `asi-${stamp}-${tail}`,
      code: `XLSG-${vietnamYear(new Date(stamp))}-${tail}`,
      recordKind: AFTERSALE_KIND,
      title,
      description: `${ISSUE_TYPE_LABELS[type]}: ${input.draft.cause.trim()}`.slice(0, 4000),
      productCode: '',
      status: 'DRAFT',
      entity,
      contractId: input.contract.id,
      contractCode: input.contract.code,
      customerName: input.contract.partnerName.slice(0, 300),
      planId: input.planId,
      lotId: input.lot?.id || '',
      lotCode: input.lot?.lotCode || '',
      shipmentId: input.draft.shipmentId || '',
      issueType: type,
      quantity: qty,
      cause: input.draft.cause.trim(),
      resolution: input.draft.resolution,
      creditAmount: credit,
      creditApprovalId: '',
      warrantyTicketId: input.draft.warrantyTicketId || '',
      ncrId: input.draft.ncrId || '',
      issueState: 'OPEN',
      resolutionNote: '',
      resolvedAt: '',
      requestedBy: by,
      requestedByUid: input.byUid,
      history: [{ at: now, by, byUid: input.byUid, from: '', to: 'DRAFT', comment: 'Ghi nhận phát sinh sau giao hàng' }],
      log: [{ at: now, by, byUid: input.byUid, action: 'OPEN', note: title }],
      createdAt: now,
      updatedAt: now
    }
  };
}

function withLog(issue: AfterSaleIssue, action: string, note: string, by: string, byUid: string, now: string): AfterSaleIssue {
  return {
    ...issue,
    log: [...(issue.log || []), { at: now, by: by.slice(0, 120), byUid, action, note: note.slice(0, 2000) }].slice(-40),
    updatedAt: now
  };
}

/** Đổi bước xử lý. Giảm trừ công nợ chỉ xong khi tờ trình giảm trừ đã được duyệt. */
export function moveIssue(
  issue: AfterSaleIssue,
  to: IssueState,
  input: { note: string; by: string; byUid: string; creditApproved?: boolean; now?: string }
): Gate<AfterSaleIssue> {
  const now = input.now || new Date().toISOString();
  const note = input.note.trim();
  const allowed: Record<IssueState, IssueState[]> = {
    OPEN: ['IN_PROGRESS', 'RESOLVED'],
    IN_PROGRESS: ['RESOLVED'],
    RESOLVED: ['CLOSED', 'IN_PROGRESS'],
    CLOSED: []
  };
  if (!allowed[issue.issueState].includes(to)) return { ok: false, message: 'Không chuyển được sang bước này.' };
  if ((to === 'RESOLVED' || to === 'CLOSED') && note.length < 3) return { ok: false, message: 'Ghi kết quả xử lý.' };
  if (to === 'RESOLVED' && issue.resolution === 'CREDIT_NOTE' && !input.creditApproved) {
    return { ok: false, message: 'Chờ Kế toán trưởng / Ban TGĐ duyệt giảm trừ công nợ rồi mới đóng xử lý.' };
  }
  const next: AfterSaleIssue = {
    ...issue,
    issueState: to,
    resolutionNote: to === 'RESOLVED' ? note : issue.resolutionNote,
    resolvedAt: to === 'RESOLVED' ? now : to === 'IN_PROGRESS' ? '' : issue.resolvedAt
  };
  return { ok: true, value: withLog(next, to, note || ISSUE_STATE_LABELS[to], input.by, input.byUid, now) };
}

/** Mỗi lần trình là một tờ trình mới (tờ bị từ chối không mở lại được theo rules). */
export function creditApprovalId(issueId: string, stamp: number = Date.now()): string {
  return `apr-arc-${issueId}-${stamp.toString(36)}`.slice(0, 128);
}

/** sourceId của tờ trình giảm trừ: hợp đồng và hồ sơ phát sinh. Rules khóa sourceId nên đọc hợp đồng từ đây. */
export function creditSourceId(contractId: string, issueId: string): string {
  return `arc:${contractId}:${issueId}`;
}

export function parseCreditSource(sourceId: string | undefined): { contractId: string; issueId: string } | null {
  const m = String(sourceId || '').match(/^arc:([^:]+):([^:]+)$/);
  return m ? { contractId: m[1], issueId: m[2] } : null;
}

export type CreditApproval = ERPApprovalRequest & { amount?: number; arKind?: string; contractCode?: string };

/** Tờ trình giảm trừ công nợ: Kế toán trưởng / Ban TGĐ duyệt (nguồn erp_finance_entries, như phiếu chi). */
export function buildCreditApproval(input: {
  issue: AfterSaleIssue;
  requester: string;
  requesterUid: string;
  dept: string;
  now?: Date;
}): Gate<CreditApproval> {
  const { issue } = input;
  if (issue.resolution !== 'CREDIT_NOTE' || issue.creditAmount <= 0) return { ok: false, message: 'Hồ sơ không có số giảm trừ.' };
  if (issue.issueState === 'CLOSED') return { ok: false, message: 'Hồ sơ đã đóng.' };
  if (!input.requesterUid) return { ok: false, message: 'Phiên đăng nhập không hợp lệ.' };
  const now = input.now || new Date();
  return {
    ok: true,
    value: {
      id: creditApprovalId(issue.id, now.getTime()),
      title: `Giảm trừ công nợ ${issue.creditAmount.toLocaleString('vi-VN')} đ — HĐ ${issue.contractCode} (${issue.code})`.slice(0, 300),
      dept: input.dept || 'Kinh doanh',
      requester: input.requester,
      requesterUid: input.requesterUid,
      entity: issue.entity,
      status: 'Chờ phê duyệt',
      createdAt: now.toLocaleDateString('vi-VN'),
      sourceType: 'erp_finance_entries',
      sourceId: creditSourceId(issue.contractId, issue.id),
      moduleCode: '15_TAI_CHINH',
      brief: `${ISSUE_TYPE_LABELS[issue.issueType]} ${issue.quantity} — ${issue.cause}`.slice(0, 2000),
      amount: issue.creditAmount,
      arKind: 'AR_CREDIT',
      contractCode: issue.contractCode,
      updatedAt: now.toISOString()
    }
  };
}

/** Giảm trừ đã duyệt để trừ vào công nợ phải thu. Mỗi hồ sơ phát sinh chỉ tính một tờ trình (tờ duyệt sau cùng). */
export function approvedCredits(approvals: ReadonlyArray<Record<string, unknown>>): ReceivableCredit[] {
  const byIssue = new Map<string, ReceivableCredit & { at: string }>();
  for (const item of approvals) {
    if (item.arKind !== 'AR_CREDIT' || item.status !== 'Đã phê duyệt') continue;
    if (item.sourceType !== 'erp_finance_entries') continue;
    const source = parseCreditSource(typeof item.sourceId === 'string' ? item.sourceId : '');
    const amount = Number(item.amount);
    if (!source || !Number.isFinite(amount) || amount <= 0) continue;
    const at = String(item.updatedAt || item.approvedAt || '');
    const prev = byIssue.get(source.issueId);
    if (prev && prev.at >= at) continue;
    byIssue.set(source.issueId, {
      contractId: source.contractId,
      amount: Math.round(amount),
      code: typeof item.id === 'string' ? item.id : '',
      approvedAt: typeof item.approvedAt === 'string' ? item.approvedAt : '',
      at
    });
  }
  return [...byIssue.values()].map(({ at: _at, ...credit }) => credit);
}

export function creditStatusOf(
  issue: Pick<AfterSaleIssue, 'id' | 'resolution' | 'creditApprovalId'>,
  approvals: ReadonlyArray<{ id: string; status?: string }>
): 'NONE' | 'UNKNOWN' | 'PENDING' | 'APPROVED' | 'REJECTED' {
  if (issue.resolution !== 'CREDIT_NOTE' || !issue.creditApprovalId) return 'NONE';
  const found = approvals.find((a) => a.id === issue.creditApprovalId);
  // Đã trình nhưng người xem không đọc được tờ trình (không phải người trình, không thuộc hàng duyệt).
  if (!found) return 'UNKNOWN';
  if (found.status === 'Đã phê duyệt') return 'APPROVED';
  if (found.status === 'Từ chối') return 'REJECTED';
  return 'PENDING';
}
