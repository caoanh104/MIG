/**
 * Luồng 2 – Sản phẩm tự phát triển (Trung tâm Nghiên cứu PTSP): nối ý tưởng tới lúc bán.
 *
 *   Ý tưởng (KD04/06) → Ban TGĐ quyết định chủ trương (Go)
 *   → Dự án phát triển sản phẩm (master plan, cập nhật tuần, vấn đề/rủi ro, kinh phí – NV3, NV9)
 *   → Biên bản chuyển giai đoạn: Thiết kế → Mẫu thử → Sản xuất thử → Hàng loạt (NV4–6, gateReviews)
 *   → Họp sẵn sàng sản xuất/ra mắt (Excel V10.03 bước V.33)
 *   → Phiếu chuyển giao sang Chi nhánh 1 (branch1) → bán qua hợp đồng "Sản phẩm tự phát triển, phân phối".
 *
 * Mọi hồ sơ nằm trong `erp_ecn` theo `recordKind`, đi cùng luồng duyệt có sẵn của ECN (rules đã bảo đảm:
 * người tạo ghi đúng uid; đổi trạng thái thêm đúng một dòng lịch sử; chỉ Ban TGĐ / Trưởng Ban CN / quản trị
 * duyệt; hồ sơ đã duyệt thì khóa). Các hồ sơ của chuỗi mang mã cố định theo ý tưởng:
 *   pdp-<ý tưởng>            dự án
 *   pdg-<ý tưởng>-<MỐC>      biên bản chuyển giai đoạn của dự án
 *   pdr-<ý tưởng>            họp sẵn sàng
 *   pdh-<ý tưởng>            phiếu chuyển giao lần đầu
 * Rules (devChainOk) chỉ cho tạo các hồ sơ này khi bước trước đã xong, nên thứ tự được chặn ở máy chủ.
 * Phân việc chi tiết (ai cập nhật gói việc, ai xác nhận mục kiểm tra) mới kiểm ở giao diện.
 */
import type { EcnStatus, StatusEvent } from './qualityLifecycle';
import { canApproveEcn } from './dutyRoles';
import { GATE_REVIEW_KIND, canDecideGate, gateMilestoneLabel, gateTitle, type GateMilestone, type GateProposal, type GateReview } from './gateReviews';
import { PRODUCT_IDEA_KIND, ideaStageOf, type ProductIdea } from './productIdeas';
import { orgUnitOfAccount } from './orgStructure';
import {
  BRANCH1_UNIT_ID,
  HANDOVER_KIND,
  branch1Ids,
  handoverStage,
  handoverTitle,
  isBoard,
  isBranch1Member,
  isTechMember,
  type Branch1User,
  type ProductHandover
} from './branch1';
import { productCodeIssue } from '../../functions/src/selfDevProduct';
import type { ERPDepartmentCode } from '../types/erp';

export const DEV_PROJECT_KIND = 'PRODUCT_DEV_PROJECT';
export const READINESS_KIND = 'LAUNCH_READINESS';
/** Mã đơn vị dự kiến của Trung tâm Nghiên cứu PTSP (phần A thêm đơn vị). */
export const TT_PTSP_CODE = 'TT_NC_PTSP';
/** Đơn vị hiện có trong utils/orgStructure (dùng chung nhóm quyền Ban Công nghệ). */
export const TT_PTSP_UNIT_ID = 'mig-trung-tam-rd';
export const TT_PTSP_NAME = 'Trung tâm Nghiên cứu PTSP';
export const DEV_CHAIN_MODULE = '06_RD_NPI';

/** Bốn mốc dùng trong dự án, theo thứ tự. */
export type DevGate = Exclude<GateMilestone, 'RELEASE_DV'>;
export const DEV_GATES: DevGate[] = ['THIET_KE', 'MAU', 'TRIAL', 'HANG_LOAT'];

// ---------------------------------------------------------------------------------------------
// Mã hồ sơ của chuỗi (rules dựng lại đúng các mã này)
// ---------------------------------------------------------------------------------------------

export const chainIdOk = (ideaId: unknown): ideaId is string => typeof ideaId === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(ideaId);
export const projectIdOf = (ideaId: string) => `pdp-${ideaId}`;
export const gateIdOf = (ideaId: string, milestone: GateMilestone) => `pdg-${ideaId}-${milestone}`;
export const readinessIdOf = (ideaId: string) => `pdr-${ideaId}`;
export const handoverIdOf = (ideaId: string) => `pdh-${ideaId}`;

// ---------------------------------------------------------------------------------------------
// Quyền (giao diện). Quyền ghi thật vẫn do rules của erp_ecn quyết định.
// ---------------------------------------------------------------------------------------------

type ChainUser = Branch1User & { fullName?: string };

/** Người thuộc Trung tâm Nghiên cứu PTSP (theo đơn vị, hoặc mã đơn vị mới khi phần A thêm vào). */
export function isTtPtspMember(user: ChainUser | null | undefined): boolean {
  if (!user || (!isTechMember(user) && user.departmentCode !== TT_PTSP_CODE)) return false;
  if (user.departmentCode === TT_PTSP_CODE) return true;
  const unit = orgUnitOfAccount({ entity: user.entity, departmentCode: user.departmentCode as ERPDepartmentCode, departmentName: user.departmentName });
  return unit?.id === TT_PTSP_UNIT_ID;
}

/** Lập, cập nhật dự án và biên bản: TT PTSP, Ban Công nghệ (cùng nhóm quyền) và Ban TGĐ. */
export const canRunDevProject = (user: ChainUser | null | undefined): boolean =>
  isBoard(user) || isTechMember(user) || isTtPtspMember(user);

/** Xem màn luồng: thêm Kinh doanh (KD04) và Chi nhánh 1. */
export const canViewDevChain = (user: ChainUser | null | undefined): boolean =>
  canRunDevProject(user) || isBranch1Member(user) || (Boolean(user) && user!.departmentCode === 'PHONG_KINH_DOANH');

// ---------------------------------------------------------------------------------------------
// Dự án phát triển sản phẩm
// ---------------------------------------------------------------------------------------------

