/**
 * Chi nhánh 1: bán sản phẩm rộng rãi ra thị trường trong nước (lưu đồ V10.03, giai đoạn VIII.2).
 *
 * Năm loại hồ sơ, lưu trong `erp_ecn` với `recordKind` riêng như ý tưởng sản phẩm, biên bản chuyển
 * giai đoạn, chi phí đầu vào. firestore.rules hiện có của erp_ecn đã bảo đảm mà không phải thêm rules:
 * - nhân sự nội bộ cùng pháp nhân tạo bản nháp, người tạo ghi đúng uid của mình;
 * - mỗi lần đổi trạng thái thêm đúng một dòng lịch sử, do chính người đổi ghi;
 * - chỉ người có quyền duyệt ECN (Ban Tổng Giám đốc, Trưởng Ban Công nghệ, quản trị) chuyển sang
 *   Đã duyệt / Từ chối; từ chối phải có lý do; hồ sơ đã duyệt thì khóa hẳn.
 * Phân việc chi tiết hơn (ai lập, ai nhận, ai cập nhật lộ trình) mới kiểm ở giao diện.
 *
 * Bản đồ trạng thái:
 * - Chuyển giao sản phẩm: Nháp (Ban CN lập) → Đã giao (chờ CN1 nhận) → CN1 xác nhận đã nhận
 *   → Trưởng Ban CN / Ban TGĐ chốt (Đã duyệt, khóa). Trả lại = Từ chối, mở lại về Nháp để bổ sung.
 * - Kế hoạch kinh doanh: Nháp → Chờ Ban TGĐ duyệt (vào hộp phê duyệt phân hệ 19) → Đã duyệt / Trả lại.
 * - Đại lý / nhà phân phối và chiến dịch: hồ sơ làm việc, luôn ở trạng thái Nháp của ECN để còn sửa
 *   (đã duyệt thì khóa hẳn); trạng thái hợp tác / chiến dịch là trường riêng.
 * - Phản hồi khách: Nháp (CN1 ghi nhận, phân loại) → Đã chuyển Ban CN (Chờ duyệt). Trong lúc chờ, Ban CN
 *   cập nhật lộ trình (Chờ xem xét → Đưa vào lộ trình → Đang phát triển) mà không đổi trạng thái ECN.
 *   Trưởng Ban CN chốt "Đã phát hành" (Đã duyệt) hoặc "Không đưa vào lộ trình" (Từ chối, có lý do).
 */
import type { EcnStatus, StatusEvent } from './qualityLifecycle';
import { canApproveEcn, isAccountActive, isExecutiveUser } from './dutyRoles';
import { isDeptMember } from './extraDepartments';
import { TTPTSP_DEPT } from './ttptsp';
import { orgUnitOfAccount } from './orgStructure';
import type { ERPDepartmentCode } from '../types/erp';
import { productCodeIssue } from '../../functions/src/selfDevProduct';

/** Mã phân hệ trên menu (nhóm Kinh doanh) và trong hộp phê duyệt. */
export const BRANCH1_MODULE = 'CN1';
export const BRANCH1_UNIT_ID = 'mig-chi-nhanh-1';
export const TECH_DEPT = 'KHOI_RD_CONG_NGHE';

export const HANDOVER_KIND = 'CN1_HANDOVER';
export const PLAN_KIND = 'CN1_BIZ_PLAN';
export const PARTNER_KIND = 'CN1_PARTNER';
export const CAMPAIGN_KIND = 'CN1_CAMPAIGN';
export const FEEDBACK_KIND = 'CN1_FEEDBACK';
export const BRANCH1_KINDS = [HANDOVER_KIND, PLAN_KIND, PARTNER_KIND, CAMPAIGN_KIND, FEEDBACK_KIND] as const;
export type Branch1Kind = (typeof BRANCH1_KINDS)[number];

// ---------------------------------------------------------------------------------------------
// Quyền xem / thao tác (giao diện). Quyền ghi thật vẫn do rules của erp_ecn quyết định.
// ---------------------------------------------------------------------------------------------

export type Branch1User = {
  id?: string;
  role: string;
  departmentCode: string;
  departmentName?: string;
  entity?: string;
  status?: string;
  accountKind?: string;
  extraDeptUntil?: unknown;
};

const asDuty = (user: Branch1User) => user as Parameters<typeof isExecutiveUser>[0];

const isStaff = (user: Branch1User | null | undefined): user is Branch1User =>
  Boolean(user) && (!user!.accountKind || user!.accountKind === 'STAFF') && isAccountActive(asDuty(user!));

/** Người thuộc Chi nhánh 1 (nhóm quyền Kinh doanh, tên đơn vị Chi nhánh 1 hoặc tên cũ). */
export function isBranch1Member(user: Branch1User | null | undefined): boolean {
  if (!isStaff(user)) return false;
  return (
    orgUnitOfAccount({
      entity: user.entity,
      departmentCode: user.departmentCode as ERPDepartmentCode,
      departmentName: user.departmentName
    })?.id === BRANCH1_UNIT_ID
  );
}

/** Ban Công nghệ / Trung tâm nghiên cứu PTSP (phòng chính hoặc kiêm nhiệm còn hạn). */
export function isTechMember(user: Branch1User | null | undefined): boolean {
  if (!isStaff(user)) return false;
  const u = user as { departmentCode?: unknown; extraDeptUntil?: unknown };
  return isDeptMember(u, TECH_DEPT) || isDeptMember(u, TTPTSP_DEPT);
}

export function isBoard(user: Branch1User | null | undefined): boolean {
  return isStaff(user) && isExecutiveUser(asDuty(user));
}

/**
 * Ai thấy mục Chi nhánh 1 trên menu: Chi nhánh 1, Ban Tổng Giám đốc (gồm quản trị), và Ban Công nghệ
 * vì lưu đồ giao Ban CN chuyển sản phẩm sang và đưa ý kiến khách vào lộ trình.
 */
export function canOpenBranch1(user: Branch1User | null | undefined): boolean {
  return isBoard(user) || isBranch1Member(user) || isTechMember(user);
}

/** Phân hệ mở thêm cho tài khoản (gộp vào allowedSubsystems). */
export function branch1ExtraSubsystems(user: Branch1User | null | undefined): string[] {
  return canOpenBranch1(user) ? [BRANCH1_MODULE] : [];
}

