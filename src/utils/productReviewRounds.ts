/**
 * Đợt đánh giá đề xuất sản phẩm hằng quý của Trung tâm Nghiên cứu PTSP (yêu cầu của Ban Công nghệ,
 * không có trong bảng Excel V10.03).
 *
 * TT PTSP lập đợt theo quý (ví dụ Q1/2027), chọn các ý tưởng đưa vào đợt, chấm điểm theo tiêu chí
 * cấu hình được, xếp hạng rồi trình Ban Tổng Giám đốc MỘT lần cho cả đợt. Ban TGĐ quyết định từng
 * sản phẩm: Go / bổ sung / dừng; quyết định ghi vào chính ý tưởng (erp_ecn, PRODUCT_IDEA).
 *
 * Lưu trong `erp_ecn` với `recordKind: 'PRODUCT_REVIEW_ROUND'`, đi chung luồng duyệt ECN (không thêm rules):
 * nháp → chờ duyệt (đã trình) → duyệt (đã quyết định đủ). Chuyển ý tưởng sang Go / trả lại và chốt đợt
 * đều cần quyền duyệt ECN trong rules (Ban Tổng Giám đốc); giao diện chỉ cho Ban Tổng Giám đốc.
 */
import type { EcnStatus, StatusEvent } from './qualityLifecycle';
import { applyIdeaMove, checkIdeaMove, ideaStageOf, isIdeaOpen, type IdeaStage, type ProductIdea } from './productIdeas';

export const REVIEW_ROUND_KIND = 'PRODUCT_REVIEW_ROUND';

export interface ReviewCriterion {
  id: string;
  label: string;
  /** Trọng số (số nguyên dương); điểm đợt quy về thang 100. */
  weight: number;
  hint?: string;
}

/** Tiêu chí mặc định. Mỗi đợt giữ bản riêng, TT PTSP sửa được khi đợt còn nháp. */
export const DEFAULT_REVIEW_CRITERIA: ReviewCriterion[] = [
  { id: 'market', label: 'Nhu cầu thị trường', weight: 25, hint: 'Quy mô, xu hướng, bằng chứng nhu cầu' },
  { id: 'capability', label: 'Phù hợp năng lực MIG', weight: 20, hint: 'Công nghệ, sản xuất, nguồn cung, nhân lực' },
  { id: 'margin', label: 'Lãi góp', weight: 25, hint: 'Lãi góp theo kênh so với mục tiêu' },
  { id: 'risk', label: 'Rủi ro', weight: 15, hint: '5 = rủi ro thấp, 1 = rủi ro cao' },
  { id: 'strategy', label: 'Phù hợp chiến lược', weight: 15, hint: 'Định hướng danh mục sản phẩm của Ban TGĐ' }
];

export const SCORE_MIN = 1;
export const SCORE_MAX = 5;

export type ReviewDecision = 'GO' | 'BO_SUNG' | 'DUNG';

export const REVIEW_DECISION_LABEL: Record<ReviewDecision, string> = {
  GO: 'Go',
  BO_SUNG: 'Bổ sung',
  DUNG: 'Dừng'
};

export interface ReviewItem {
  ideaId: string;
  ideaCode: string;
  title: string;
  /** Điểm theo id tiêu chí, SCORE_MIN..SCORE_MAX. */
  scores: Record<string, number>;
  note?: string;
  decision?: ReviewDecision;
  decisionNote?: string;
  decidedBy?: string;
  decidedAt?: string;
}

export interface ReviewRound {
  id: string;
  code: string;
  recordKind: typeof REVIEW_ROUND_KIND;
  title: string;
  /** Ghi chú của TT PTSP gửi kèm khi trình. */
  description: string;
  productCode: string;
  status: EcnStatus;
  entity: 'MIG' | 'MVN' | 'MSG';
  /** Ví dụ '2027-Q1'. */
  quarter: string;
  criteria: ReviewCriterion[];
  items: ReviewItem[];
  requestedBy: string;
  requestedByUid: string;
  receivedAt: string;
  submittedAt?: string;
  submittedBy?: string;
  closedAt?: string;
  history: StatusEvent[];
  updatedAt: string;
}