/** Mốc duyệt gắn với gói việc: bốn mốc biên bản, họp sẵn sàng, chuyển giao. */
export type PackageMilestone = GateMilestone | 'SAN_SANG' | 'CHUYEN_GIAO' | '';
export const PACKAGE_MILESTONES: Array<{ code: PackageMilestone; label: string }> = [
  { code: '', label: '— Không gắn mốc —' },
  { code: 'THIET_KE', label: 'Duyệt thiết kế' },
  { code: 'MAU', label: 'Duyệt mẫu thử' },
  { code: 'TRIAL', label: 'Duyệt sản xuất thử' },
  { code: 'HANG_LOAT', label: 'Duyệt sản xuất hàng loạt' },
  { code: 'SAN_SANG', label: 'Họp sẵn sàng ra mắt' },
  { code: 'CHUYEN_GIAO', label: 'Chuyển giao Chi nhánh 1' }
];
export const packageMilestoneLabel = (code: unknown) => PACKAGE_MILESTONES.find((m) => m.code === code)?.label || String(code || '');

export interface WorkPackage {
  id: string;
  name: string;
  /** Người chủ trì (tên) và đơn vị chủ trì. */
  ownerName: string;
  ownerUnit: string;
  /** Đơn vị phối hợp. */
  partners: string;
  startDate: string;
  dueDate: string;
  /** Đầu ra / tiêu chí hoàn thành. */
  output: string;
  milestone: PackageMilestone;
  percent: number;
  doneAt?: string;
}

export interface WeeklyUpdate {
  id: string;
  /** Tuần ISO, ví dụ 2026-W51. */
  week: string;
  at: string;
  by: string;
  byUid: string;
  percent: number;
  done: string;
  /** Việc chờ, lý do trễ, biện pháp khắc phục. */
  blockers: string;
  next: string;
}

export type IssueKind = 'VAN_DE' | 'RUI_RO' | 'PHU_THUOC';
export const ISSUE_KINDS: Array<{ code: IssueKind; label: string }> = [
  { code: 'VAN_DE', label: 'Vấn đề' },
  { code: 'RUI_RO', label: 'Rủi ro' },
  { code: 'PHU_THUOC', label: 'Phụ thuộc liên phòng' }
];
export const issueKindLabel = (code: unknown) => ISSUE_KINDS.find((k) => k.code === code)?.label || String(code || '');

export interface ProjectIssue {
  id: string;
  kind: IssueKind;
  openedAt: string;
  text: string;
  /** Tác động tới chi phí / tiến độ / chất lượng / khách hàng. */
  impact: string;
  ownerName: string;
  dueDate: string;
  action: string;
  /** Cấp cần quyết định. */
  level: string;
  closedAt?: string;
  resolution?: string;
}

export interface SpendLine {
  id: string;
  date: string;
  item: string;
  amountVnd: number;
  by: string;
}

export type CloseKind = 'HOAN_THANH' | 'DUNG';

export interface DevProject {
  id: string;
  code: string;
  recordKind: typeof DEV_PROJECT_KIND;
  title: string;
  /** Mục tiêu, yêu cầu sản phẩm, kết quả cần đạt (NV3). */
  description: string;
  productCode: string;
  productName: string;
  ideaId: string;
  ideaCode: string;
  status: EcnStatus;
  entity: 'MIG' | 'MVN' | 'MSG';
  requestedBy: string;
  requestedByUid: string;
  ownerUnitId: string;
  /** Chủ nhiệm dự án. */
  leadName: string;
  startDate: string;
  endDate: string;
  budgetPlannedVnd: number;
  packages: WorkPackage[];
  weekly: WeeklyUpdate[];
  issues: ProjectIssue[];
  spends: SpendLine[];
  /** Đề nghị đóng: hoàn thành hay dừng (NV9). Ghi khi trình đóng. */
  closeKind?: CloseKind;
  closeNote?: string;
  rejectReason?: string;
  approvedBy?: string;
  approvedAt?: string;
  history: StatusEvent[];
  createdAt: string;
  updatedAt: string;
}

export type Actor = { by: string; byUid: string; at?: string };

