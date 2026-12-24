/**
 * Danh mục ý tưởng sản phẩm của Kinh doanh (bản mô tả nhiệm vụ Phòng Kinh doanh MIG, mục I–III):
 * ghi nhận ý tưởng → sàng lọc mức độ phù hợp → nghiên cứu thị trường → lập phương án kinh doanh
 * → trình quyết định chủ trương (go / bổ sung / dừng).
 *
 * Lưu trong `erp_ecn` với `recordKind: 'PRODUCT_IDEA'`, đi cùng luồng duyệt của ECN nên firestore.rules
 * hiện có đã bảo đảm phần quan trọng nhất mà không phải thêm rules (đang sát ngưỡng biên dịch):
 * chỉ người có quyền duyệt (Ban Tổng Giám đốc, Trưởng Ban Công nghệ, quản trị) mới chuyển được sang
 * Go hoặc trả lại; trả lại phải có lý do; hồ sơ đã Go thì khóa.
 * Giao diện siết thêm: chỉ Ban Tổng Giám đốc quyết định. Các bước trước khi trình (sàng lọc, nghiên cứu,
 * phương án) và việc dừng sớm chỉ là trường `stage` trên bản nháp, mới kiểm ở giao diện.
 */
import type { EcnStatus, StatusEvent } from './qualityLifecycle';
import { ideaPlanMoveIssue, type IdeaPlanFields } from './productIdeaPlan';

export const PRODUCT_IDEA_KIND = 'PRODUCT_IDEA';

/** Bước làm việc khi hồ sơ còn là bản nháp. */
export type IdeaWorkStage = 'GHI_NHAN' | 'SANG_LOC' | 'NGHIEN_CUU' | 'PHUONG_AN';
/** Trạng thái hiển thị, suy ra từ status + stage. */
export type IdeaStage = IdeaWorkStage | 'CHO_QUYET_DINH' | 'GO' | 'BO_SUNG' | 'DUNG';

/** Trường giai đoạn I–III và đơn vị chủ trì (TT Nghiên cứu PTSP): utils/productIdeaPlan.ts. */
export interface ProductIdea extends IdeaPlanFields {
  id: string;
  code: string;
  recordKind: typeof PRODUCT_IDEA_KIND;
  /** Tên hoặc nhóm sản phẩm. */
  title: string;
  productCode: string;
  /** Vấn đề khách hàng mà sản phẩm giải quyết. */
  description: string;
  status: EcnStatus;
  entity: 'MIG' | 'MVN' | 'MSG';
  buyerGroup: string;
  targetMarket: string;
  source: string;
  reason: string;
  /** Người tiếp nhận. */
  requestedBy: string;
  requestedByUid: string;
  receivedAt: string;
  /** Đơn vị ghi nhận (Kinh doanh, Chi nhánh 1, ...), xem utils/orgStructure. */
  ownerUnitId?: string;
  stage: IdeaWorkStage;
  /** Kết luận sàng lọc sơ bộ: điều kiện cần đạt, dữ liệu còn thiếu. */
  screeningNote: string;
  /** Dừng sớm khi còn là nháp (chưa trình quyết định). */
  stopped?: boolean;
  stopReason?: string;
  /** Kết quả khi bị trả lại ở bước quyết định. Thiếu = cần bổ sung. */
  outcome?: 'BO_SUNG' | 'DUNG';
  rejectReason?: string;
  approvedBy?: string;
  approvedAt?: string;
  /** Lịch sử đổi status; rules bắt mỗi lần đổi status thêm đúng một dòng. */
  history: StatusEvent[];
  /** Nhật ký các bước làm việc trong lúc là nháp. */
  stageLog: StatusEvent[];
  updatedAt: string;
}

export const IDEA_STAGES: Array<{ stage: IdeaStage; label: string }> = [
  { stage: 'GHI_NHAN', label: 'Mới ghi nhận' },
  { stage: 'SANG_LOC', label: 'Đang sàng lọc' },
  { stage: 'NGHIEN_CUU', label: 'Nghiên cứu thị trường' },
  { stage: 'PHUONG_AN', label: 'Lập phương án kinh doanh' },
  { stage: 'CHO_QUYET_DINH', label: 'Chờ quyết định chủ trương' },
  { stage: 'GO', label: 'Được duyệt (Go)' },
  { stage: 'BO_SUNG', label: 'Cần bổ sung' },
  { stage: 'DUNG', label: 'Dừng (No-go)' }
];

export const ideaStageLabel = (stage: string): string =>
  IDEA_STAGES.find((s) => s.stage === stage)?.label || stage;

const WORK: IdeaWorkStage[] = ['GHI_NHAN', 'SANG_LOC', 'NGHIEN_CUU', 'PHUONG_AN'];
const isWorkStage = (value: unknown): value is IdeaWorkStage => WORK.includes(value as IdeaWorkStage);

type IdeaLike = Partial<Pick<ProductIdea, 'status' | 'stage' | 'stopped' | 'outcome'>>;

