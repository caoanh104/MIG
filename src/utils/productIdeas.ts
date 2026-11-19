/**
 * Danh mục ý tưởng sản phẩm của Kinh doanh (bản mô tả nhiệm vụ Phòng Kinh doanh MIG, mục I–III):
 * ghi nhận ý tưởng → sàng lọc mức độ phù hợp → nghiên cứu thị trường → lập phương án kinh doanh
 * → trình quyết định chủ trương (go / bổ sung / dừng).
 *
 * Lưu trong collection `erp_projects` với `recordKind: 'PRODUCT_IDEA'` để không phải thêm rules mới
 * (rules đang sát ngưỡng biên dịch). Rules chỉ kiểm mã, tên, ngân sách và pháp nhân; việc ai được
 * quyết định go/no-go mới chỉ kiểm ở giao diện.
 */
export const PRODUCT_IDEA_KIND = 'PRODUCT_IDEA';

export type IdeaStage =
  | 'GHI_NHAN'
  | 'SANG_LOC'
  | 'NGHIEN_CUU'
  | 'PHUONG_AN'
  | 'CHO_QUYET_DINH'
  | 'GO'
  | 'BO_SUNG'
  | 'DUNG';

export interface IdeaEvent {
  at: string;
  by: string;
  byUid: string;
  from: string;
  to: string;
  comment: string;
}

export interface ProductIdea {
  id: string;
  code: string;
  /** Tên hoặc nhóm sản phẩm. Trùng trường `name` mà rules của erp_projects yêu cầu. */
  name: string;
  budget: 0;
  recordKind: typeof PRODUCT_IDEA_KIND;
  entity: 'MIG' | 'MVN' | 'MSG';
  customerProblem: string;
  buyerGroup: string;
  targetMarket: string;
  source: string;
  reason: string;
  receivedBy: string;
  receivedByUid: string;
  receivedAt: string;
  /** Đơn vị ghi nhận (Kinh doanh, Chi nhánh 1, ...), xem utils/orgStructure. */
  ownerUnitId?: string;
  stage: IdeaStage;
  /** Kết luận sàng lọc sơ bộ: điều kiện cần đạt, dữ liệu còn thiếu. */
  screeningNote: string;
  nextStep: string;
  decisionBy?: string;
  decisionAt?: string;
  decisionNote?: string;
  history: IdeaEvent[];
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

const FLOW: IdeaStage[] = ['GHI_NHAN', 'SANG_LOC', 'NGHIEN_CUU', 'PHUONG_AN', 'CHO_QUYET_DINH'];

export const isIdeaStage = (value: unknown): value is IdeaStage =>
  IDEA_STAGES.some((s) => s.stage === value);

export const ideaStageOf = (idea: { stage?: unknown }): IdeaStage =>
  isIdeaStage(idea.stage) ? idea.stage : 'GHI_NHAN';

/** Bước kế tiếp trong luồng thường (không gồm quyết định). */
export const nextIdeaStage = (stage: IdeaStage): IdeaStage | null => {
  if (stage === 'BO_SUNG') return 'CHO_QUYET_DINH';
  const i = FLOW.indexOf(stage);
  return i >= 0 && i < FLOW.length - 1 ? FLOW[i + 1] : null;
};

export const isIdeaOpen = (stage: IdeaStage): boolean => stage !== 'GO' && stage !== 'DUNG';

/** Sáu trường bản mô tả nhiệm vụ yêu cầu ghi cho mỗi ý tưởng. */
const REQUIRED: Array<keyof ProductIdea> = [
  'name',
  'customerProblem',
  'buyerGroup',
  'targetMarket',
  'source',
  'reason'
];
const FIELD_LABEL: Record<string, string> = {
  name: 'tên/nhóm sản phẩm',
  customerProblem: 'vấn đề khách hàng cần giải quyết',
  buyerGroup: 'nhóm người mua',
  targetMarket: 'thị trường dự kiến',
  source: 'nguồn đề xuất',
  reason: 'lý do xem xét'
};

export const missingIdeaFields = (idea: Partial<ProductIdea>): string[] =>
  REQUIRED.filter((key) => !String(idea[key] ?? '').trim()).map((key) => FIELD_LABEL[key]);

/** Không đưa vào danh sách chính ý tưởng chưa có nguồn hoặc chưa mô tả được nhu cầu. */
export const ideaIntakeIssue = (idea: Partial<ProductIdea>): string | null => {
  if (!String(idea.name ?? '').trim()) return 'Cần nhập tên hoặc nhóm sản phẩm.';
  if (!String(idea.source ?? '').trim()) return 'Cần ghi nguồn đề xuất của ý tưởng.';
  if (!String(idea.customerProblem ?? '').trim()) return 'Cần mô tả vấn đề khách hàng mà sản phẩm giải quyết.';
  return null;
};

export type IdeaMove =
  | { ok: true }
  | { ok: false; reason: string };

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
  return { ok: true };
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

/** Bản ghi trong erp_projects có phải ý tưởng sản phẩm không (để tách khỏi danh sách công việc). */
export const isProductIdeaRecord = (item: unknown): boolean =>
  Boolean(item) && (item as { recordKind?: unknown }).recordKind === PRODUCT_IDEA_KIND;

/**
 * Tách công việc khỏi ý tưởng sản phẩm trong erp_projects. Khi collection chỉ có ý tưởng,
 * trả về `whenOnlyIdeas` để danh sách công việc hiển thị y như lúc collection còn trống.
 */
export function tasksWithoutIdeas<T>(items: T[], whenOnlyIdeas: T[]): T[] {
  const tasks = items.filter((item) => !isProductIdeaRecord(item));
  return tasks.length === 0 && items.length > 0 ? whenOnlyIdeas : tasks;
}