export interface Quarter {
  year: number;
  q: number;
  key: string;
  label: string;
}

export function quarterOf(date: Date): Quarter {
  const year = date.getFullYear();
  const q = Math.floor(date.getMonth() / 3) + 1;
  return { year, q, key: `${year}-Q${q}`, label: `Q${q}/${year}` };
}

export function parseQuarter(key: string): Quarter | null {
  const m = /^(\d{4})-Q([1-4])$/.exec(key);
  if (!m) return null;
  const year = Number(m[1]);
  const q = Number(m[2]);
  return { year, q, key, label: `Q${q}/${year}` };
}

export const quarterLabel = (key: string): string => parseQuarter(key)?.label || key;

export function nextQuarter(quarter: Quarter): Quarter {
  return quarter.q === 4 ? quarterOf(new Date(quarter.year + 1, 0, 1)) : quarterOf(new Date(quarter.year, quarter.q * 3, 1));
}

/** Mỗi pháp nhân một đợt mỗi quý: id cố định để không lập trùng. */
export const reviewRoundId = (entity: string, quarterKey: string): string => `prr-${entity}-${quarterKey}`;

export function newReviewRound(params: {
  entity: ReviewRound['entity'];
  quarterKey: string;
  by: string;
  byUid: string;
  at?: string;
}): ReviewRound {
  const at = params.at || new Date().toISOString();
  const label = quarterLabel(params.quarterKey);
  return {
    id: reviewRoundId(params.entity, params.quarterKey),
    code: `DGSP-${params.quarterKey}${params.entity === 'MIG' ? '' : `-${params.entity}`}`,
    recordKind: REVIEW_ROUND_KIND,
    title: `Đợt đánh giá đề xuất sản phẩm ${label}`,
    description: '',
    productCode: '',
    status: 'DRAFT',
    entity: params.entity,
    quarter: params.quarterKey,
    criteria: DEFAULT_REVIEW_CRITERIA.map((c) => ({ ...c })),
    items: [],
    requestedBy: params.by,
    requestedByUid: params.byUid,
    receivedAt: at,
    history: [{ at, by: params.by, byUid: params.byUid, from: '', to: 'DRAFT', comment: `Lập đợt đánh giá ${label}` }],
    updatedAt: at
  };
}

export function criteriaIssue(criteria: ReviewCriterion[]): string | null {
  if (criteria.length === 0) return 'Cần ít nhất một tiêu chí.';
  if (criteria.length > 10) return 'Tối đa 10 tiêu chí.';
  const ids = new Set<string>();
  for (const c of criteria) {
    if (!c.label.trim()) return 'Tiêu chí phải có tên.';
    if (!Number.isInteger(c.weight) || c.weight <= 0 || c.weight > 100) return `Trọng số "${c.label}" phải là số nguyên từ 1 đến 100.`;
    if (ids.has(c.id)) return 'Mã tiêu chí bị trùng.';
    ids.add(c.id);
  }
  return null;
}

const validScore = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= SCORE_MIN && (v as number) <= SCORE_MAX;

/** Điểm tổng thang 100 (một số lẻ). null khi còn tiêu chí chưa chấm. */
export function weightedScore(item: Pick<ReviewItem, 'scores'>, criteria: ReviewCriterion[]): number | null {
  const total = criteria.reduce((s, c) => s + c.weight, 0);
  if (total <= 0) return null;
  let sum = 0;
  for (const c of criteria) {
    const score = item.scores?.[c.id];
    if (!validScore(score)) return null;
    sum += c.weight * score;
  }
  return Math.round((sum / (total * SCORE_MAX)) * 1000) / 10;
}

export interface RankedItem extends ReviewItem {
  score: number | null;
  rank: number | null;
}

