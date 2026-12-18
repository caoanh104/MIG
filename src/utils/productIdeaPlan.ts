/**
 * Hồ sơ ý tưởng sản phẩm theo giai đoạn I–III (sheet "PKD updated V10.03"):
 * - I.6 phân loại ngành hàng; I.8 phạm vi nghiên cứu (research brief);
 * - II.16 kết luận nghiên cứu go / bổ sung / dừng kèm căn cứ;
 * - III.18–20 phương án kinh doanh: giá thành mục tiêu, giá bán đề xuất, lãi góp theo kênh,
 *   kịch bản sản lượng, kinh phí nghiên cứu, kênh dự kiến.
 *
 * Phân vai theo sheet "Cấu trúc phòng ban " (bản đã ban hành, chuẩn khi khác sheet PKD): nhiệm vụ 1–3 của
 * Trung tâm Nghiên cứu PTSP (đề xuất danh mục sản phẩm mới, đánh giá khả thi, lập kế hoạch đề tài trình duyệt).
 * Ý tưởng mới do Trung tâm Nghiên cứu PTSP chủ trì (leadUnitId). Kinh doanh, Chi nhánh 1, Ban Công nghệ
 * vẫn ghi nhận được (ownerUnitId là đơn vị ghi nhận), rồi Trung tâm làm các bước sau.
 *
 * Các trường lưu thêm trên bản ghi erp_ecn (recordKind PRODUCT_IDEA); rules erp_ecn không kiểm các trường này,
 * điều kiện chuyển bước ở đây chỉ kiểm ở giao diện như các bước nháp khác.
 */
import { PRODUCT_GROUPS } from './orgTeams';
import { TTPTSP_UNIT_ID } from './ttptsp';

export type ResearchConclusion = 'GO' | 'BO_SUNG' | 'DUNG';

export const RESEARCH_CONCLUSIONS: Array<{ value: ResearchConclusion; label: string }> = [
  { value: 'GO', label: 'Go: lập phương án kinh doanh' },
  { value: 'BO_SUNG', label: 'Cần bổ sung dữ liệu' },
  { value: 'DUNG', label: 'Dừng' }
];

export interface ChannelMargin {
  channel: string;
  /** Lãi góp theo kênh, % trên giá bán. */
  marginPct: number;
}

export interface IdeaBusinessPlan {
  targetCostVnd?: number | null;
  proposedPriceVnd?: number | null;
  channelMargins?: ChannelMargin[];
  /** Kịch bản sản lượng một năm: thấp / cơ sở / cao. */
  volumeLow?: number | null;
  volumeBase?: number | null;
  volumeHigh?: number | null;
  /** Kinh phí nghiên cứu dự kiến (có thể 0). */
  researchBudgetVnd?: number | null;
  /** Kênh dự kiến và trạng thái (đang bán / đang đánh giá / chưa xem xét). */
  channels?: string;
}

export interface IdeaPlanFields {
  /** Đơn vị chủ trì. Thiếu = Trung tâm Nghiên cứu PTSP. */
  leadUnitId?: string;
  /** Ngành hàng (nhóm sản phẩm của Công ty) hoặc đề xuất mở ngành mới. */
  productLine?: string;
  researchBrief?: string;
  /** '' = chưa kết luận (ghi gộp không xóa được trường nên dùng chuỗi rỗng). */
  researchConclusion?: ResearchConclusion | '';
  researchBasis?: string;
  businessPlan?: IdeaBusinessPlan;
  /** Đợt đánh giá hằng quý đã trình ý tưởng này (utils/productReviewRounds.ts). */
  reviewRoundId?: string;
}

export const NEW_PRODUCT_LINE_PREFIX = 'Ngành mới: ';

/** Danh mục ngành hàng hiện hành: 7 nhóm sản phẩm của Khối Kinh doanh (utils/orgTeams.ts). */
export const PRODUCT_LINE_OPTIONS: string[] = Array.from(
  new Set(PRODUCT_GROUPS.map((g) => `Nhóm ${g.no}: ${g.name}`))
);