export const ideaStageOf = (idea: IdeaLike): IdeaStage => {
  if (idea.status === 'APPROVED') return 'GO';
  if (idea.status === 'PENDING_APPROVAL') return 'CHO_QUYET_DINH';
  if (idea.status === 'REJECTED') return idea.outcome === 'DUNG' ? 'DUNG' : 'BO_SUNG';
  if (idea.stopped) return 'DUNG';
  return isWorkStage(idea.stage) ? idea.stage : 'GHI_NHAN';
};

/** Bước kế tiếp trong luồng thường (không gồm quyết định). Bị trả bổ sung thì quay về lập phương án. */
export const nextIdeaStage = (stage: IdeaStage): IdeaStage | null => {
  if (stage === 'BO_SUNG') return 'PHUONG_AN';
  if (stage === 'PHUONG_AN') return 'CHO_QUYET_DINH';
  const i = WORK.indexOf(stage as IdeaWorkStage);
  return i >= 0 && i < WORK.length - 1 ? WORK[i + 1] : null;
};

export const isIdeaOpen = (stage: IdeaStage): boolean => stage !== 'GO' && stage !== 'DUNG';

/** Sáu trường bản mô tả nhiệm vụ yêu cầu ghi cho mỗi ý tưởng. */
const REQUIRED: Array<[keyof ProductIdea, string]> = [
  ['title', 'tên/nhóm sản phẩm'],
  ['description', 'vấn đề khách hàng cần giải quyết'],
  ['buyerGroup', 'nhóm người mua'],
  ['targetMarket', 'thị trường dự kiến'],
  ['source', 'nguồn đề xuất'],
  ['reason', 'lý do xem xét']
];

export const missingIdeaFields = (idea: Partial<ProductIdea>): string[] =>
  REQUIRED.filter(([key]) => !String(idea[key] ?? '').trim()).map(([, label]) => label);

/** Không đưa vào danh sách chính ý tưởng chưa có nguồn hoặc chưa mô tả được nhu cầu. */
export const ideaIntakeIssue = (idea: Partial<ProductIdea>): string | null => {
  if (!String(idea.title ?? '').trim()) return 'Cần nhập tên hoặc nhóm sản phẩm.';
  if (!String(idea.source ?? '').trim()) return 'Cần ghi nguồn đề xuất của ý tưởng.';
  if (!String(idea.description ?? '').trim()) return 'Cần mô tả vấn đề khách hàng mà sản phẩm giải quyết.';
  return null;
};

export type IdeaMove = { ok: true } | { ok: false; reason: string };

/**
 * Kiểm tra một lần chuyển bước.
 * - Chuyển tới theo đúng thứ tự; qua sàng lọc phải có kết luận sơ bộ; trình quyết định phải đủ 6 trường.
 * - Go / Bổ sung chỉ từ "Chờ quyết định" và chỉ người có thẩm quyền; Bổ sung và Dừng phải có lý do.
 * - Dừng sớm (loại ở bước sàng lọc/nghiên cứu) ai xử lý cũng làm được nhưng phải ghi lý do.
 */
export function checkIdeaMove(
  idea: Partial<ProductIdea>,
  to: IdeaStage,
  opts: { canDecide: boolean; comment?: string }
): IdeaMove {
  const from = ideaStageOf(idea);
  const comment = (opts.comment || '').trim();
  if (!isIdeaOpen(from)) return { ok: false, reason: 'Ý tưởng đã có quyết định cuối, không chuyển bước nữa.' };
  if (to === 'DUNG') {
    if (!comment) return { ok: false, reason: 'Cần ghi lý do dừng.' };
    if (from === 'CHO_QUYET_DINH' && !opts.canDecide) {
      return { ok: false, reason: 'Hồ sơ đang chờ quyết định chủ trương, chỉ Ban Tổng Giám đốc quyết định.' };
    }
    return { ok: true };
  }
  if (to === 'GO' || to === 'BO_SUNG') {
    if (from !== 'CHO_QUYET_DINH') return { ok: false, reason: 'Chỉ quyết định khi hồ sơ đang chờ quyết định chủ trương.' };
    if (!opts.canDecide) return { ok: false, reason: 'Chỉ Ban Tổng Giám đốc quyết định chủ trương.' };
    if (to === 'BO_SUNG' && !comment) return { ok: false, reason: 'Cần ghi nội dung phải bổ sung.' };
    return { ok: true };
  }
  if (nextIdeaStage(from) !== to) return { ok: false, reason: 'Phải đi lần lượt từng bước.' };
  if (from === 'SANG_LOC' && !String(idea.screeningNote ?? '').trim()) {
    return { ok: false, reason: 'Cần ghi kết luận sàng lọc (điều kiện cần đạt, dữ liệu còn thiếu) trước khi chuyển bước.' };
  }
  if (to === 'CHO_QUYET_DINH') {
    const missing = missingIdeaFields(idea);
    if (missing.length > 0) return { ok: false, reason: `Còn thiếu: ${missing.join(', ')}.` };
  }
  const planIssue = ideaPlanMoveIssue(idea, from, to);
  if (planIssue) return { ok: false, reason: planIssue };
  return { ok: true };
}