/** Xếp hạng theo điểm giảm dần; bằng điểm thì theo mã ý tưởng. Mục chưa chấm đủ ở cuối, không có hạng. */
export function rankItems(round: Pick<ReviewRound, 'items' | 'criteria'>): RankedItem[] {
  const rows = round.items.map((item) => ({ ...item, score: weightedScore(item, round.criteria), rank: null as number | null }));
  rows.sort((a, b) => {
    if (a.score === null && b.score === null) return a.ideaCode.localeCompare(b.ideaCode);
    if (a.score === null) return 1;
    if (b.score === null) return -1;
    return b.score - a.score || a.ideaCode.localeCompare(b.ideaCode);
  });
  let rank = 0;
  let prev: number | null = null;
  rows.forEach((row, index) => {
    if (row.score === null) return;
    if (row.score !== prev) rank = index + 1;
    prev = row.score;
    row.rank = rank;
  });
  return rows;
}

/** Ý tưởng chọn được vào đợt nháp: cùng pháp nhân, còn là nháp đang mở, chưa nằm trong đợt khác chưa chốt. */
export function eligibleIdeas(ideas: ProductIdea[], rounds: ReviewRound[], round: ReviewRound): ProductIdea[] {
  const taken = new Set<string>();
  for (const r of rounds) {
    if (r.id === round.id || r.status === 'APPROVED') continue;
    r.items.forEach((i) => taken.add(i.ideaId));
  }
  const inRound = new Set(round.items.map((i) => i.ideaId));
  return ideas.filter(
    (idea) =>
      idea.entity === round.entity &&
      idea.status === 'DRAFT' &&
      isIdeaOpen(ideaStageOf(idea)) &&
      !taken.has(idea.id) &&
      !inRound.has(idea.id)
  );
}

export type RoundResult<T> = { ok: true; value: T } | { ok: false; reason: string };

const draftOnly = (round: ReviewRound): string | null =>
  round.status === 'DRAFT' ? null : 'Đợt đã trình Ban Tổng Giám đốc, không sửa được nữa.';

export function addIdeaToRound(round: ReviewRound, idea: ProductIdea): RoundResult<ReviewRound> {
  const locked = draftOnly(round);
  if (locked) return { ok: false, reason: locked };
  if (round.items.some((i) => i.ideaId === idea.id)) return { ok: false, reason: 'Ý tưởng đã có trong đợt.' };
  if (round.items.length >= 30) return { ok: false, reason: 'Mỗi đợt tối đa 30 sản phẩm.' };
  if (idea.entity !== round.entity) return { ok: false, reason: 'Ý tưởng khác pháp nhân với đợt.' };
  return {
    ok: true,
    value: { ...round, items: [...round.items, { ideaId: idea.id, ideaCode: idea.code, title: idea.title, scores: {} }] }
  };
}

export function removeIdeaFromRound(round: ReviewRound, ideaId: string): RoundResult<ReviewRound> {
  const locked = draftOnly(round);
  if (locked) return { ok: false, reason: locked };
  return { ok: true, value: { ...round, items: round.items.filter((i) => i.ideaId !== ideaId) } };
}

export function setItemScore(round: ReviewRound, ideaId: string, criterionId: string, score: number | null): RoundResult<ReviewRound> {
  const locked = draftOnly(round);
  if (locked) return { ok: false, reason: locked };
  if (!round.criteria.some((c) => c.id === criterionId)) return { ok: false, reason: 'Không có tiêu chí này.' };
  if (score !== null && !validScore(score)) return { ok: false, reason: `Điểm từ ${SCORE_MIN} đến ${SCORE_MAX}.` };
  return {
    ok: true,
    value: {
      ...round,
      items: round.items.map((i) => {
        if (i.ideaId !== ideaId) return i;
        const scores = { ...i.scores };
        if (score === null) delete scores[criterionId];
        else scores[criterionId] = score;
        return { ...i, scores };
      })
    }
  };
}

/** Thay bộ tiêu chí của đợt nháp. Điểm của tiêu chí bị bỏ cũng bỏ theo. */
export function setRoundCriteria(round: ReviewRound, criteria: ReviewCriterion[]): RoundResult<ReviewRound> {
  const locked = draftOnly(round);
  if (locked) return { ok: false, reason: locked };
  const issue = criteriaIssue(criteria);
  if (issue) return { ok: false, reason: issue };
  const keep = new Set(criteria.map((c) => c.id));
  return {
    ok: true,
    value: {
      ...round,
      criteria,
      items: round.items.map((i) => ({
        ...i,
        scores: Object.fromEntries(Object.entries(i.scores || {}).filter(([k]) => keep.has(k)))
      }))
    }
  };
}