export const ideaLeadUnitId = (idea: Pick<IdeaPlanFields, 'leadUnitId'>): string => idea.leadUnitId || TTPTSP_UNIT_ID;

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
export const planNumber = num;

/** Thiếu gì để vào bước nghiên cứu thị trường (I.6, I.8). */
export function missingBriefFields(idea: IdeaPlanFields): string[] {
  const out: string[] = [];
  if (!text(idea.productLine) || text(idea.productLine) === NEW_PRODUCT_LINE_PREFIX.trim()) out.push('ngành hàng');
  if (!text(idea.researchBrief)) out.push('phạm vi nghiên cứu');
  return out;
}

/** Thiếu gì trong phương án kinh doanh (III.18–20). */
export function missingBusinessPlanFields(plan: IdeaBusinessPlan | undefined): string[] {
  const p = plan || {};
  const out: string[] = [];
  if (!((num(p.targetCostVnd) ?? 0) > 0)) out.push('giá thành mục tiêu');
  if (!((num(p.proposedPriceVnd) ?? 0) > 0)) out.push('giá bán đề xuất');
  const margins = (p.channelMargins || []).filter((m) => text(m.channel) && num(m.marginPct) !== undefined);
  if (margins.length === 0) out.push('lãi góp theo kênh');
  const low = num(p.volumeLow);
  const base = num(p.volumeBase);
  const high = num(p.volumeHigh);
  if (low === undefined || base === undefined || high === undefined || !(base > 0) || low < 0 || low > base || base > high) {
    out.push('kịch bản sản lượng (thấp ≤ cơ sở ≤ cao)');
  }
  if (num(p.researchBudgetVnd) === undefined || (p.researchBudgetVnd as number) < 0) out.push('kinh phí nghiên cứu');
  if (!text(p.channels)) out.push('kênh dự kiến');
  return out;
}

/** Mọi trường giai đoạn I–III còn thiếu trước khi trình quyết định chủ trương. */
export function missingPlanFields(idea: IdeaPlanFields): string[] {
  const out = missingBriefFields(idea);
  if (idea.researchConclusion !== 'GO') out.push('kết luận nghiên cứu "Go"');
  if (!text(idea.researchBasis)) out.push('căn cứ kết luận nghiên cứu');
  return [...out, ...missingBusinessPlanFields(idea.businessPlan)];
}

/**
 * Điều kiện thêm khi chuyển bước (gọi từ checkIdeaMove). null = được chuyển.
 * - Sàng lọc → Nghiên cứu: có ngành hàng và phạm vi nghiên cứu.
 * - Nghiên cứu → Phương án: kết luận nghiên cứu là Go và có căn cứ.
 * - Trình quyết định chủ trương: đủ mọi trường trên và phương án kinh doanh.
 */
export function ideaPlanMoveIssue(idea: IdeaPlanFields, from: string, to: string): string | null {
  if (from === 'SANG_LOC' && to === 'NGHIEN_CUU') {
    const missing = missingBriefFields(idea);
    return missing.length ? `Cần ghi ${missing.join(', ')} trước khi nghiên cứu thị trường.` : null;
  }
  if (from === 'NGHIEN_CUU' && to === 'PHUONG_AN') {
    if (idea.researchConclusion === 'DUNG') return 'Kết luận nghiên cứu là dừng. Bấm "Dừng" để đóng ý tưởng.';
    if (idea.researchConclusion === 'BO_SUNG') return 'Kết luận nghiên cứu là cần bổ sung. Bổ sung dữ liệu rồi kết luận lại.';
    if (idea.researchConclusion !== 'GO') return 'Cần chọn kết luận nghiên cứu (Go / bổ sung / dừng).';
    if (!text(idea.researchBasis)) return 'Cần ghi căn cứ của kết luận nghiên cứu.';
    return null;
  }
  if (to === 'CHO_QUYET_DINH') {
    const missing = missingPlanFields(idea);
    return missing.length ? `Chưa trình được. Còn thiếu: ${missing.join(', ')}.` : null;
  }
  return null;
}