/**
 * Tạo bản ghi sau khi chuyển bước (đã qua checkIdeaMove). Đổi `status` thì thêm đúng một dòng vào
 * `history` như rules của erp_ecn yêu cầu; bước làm việc trong lúc nháp chỉ ghi vào `stageLog`.
 */
export function applyIdeaMove(
  idea: ProductIdea,
  to: IdeaStage,
  ctx: { by: string; byUid: string; comment?: string; at?: string }
): ProductIdea {
  const from = ideaStageOf(idea);
  const at = ctx.at || new Date().toISOString();
  const comment = (ctx.comment || '').trim();
  const event = (fromLabel: string, toLabel: string): StatusEvent => ({
    at,
    by: ctx.by,
    byUid: ctx.byUid,
    from: fromLabel,
    to: toLabel,
    comment
  });
  const statusChange = (status: EcnStatus, extra: Partial<ProductIdea> = {}): ProductIdea => ({
    ...idea,
    ...extra,
    status,
    history: [...(idea.history || []), event(idea.status, status)].slice(-40),
    updatedAt: at
  });
  const logged = (extra: Partial<ProductIdea>): ProductIdea => ({
    ...idea,
    ...extra,
    stageLog: [...(idea.stageLog || []), event(from, to)].slice(-40),
    updatedAt: at
  });
  const decidedAt = new Date(at).toLocaleString('vi-VN');

  if (to === 'GO') return statusChange('APPROVED', { approvedBy: ctx.by, approvedAt: decidedAt });
  if (to === 'BO_SUNG') {
    return statusChange('REJECTED', { outcome: 'BO_SUNG', rejectReason: comment, approvedBy: ctx.by, approvedAt: decidedAt });
  }
  if (to === 'DUNG') {
    if (from === 'CHO_QUYET_DINH') {
      return statusChange('REJECTED', { outcome: 'DUNG', rejectReason: comment, approvedBy: ctx.by, approvedAt: decidedAt });
    }
    if (from === 'BO_SUNG') return logged({ outcome: 'DUNG', stopReason: comment });
    return logged({ stopped: true, stopReason: comment });
  }
  if (to === 'CHO_QUYET_DINH') return statusChange('PENDING_APPROVAL');
  // Bị trả bổ sung: mở lại nháp ở bước lập phương án.
  if (from === 'BO_SUNG') return statusChange('DRAFT', { stage: 'PHUONG_AN', outcome: 'BO_SUNG' });
  return logged({ stage: to as IdeaWorkStage });
}

export interface IdeaStats {
  total: number;
  complete: number;
  waitingScreen: number;
  /** Số ngày ý tưởng chờ sàng lọc lâu nhất (0 nếu không có). */
  oldestWaitingDays: number;
  waitingDecision: number;
  go: number;
  stopped: number;
}

export function ideaStats(ideas: Array<Partial<ProductIdea>>, now = new Date()): IdeaStats {
  const stats: IdeaStats = {
    total: ideas.length,
    complete: 0,
    waitingScreen: 0,
    oldestWaitingDays: 0,
    waitingDecision: 0,
    go: 0,
    stopped: 0
  };
  for (const idea of ideas) {
    const stage = ideaStageOf(idea);
    if (missingIdeaFields(idea).length === 0) stats.complete += 1;
    if (stage === 'GHI_NHAN' || stage === 'SANG_LOC') {
      stats.waitingScreen += 1;
      const received = Date.parse(String(idea.receivedAt || ''));
      if (!Number.isNaN(received)) {
        const days = Math.max(0, Math.floor((now.getTime() - received) / 86_400_000));
        stats.oldestWaitingDays = Math.max(stats.oldestWaitingDays, days);
      }
    }
    if (stage === 'CHO_QUYET_DINH') stats.waitingDecision += 1;
    if (stage === 'GO') stats.go += 1;
    if (stage === 'DUNG') stats.stopped += 1;
  }
  return stats;
}

/**
 * Quyết định gần nhất trên hồ sơ. Quyết định từ hộp phê duyệt (phân hệ 19) chỉ ghi status, lý do và
 * một dòng history, không ghi approvedBy/approvedAt, nên lấy người quyết định từ dòng history cuối.
 */
export function ideaDecision(
  idea: Pick<ProductIdea, 'status'> & Partial<Pick<ProductIdea, 'approvedBy' | 'approvedAt' | 'rejectReason' | 'history'>>
): { by: string; at: string; note: string } | null {
  if (idea.status !== 'APPROVED' && idea.status !== 'REJECTED') return null;
  const last = [...(idea.history || [])].reverse().find((e) => e.to === idea.status);
  const by = last?.by || idea.approvedBy || '';
  if (!by) return null;
  const at = last?.at ? new Date(last.at).toLocaleString('vi-VN') : idea.approvedAt || '';
  const note = idea.status === 'REJECTED' ? idea.rejectReason || last?.comment || '' : '';
  return { by, at, note };
}