/** Lý do chưa trình được đợt; null = trình được. */
export function submitRoundIssue(round: ReviewRound, ideas: ProductIdea[]): string | null {
  const locked = draftOnly(round);
  if (locked) return locked;
  if (round.items.length === 0) return 'Đợt chưa có sản phẩm nào.';
  const crit = criteriaIssue(round.criteria);
  if (crit) return crit;
  const unscored = round.items.filter((i) => weightedScore(i, round.criteria) === null).map((i) => i.ideaCode);
  if (unscored.length) return `Chưa chấm đủ điểm: ${unscored.join(', ')}.`;
  const problems: string[] = [];
  for (const item of round.items) {
    const idea = ideas.find((i) => i.id === item.ideaId);
    if (!idea) {
      problems.push(`${item.ideaCode}: không tìm thấy ý tưởng`);
      continue;
    }
    if (idea.status !== 'DRAFT' || ideaStageOf(idea) !== 'PHUONG_AN') {
      problems.push(`${item.ideaCode}: phải ở bước lập phương án kinh doanh`);
      continue;
    }
    const check = checkIdeaMove(idea, 'CHO_QUYET_DINH', { canDecide: false });
    if (check.ok === false) problems.push(`${item.ideaCode}: ${check.reason}`);
  }
  return problems.length ? problems.join(' ') : null;
}

interface Ctx {
  by: string;
  byUid: string;
  at?: string;
  comment?: string;
}

const statusEvent = (round: ReviewRound, to: EcnStatus, ctx: Ctx, at: string): StatusEvent => ({
  at,
  by: ctx.by,
  byUid: ctx.byUid,
  from: round.status,
  to,
  comment: (ctx.comment || '').trim()
});

/**
 * Trình đợt: đợt sang chờ duyệt; từng ý tưởng sang "Chờ quyết định chủ trương" và ghi `reviewRoundId`.
 * Gọi sau khi submitRoundIssue trả null.
 */
export function applySubmitRound(round: ReviewRound, ideas: ProductIdea[], ctx: Ctx): { round: ReviewRound; ideas: ProductIdea[] } {
  const at = ctx.at || new Date().toISOString();
  const ranked = rankItems(round);
  const comment = ctx.comment?.trim() || `Trình Ban Tổng Giám đốc ${round.items.length} sản phẩm`;
  const nextRound: ReviewRound = {
    ...round,
    // Lưu theo thứ tự xếp hạng lúc trình.
    items: ranked.map(({ score: _s, rank: _r, ...item }) => item),
    status: 'PENDING_APPROVAL',
    submittedAt: at,
    submittedBy: ctx.by,
    history: [...round.history, statusEvent(round, 'PENDING_APPROVAL', { ...ctx, comment }, at)].slice(-40),
    updatedAt: at
  };
  const nextIdeas = round.items
    .map((item) => ideas.find((i) => i.id === item.ideaId))
    .filter((idea): idea is ProductIdea => !!idea)
    .map((idea) => ({
      ...applyIdeaMove(idea, 'CHO_QUYET_DINH', {
        by: ctx.by,
        byUid: ctx.byUid,
        at,
        comment: `Trình trong ${round.title}`
      }),
      reviewRoundId: round.id
    }));
  return { round: nextRound, ideas: nextIdeas };
}

const decisionFromStage = (stage: IdeaStage): ReviewDecision | null =>
  stage === 'GO' ? 'GO' : stage === 'BO_SUNG' ? 'BO_SUNG' : stage === 'DUNG' ? 'DUNG' : null;

/**
 * Quyết định hiện hành của một sản phẩm trong đợt: lấy từ chính ý tưởng (nếu Ban TGĐ quyết định ở màn
 * ý tưởng hay hộp phê duyệt), nếu không thì quyết định đã ghi trên đợt.
 */
export function itemDecision(round: Pick<ReviewRound, 'id'>, item: ReviewItem, ideas: ProductIdea[]): ReviewDecision | null {
  const idea = ideas.find((i) => i.id === item.ideaId);
  if (idea && idea.reviewRoundId === round.id) {
    const fromIdea = decisionFromStage(ideaStageOf(idea));
    if (fromIdea) return fromIdea;
  }
  return item.decision || null;
}