/** "1.200.000" / "1,2" → số. Rỗng → undefined. */
export function parseAmount(raw: unknown): number | undefined {
  const s = String(raw ?? '').trim();
  if (!s) return undefined;
  const digits = s.replace(/[^\d]/g, '');
  if (!digits) return undefined;
  const n = Number(digits);
  return Number.isFinite(n) ? n : undefined;
}

export function parsePercent(raw: unknown): number | undefined {
  const s = String(raw ?? '').trim().replace('%', '').replace(',', '.');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : undefined;
}

/** Mỗi dòng "Kênh: lãi góp %", ví dụ "Amazon US: 22". Dòng không đọc được thì bỏ. */
export function parseChannelMargins(raw: unknown): ChannelMargin[] {
  return String(raw ?? '')
    .split(/\r?\n/)
    .map((line) => {
      const i = line.lastIndexOf(':');
      if (i <= 0) return null;
      const channel = line.slice(0, i).trim().slice(0, 120);
      const marginPct = parsePercent(line.slice(i + 1));
      return channel && marginPct !== undefined ? { channel, marginPct } : null;
    })
    .filter((m): m is ChannelMargin => m !== null)
    .slice(0, 12);
}

export const formatChannelMargins = (margins: ChannelMargin[] | undefined): string =>
  (margins || []).map((m) => `${m.channel}: ${m.marginPct}`).join('\n');

const isConclusion = (v: unknown): v is ResearchConclusion => v === 'GO' || v === 'BO_SUNG' || v === 'DUNG';

/** Đọc các ô của khung hồ sơ (IdeaPlanInputs) từ FormData. Ô không có trên form thì giữ giá trị cũ. */
export function readIdeaPlanForm(data: FormData, base: IdeaPlanFields): IdeaPlanFields {
  const has = (key: string) => data.has(key);
  const str = (key: string, max: number, fallback?: string) =>
    has(key) ? String(data.get(key) ?? '').trim().slice(0, max) : fallback;
  let productLine = base.productLine;
  if (has('productLine')) {
    const picked = String(data.get('productLine') ?? '');
    const extra = String(data.get('productLineNew') ?? '').trim().slice(0, 200);
    productLine = picked === '__NEW__' ? (extra ? `${NEW_PRODUCT_LINE_PREFIX}${extra}` : NEW_PRODUCT_LINE_PREFIX.trim()) : picked;
  }
  const conclusion = has('researchConclusion') ? data.get('researchConclusion') : base.researchConclusion;
  const plan: IdeaBusinessPlan = { ...(base.businessPlan || {}) };
  // Ghi gộp (merge) không xóa được trường bị bỏ trống: ô số để trống lưu null.
  const amount = (key: keyof IdeaBusinessPlan) => {
    if (has(key)) (plan as Record<string, unknown>)[key] = parseAmount(data.get(key)) ?? null;
  };
  (['targetCostVnd', 'proposedPriceVnd', 'volumeLow', 'volumeBase', 'volumeHigh', 'researchBudgetVnd'] as const).forEach(amount);
  if (has('channelMargins')) plan.channelMargins = parseChannelMargins(data.get('channelMargins'));
  if (has('channels')) plan.channels = String(data.get('channels') ?? '').trim().slice(0, 1000);
  return {
    productLine: productLine || '',
    researchBrief: str('researchBrief', 3000, base.researchBrief) || '',
    researchConclusion: isConclusion(conclusion) ? conclusion : '',
    researchBasis: str('researchBasis', 3000, base.researchBasis) || '',
    businessPlan: plan
  };
}

export const researchConclusionLabel = (v: unknown): string =>
  RESEARCH_CONCLUSIONS.find((c) => c.value === v)?.label || 'Chưa kết luận';

/** Lãi góp đơn vị theo giá: (giá bán - giá thành) / giá bán, %. null nếu thiếu số. */
export function unitMarginPct(plan: IdeaBusinessPlan | undefined): number | null {
  const price = num(plan?.proposedPriceVnd);
  const cost = num(plan?.targetCostVnd);
  if (!price || cost === undefined || price <= 0) return null;
  return Math.round(((price - cost) / price) * 1000) / 10;
}