const text = (value: unknown) => String(value ?? '').trim();
const clampPct = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
};
const nonNeg = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};
const day = (iso: string) => iso.slice(0, 10);
const addDays = (isoDay: string, days: number) => {
  const d = new Date(`${isoDay}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * Master plan mẫu theo NV4–6 của TT PTSP (sheet "Cấu trúc phòng ban ", ô R17 – bản chuẩn) và Excel V10.03 (V, VI). Mở dự án thì điền sẵn để sửa,
 * không bắt buộc giữ nguyên. Đơn vị là tên gợi ý, người chủ trì để trống cho trưởng đơn vị điền.
 */
export const PACKAGE_TEMPLATE: Array<Pick<WorkPackage, 'name' | 'ownerUnit' | 'partners' | 'output' | 'milestone'> & { weeks: number }> = [
  { name: 'Nghiên cứu, thiết kế, lựa chọn giải pháp', ownerUnit: TT_PTSP_NAME, partners: 'Ban Công nghệ', output: 'Bộ thiết kế, spec, phương án kỹ thuật', milestone: 'THIET_KE', weeks: 6 },
  { name: 'Chế tạo, thử nghiệm mẫu và hoàn thiện thiết kế', ownerUnit: TT_PTSP_NAME, partners: 'Ban Công nghệ (kiểm tra tính năng, chất lượng, độ tin cậy, an toàn)', output: 'Mẫu thử, báo cáo thử nghiệm theo tiêu chí đã duyệt', milestone: 'MAU', weeks: 6 },
  { name: 'Bàn giao Ban CN chuẩn hóa hồ sơ kỹ thuật sản xuất', ownerUnit: 'Ban Công nghệ', partners: TT_PTSP_NAME, output: 'Hồ sơ kỹ thuật sản xuất (BOM, quy trình, tiêu chuẩn kiểm)', milestone: '', weeks: 3 },
  { name: 'Sản xuất thử, xử lý vấn đề kỹ thuật', ownerUnit: 'P. Quản lý sản xuất', partners: `Ban Công nghệ; ${TT_PTSP_NAME}`, output: 'Lô sản xuất thử, biên bản đánh giá', milestone: 'TRIAL', weeks: 4 },
  { name: 'Chốt BOM, giá mua, năng lực và lịch sản xuất hàng loạt', ownerUnit: 'P. Quản lý sản xuất', partners: 'P. Mua hàng; P. Tài chính - Kế toán', output: 'BOM có phiên bản, lịch sản xuất, kế hoạch đặt hàng', milestone: 'HANG_LOAT', weeks: 3 },
  { name: 'Chuẩn bị ra mắt: giá, hồ sơ sản phẩm, listing, ngân sách marketing', ownerUnit: 'Chi nhánh 1', partners: `${TT_PTSP_NAME}; P. Kinh doanh`, output: 'Biên bản họp sẵn sàng (go/no-go)', milestone: 'SAN_SANG', weeks: 2 },
  { name: 'Chuyển giao sản phẩm sang Chi nhánh 1', ownerUnit: 'Ban Công nghệ', partners: 'Chi nhánh 1', output: 'Phiếu chuyển giao đã chốt', milestone: 'CHUYEN_GIAO', weeks: 1 }
];

export function templatePackages(startDate: string, salt = 'wp'): WorkPackage[] {
  let cursor = startDate || day(new Date().toISOString());
  return PACKAGE_TEMPLATE.map((t, i) => {
    const start = cursor;
    const due = addDays(start, t.weeks * 7 - 1);
    cursor = addDays(due, 1);
    return { id: `${salt}-${i + 1}`, name: t.name, ownerName: '', ownerUnit: t.ownerUnit, partners: t.partners, startDate: start, dueDate: due, output: t.output, milestone: t.milestone, percent: 0 };
  });
}

/** Chỉ mở dự án từ ý tưởng đã được Ban TGĐ quyết định Go. */
export function openProjectIssue(idea: Partial<ProductIdea> | null | undefined, input: { productCode?: string; leadName?: string; startDate?: string; endDate?: string }): string | null {
  if (!idea || idea.recordKind !== PRODUCT_IDEA_KIND) return 'Không tìm thấy ý tưởng.';
  if (idea.status !== 'APPROVED') return 'Chỉ mở dự án khi ý tưởng đã được Ban Tổng Giám đốc duyệt Go.';
  if (!chainIdOk(idea.id)) return 'Mã ý tưởng không hợp lệ.';
  const codeIssue = productCodeIssue(input.productCode);
  if (codeIssue) return codeIssue;
  if (!text(input.leadName)) return 'Cần ghi chủ nhiệm dự án.';
  if (!text(input.startDate) || !text(input.endDate)) return 'Cần chọn ngày bắt đầu và ngày kết thúc dự kiến.';
  if (text(input.endDate) < text(input.startDate)) return 'Ngày kết thúc phải sau ngày bắt đầu.';
  return null;
}

export function newDevProject(
  idea: ProductIdea,
  input: { title?: string; productCode: string; leadName: string; startDate: string; endDate: string; budgetPlannedVnd?: number; goal?: string },
  ctx: Actor
): DevProject {
  const at = ctx.at || new Date().toISOString();
  const title = (text(input.title) || `Dự án phát triển ${idea.title}`).slice(0, 300);
  return {
    id: projectIdOf(idea.id),
    code: `DAPT-${idea.code || idea.id}`.slice(0, 64),
    recordKind: DEV_PROJECT_KIND,
    title,
    description: (text(input.goal) || `Mục tiêu: phát triển ${idea.title}. Vấn đề khách hàng: ${idea.description || ''}`).slice(0, 4000),
    productCode: text(input.productCode).slice(0, 64),
    productName: idea.title,
    ideaId: idea.id,
    ideaCode: idea.code,
    status: 'DRAFT',
    entity: idea.entity,
    requestedBy: ctx.by,
    requestedByUid: ctx.byUid,
    ownerUnitId: TT_PTSP_UNIT_ID,
    leadName: text(input.leadName),
    startDate: input.startDate,
    endDate: input.endDate,
    budgetPlannedVnd: nonNeg(input.budgetPlannedVnd),
    packages: templatePackages(input.startDate),
    weekly: [],
    issues: [],
    spends: [],
    history: [{ at, by: ctx.by, byUid: ctx.byUid, from: '', to: 'DRAFT', comment: `Mở dự án từ ý tưởng ${idea.code} (đã Go)` }],
    createdAt: at,
    updatedAt: at
  };
}

/** Sửa nội dung, giữ nguyên trạng thái và lịch sử (rules: cùng status thì history giữ nguyên độ dài). */
export function editProject(project: DevProject, extra: Partial<DevProject>, at = new Date().toISOString()): DevProject {
  return { ...project, ...extra, status: project.status, history: project.history, updatedAt: at };
}

export const projectLocked = (project: Pick<DevProject, 'status'>) => project.status === 'APPROVED';

/** Gói việc hợp lệ: có tên, người chủ trì, hạn và đầu ra (Excel VI.35: không để việc chỉ có tên chung). */
export function packageIssue(pkg: Partial<WorkPackage>): string | null {
  if (!text(pkg.name)) return 'Gói việc cần có tên.';
  if (!text(pkg.ownerName) && !text(pkg.ownerUnit)) return `Gói "${text(pkg.name)}" cần người hoặc đơn vị chủ trì.`;
  if (!text(pkg.dueDate)) return `Gói "${text(pkg.name)}" cần hạn hoàn thành.`;
  if (text(pkg.startDate) && text(pkg.startDate) > text(pkg.dueDate)) return `Gói "${text(pkg.name)}": hạn phải sau ngày bắt đầu.`;
  if (!text(pkg.output)) return `Gói "${text(pkg.name)}" cần ghi đầu ra.`;
  return null;
}

export function normalizePackage(pkg: Partial<WorkPackage>, at = new Date().toISOString()): WorkPackage {
  const percent = clampPct(pkg.percent);
  return {
    id: text(pkg.id) || `wp-${Date.parse(at) || 0}`,
    name: text(pkg.name).slice(0, 300),
    ownerName: text(pkg.ownerName).slice(0, 200),
    ownerUnit: text(pkg.ownerUnit).slice(0, 200),
    partners: text(pkg.partners).slice(0, 500),
    startDate: text(pkg.startDate),
    dueDate: text(pkg.dueDate),
    output: text(pkg.output).slice(0, 1000),
    milestone: (PACKAGE_MILESTONES.some((m) => m.code === pkg.milestone) ? pkg.milestone : '') as PackageMilestone,
    percent,
    ...(percent >= 100 ? { doneAt: text(pkg.doneAt) || at } : {})
  };
}

export const packageDone = (pkg: Pick<WorkPackage, 'percent'>) => clampPct(pkg.percent) >= 100;
export const packageOverdue = (pkg: Pick<WorkPackage, 'percent' | 'dueDate'>, today: string) =>
  !packageDone(pkg) && Boolean(text(pkg.dueDate)) && text(pkg.dueDate) < today;
export const issueOverdue = (issue: Pick<ProjectIssue, 'closedAt' | 'dueDate'>, today: string) =>
  !issue.closedAt && Boolean(text(issue.dueDate)) && text(issue.dueDate) < today;

/** Tiến độ chung = trung bình % các gói việc. */
export function projectPercent(project: Pick<DevProject, 'packages'>): number {
  const list = project.packages || [];
  if (list.length === 0) return 0;
  return Math.round(list.reduce((sum, p) => sum + clampPct(p.percent), 0) / list.length);
}

/** Tuần ISO 8601 của một ngày, dạng 2026-W51. */
export function isoWeek(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dow = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dow);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function weeklyIssue(input: Partial<WeeklyUpdate>): string | null {
  if (!/^\d{4}-W\d{2}$/.test(text(input.week))) return 'Cần chọn tuần báo cáo.';
  if (!text(input.done)) return 'Cần ghi việc đã làm trong tuần.';
  return null;
}

/** Thêm (hoặc thay bản cùng tuần) cập nhật tiến độ tuần. Giữ 104 tuần gần nhất. */
export function addWeekly(project: DevProject, input: Pick<WeeklyUpdate, 'week' | 'done' | 'blockers' | 'next'>, ctx: Actor): DevProject {
  const at = ctx.at || new Date().toISOString();
  const entry: WeeklyUpdate = {
    id: `wk-${input.week}`,
    week: input.week,
    at,
    by: ctx.by,
    byUid: ctx.byUid,
    percent: projectPercent(project),
    done: text(input.done).slice(0, 2000),
    blockers: text(input.blockers).slice(0, 2000),
    next: text(input.next).slice(0, 2000)
  };
  const weekly = [...(project.weekly || []).filter((w) => w.week !== input.week), entry].sort((a, b) => a.week.localeCompare(b.week)).slice(-104);
  return editProject(project, { weekly }, at);
}

/** Tuần gần nhất chưa có cập nhật (để nhắc). null nếu tuần này đã cập nhật. */
export function weeklyMissing(project: Pick<DevProject, 'weekly' | 'status'>, now: Date): string | null {
  if (project.status === 'APPROVED') return null;
  const week = isoWeek(now);
  return (project.weekly || []).some((w) => w.week === week) ? null : week;
}

export function issueIssue(input: Partial<ProjectIssue>): string | null {
  if (!text(input.text)) return 'Cần mô tả vấn đề / rủi ro.';
  if (!text(input.ownerName)) return 'Cần ghi người xử lý.';
  if (!text(input.dueDate)) return 'Cần ghi hạn xử lý.';
  return null;
}

export function addIssue(project: DevProject, input: Omit<ProjectIssue, 'id' | 'openedAt'>, at = new Date().toISOString()): DevProject {
  const issue: ProjectIssue = {
    id: `is-${Date.parse(at) || 0}-${(project.issues || []).length + 1}`,
    kind: ISSUE_KINDS.some((k) => k.code === input.kind) ? input.kind : 'VAN_DE',
    openedAt: at,
    text: text(input.text).slice(0, 2000),
    impact: text(input.impact).slice(0, 1000),
    ownerName: text(input.ownerName).slice(0, 200),
    dueDate: text(input.dueDate),
    action: text(input.action).slice(0, 2000),
    level: text(input.level).slice(0, 200)
  };
  return editProject(project, { issues: [...(project.issues || []), issue].slice(-200) }, at);
}

export function closeIssue(project: DevProject, issueId: string, resolution: string, at = new Date().toISOString()): DevProject {
  return editProject(
    project,
    { issues: (project.issues || []).map((i) => (i.id === issueId && !i.closedAt ? { ...i, closedAt: at, resolution: text(resolution).slice(0, 2000) } : i)) },
    at
  );
}

export function spendIssue(input: { item?: string; amountVnd?: number; date?: string }): string | null {
  if (!text(input.item)) return 'Cần ghi nội dung chi.';
  if (!(Number(input.amountVnd) > 0)) return 'Số tiền phải lớn hơn 0.';
  if (!text(input.date)) return 'Cần chọn ngày chi.';
  return null;
}

export function addSpend(project: DevProject, input: Omit<SpendLine, 'id'>, at = new Date().toISOString()): DevProject {
  const line: SpendLine = {
    id: `sp-${Date.parse(at) || 0}-${(project.spends || []).length + 1}`,
    date: text(input.date),
    item: text(input.item).slice(0, 500),
    amountVnd: nonNeg(input.amountVnd),
    by: text(input.by).slice(0, 200)
  };
  return editProject(project, { spends: [...(project.spends || []), line].slice(-300) }, at);
}

/** Kinh phí dự kiến / đã chi (NV9). */
export function budgetSummary(project: Pick<DevProject, 'budgetPlannedVnd' | 'spends'>) {
  const planned = nonNeg(project.budgetPlannedVnd);
  const spent = (project.spends || []).reduce((sum, s) => sum + nonNeg(s.amountVnd), 0);
  return { planned, spent, remaining: planned - spent, percent: planned > 0 ? Math.round((spent / planned) * 100) : 0, over: planned > 0 && spent > planned };
}

/**
 * Trình đóng dự án (hoàn thành hoặc dừng). Hoàn thành: phiếu chuyển giao đã chốt.
 * Dừng: phải ghi lý do (NV9: đề xuất dừng). Ban TGĐ / Trưởng Ban CN duyệt (rules: quyền duyệt ECN).
 */
export function checkSubmitClose(project: DevProject, kind: CloseKind, note: string, handoverDone: boolean): { ok: true } | { ok: false; reason: string } {
  if (project.status !== 'DRAFT') return { ok: false, reason: 'Chỉ trình đóng dự án đang chạy.' };
  if (kind === 'DUNG' && !text(note)) return { ok: false, reason: 'Cần ghi lý do đề xuất dừng.' };
  if (kind === 'HOAN_THANH' && !handoverDone) return { ok: false, reason: 'Chỉ đóng hoàn thành khi phiếu chuyển giao sang Chi nhánh 1 đã chốt.' };
  return { ok: true };
}

export const closeKindLabel = (kind: unknown) => (kind === 'DUNG' ? 'Đề xuất dừng' : kind === 'HOAN_THANH' ? 'Hoàn thành' : '');

/** Đổi trạng thái ECN: thêm đúng một dòng lịch sử như rules erp_ecn yêu cầu. */
export function withStatus<T extends { status: EcnStatus; history: StatusEvent[]; updatedAt: string }>(
  record: T,
  to: EcnStatus,
  ctx: Actor,
  comment = '',
  extra: Partial<T> = {}
): T {
  const at = ctx.at || new Date().toISOString();
  return {
    ...record,
    ...extra,
    status: to,
    history: [...(record.history || []), { at, by: ctx.by, byUid: ctx.byUid, from: record.status, to, comment: comment.trim() }].slice(-40),
    updatedAt: at
  };
}

// ---------------------------------------------------------------------------------------------
// Mốc biên bản trong dự án: mốc sau chỉ mở khi mốc trước đã Go
// ---------------------------------------------------------------------------------------------

type AnyRecord = { id?: string; recordKind?: string; status?: string } & Record<string, unknown>;

const byId = (records: readonly AnyRecord[]) => {
  const map = new Map<string, AnyRecord>();
  for (const r of records) if (r && typeof r.id === 'string') map.set(r.id, r);
  return map;
};

export const gateOf = (records: readonly AnyRecord[], ideaId: string, milestone: GateMilestone): GateReview | undefined => {
  const r = records.find((x) => x?.id === gateIdOf(ideaId, milestone) && x.recordKind === GATE_REVIEW_KIND);
  return r as unknown as GateReview | undefined;
};

/** Có lập được biên bản mốc này cho dự án không (giống điều kiện rules). */
export function gateOpenIssue(records: readonly AnyRecord[], ideaId: string, milestone: GateMilestone): string | null {
  const map = byId(records);
  if (!map.has(projectIdOf(ideaId))) return 'Chưa mở dự án.';
  if (map.has(gateIdOf(ideaId, milestone))) return 'Mốc này đã có biên bản.';
  const i = DEV_GATES.indexOf(milestone as DevGate);
  if (i < 0) return 'Mốc không thuộc dự án sản phẩm.';
  if (i === 0) return null;
  const prev = map.get(gateIdOf(ideaId, DEV_GATES[i - 1]));
  if (prev?.status !== 'APPROVED') return `Mốc ${gateMilestoneLabel(DEV_GATES[i - 1])} chưa Go.`;
  return null;
}

export function newProjectGate(
  project: DevProject,
  milestone: GateMilestone,
  input: { description: string; proposal: GateProposal; conditions: string; needsBoard: boolean },
  ctx: Actor
): GateReview & { ideaId: string; projectId: string; projectCode: string } {
  const at = ctx.at || new Date().toISOString();
  const subject = `${project.productName} (${project.productCode})`;
  return {
    id: gateIdOf(project.ideaId, milestone),
    code: `GR-${project.code}-${milestone}`.slice(0, 64),
    recordKind: GATE_REVIEW_KIND,
    title: gateTitle(milestone, subject),
    subject,
    productCode: project.productCode,
    description: text(input.description).slice(0, 4000),
    milestone,
    proposal: input.proposal,
    conditions: text(input.conditions).slice(0, 2000),
    needsBoard: input.needsBoard,
    status: 'DRAFT',
    entity: project.entity,
    requestedBy: ctx.by,
    requestedByUid: ctx.byUid,
    ideaId: project.ideaId,
    projectId: project.id,
    projectCode: project.code,
    history: [{ at, by: ctx.by, byUid: ctx.byUid, from: '', to: 'DRAFT', comment: `Lập biên bản mốc ${gateMilestoneLabel(milestone)} từ dự án ${project.code}` }],
    updatedAt: at
  };
}

// ---------------------------------------------------------------------------------------------
// Họp sẵn sàng sản xuất / ra mắt (Excel V.33)
// ---------------------------------------------------------------------------------------------

export type ReadinessState = 'CHUA_XET' | 'DAT' | 'CHUA_DAT' | 'KHONG_AP_DUNG';
export const READINESS_STATES: Array<{ code: ReadinessState; label: string }> = [
  { code: 'CHUA_XET', label: 'Chưa xét' },
  { code: 'DAT', label: 'Đạt' },
  { code: 'CHUA_DAT', label: 'Chưa đạt' },
  { code: 'KHONG_AP_DUNG', label: 'Không áp dụng' }
];
export const readinessStateLabel = (code: unknown) => READINESS_STATES.find((s) => s.code === code)?.label || String(code || '');

/** Danh mục kiểm tra (cấu hình). `unit`: đơn vị gợi ý xác nhận theo cột E của Excel. */
export const READINESS_ITEMS: Array<{ key: string; label: string; unit: string }> = [
  { key: 'SPEC', label: 'Chốt spec (spec freeze)', unit: `Ban Công nghệ; ${TT_PTSP_NAME}` },
  { key: 'GIA', label: 'Chốt giá bán, giá thành', unit: 'P. Kinh doanh; P. Tài chính - Kế toán' },
  { key: 'BOM', label: 'Vật tư / BOM và giá mua', unit: 'P. Mua hàng; Ban Công nghệ' },
  { key: 'NANG_LUC', label: 'Năng lực và lịch sản xuất', unit: 'P. Quản lý sản xuất' },
  { key: 'CHAT_LUONG', label: 'Tiêu chuẩn chất lượng và đóng gói', unit: 'Ban Công nghệ; P. QA/QC' },
  { key: 'TON_KHO', label: 'Tồn kho, kế hoạch đặt hàng', unit: 'P. Mua hàng; P. Quản lý sản xuất' },
  { key: 'LISTING', label: 'Hồ sơ sản phẩm / listing', unit: `${TT_PTSP_NAME}; Chi nhánh 1` },
  { key: 'MARKETING', label: 'Ngân sách marketing và kế hoạch ra mắt', unit: 'Chi nhánh 1; P. Kinh doanh' },
  { key: 'VAN_CHUYEN', label: 'Vận chuyển, giao hàng', unit: 'P. Mua hàng - XNK; Chi nhánh 1' },
  { key: 'TRUC_XU_LY', label: 'Người trực xử lý sự cố sau mở bán', unit: 'Ban Công nghệ; Chi nhánh 1' }
];

export interface ReadinessItem {
  key: string;
  label: string;
  unit: string;
  state: ReadinessState;
  note: string;
  /** Người xác nhận (tên) và người ghi lên hệ thống. */
  confirmedBy: string;
  recordedBy: string;
  recordedByUid: string;
  confirmedAt: string;
  /** Điều kiện chưa đạt: người chịu trách nhiệm, hạn đóng. */
  ownerName: string;
  dueDate: string;
}

export interface LaunchReadiness {
  id: string;
  code: string;
  recordKind: typeof READINESS_KIND;
  title: string;
  description: string;
  productCode: string;
  ideaId: string;
  projectId: string;
  projectCode: string;
  meetingDate: string;
  attendees: string;
  items: ReadinessItem[];
  proposal: GateProposal;
  /** true: trình Ban TGĐ quyết định; false: Trưởng Ban CN quyết định trong thẩm quyền. */
  needsBoard: boolean;
  decision?: 'GO' | 'GO_CO_DIEU_KIEN';
  status: EcnStatus;
  entity: 'MIG' | 'MVN' | 'MSG';
  requestedBy: string;
  requestedByUid: string;
  rejectReason?: string;
  approvedBy?: string;
  approvedAt?: string;
  history: StatusEvent[];
  updatedAt: string;
}

/** Họp sẵn sàng chỉ lập sau khi mốc sản xuất hàng loạt đã Go. */
export function readinessOpenIssue(records: readonly AnyRecord[], ideaId: string): string | null {
  const map = byId(records);
  if (map.has(readinessIdOf(ideaId))) return 'Dự án đã có biên bản họp sẵn sàng.';
  if (map.get(gateIdOf(ideaId, 'HANG_LOAT'))?.status !== 'APPROVED') return 'Mốc sản xuất hàng loạt chưa Go.';
  return null;
}

export function newReadiness(project: DevProject, ctx: Actor, meetingDate: string): LaunchReadiness {
  const at = ctx.at || new Date().toISOString();
  return {
    id: readinessIdOf(project.ideaId),
    code: `RD-${project.code}`.slice(0, 64),
    recordKind: READINESS_KIND,
    title: `Họp sẵn sàng sản xuất / ra mắt: ${project.productName} (${project.productCode})`.slice(0, 300),
    description: `Rà điều kiện ra mắt sản phẩm ${project.productName} của dự án ${project.code}.`.slice(0, 4000),
    productCode: project.productCode,
    ideaId: project.ideaId,
    projectId: project.id,
    projectCode: project.code,
    meetingDate,
    attendees: '',
    items: READINESS_ITEMS.map((i) => ({ key: i.key, label: i.label, unit: i.unit, state: 'CHUA_XET', note: '', confirmedBy: '', recordedBy: '', recordedByUid: '', confirmedAt: '', ownerName: '', dueDate: '' })),
    proposal: 'GO',
    needsBoard: true,
    status: 'DRAFT',
    entity: project.entity,
    requestedBy: ctx.by,
    requestedByUid: ctx.byUid,
    history: [{ at, by: ctx.by, byUid: ctx.byUid, from: '', to: 'DRAFT', comment: 'Lập biên bản họp sẵn sàng' }],
    updatedAt: at
  };
}

/** Ghi xác nhận một mục. Chưa đạt phải có người chịu trách nhiệm và hạn đóng; Không áp dụng phải có lý do. */
export function confirmItemIssue(input: { state: ReadinessState; confirmedBy: string; note: string; ownerName: string; dueDate: string }): string | null {
  if (input.state === 'CHUA_XET') return 'Chọn kết quả: Đạt, Chưa đạt hoặc Không áp dụng.';
  if (!text(input.confirmedBy)) return 'Cần ghi người xác nhận.';
  if (input.state === 'KHONG_AP_DUNG' && !text(input.note)) return 'Không áp dụng thì ghi lý do.';
  if (input.state === 'CHUA_DAT' && (!text(input.ownerName) || !text(input.dueDate))) return 'Điều kiện chưa đạt cần người chịu trách nhiệm và hạn đóng.';
  return null;
}

export function confirmItem(
  record: LaunchReadiness,
  key: string,
  input: { state: ReadinessState; confirmedBy: string; note: string; ownerName: string; dueDate: string },
  ctx: Actor
): LaunchReadiness {
  const at = ctx.at || new Date().toISOString();
  return {
    ...record,
    items: record.items.map((item) =>
      item.key === key
        ? {
            ...item,
            state: input.state,
            confirmedBy: text(input.confirmedBy).slice(0, 200),
            note: text(input.note).slice(0, 1000),
            ownerName: input.state === 'CHUA_DAT' ? text(input.ownerName).slice(0, 200) : '',
            dueDate: input.state === 'CHUA_DAT' ? text(input.dueDate) : '',
            recordedBy: ctx.by,
            recordedByUid: ctx.byUid,
            confirmedAt: at
          }
        : item
    ),
    updatedAt: at
  };
}

/** Đề xuất phù hợp với danh mục: còn mục chưa đạt thì không đề xuất Go thẳng. */
export function suggestedProposal(items: readonly Pick<ReadinessItem, 'state'>[]): GateProposal {
  return items.some((i) => i.state === 'CHUA_DAT') ? 'GO_CO_DIEU_KIEN' : 'GO';
}

/** Điều kiện trình quyết định. */
export function readinessSubmitIssue(record: Pick<LaunchReadiness, 'items' | 'proposal' | 'meetingDate'>): string | null {
  if (!text(record.meetingDate)) return 'Cần ghi ngày họp.';
  const pending = record.items.filter((i) => i.state === 'CHUA_XET');
  if (pending.length > 0) return `Còn ${pending.length} mục chưa có người xác nhận: ${pending.map((i) => i.label).join(', ')}.`;
  const open = record.items.filter((i) => i.state === 'CHUA_DAT');
  if (open.some((i) => !text(i.ownerName) || !text(i.dueDate))) return 'Điều kiện chưa đạt cần người chịu trách nhiệm và hạn đóng.';
  if (record.proposal === 'GO' && open.length > 0) return 'Còn điều kiện chưa đạt: đề xuất Go có điều kiện hoặc No-go.';
  return null;
}

export const canDecideReadiness = (
  user: Parameters<typeof canApproveEcn>[0],
  record: Pick<LaunchReadiness, 'needsBoard' | 'requestedByUid'>,
  actorUid = ''
) => canDecideGate(user, record, actorUid);

export function readinessOutcome(record: Pick<LaunchReadiness, 'status' | 'decision'>): string {
  if (record.status === 'APPROVED') return record.decision === 'GO_CO_DIEU_KIEN' ? 'Go có điều kiện' : 'Go';
  if (record.status === 'REJECTED') return 'No-go';
  if (record.status === 'PENDING_APPROVAL') return 'Chờ quyết định';
  return 'Đang chuẩn bị';
}

// ---------------------------------------------------------------------------------------------
// Chuyển giao sang Chi nhánh 1: điền sẵn từ dự án
// ---------------------------------------------------------------------------------------------

export function handoverOpenIssue(records: readonly AnyRecord[], ideaId: string): string | null {
  const map = byId(records);
  if (map.has(handoverIdOf(ideaId))) return 'Dự án đã có phiếu chuyển giao.';
  if (map.get(readinessIdOf(ideaId))?.status !== 'APPROVED') return 'Họp sẵn sàng chưa Go.';
  return null;
}

export function handoverFromProject(
  project: DevProject,
  readiness: Pick<LaunchReadiness, 'code' | 'items'> | null,
  massGate: Pick<GateReview, 'id' | 'code'> | null,
  input: { version: string; handoverDate: string; teamId?: string },
  ctx: Actor
): ProductHandover & { projectId: string; projectCode: string } {
  const at = ctx.at || new Date().toISOString();
  const { code } = branch1Ids(HANDOVER_KIND, new Date(at));
  const outputs = (project.packages || []).filter((p) => text(p.output)).map((p) => `${p.name}: ${p.output}`);
  const open = (readiness?.items || []).filter((i) => i.state === 'CHUA_DAT').map((i) => `${i.label} (${i.ownerName}, hạn ${i.dueDate})`);
  const description = [
    `Sản phẩm tự phát triển của dự án ${project.code}, ý tưởng ${project.ideaCode}.`,
    readiness ? `Họp sẵn sàng ${readiness.code} đã Go.` : '',
    open.length ? `Điều kiện còn mở: ${open.join('; ')}.` : ''
  ].filter(Boolean).join(' ');
  return {
    id: handoverIdOf(project.ideaId),
    code,
    recordKind: HANDOVER_KIND,
    title: handoverTitle(project.productName, input.version),
    description: description.slice(0, 4000),
    productCode: project.productCode,
    status: 'DRAFT',
    entity: project.entity,
    requestedBy: ctx.by,
    requestedByUid: ctx.byUid,
    ownerUnitId: BRANCH1_UNIT_ID,
    history: [{ at, by: ctx.by, byUid: ctx.byUid, from: '', to: 'DRAFT', comment: `Lập phiếu chuyển giao từ dự án ${project.code}` }],
    createdAt: at,
    updatedAt: at,
    productName: project.productName,
    version: text(input.version),
    documents: (outputs.join('\n') || 'Hồ sơ kỹ thuật sản xuất; tài liệu bán hàng').slice(0, 4000),
    handoverDate: input.handoverDate,
    deliveredBy: ctx.by,
    teamId: input.teamId || '',
    ideaId: project.ideaId,
    ideaCode: project.ideaCode,
    gateReviewId: massGate?.id || '',
    gateReviewCode: massGate?.code || '',
    projectId: project.id,
    projectCode: project.code
  };
}

// ---------------------------------------------------------------------------------------------
// Màn "Luồng sản phẩm tự phát triển": mỗi sản phẩm một dòng
// ---------------------------------------------------------------------------------------------

export type ChainStep =
  | 'Y_TUONG'
  | 'CHU_TRUONG'
  | 'DU_AN'
  | 'THIET_KE'
  | 'MAU'
  | 'TRIAL'
  | 'HANG_LOAT'
  | 'SAN_SANG'
  | 'CHUYEN_GIAO'
  | 'DANG_BAN';

export const CHAIN_STEPS: Array<{ code: ChainStep; label: string }> = [
  { code: 'Y_TUONG', label: 'Ý tưởng' },
  { code: 'CHU_TRUONG', label: 'Quyết định chủ trương' },
  { code: 'DU_AN', label: 'Mở dự án' },
  { code: 'THIET_KE', label: 'Thiết kế' },
  { code: 'MAU', label: 'Mẫu thử' },
  { code: 'TRIAL', label: 'Sản xuất thử' },
  { code: 'HANG_LOAT', label: 'Hàng loạt' },
  { code: 'SAN_SANG', label: 'Sẵn sàng ra mắt' },
  { code: 'CHUYEN_GIAO', label: 'Chuyển giao' },
  { code: 'DANG_BAN', label: 'Đang bán' }
];
export const chainStepLabel = (code: unknown) => CHAIN_STEPS.find((s) => s.code === code)?.label || String(code || '');
export const chainStepIndex = (code: ChainStep) => CHAIN_STEPS.findIndex((s) => s.code === code);

export interface OverdueItem {
  kind: 'GOI_VIEC' | 'VAN_DE' | 'DIEU_KIEN';
  label: string;
  owner: string;
  dueDate: string;
}

export interface ChainRow {
  ideaId: string;
  ideaCode: string;
  productName: string;
  productCode: string;
  entity: string;
  step: ChainStep;
  /** Đang chờ quyết định ở bước hiện tại. */
  waitingDecision: boolean;
  stopped: boolean;
  stopNote: string;
  holder: string;
  dueDate: string;
  overdue: OverdueItem[];
  percent: number;
  project?: DevProject;
  readiness?: LaunchReadiness;
  handover?: ProductHandover;
  gates: Partial<Record<GateMilestone, GateReview>>;
  idea: ProductIdea;
}

const packageFor = (project: DevProject | undefined, milestone: PackageMilestone) =>
  (project?.packages || []).find((p) => p.milestone === milestone);

const holderOfPackage = (pkg: WorkPackage | undefined, fallback: string) =>
  pkg ? [pkg.ownerName, pkg.ownerUnit].filter(Boolean).join(' – ') || fallback : fallback;

const deciderOf = (needsBoard: unknown) => (needsBoard ? 'Ban Tổng Giám đốc' : 'Trưởng Ban Công nghệ');

/** Dựng dòng luồng cho một ý tưởng từ các hồ sơ đã tải. */
export function chainRowOf(idea: ProductIdea, records: readonly AnyRecord[], today: string): ChainRow {
  const map = byId(records);
  const kindAt = <T>(id: string, kind: string) => {
    const r = map.get(id);
    return r && r.recordKind === kind ? (r as unknown as T) : undefined;
  };
  const project = kindAt<DevProject>(projectIdOf(idea.id), DEV_PROJECT_KIND);
  const readiness = kindAt<LaunchReadiness>(readinessIdOf(idea.id), READINESS_KIND);
  const handover = kindAt<ProductHandover>(handoverIdOf(idea.id), HANDOVER_KIND);
  const gates: Partial<Record<GateMilestone, GateReview>> = {};
  for (const m of DEV_GATES) {
    const g = kindAt<GateReview>(gateIdOf(idea.id, m), GATE_REVIEW_KIND);
    if (g) gates[m] = g;
  }

  const row: ChainRow = {
    ideaId: idea.id,
    ideaCode: idea.code,
    productName: project?.productName || idea.title,
    productCode: project?.productCode || idea.productCode || '',
    entity: idea.entity,
    step: 'Y_TUONG',
    waitingDecision: false,
    stopped: false,
    stopNote: '',
    holder: '',
    dueDate: '',
    overdue: [],
    percent: project ? projectPercent(project) : 0,
    project,
    readiness,
    handover,
    gates,
    idea
  };

  const ideaStage = ideaStageOf(idea);
  if (ideaStage === 'DUNG') {
    return { ...row, step: idea.status === 'REJECTED' ? 'CHU_TRUONG' : 'Y_TUONG', stopped: true, stopNote: idea.rejectReason || idea.stopReason || 'Ý tưởng đã dừng.', holder: '—' };
  }
  if (ideaStage !== 'GO') {
    const deciding = ideaStage === 'CHO_QUYET_DINH';
    return {
      ...row,
      step: deciding || ideaStage === 'BO_SUNG' ? 'CHU_TRUONG' : 'Y_TUONG',
      waitingDecision: deciding,
      holder: deciding ? 'Ban Tổng Giám đốc' : idea.requestedBy || 'Người ghi nhận ý tưởng'
    };
  }
  if (!project) return { ...row, step: 'DU_AN', holder: `${TT_PTSP_NAME} (mở dự án)` };

  // Việc quá hạn của dự án.
  for (const p of project.packages || []) {
    if (packageOverdue(p, today)) row.overdue.push({ kind: 'GOI_VIEC', label: p.name, owner: holderOfPackage(p, ''), dueDate: p.dueDate });
  }
  for (const i of project.issues || []) {
    if (issueOverdue(i, today)) row.overdue.push({ kind: 'VAN_DE', label: `${issueKindLabel(i.kind)}: ${i.text}`, owner: i.ownerName, dueDate: i.dueDate });
  }
  for (const i of readiness?.items || []) {
    if (i.state === 'CHUA_DAT' && i.dueDate && i.dueDate < today) row.overdue.push({ kind: 'DIEU_KIEN', label: i.label, owner: i.ownerName, dueDate: i.dueDate });
  }

  if (project.status === 'APPROVED' && project.closeKind === 'DUNG') {
    return { ...row, step: firstOpenStep(gates, readiness, handover), stopped: true, stopNote: project.closeNote || 'Dự án đã dừng.', holder: '—', overdue: [] };
  }

  for (const m of DEV_GATES) {
    const g = gates[m];
    if (g?.status === 'APPROVED') continue;
    const pkg = packageFor(project, m);
    const waiting = g?.status === 'PENDING_APPROVAL';
    return {
      ...row,
      step: m,
      waitingDecision: waiting,
      holder: waiting ? deciderOf(g?.needsBoard) : holderOfPackage(pkg, project.leadName || TT_PTSP_NAME),
      dueDate: pkg?.dueDate || project.endDate || ''
    };
  }
  if (readiness?.status !== 'APPROVED') {
    const pkg = packageFor(project, 'SAN_SANG');
    const waiting = readiness?.status === 'PENDING_APPROVAL';
    return { ...row, step: 'SAN_SANG', waitingDecision: waiting, holder: waiting ? deciderOf(readiness?.needsBoard) : holderOfPackage(pkg, project.leadName), dueDate: pkg?.dueDate || '' };
  }
  const stage = handover ? handoverStage(handover) : null;
  if (stage !== 'HOAN_TAT') {
    const pkg = packageFor(project, 'CHUYEN_GIAO');
    const holder =
      stage === 'DA_GIAO' ? 'Chi nhánh 1 (xác nhận nhận)' : stage === 'DA_NHAN' ? 'Trưởng Ban Công nghệ (chốt)' : 'Ban Công nghệ (lập / giao phiếu)';
    return { ...row, step: 'CHUYEN_GIAO', waitingDecision: stage === 'DA_NHAN', holder, dueDate: pkg?.dueDate || handover?.handoverDate || '' };
  }
  return { ...row, step: 'DANG_BAN', holder: 'Chi nhánh 1 / Kinh doanh', percent: 100 };
}

function firstOpenStep(gates: Partial<Record<GateMilestone, GateReview>>, readiness?: LaunchReadiness, handover?: ProductHandover): ChainStep {
  for (const m of DEV_GATES) if (gates[m]?.status !== 'APPROVED') return m;
  if (readiness?.status !== 'APPROVED') return 'SAN_SANG';
  return handover && handoverStage(handover) === 'HOAN_TAT' ? 'DANG_BAN' : 'CHUYEN_GIAO';
}

/** Toàn bộ dòng: mọi ý tưởng sản phẩm; dòng đang chạy trước, quá hạn trước. */
export function chainRows(records: readonly AnyRecord[], today: string): ChainRow[] {
  const ideas = records.filter((r) => r?.recordKind === PRODUCT_IDEA_KIND && chainIdOk(r.id)) as unknown as ProductIdea[];
  return ideas
    .map((idea) => chainRowOf(idea, records, today))
    .sort(
      (a, b) =>
        Number(a.stopped) - Number(b.stopped) ||
        Number(a.step === 'DANG_BAN') - Number(b.step === 'DANG_BAN') ||
        b.overdue.length - a.overdue.length ||
        chainStepIndex(b.step) - chainStepIndex(a.step) ||
        a.productName.localeCompare(b.productName, 'vi')
    );
}

/** Số sản phẩm theo bước (dải đầu màn hình). */
export function chainCounts(rows: readonly ChainRow[]): Record<ChainStep, number> {
  const out = Object.fromEntries(CHAIN_STEPS.map((s) => [s.code, 0])) as Record<ChainStep, number>;
  for (const r of rows) if (!r.stopped) out[r.step] += 1;
  return out;
}