export function decideIssue(
  round: ReviewRound,
  idea: ProductIdea | undefined,
  decision: ReviewDecision,
  opts: { canDecide: boolean; comment?: string }
): string | null {
  if (round.status !== 'PENDING_APPROVAL') return 'Đợt chưa trình hoặc đã chốt.';
  if (!opts.canDecide) return 'Chỉ Ban Tổng Giám đốc quyết định.';
  if (!idea || !round.items.some((i) => i.ideaId === idea.id)) return 'Sản phẩm không thuộc đợt này.';
  if (ideaStageOf(idea) !== 'CHO_QUYET_DINH') return 'Sản phẩm này đã có quyết định.';
  const check = checkIdeaMove(idea, decision, opts);
  return check.ok === false ? check.reason : null;
}

/** Ghi quyết định vào ý tưởng và vào dòng tương ứng của đợt. Gọi sau khi decideIssue trả null. */
export function applyDecision(
  round: ReviewRound,
  idea: ProductIdea,
  decision: ReviewDecision,
  ctx: Ctx
): { round: ReviewRound; idea: ProductIdea } {
  const at = ctx.at || new Date().toISOString();
  const comment = (ctx.comment || '').trim();
  const nextIdea = applyIdeaMove(idea, decision, { by: ctx.by, byUid: ctx.byUid, at, comment });
  const nextRound: ReviewRound = {
    ...round,
    items: round.items.map((i) =>
      i.ideaId === idea.id
        ? { ...i, decision, decisionNote: comment, decidedBy: ctx.by, decidedAt: at }
        : i
    ),
    updatedAt: at
  };
  return { round: nextRound, idea: nextIdea };
}

export function roundUndecided(round: ReviewRound, ideas: ProductIdea[]): ReviewItem[] {
  return round.items.filter((item) => !itemDecision(round, item, ideas));
}

/** Chốt đợt khi mọi sản phẩm đã có quyết định: lưu lại quyết định từng dòng, đợt sang đã duyệt. */
export function applyCloseRound(round: ReviewRound, ideas: ProductIdea[], ctx: Ctx): RoundResult<ReviewRound> {
  if (round.status !== 'PENDING_APPROVAL') return { ok: false, reason: 'Đợt chưa trình hoặc đã chốt.' };
  const left = roundUndecided(round, ideas);
  if (left.length) return { ok: false, reason: `Còn ${left.length} sản phẩm chưa quyết định.` };
  const at = ctx.at || new Date().toISOString();
  const items = round.items.map((item) => ({ ...item, decision: itemDecision(round, item, ideas) as ReviewDecision }));
  const counts = (d: ReviewDecision) => items.filter((i) => i.decision === d).length;
  const comment = ctx.comment?.trim() || `Go ${counts('GO')}, bổ sung ${counts('BO_SUNG')}, dừng ${counts('DUNG')}`;
  return {
    ok: true,
    value: {
      ...round,
      items,
      status: 'APPROVED',
      closedAt: at,
      history: [...round.history, statusEvent(round, 'APPROVED', { ...ctx, comment }, at)].slice(-40),
      updatedAt: at
    }
  };
}

/**
 * Nhắc khi sang quý mới mà pháp nhân chưa lập đợt cho quý hiện tại. null = không cần nhắc.
 */
export function quarterReminder(rounds: Array<Pick<ReviewRound, 'quarter' | 'entity'>>, entity: string, now: Date = new Date()): string | null {
  const current = quarterOf(now);
  if (rounds.some((r) => r.entity === entity && r.quarter === current.key)) return null;
  return `Đã sang ${current.label} nhưng Trung tâm Nghiên cứu PTSP chưa lập đợt đánh giá đề xuất sản phẩm của quý này.`;
}

export const ROUND_STATUS_LABEL: Record<EcnStatus, string> = {
  DRAFT: 'Đang chấm điểm',
  PENDING_APPROVAL: 'Chờ Ban TGĐ quyết định',
  APPROVED: 'Đã chốt',
  REJECTED: 'Trả lại'
};