export const canLeadBranch1Work = (user: Branch1User | null | undefined): boolean => isBoard(user) || isBranch1Member(user);
export const canWriteHandover = (user: Branch1User | null | undefined): boolean => isBoard(user) || isTechMember(user);
export const canUpdateRoadmap = (user: Branch1User | null | undefined): boolean => isBoard(user) || isTechMember(user);
/** Chốt chuyển giao / chốt phản hồi: đúng người rules cho duyệt ECN. */
export const canCloseTechRecord = (user: Branch1User | null | undefined): boolean =>
  isStaff(user) && canApproveEcn(asDuty(user));

// ---------------------------------------------------------------------------------------------
// Kiểu hồ sơ
// ---------------------------------------------------------------------------------------------

interface Branch1Base {
  id: string;
  code: string;
  /** Tên hiển thị; rules giới hạn 300 ký tự. */
  title: string;
  /** Mô tả; rules giới hạn 4000 ký tự. */
  description: string;
  productCode: string;
  status: EcnStatus;
  entity: 'MIG' | 'MVN' | 'MSG';
  requestedBy: string;
  requestedByUid: string;
  ownerUnitId: string;
  history: StatusEvent[];
  rejectReason?: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductHandover extends Branch1Base {
  recordKind: typeof HANDOVER_KIND;
  productName: string;
  version: string;
  /** Tài liệu bán hàng, kỹ thuật: mỗi dòng một tên hoặc đường dẫn. */
  documents: string;
  handoverDate: string;
  deliveredBy: string;
  /** Tổ của Chi nhánh 1 nhận (utils/orgTeams). */
  teamId: string;
  ideaId?: string;
  ideaCode?: string;
  gateReviewId?: string;
  gateReviewCode?: string;
  receivedBy?: string;
  receivedByUid?: string;
  receivedAt?: string;
  receiptNote?: string;
}

export type SalesModel = 'B2C' | 'B2B';

export interface BizPlan extends Branch1Base {
  recordKind: typeof PLAN_KIND;
  productName: string;
  handoverId?: string;
  period: string;
  teamId: string;
  models: SalesModel[];
  /** Kênh bán cụ thể: showroom, sàn TMĐT, đại lý, dự án… */
  channels: string;
  targetQty: number;
  targetRevenueVnd: number;
  retailPriceVnd: number;
  dealerPriceVnd: number;
  promoBudgetVnd: number;
  /** Kế hoạch tìm đối tác phân phối. */
  partnerPlan: string;
}

export type PartnerState = 'TIEM_NANG' | 'DAM_PHAN' | 'HOP_TAC' | 'TAM_DUNG' | 'CHAM_DUT';
export type PartnerType = 'DAI_LY' | 'NHA_PHAN_PHOI' | 'DAI_LY_CAP_2' | 'DOI_TAC_DU_AN';

export interface ChannelPartner extends Branch1Base {
  recordKind: typeof PARTNER_KIND;
  partnerName: string;
  partnerType: PartnerType;
  region: string;
  contactName: string;
  phone: string;
  email: string;
  taxCode: string;
  planId?: string;
  discountPercent: number;
  discountPolicy: string;
  targetRevenueVnd: number;
  contractRef: string;
  partnerState: PartnerState;
  stateLog: StatusEvent[];
}

export type CampaignState = 'KE_HOACH' | 'DANG_CHAY' | 'DA_KET_THUC' | 'HUY';

export interface Campaign extends Branch1Base {
  recordKind: typeof CAMPAIGN_KIND;
  campaignName: string;
  planId?: string;
  channel: string;
  startDate: string;
  endDate: string;
  costVnd: number;
  leads: number;
  orders: number;
  revenueVnd: number;
  resultNote: string;
  campaignState: CampaignState;
}

export type FeedbackCategory = 'LOI_KY_THUAT' | 'TINH_NANG_MOI' | 'TRAI_NGHIEM' | 'GIA_THUONG_MAI' | 'LAP_DAT_DICH_VU' | 'KHAC';
export type FeedbackSeverity = 'THAP' | 'TRUNG_BINH' | 'CAO';
export type FeedbackSource = 'CSKH' | 'BAO_HANH' | 'DAI_LY' | 'KHAO_SAT' | 'TRUC_TIEP' | 'MANG_XA_HOI';
export type RoadmapState = 'CHO_XEM_XET' | 'DUA_VAO_LO_TRINH' | 'DANG_PHAT_TRIEN';

export interface CustomerFeedback extends Branch1Base {
  recordKind: typeof FEEDBACK_KIND;
  customerName: string;
  customerId?: string;
  productName: string;
  category: FeedbackCategory;
  severity: FeedbackSeverity;
  source: FeedbackSource;
  /** Liên kết hồ sơ chăm sóc khách (KD09) nếu phản hồi lấy từ đó. */
  careRecordId?: string;
  careCode?: string;
  csatScore?: number;
  forwardedAt?: string;
  roadmapState?: RoadmapState;
  targetRelease?: string;
  techOwner?: string;
  techNote?: string;
  releasedVersion?: string;
  roadmapLog: StatusEvent[];
}

export type Branch1Record = ProductHandover | BizPlan | ChannelPartner | Campaign | CustomerFeedback;

// ---------------------------------------------------------------------------------------------
// Nhãn
// ---------------------------------------------------------------------------------------------

export const PARTNER_TYPES: Array<{ code: PartnerType; label: string }> = [
  { code: 'NHA_PHAN_PHOI', label: 'Nhà phân phối' },
  { code: 'DAI_LY', label: 'Đại lý cấp 1' },
  { code: 'DAI_LY_CAP_2', label: 'Đại lý cấp 2 / điểm bán' },
  { code: 'DOI_TAC_DU_AN', label: 'Đối tác dự án (B2B)' }
];

export const PARTNER_STATES: Array<{ code: PartnerState; label: string }> = [
  { code: 'TIEM_NANG', label: 'Tiềm năng' },
  { code: 'DAM_PHAN', label: 'Đang đàm phán' },
  { code: 'HOP_TAC', label: 'Đang hợp tác' },
  { code: 'TAM_DUNG', label: 'Tạm dừng' },
  { code: 'CHAM_DUT', label: 'Chấm dứt' }
];

export const CAMPAIGN_STATES: Array<{ code: CampaignState; label: string }> = [
  { code: 'KE_HOACH', label: 'Kế hoạch' },
  { code: 'DANG_CHAY', label: 'Đang chạy' },
  { code: 'DA_KET_THUC', label: 'Đã kết thúc' },
  { code: 'HUY', label: 'Hủy' }
];

export const CAMPAIGN_CHANNELS = [
  'Facebook / Zalo',
  'Google / YouTube',
  'Sàn TMĐT (Shopee, Lazada, TikTok Shop)',
  'Hội chợ, triển lãm',
  'Hội thảo, demo tại đại lý',
  'Báo chí, PR',
  'Khác'
];

export const FEEDBACK_CATEGORIES: Array<{ code: FeedbackCategory; label: string }> = [
  { code: 'LOI_KY_THUAT', label: 'Lỗi kỹ thuật' },
  { code: 'TINH_NANG_MOI', label: 'Đề xuất tính năng' },
  { code: 'TRAI_NGHIEM', label: 'Trải nghiệm sử dụng' },
  { code: 'GIA_THUONG_MAI', label: 'Giá, chính sách bán' },
  { code: 'LAP_DAT_DICH_VU', label: 'Lắp đặt, dịch vụ' },
  { code: 'KHAC', label: 'Khác' }
];

export const FEEDBACK_SEVERITIES: Array<{ code: FeedbackSeverity; label: string }> = [
  { code: 'CAO', label: 'Cao' },
  { code: 'TRUNG_BINH', label: 'Trung bình' },
  { code: 'THAP', label: 'Thấp' }
];

export const FEEDBACK_SOURCES: Array<{ code: FeedbackSource; label: string }> = [
  { code: 'CSKH', label: 'Chăm sóc khách hàng (KD09)' },
  { code: 'BAO_HANH', label: 'Bảo hành' },
  { code: 'DAI_LY', label: 'Đại lý, nhà phân phối' },
  { code: 'KHAO_SAT', label: 'Khảo sát' },
  { code: 'TRUC_TIEP', label: 'Khách gọi / gặp trực tiếp' },
  { code: 'MANG_XA_HOI', label: 'Mạng xã hội, sàn TMĐT' }
];

export const ROADMAP_STATES: Array<{ code: RoadmapState; label: string }> = [
  { code: 'CHO_XEM_XET', label: 'Ban CN chờ xem xét' },
  { code: 'DUA_VAO_LO_TRINH', label: 'Đã đưa vào lộ trình' },
  { code: 'DANG_PHAT_TRIEN', label: 'Đang phát triển' }
];

const labelOf = <T extends string>(list: Array<{ code: T; label: string }>, code: unknown): string =>
  list.find((item) => item.code === code)?.label || String(code || '');

export const partnerTypeLabel = (code: unknown) => labelOf(PARTNER_TYPES, code);
export const partnerStateLabel = (code: unknown) => labelOf(PARTNER_STATES, code);
export const campaignStateLabel = (code: unknown) => labelOf(CAMPAIGN_STATES, code);
export const feedbackCategoryLabel = (code: unknown) => labelOf(FEEDBACK_CATEGORIES, code);
export const feedbackSeverityLabel = (code: unknown) => labelOf(FEEDBACK_SEVERITIES, code);
export const feedbackSourceLabel = (code: unknown) => labelOf(FEEDBACK_SOURCES, code);
export const roadmapStateLabel = (code: unknown) => labelOf(ROADMAP_STATES, code);

// ---------------------------------------------------------------------------------------------
// Tiện ích chung
// ---------------------------------------------------------------------------------------------

export const isBranch1Record = (item: unknown): item is Branch1Record =>
  Boolean(item) && (BRANCH1_KINDS as readonly string[]).includes(String((item as { recordKind?: unknown }).recordKind));

export const ofKind = <K extends Branch1Kind>(items: readonly unknown[], kind: K) =>
  items.filter((item) => (item as { recordKind?: unknown })?.recordKind === kind) as Array<Extract<Branch1Record, { recordKind: K }>>;

const CODE_PREFIX: Record<Branch1Kind, string> = {
  [HANDOVER_KIND]: 'CGSP',
  [PLAN_KIND]: 'KHKD',
  [PARTNER_KIND]: 'DLPP',
  [CAMPAIGN_KIND]: 'CDQB',
  [FEEDBACK_KIND]: 'PHKH'
};

const ID_PREFIX: Record<Branch1Kind, string> = {
  [HANDOVER_KIND]: 'cn1-cg',
  [PLAN_KIND]: 'cn1-kh',
  [PARTNER_KIND]: 'cn1-dl',
  [CAMPAIGN_KIND]: 'cn1-cd',
  [FEEDBACK_KIND]: 'cn1-ph'
};

/** Mã và id cho hồ sơ mới. `salt` để hai hồ sơ tạo cùng mili giây không trùng. */
export function branch1Ids(kind: Branch1Kind, now: Date, salt = ''): { id: string; code: string } {
  const stamp = now.getTime();
  const tail = `${String(stamp).slice(-6)}${salt ? `-${salt}` : ''}`;
  return {
    id: `${ID_PREFIX[kind]}-${stamp}${salt ? `-${salt}` : ''}`,
    code: `${CODE_PREFIX[kind]}-${now.getFullYear()}-${tail}`.slice(0, 64)
  };
}

export type Actor = { by: string; byUid: string; at?: string };

const event = (ctx: Actor, from: string, to: string, comment = ''): StatusEvent => ({
  at: ctx.at || new Date().toISOString(),
  by: ctx.by,
  byUid: ctx.byUid,
  from,
  to,
  comment: comment.trim()
});

/** Khung chung cho hồ sơ mới: trạng thái Nháp, một dòng lịch sử của chính người tạo (rules bắt buộc). */
export function newBase(
  kind: Branch1Kind,
  input: { title: string; description: string; entity: 'MIG' | 'MVN' | 'MSG'; salt?: string },
  ctx: Actor,
  comment: string
) {
  const at = ctx.at || new Date().toISOString();
  const { id, code } = branch1Ids(kind, new Date(at), input.salt);
  return {
    id,
    code,
    recordKind: kind,
    title: input.title.trim().slice(0, 300),
    description: input.description.trim().slice(0, 4000),
    productCode: '',
    status: 'DRAFT' as EcnStatus,
    entity: input.entity,
    requestedBy: ctx.by,
    requestedByUid: ctx.byUid,
    ownerUnitId: BRANCH1_UNIT_ID,
    history: [event({ ...ctx, at }, '', 'DRAFT', comment)],
    createdAt: at,
    updatedAt: at
  };
}

/** Đổi trạng thái ECN: thêm đúng một dòng lịch sử như rules erp_ecn yêu cầu. */
export function withStatus<T extends Branch1Record>(record: T, to: EcnStatus, ctx: Actor, comment = '', extra: Partial<T> = {}): T {
  const at = ctx.at || new Date().toISOString();
  return {
    ...record,
    ...extra,
    status: to,
    history: [...(record.history || []), event({ ...ctx, at }, record.status, to, comment)].slice(-40),
    updatedAt: at
  };
}

/** Sửa nội dung, giữ nguyên trạng thái và lịch sử (rules: cùng status thì history giữ nguyên độ dài). */
export function withEdits<T extends Branch1Record>(record: T, extra: Partial<T>, at = new Date().toISOString()): T {
  return { ...record, ...extra, status: record.status, history: record.history, updatedAt: at };
}

/** Người quyết định gần nhất (kể cả quyết định từ hộp phê duyệt, chỉ ghi dòng history). */
export function lastDecision(record: Pick<Branch1Record, 'status' | 'history' | 'rejectReason'>): { by: string; at: string; note: string } | null {
  if (record.status !== 'APPROVED' && record.status !== 'REJECTED') return null;
  const last = [...(record.history || [])].reverse().find((e) => e.to === record.status);
  if (!last) return null;
  return { by: last.by, at: last.at, note: record.status === 'REJECTED' ? record.rejectReason || last.comment || '' : last.comment || '' };
}

const text = (value: unknown) => String(value ?? '').trim();
const positive = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0;
const nonNegative = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Số nhập tay: bỏ dấu chấm/phẩy/khoảng trắng ngăn cách hàng nghìn. Rỗng hoặc sai thì 0. */
export function parseAmount(raw: unknown): number {
  const cleaned = String(raw ?? '').replace(/[.,\s₫đ]/gi, '');
  if (!/^\d{1,15}$/.test(cleaned)) return 0;
  return Number(cleaned);
}

export const formatVnd = (value: number): string =>
  Number.isFinite(value) ? `${Math.round(value).toLocaleString('vi-VN')} ₫` : '—';

// ---------------------------------------------------------------------------------------------
// 1. Tiếp nhận sản phẩm từ Ban Công nghệ
// ---------------------------------------------------------------------------------------------

export type HandoverStage = 'NHAP' | 'DA_GIAO' | 'DA_NHAN' | 'HOAN_TAT' | 'TRA_LAI';

export const HANDOVER_STAGES: Array<{ code: HandoverStage; label: string }> = [
  { code: 'NHAP', label: 'Ban CN đang lập' },
  { code: 'DA_GIAO', label: 'Đã giao, chờ CN1 nhận' },
  { code: 'DA_NHAN', label: 'CN1 đã nhận, chờ chốt' },
  { code: 'HOAN_TAT', label: 'Hoàn tất chuyển giao' },
  { code: 'TRA_LAI', label: 'Trả lại Ban CN bổ sung' }
];
export const handoverStageLabel = (code: unknown) => labelOf(HANDOVER_STAGES, code);

export function handoverStage(record: Pick<ProductHandover, 'status' | 'receivedAt'>): HandoverStage {
  if (record.status === 'APPROVED') return 'HOAN_TAT';
  if (record.status === 'REJECTED') return 'TRA_LAI';
  if (record.status === 'PENDING_APPROVAL') return record.receivedAt ? 'DA_NHAN' : 'DA_GIAO';
  return 'NHAP';
}

export function handoverIssue(input: Partial<ProductHandover>): string | null {
  if (!text(input.productName)) return 'Cần nhập tên sản phẩm chuyển giao.';
  if (!text(input.version)) return 'Cần ghi phiên bản (phần cứng / firmware / dịch vụ).';
  // Mã sản phẩm để hợp đồng "Sản phẩm tự phát triển, phân phối" chọn được và kho xuất đúng hàng (selfDevProduct.ts).
  const codeIssue = productCodeIssue(input.productCode);
  if (codeIssue) return codeIssue;
  if (!text(input.documents)) return 'Cần liệt kê tài liệu bàn giao (bán hàng, kỹ thuật, hướng dẫn).';
  if (!text(input.handoverDate)) return 'Cần chọn ngày chuyển giao.';
  return null;
}

export const handoverTitle = (productName: string, version: string) =>
  `Chuyển giao sản phẩm ${productName.trim()}${version.trim() ? ` (${version.trim()})` : ''} sang Chi nhánh 1`.slice(0, 300);

export type Move = { ok: true } | { ok: false; reason: string };

/** Ban CN giao hồ sơ (Nháp → Đã giao). */
export function checkDeliverHandover(record: ProductHandover, user: Branch1User | null): Move {
  if (record.status !== 'DRAFT') return { ok: false, reason: 'Chỉ giao hồ sơ đang ở bản nháp.' };
  if (!canWriteHandover(user)) return { ok: false, reason: 'Chỉ Ban Công nghệ hoặc Ban Tổng Giám đốc giao sản phẩm.' };
  const issue = handoverIssue(record);
  return issue ? { ok: false, reason: issue } : { ok: true };
}

/** Chi nhánh 1 xác nhận đã nhận (ghi trên hồ sơ đang ở Đã giao, không đổi trạng thái ECN). */
export function checkReceiveHandover(record: ProductHandover, user: Branch1User | null): Move {
  if (handoverStage(record) !== 'DA_GIAO') return { ok: false, reason: 'Chỉ xác nhận nhận khi hồ sơ đã giao và chưa nhận.' };
  if (!canLeadBranch1Work(user)) return { ok: false, reason: 'Chỉ Chi nhánh 1 (hoặc Ban Tổng Giám đốc) xác nhận nhận sản phẩm.' };
  return { ok: true };
}

export function receiveHandover(record: ProductHandover, ctx: Actor, note: string): ProductHandover {
  const at = ctx.at || new Date().toISOString();
  return withEdits(record, { receivedBy: ctx.by, receivedByUid: ctx.byUid, receivedAt: at, receiptNote: note.trim().slice(0, 2000) }, at);
}

/** Chốt chuyển giao (Đã duyệt, khóa) hoặc trả lại (Từ chối, có lý do). */
export function checkCloseHandover(record: ProductHandover, user: Branch1User | null, to: 'APPROVED' | 'REJECTED', reason = ''): Move {
  if (record.status !== 'PENDING_APPROVAL') return { ok: false, reason: 'Hồ sơ chưa được giao.' };
  if (!canCloseTechRecord(user)) return { ok: false, reason: 'Chỉ Trưởng Ban Công nghệ hoặc Ban Tổng Giám đốc chốt hồ sơ chuyển giao.' };
  if (to === 'APPROVED' && !record.receivedAt) return { ok: false, reason: 'Chi nhánh 1 chưa xác nhận đã nhận sản phẩm.' };
  if (to === 'REJECTED' && !reason.trim()) return { ok: false, reason: 'Cần ghi lý do trả lại.' };
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// 2. Kế hoạch kinh doanh theo sản phẩm
// ---------------------------------------------------------------------------------------------

export type PlanStage = 'NHAP' | 'CHO_DUYET' | 'DA_DUYET' | 'TRA_LAI';
export const PLAN_STAGES: Array<{ code: PlanStage; label: string }> = [
  { code: 'NHAP', label: 'Đang lập' },
  { code: 'CHO_DUYET', label: 'Chờ Ban TGĐ duyệt' },
  { code: 'DA_DUYET', label: 'Đã duyệt' },
  { code: 'TRA_LAI', label: 'Trả lại bổ sung' }
];
export const planStageLabel = (code: unknown) => labelOf(PLAN_STAGES, code);

export function planStage(record: Pick<BizPlan, 'status'>): PlanStage {
  if (record.status === 'APPROVED') return 'DA_DUYET';
  if (record.status === 'REJECTED') return 'TRA_LAI';
  if (record.status === 'PENDING_APPROVAL') return 'CHO_DUYET';
  return 'NHAP';
}

/** Chiết khấu đại lý suy ra từ giá bán lẻ và giá đại lý (%, làm tròn 1 chữ số). Không đủ số liệu: null. */
export function dealerDiscountPercent(plan: Pick<BizPlan, 'retailPriceVnd' | 'dealerPriceVnd'>): number | null {
  if (!positive(plan.retailPriceVnd) || !positive(plan.dealerPriceVnd)) return null;
  if (plan.dealerPriceVnd > plan.retailPriceVnd) return null;
  return Math.round(((plan.retailPriceVnd - plan.dealerPriceVnd) / plan.retailPriceVnd) * 1000) / 10;
}

/** Điều kiện trình Ban TGĐ. */
export function planIssue(plan: Partial<BizPlan>): string | null {
  if (!text(plan.productName)) return 'Cần chọn hoặc nhập sản phẩm.';
  if (!text(plan.period)) return 'Cần ghi kỳ kế hoạch (năm, quý hoặc tháng).';
  if (!plan.models || plan.models.length === 0) return 'Cần chọn mô hình kinh doanh B2C và/hoặc B2B.';
  if (!positive(plan.targetRevenueVnd)) return 'Cần nhập mục tiêu doanh số (đồng) lớn hơn 0.';
  if (!positive(plan.retailPriceVnd)) return 'Cần nhập giá bán lẻ.';
  if (!nonNegative(plan.dealerPriceVnd)) return 'Giá đại lý không hợp lệ.';
  if ((plan.dealerPriceVnd || 0) > (plan.retailPriceVnd || 0)) return 'Giá đại lý không được cao hơn giá bán lẻ.';
  if (plan.models.includes('B2B') && !positive(plan.dealerPriceVnd)) return 'Kế hoạch có kênh B2B / đại lý thì cần giá đại lý.';
  if (!nonNegative(plan.promoBudgetVnd)) return 'Ngân sách quảng bá không hợp lệ.';
  if (!text(plan.channels)) return 'Cần ghi kênh bán cụ thể.';
  return null;
}

export const planTitle = (productName: string, period: string) =>
  `Kế hoạch kinh doanh ${productName.trim()} – ${period.trim()}`.slice(0, 300);

export function checkSubmitPlan(plan: BizPlan, user: Branch1User | null): Move {
  if (plan.status !== 'DRAFT') return { ok: false, reason: 'Chỉ trình kế hoạch đang ở bản nháp.' };
  if (!canLeadBranch1Work(user)) return { ok: false, reason: 'Chỉ Chi nhánh 1 lập và trình kế hoạch kinh doanh.' };
  const issue = planIssue(plan);
  return issue ? { ok: false, reason: issue } : { ok: true };
}

/** Ban TGĐ quyết định; người trình không tự duyệt kế hoạch của mình (giống hộp phê duyệt). */
export function checkDecidePlan(plan: BizPlan, user: Branch1User | null, actorUid: string, to: 'APPROVED' | 'REJECTED', reason = ''): Move {
  if (plan.status !== 'PENDING_APPROVAL') return { ok: false, reason: 'Kế hoạch không ở trạng thái chờ duyệt.' };
  if (!isBoard(user)) return { ok: false, reason: 'Chỉ Ban Tổng Giám đốc duyệt kế hoạch kinh doanh.' };
  if (actorUid && plan.requestedByUid === actorUid) return { ok: false, reason: 'Người lập không tự duyệt kế hoạch của mình.' };
  if (to === 'REJECTED' && !reason.trim()) return { ok: false, reason: 'Cần ghi nội dung phải bổ sung.' };
  return { ok: true };
}

export interface PlanProgress {
  spentVnd: number;
  budgetUsedPercent: number | null;
  revenueVnd: number;
  revenuePercent: number | null;
  leads: number;
  orders: number;
  activePartners: number;
  overBudget: boolean;
}

/** Theo dõi thực hiện kế hoạch: chi phí chiến dịch so ngân sách, doanh số chiến dịch so mục tiêu, số đại lý. */
export function planProgress(
  plan: Pick<BizPlan, 'id' | 'promoBudgetVnd' | 'targetRevenueVnd'>,
  campaigns: ReadonlyArray<Pick<Campaign, 'planId' | 'costVnd' | 'revenueVnd' | 'leads' | 'orders' | 'campaignState'>>,
  partners: ReadonlyArray<Pick<ChannelPartner, 'planId' | 'partnerState'>> = []
): PlanProgress {
  const mine = campaigns.filter((c) => c.planId === plan.id && c.campaignState !== 'HUY');
  const spentVnd = mine.reduce((sum, c) => sum + (nonNegative(c.costVnd) ? c.costVnd : 0), 0);
  const revenueVnd = mine.reduce((sum, c) => sum + (nonNegative(c.revenueVnd) ? c.revenueVnd : 0), 0);
  const pct = (part: number, whole: number) => (positive(whole) ? Math.round((part / whole) * 1000) / 10 : null);
  return {
    spentVnd,
    budgetUsedPercent: pct(spentVnd, plan.promoBudgetVnd),
    revenueVnd,
    revenuePercent: pct(revenueVnd, plan.targetRevenueVnd),
    leads: mine.reduce((sum, c) => sum + (nonNegative(c.leads) ? c.leads : 0), 0),
    orders: mine.reduce((sum, c) => sum + (nonNegative(c.orders) ? c.orders : 0), 0),
    activePartners: partners.filter((p) => p.planId === plan.id && p.partnerState === 'HOP_TAC').length,
    overBudget: positive(plan.promoBudgetVnd) ? spentVnd > plan.promoBudgetVnd : spentVnd > 0
  };
}

// ---------------------------------------------------------------------------------------------
// 3. Đối tác phân phối và chiến dịch quảng bá
// ---------------------------------------------------------------------------------------------

export function partnerIssue(p: Partial<ChannelPartner>): string | null {
  if (!text(p.partnerName)) return 'Cần nhập tên đại lý / nhà phân phối.';
  if (!text(p.region)) return 'Cần ghi khu vực phụ trách.';
  if (!(typeof p.discountPercent === 'number' && p.discountPercent >= 0 && p.discountPercent <= 100)) {
    return 'Chiết khấu phải từ 0 đến 100%.';
  }
  return null;
}

/**
 * Chiết khấu của đối tác cao hơn chiết khấu đại lý trong kế hoạch đã duyệt thì cảnh báo: phải xin Ban TGĐ
 * đồng ý trước khi ký (lưu đồ: chính sách giá, chiết khấu do Ban TGĐ quyết).
 */
export function partnerDiscountWarning(
  partner: Pick<ChannelPartner, 'discountPercent'>,
  plan: (Pick<BizPlan, 'retailPriceVnd' | 'dealerPriceVnd' | 'status'> & { code?: string }) | undefined
): string | null {
  if (!plan) return null;
  const allowed = dealerDiscountPercent(plan);
  if (allowed === null) return null;
  if (partner.discountPercent > allowed) {
    const approved = plan.status === 'APPROVED' ? 'đã duyệt' : 'chưa duyệt';
    return `Chiết khấu ${partner.discountPercent}% cao hơn mức đại lý ${allowed}% của kế hoạch ${plan.code || ''} (${approved}). Cần Ban TGĐ đồng ý trước khi ký.`.replace('  ', ' ');
  }
  return null;
}

export function moveablePartnerStates(from: PartnerState): PartnerState[] {
  switch (from) {
    case 'TIEM_NANG':
      return ['DAM_PHAN', 'CHAM_DUT'];
    case 'DAM_PHAN':
      return ['HOP_TAC', 'TIEM_NANG', 'CHAM_DUT'];
    case 'HOP_TAC':
      return ['TAM_DUNG', 'CHAM_DUT'];
    case 'TAM_DUNG':
      return ['HOP_TAC', 'CHAM_DUT'];
    default:
      return [];
  }
}

/** Đổi trạng thái hợp tác; chuyển sang Đang hợp tác phải có hợp đồng / thỏa thuận; tạm dừng, chấm dứt phải có lý do. */
export function checkPartnerState(p: ChannelPartner, to: PartnerState, comment: string): Move {
  if (!moveablePartnerStates(p.partnerState).includes(to)) return { ok: false, reason: 'Không chuyển được sang trạng thái này.' };
  if (to === 'HOP_TAC' && !text(p.contractRef)) return { ok: false, reason: 'Cần ghi số hợp đồng đại lý / thỏa thuận trước khi chuyển sang Đang hợp tác.' };
  if ((to === 'TAM_DUNG' || to === 'CHAM_DUT') && !comment.trim()) return { ok: false, reason: 'Cần ghi lý do.' };
  return { ok: true };
}

export function applyPartnerState(p: ChannelPartner, to: PartnerState, ctx: Actor, comment: string): ChannelPartner {
  const at = ctx.at || new Date().toISOString();
  return withEdits(p, { partnerState: to, stateLog: [...(p.stateLog || []), event({ ...ctx, at }, p.partnerState, to, comment)].slice(-40) }, at);
}

export function campaignIssue(c: Partial<Campaign>): string | null {
  if (!text(c.campaignName)) return 'Cần nhập tên chiến dịch.';
  if (!text(c.channel)) return 'Cần chọn kênh quảng bá.';
  if (!text(c.startDate) || !text(c.endDate)) return 'Cần chọn thời gian bắt đầu và kết thúc.';
  if (String(c.startDate) > String(c.endDate)) return 'Ngày kết thúc phải sau ngày bắt đầu.';
  if (!nonNegative(c.costVnd)) return 'Chi phí không hợp lệ.';
  return null;
}

/** Kết thúc chiến dịch phải ghi kết quả. */
export function checkCampaignState(c: Campaign, to: CampaignState): Move {
  if (c.campaignState === 'DA_KET_THUC' || c.campaignState === 'HUY') return { ok: false, reason: 'Chiến dịch đã đóng.' };
  if (to === 'DA_KET_THUC' && !text(c.resultNote) && !(c.leads > 0) && !(c.orders > 0)) {
    return { ok: false, reason: 'Cần ghi kết quả (khách tiềm năng, đơn hàng hoặc nhận xét) trước khi kết thúc.' };
  }
  return { ok: true };
}

export function campaignMetrics(c: Pick<Campaign, 'costVnd' | 'leads' | 'orders' | 'revenueVnd'>): {
  costPerLead: number | null;
  conversionPercent: number | null;
  roas: number | null;
} {
  return {
    costPerLead: c.leads > 0 ? Math.round(c.costVnd / c.leads) : null,
    conversionPercent: c.leads > 0 ? Math.round((c.orders / c.leads) * 1000) / 10 : null,
    roas: c.costVnd > 0 ? Math.round((c.revenueVnd / c.costVnd) * 100) / 100 : null
  };
}

// ---------------------------------------------------------------------------------------------
// 4. Phản hồi khách và lộ trình sản phẩm
// ---------------------------------------------------------------------------------------------

export type FeedbackStage = 'GHI_NHAN' | RoadmapState | 'DA_PHAT_HANH' | 'KHONG_DUA_VAO';
export const FEEDBACK_STAGES: Array<{ code: FeedbackStage; label: string }> = [
  { code: 'GHI_NHAN', label: 'CN1 ghi nhận' },
  ...ROADMAP_STATES,
  { code: 'DA_PHAT_HANH', label: 'Đã phát hành' },
  { code: 'KHONG_DUA_VAO', label: 'Không đưa vào lộ trình' }
];
export const feedbackStageLabel = (code: unknown) => labelOf(FEEDBACK_STAGES, code);

export function feedbackStage(record: Pick<CustomerFeedback, 'status' | 'roadmapState'>): FeedbackStage {
  if (record.status === 'APPROVED') return 'DA_PHAT_HANH';
  if (record.status === 'REJECTED') return 'KHONG_DUA_VAO';
  if (record.status === 'PENDING_APPROVAL') return record.roadmapState || 'CHO_XEM_XET';
  return 'GHI_NHAN';
}

export function feedbackIssue(f: Partial<CustomerFeedback>): string | null {
  if (!text(f.productName)) return 'Cần ghi sản phẩm được phản hồi.';
  if (!text(f.description)) return 'Cần ghi nội dung phản hồi của khách.';
  if (!FEEDBACK_CATEGORIES.some((c) => c.code === f.category)) return 'Cần phân loại phản hồi.';
  return null;
}

export const feedbackTitle = (productName: string, category: FeedbackCategory, customerName: string) =>
  `Phản hồi ${feedbackCategoryLabel(category).toLowerCase()} – ${productName.trim()}${customerName.trim() ? ` – ${customerName.trim()}` : ''}`.slice(0, 300);

/** CN1 chuyển phản hồi cho Ban Công nghệ (Nháp → Chờ duyệt). */
export function checkForwardFeedback(f: CustomerFeedback, user: Branch1User | null): Move {
  if (f.status !== 'DRAFT') return { ok: false, reason: 'Phản hồi đã chuyển Ban Công nghệ.' };
  if (!canLeadBranch1Work(user)) return { ok: false, reason: 'Chỉ Chi nhánh 1 chuyển phản hồi sang Ban Công nghệ.' };
  const issue = feedbackIssue(f);
  return issue ? { ok: false, reason: issue } : { ok: true };
}

export function forwardFeedback(f: CustomerFeedback, ctx: Actor, comment = ''): CustomerFeedback {
  const at = ctx.at || new Date().toISOString();
  return withStatus(f, 'PENDING_APPROVAL', { ...ctx, at }, comment || 'Chuyển Ban Công nghệ xem xét đưa vào lộ trình', {
    forwardedAt: at,
    roadmapState: 'CHO_XEM_XET'
  });
}

/** Ban CN cập nhật lộ trình khi phản hồi đang ở Ban CN (không đổi trạng thái ECN). */
export function checkRoadmapUpdate(f: CustomerFeedback, user: Branch1User | null, to: RoadmapState, targetRelease: string): Move {
  if (f.status !== 'PENDING_APPROVAL') return { ok: false, reason: 'Phản hồi chưa chuyển Ban Công nghệ hoặc đã chốt.' };
  if (!canUpdateRoadmap(user)) return { ok: false, reason: 'Chỉ Ban Công nghệ cập nhật lộ trình.' };
  if ((to === 'DUA_VAO_LO_TRINH' || to === 'DANG_PHAT_TRIEN') && !targetRelease.trim()) {
    return { ok: false, reason: 'Cần ghi phiên bản hoặc mốc dự kiến (ví dụ: v2.1 – Quý 2/2027).' };
  }
  return { ok: true };
}

export function updateRoadmap(
  f: CustomerFeedback,
  to: RoadmapState,
  ctx: Actor,
  fields: { targetRelease: string; techOwner: string; techNote: string }
): CustomerFeedback {
  const at = ctx.at || new Date().toISOString();
  const from = f.roadmapState || 'CHO_XEM_XET';
  return withEdits(
    f,
    {
      roadmapState: to,
      targetRelease: fields.targetRelease.trim().slice(0, 200),
      techOwner: fields.techOwner.trim().slice(0, 200),
      techNote: fields.techNote.trim().slice(0, 2000),
      roadmapLog: [...(f.roadmapLog || []), event({ ...ctx, at }, from, to, fields.techNote)].slice(-40)
    },
    at
  );
}

/** Chốt: Đã phát hành (ghi phiên bản) hoặc Không đưa vào lộ trình (lý do). */
export function checkCloseFeedback(f: CustomerFeedback, user: Branch1User | null, to: 'APPROVED' | 'REJECTED', note: string): Move {
  if (f.status !== 'PENDING_APPROVAL') return { ok: false, reason: 'Phản hồi không ở Ban Công nghệ.' };
  if (!canCloseTechRecord(user)) return { ok: false, reason: 'Chỉ Trưởng Ban Công nghệ hoặc Ban Tổng Giám đốc chốt.' };
  if (to === 'APPROVED' && f.roadmapState !== 'DANG_PHAT_TRIEN' && f.roadmapState !== 'DUA_VAO_LO_TRINH') {
    return { ok: false, reason: 'Phải đưa vào lộ trình trước khi chốt đã phát hành.' };
  }
  if (!note.trim()) return { ok: false, reason: to === 'APPROVED' ? 'Cần ghi phiên bản đã phát hành.' : 'Cần ghi lý do không đưa vào lộ trình.' };
  return { ok: true };
}

type CareLike = {
  id: string;
  code?: string;
  customerId?: string;
  customerName?: string;
  careType?: string;
  type?: string;
  title?: string;
  csatScore?: number;
  feedbackSummary?: string;
  feedback?: string;
  careDate?: string;
  entity?: string;
};

/** Mức độ suy từ điểm hài lòng: 1–2 cao, 3 trung bình, còn lại thấp. */
export function severityFromCsat(score: unknown): FeedbackSeverity {
  if (typeof score !== 'number') return 'TRUNG_BINH';
  if (score <= 2) return 'CAO';
  if (score <= 3) return 'TRUNG_BINH';
  return 'THAP';
}

const careText = (care: CareLike) => text(care.feedbackSummary) || text(care.feedback);

/**
 * Hồ sơ chăm sóc (KD09) đáng chuyển thành phản hồi sản phẩm: khiếu nại, hoặc CSAT ≤ 3, có nội dung phản hồi,
 * và chưa có phản hồi nào liên kết.
 */
export function careCandidates(care: readonly CareLike[], feedbacks: ReadonlyArray<Pick<CustomerFeedback, 'careRecordId'>>): CareLike[] {
  const linked = new Set(feedbacks.map((f) => f.careRecordId).filter(Boolean));
  return care
    .filter((c) => !linked.has(c.id))
    .filter((c) => {
      const kind = c.careType || c.type || '';
      const lowScore = typeof c.csatScore === 'number' && c.csatScore <= 3;
      return (kind === 'COMPLAINT' || lowScore) && Boolean(careText(c) || text(c.title));
    })
    .sort((a, b) => String(b.careDate || '').localeCompare(String(a.careDate || '')));
}

/** Gợi ý điền form phản hồi từ hồ sơ chăm sóc. */
export function feedbackDraftFromCare(care: CareLike): {
  customerName: string;
  customerId: string;
  content: string;
  source: FeedbackSource;
  severity: FeedbackSeverity;
  category: FeedbackCategory;
  careRecordId: string;
  careCode: string;
  csatScore?: number;
} {
  const kind = care.careType || care.type || '';
  return {
    customerName: text(care.customerName),
    customerId: text(care.customerId),
    content: careText(care) || text(care.title),
    source: 'CSKH',
    severity: kind === 'COMPLAINT' ? 'CAO' : severityFromCsat(care.csatScore),
    category: 'KHAC',
    careRecordId: care.id,
    careCode: text(care.code),
    ...(typeof care.csatScore === 'number' ? { csatScore: care.csatScore } : {})
  };
}

/** Tổng hợp phản hồi theo sản phẩm × nhóm vấn đề để thấy xu hướng lỗi / nhu cầu. */
export function feedbackByProduct(
  feedbacks: ReadonlyArray<Pick<CustomerFeedback, 'productName' | 'category' | 'severity' | 'status'>>
): Array<{ productName: string; total: number; high: number; open: number; byCategory: Partial<Record<FeedbackCategory, number>> }> {
  const map = new Map<string, { productName: string; total: number; high: number; open: number; byCategory: Partial<Record<FeedbackCategory, number>> }>();
  for (const f of feedbacks) {
    const key = text(f.productName) || '(chưa ghi sản phẩm)';
    const row = map.get(key) || { productName: key, total: 0, high: 0, open: 0, byCategory: {} };
    row.total += 1;
    if (f.severity === 'CAO') row.high += 1;
    if (f.status === 'DRAFT' || f.status === 'PENDING_APPROVAL') row.open += 1;
    row.byCategory[f.category] = (row.byCategory[f.category] || 0) + 1;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.productName.localeCompare(b.productName));
}

// ---------------------------------------------------------------------------------------------
// Lưu đồ VIII.2: số hồ sơ đang ở từng bước
// ---------------------------------------------------------------------------------------------

export interface FlowStep {
  key: 'TIEP_NHAN' | 'KE_HOACH' | 'DUYET' | 'DOI_TAC' | 'QUANG_BA' | 'PHAN_HOI' | 'LO_TRINH';
  who: string;
  label: string;
  /** Số hồ sơ đang chờ việc ở bước này. */
  waiting: number;
  /** Số hồ sơ đã qua / đang chạy. */
  done: number;
  tab: 'handover' | 'plan' | 'market' | 'feedback';
}

export function branch1Flow(records: readonly unknown[]): FlowStep[] {
  const handovers = ofKind(records, HANDOVER_KIND);
  const plans = ofKind(records, PLAN_KIND);
  const partners = ofKind(records, PARTNER_KIND);
  const campaigns = ofKind(records, CAMPAIGN_KIND);
  const feedbacks = ofKind(records, FEEDBACK_KIND);
  const hs = handovers.map(handoverStage);
  const ps = plans.map(planStage);
  const fs = feedbacks.map(feedbackStage);
  const count = <T>(list: T[], ...values: T[]) => list.filter((v) => values.includes(v)).length;
  return [
    { key: 'TIEP_NHAN', who: 'Ban CN → CN1', label: 'Tiếp nhận sản phẩm', waiting: count(hs, 'NHAP', 'DA_GIAO', 'DA_NHAN', 'TRA_LAI'), done: count(hs, 'HOAN_TAT'), tab: 'handover' },
    { key: 'KE_HOACH', who: 'CN1', label: 'Lập kế hoạch, mô hình B2C/B2B', waiting: count(ps, 'NHAP', 'TRA_LAI'), done: ps.length - count(ps, 'NHAP', 'TRA_LAI'), tab: 'plan' },
    { key: 'DUYET', who: 'Ban TGĐ', label: 'Duyệt kế hoạch', waiting: count(ps, 'CHO_DUYET'), done: count(ps, 'DA_DUYET'), tab: 'plan' },
    {
      key: 'DOI_TAC',
      who: 'CN1',
      label: 'Tìm đối tác phân phối',
      waiting: partners.filter((p) => p.partnerState === 'TIEM_NANG' || p.partnerState === 'DAM_PHAN').length,
      done: partners.filter((p) => p.partnerState === 'HOP_TAC').length,
      tab: 'market'
    },
    {
      key: 'QUANG_BA',
      who: 'CN1',
      label: 'Quảng bá, marketing',
      waiting: campaigns.filter((c) => c.campaignState === 'KE_HOACH' || c.campaignState === 'DANG_CHAY').length,
      done: campaigns.filter((c) => c.campaignState === 'DA_KET_THUC').length,
      tab: 'market'
    },
    { key: 'PHAN_HOI', who: 'CN1', label: 'Thu phản hồi khách', waiting: count(fs, 'GHI_NHAN'), done: fs.length - count(fs, 'GHI_NHAN'), tab: 'feedback' },
    {
      key: 'LO_TRINH',
      who: 'Ban CN',
      label: 'Đưa vào lộ trình sản phẩm',
      waiting: count(fs, 'CHO_XEM_XET', 'DUA_VAO_LO_TRINH', 'DANG_PHAT_TRIEN'),
      done: count(fs, 'DA_PHAT_HANH'),
      tab: 'feedback'
    }
  ];
}
