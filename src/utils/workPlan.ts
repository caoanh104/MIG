/**
 * Kế hoạch công việc cá nhân theo hướng dẫn HD-HC-KHCV-01 v2.0 (Phòng Kỹ thuật MVN).
 * Số hóa 5 biểu mẫu: BM-01 kế hoạch tuần, BM-02 kế hoạch ngày, BM-03 nhật ký cuối ngày,
 * BM-04 báo cáo tuần, BM-05 sổ nút thắt & hạng mục sống còn.
 * Logic thuần, có test (workPlan.test.ts). Quyền thật ở firestore.rules (erp_work_plans).
 */
export const WORK_PLAN_COLLECTION = 'erp_work_plans';
export const MAX_TASKS = 60;
export const MAX_BOTTLENECKS = 80;
export const MAX_BLOCKS = 14;
/** Tỷ lệ hoàn thành ngày dưới ngưỡng này 2 ngày liền thì cảnh báo (Bước 6). */
export const DAY_RATE_THRESHOLD = 0.85;
/** Tổng giờ kế hoạch tuần/ngày không vượt 80% quỹ giờ (Bước 2, 3). */
export const PLAN_LOAD_LIMIT = 0.8;
export const DEFAULT_DAY_HOURS = [8, 8, 8, 8, 8, 0];
export const WEEKDAY_LABELS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

export type PriorityGroup = 1 | 2 | 3 | 4;
export const PRIORITY_LABELS: Record<PriorityGroup, string> = {
  1: 'Nhóm 1: làm ngay',
  2: 'Nhóm 2: lập kế hoạch',
  3: 'Nhóm 3: xử lý nhanh',
  4: 'Nhóm 4: bỏ hoặc giảm',
};
export const PRIORITY_HINTS: Record<PriorityGroup, string> = {
  1: 'Khẩn cấp và quan trọng: lỗi sản xuất, hạn khách hàng hôm nay.',
  2: 'Quan trọng, chưa khẩn: thiết kế, tài liệu, cải tiến. Dồn phần lớn thời gian vào đây.',
  3: 'Khẩn nhưng ít quan trọng: email, cuộc gọi xen ngang. Ủy quyền hoặc gom lại xử lý.',
  4: 'Ít giá trị, gây nhiễu: loại bỏ hoặc giảm.',
};

export type TaskStatus = 'OPEN' | 'DONE' | 'PARTIAL' | 'NOT_DONE';
export type ResultStatus = Exclude<TaskStatus, 'OPEN'>;
export const RESULT_LABELS: Record<ResultStatus, string> = {
  DONE: 'Hoàn thành',
  PARTIAL: 'Một phần',
  NOT_DONE: 'Chưa làm',
};

export type BlockKind = 'PLAN' | 'CHECKIN' | 'SUPPORT' | 'BUFFER' | 'REVIEW';
export const BLOCK_LABELS: Record<BlockKind, string> = {
  PLAN: 'Việc kế hoạch',
  CHECKIN: 'Check-in nút thắt',
  SUPPORT: 'Việc bổ trợ',
  BUFFER: 'Khối dự phòng',
  REVIEW: 'Đánh giá cuối ngày',
};

export type RiskLevel = 'XANH' | 'VANG' | 'DO';
export const RISK_LABELS: Record<RiskLevel, string> = {
  XANH: 'Xanh: đúng tiến độ',
  VANG: 'Vàng: có dấu hiệu, tăng check-in',
  DO: 'Đỏ: báo quản lý ngay bằng lời',
};

export interface PlanTask {
  id: string;
  /** Viết dưới dạng kết quả đầu ra (Nguyên tắc 01). */
  title: string;
  doneCriteria: string;
  /** Hạng mục sống còn ⭐ (Nguyên tắc 05). */
  critical: boolean;
  group: PriorityGroup;
  /** Giờ ước lượng, bước 0,5. */
  estimate: number;
  /** Ngày dự kiến YYYY-MM-DD trong tuần, rỗng = chưa xếp. */
  day: string;
  backupPlan: string;
  status: TaskStatus;
  reason: string;
  /** Ngày đầu tiên việc bị chuyển đi (nếu có). */
  carriedFrom: string;
}

export interface DayBlock {
  id: string;
  start: string;
  end: string;
  title: string;
  kind: BlockKind;
  taskId: string;
}

export interface DayResult {
  taskId: string;
  title: string;
  hours: number;
  status: ResultStatus;
  reason: string;
}

export interface DayPlan {
  mainGoal: string;
  blocks: DayBlock[];
  results: DayResult[];
  badNews: string;
  evidenceLink: string;
  closedAt: string;
}

export interface WeekReport {
  deliverables: string;
  completion: string;
  risks: string;
  tradeoffs: string;
  nextWeek: string;
  support: string;
  submittedAt: string;
}

export interface ManagerReview {
  note: string;
  by: string;
  byUid: string;
  at: string;
}

export interface WeekPlan {
  id: string;
  kind: 'WEEK';
  ownerUid: string;
  ownerName: string;
  /** Email đăng nhập, để trưởng phòng biết ai chưa lập kế hoạch. */
  ownerEmail: string;
  departmentCode: string;
  entity: string;
  weekId: string;
  weekStart: string;
  /** Quỹ giờ Thứ 2 → Thứ 7. */
  dayHours: number[];
  tasks: PlanTask[];
  days: Record<string, DayPlan>;
  report: WeekReport;
  review: ManagerReview;
  createdAt: string;
  updatedAt: string;
}

export interface Bottleneck {
  id: string;
  project: string;
  item: string;
  critical: boolean;
  contact: string;
  dueDate: string;
  lastCheckIn: string;
  status: RiskLevel;
  note: string;
  closed: boolean;
}

export interface BottleneckBook {
  id: string;
  kind: 'BOTTLENECKS';
  ownerUid: string;
  ownerName: string;
  departmentCode: string;
  entity: string;
  rows: Bottleneck[];
  updatedAt: string;
}

export interface PlanOwner {
  uid: string;
  name: string;
  email: string;
  departmentCode: string;
  entity: string;
}

// ---------- Ngày và tuần ----------

function parts(dateStr: string): [number, number, number] {
  const [y, m, d] = dateStr.split('-').map(Number);
  return [y, m, d];
}

function utc(dateStr: string): Date {
  const [y, m, d] = parts(dateStr);
  return new Date(Date.UTC(y, m - 1, d));
}

function fmt(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

/** Ngày địa phương của trình duyệt dạng YYYY-MM-DD. */
export function localDate(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function addDays(dateStr: string, n: number): string {
  const d = utc(dateStr);
  d.setUTCDate(d.getUTCDate() + n);
  return fmt(d);
}

/** Thứ Hai của tuần chứa ngày này. */
export function weekStartOf(dateStr: string): string {
  const day = utc(dateStr).getUTCDay() || 7;
  return addDays(dateStr, 1 - day);
}

/** Mã tuần ISO 8601, ví dụ 2026-W49. */
export function isoWeekId(dateStr: string): string {
  const d = utc(dateStr);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Thứ Hai → Thứ Bảy. */
export function weekDates(weekStart: string): string[] {
  return WEEKDAY_LABELS.map((_, i) => addDays(weekStart, i));
}

export function dayLabel(dateStr: string, weekStart: string): string {
  const i = weekDates(weekStart).indexOf(dateStr);
  const [, m, d] = parts(dateStr);
  return `${i >= 0 ? WEEKDAY_LABELS[i] : ''} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`.trim();
}

export function hoursOf(plan: Pick<WeekPlan, 'dayHours' | 'weekStart'>, dateStr: string): number {
  const i = weekDates(plan.weekStart).indexOf(dateStr);
  return i >= 0 ? Number(plan.dayHours[i] || 0) : 0;
}

/** Ngày làm việc kế tiếp trong tuần (quỹ giờ > 0), rỗng nếu hết tuần. */
export function nextWorkDay(plan: Pick<WeekPlan, 'dayHours' | 'weekStart'>, dateStr: string): string {
  const dates = weekDates(plan.weekStart);
  for (let i = dates.indexOf(dateStr) + 1; i > 0 && i < dates.length; i += 1) {
    if (Number(plan.dayHours[i] || 0) > 0) return dates[i];
  }
  return '';
}

// ---------- Mã và tạo mới ----------

export function workPlanId(uid: string, weekId: string): string {
  return `wp-${uid}-${weekId}`;
}

export function bottleneckBookId(uid: string): string {
  return `wb-${uid}`;
}

export function shortId(prefix: string, random: () => number = Math.random): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 8; i += 1) s += chars[Math.floor(random() * chars.length)];
  return `${prefix}-${s}`;
}

export function emptyReport(): WeekReport {
  return { deliverables: '', completion: '', risks: '', tradeoffs: '', nextWeek: '', support: '', submittedAt: '' };
}

export function emptyReview(): ManagerReview {
  return { note: '', by: '', byUid: '', at: '' };
}

export function emptyDay(): DayPlan {
  return { mainGoal: '', blocks: [], results: [], badNews: '', evidenceLink: '', closedAt: '' };
}

export function newWeekPlan(owner: PlanOwner, dateStr: string, nowIso: string): WeekPlan {
  const weekId = isoWeekId(dateStr);
  return {
    id: workPlanId(owner.uid, weekId),
    kind: 'WEEK',
    ownerUid: owner.uid,
    ownerName: owner.name.slice(0, 120),
    ownerEmail: owner.email.toLowerCase().slice(0, 200),
    departmentCode: owner.departmentCode,
    entity: owner.entity,
    weekId,
    weekStart: weekStartOf(dateStr),
    dayHours: [...DEFAULT_DAY_HOURS],
    tasks: [],
    days: {},
    report: emptyReport(),
    review: emptyReview(),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function newBottleneckBook(owner: PlanOwner, nowIso: string): BottleneckBook {
  return {
    id: bottleneckBookId(owner.uid),
    kind: 'BOTTLENECKS',
    ownerUid: owner.uid,
    ownerName: owner.name.slice(0, 120),
    departmentCode: owner.departmentCode,
    entity: owner.entity,
    rows: [],
    updatedAt: nowIso,
  };
}

/** Làm tròn giờ về bước 0,5, tối thiểu 0,5. */
export function roundEstimate(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0.5;
  return Math.min(40, Math.max(0.5, Math.round(value * 2) / 2));
}

export function newTask(input: Partial<PlanTask> & { title: string }, random: () => number = Math.random): PlanTask {
  return {
    id: shortId('t', random),
    title: input.title.trim().slice(0, 300),
    doneCriteria: (input.doneCriteria || '').trim().slice(0, 500),
    critical: !!input.critical,
    group: input.group || 2,
    estimate: roundEstimate(input.estimate ?? 1),
    day: input.day || '',
    backupPlan: (input.backupPlan || '').trim().slice(0, 500),
    status: 'OPEN',
    reason: '',
    carriedFrom: '',
  };
}

/** Các việc của tuần trước chưa xong, mang sang tuần mới (chưa xếp ngày). */
export function carryOver(prev: WeekPlan | null | undefined, random: () => number = Math.random): PlanTask[] {
  if (!prev) return [];
  return prev.tasks
    .filter((t) => t.status !== 'DONE' && t.group !== 4)
    .map((t) => ({ ...t, id: shortId('t', random), day: '', status: 'OPEN' as const, reason: '', carriedFrom: t.carriedFrom || t.day || prev.weekStart }));
}

// ---------- Kiểm tra kế hoạch (BM-01, BM-02) ----------

export function plannedHours(tasks: PlanTask[], day?: string, groups: PriorityGroup[] = [1, 2, 3]): number {
  return tasks
    .filter((t) => groups.includes(t.group) && (day === undefined || t.day === day))
    .reduce((sum, t) => sum + t.estimate, 0);
}

export function weekCapacity(plan: Pick<WeekPlan, 'dayHours'>): number {
  return plan.dayHours.reduce((s, h) => s + Number(h || 0), 0);
}

export interface PlanWarning {
  level: 'warn' | 'alert';
  text: string;
}

function hrs(n: number): string {
  return `${String(Math.round(n * 10) / 10).replace('.', ',')} giờ`;
}

export function planWarnings(plan: WeekPlan): PlanWarning[] {
  const out: PlanWarning[] = [];
  const cap = weekCapacity(plan);
  const total = plannedHours(plan.tasks);
  if (cap > 0 && total > cap * PLAN_LOAD_LIMIT) {
    out.push({ level: 'warn', text: `Tổng giờ kế hoạch ${hrs(total)}, vượt 80% quỹ giờ tuần (${hrs(cap * PLAN_LOAD_LIMIT)}). Phần còn lại để dành cho việc phát sinh.` });
  }
  weekDates(plan.weekStart).forEach((date) => {
    const dayCap = hoursOf(plan, date);
    const load = plannedHours(plan.tasks, date);
    if (load > 0 && dayCap === 0) {
      out.push({ level: 'warn', text: `${dayLabel(date, plan.weekStart)} không có quỹ giờ nhưng đã xếp ${hrs(load)} việc.` });
    } else if (dayCap > 0 && load > dayCap * PLAN_LOAD_LIMIT) {
      out.push({ level: 'warn', text: `${dayLabel(date, plan.weekStart)} xếp ${hrs(load)}, vượt 80% quỹ giờ ngày (${hrs(dayCap * PLAN_LOAD_LIMIT)}).` });
    }
  });
  const stars = plan.tasks.filter((t) => t.critical);
  if (stars.length > 3) out.push({ level: 'warn', text: `Có ${stars.length} hạng mục ⭐. Mỗi tuần chỉ nên giữ 1 đến 3 hạng mục sống còn.` });
  stars.filter((t) => !t.backupPlan.trim()).forEach((t) => {
    out.push({ level: 'alert', text: `Hạng mục ⭐ "${t.title}" chưa có phương án dự phòng.` });
  });
  plan.tasks.filter((t) => t.estimate > 4).forEach((t) => {
    out.push({ level: 'warn', text: `"${t.title}" ước lượng ${hrs(t.estimate)}. Việc lớn hơn 4 giờ nên chia nhỏ.` });
  });
  const unscheduled = plan.tasks.filter((t) => !t.day && t.status === 'OPEN' && t.group !== 4).length;
  if (unscheduled > 0) out.push({ level: 'warn', text: `Còn ${unscheduled} việc chưa xếp ngày.` });
  return out;
}

/** Chia quỹ giờ ngày theo quy tắc 60–20–20 và so với việc đã xếp. */
export function dayBudget(plan: WeekPlan, date: string): { capacity: number; plan: number; support: number; buffer: number; planned: number; supportPlanned: number } {
  const capacity = hoursOf(plan, date);
  return {
    capacity,
    plan: capacity * 0.6,
    support: capacity * 0.2,
    buffer: capacity * 0.2,
    planned: plannedHours(plan.tasks, date, [1, 2]),
    supportPlanned: plannedHours(plan.tasks, date, [3]),
  };
}

function taskOrder(a: PlanTask, b: PlanTask): number {
  return Number(b.critical) - Number(a.critical) || a.group - b.group;
}

/** Lịch khung giờ mẫu theo BM-02, gắn việc kế hoạch của ngày vào các khối tập trung. */
export function suggestBlocks(plan: WeekPlan, date: string, random: () => number = Math.random): DayBlock[] {
  const focus = plan.tasks.filter((t) => t.day === date && t.status === 'OPEN' && (t.group === 1 || t.group === 2)).sort(taskOrder);
  const support = plan.tasks.filter((t) => t.day === date && t.status === 'OPEN' && t.group === 3);
  const slots: Array<[string, string]> = [['08:30', '10:00'], ['10:30', '11:30'], ['13:30', '15:00']];
  const block = (start: string, end: string, kind: BlockKind, title: string, taskId = ''): DayBlock => ({ id: shortId('b', random), start, end, kind, title, taskId });
  const focusBlocks = slots.map(([s, e], i) => {
    const t = focus[i];
    if (!t) return block(s, e, 'PLAN', '');
    const extra = i === slots.length - 1 && focus.length > slots.length ? ` (kèm: ${focus.slice(slots.length).map((x) => x.title).join('; ')})` : '';
    return block(s, e, 'PLAN', `${t.title}${extra}`.slice(0, 300), t.id);
  });
  return [
    focusBlocks[0],
    block('10:00', '10:30', 'CHECKIN', 'Check-in nút thắt: rà sổ nút thắt, liên hệ từng đầu mối, xin ảnh tiến độ'),
    focusBlocks[1],
    block('11:30', '12:00', 'SUPPORT', support.length ? `Việc vụn: ${support.map((t) => t.title).join('; ')}`.slice(0, 300) : 'Việc vụn: email, xác nhận NCC'),
    focusBlocks[2],
    block('15:00', '16:00', 'BUFFER', 'Khối dự phòng: xử lý phát sinh. Trống thì kéo việc ngày mai lên'),
    block('16:00', '17:00', 'REVIEW', 'Đánh giá cuối ngày, cập nhật sổ nút thắt, lập kế hoạch ngày mai'),
  ];
}

// ---------- Phát sinh (Bước 5) ----------

export type IncomingDecision = 'DO_NOW' | 'BUFFER' | 'TRADE_OFF' | 'NEGOTIATE';

/**
 * Quy trình 4 câu hỏi khi có việc phát sinh. bufferLeft: giờ dự phòng còn trống hôm nay.
 */
export function triageIncoming(input: { important: boolean; urgent: boolean; under2Min: boolean; hours: number; bufferLeft: number }): { decision: IncomingDecision; text: string } {
  if (!(input.important && input.urgent)) {
    return { decision: 'NEGOTIATE', text: 'Chưa thật sự khẩn và quan trọng: thương lượng lại thời điểm với người giao.' };
  }
  if (input.under2Min) return { decision: 'DO_NOW', text: 'Dưới 2 phút: làm ngay rồi quay lại kế hoạch.' };
  if (input.hours <= input.bufferLeft) return { decision: 'BUFFER', text: 'Vừa quỹ dự phòng hôm nay: đưa vào khối dự phòng.' };
  return {
    decision: 'TRADE_OFF',
    text: 'Vượt quỹ dự phòng: phải đánh đổi, hoãn một việc ưu tiên thấp hơn. Gọi hoặc gặp quản lý trước, sau đó chốt lại bằng tin nhắn.',
  };
}

// ---------- Đánh giá cuối ngày (BM-03) ----------

export function dayRate(day: Pick<DayPlan, 'results'> | undefined): number | null {
  if (!day || day.results.length === 0) return null;
  return day.results.filter((r) => r.status === 'DONE').length / day.results.length;
}

export function percent(rate: number | null): string {
  return rate === null ? '—' : `${Math.round(rate * 100)}%`;
}

/** Ngày đã chốt có tỷ lệ dưới 85% hai ngày liên tiếp (tính theo thứ tự ngày trong tuần). */
export function lowRateStreak(plan: WeekPlan): string[] {
  const closed = weekDates(plan.weekStart).filter((d) => plan.days[d]?.closedAt && plan.days[d].results.length > 0);
  for (let i = 1; i < closed.length; i += 1) {
    const a = dayRate(plan.days[closed[i - 1]]);
    const b = dayRate(plan.days[closed[i]]);
    if (a !== null && b !== null && a < DAY_RATE_THRESHOLD && b < DAY_RATE_THRESHOLD) return [closed[i - 1], closed[i]];
  }
  return [];
}

export interface CloseDayInput {
  status: ResultStatus;
  reason: string;
}

export function closeDayIssue(plan: WeekPlan, date: string, results: Record<string, CloseDayInput>): string {
  const todays = plan.tasks.filter((t) => t.day === date && t.status === 'OPEN' && t.group !== 4);
  for (const t of todays) {
    const r = results[t.id];
    if (!r) return `Chọn kết quả cho "${t.title}".`;
    if (r.status !== 'DONE' && !r.reason.trim()) return `Ghi một dòng lý do cho "${t.title}".`;
  }
  return '';
}

/**
 * Chốt ngày: ghi nhật ký, việc xong đánh dấu DONE, việc chưa xong chuyển sang ngày làm việc kế tiếp
 * (hết tuần thì giữ trạng thái để đưa vào báo cáo tuần).
 */
export function closeDay(plan: WeekPlan, date: string, results: Record<string, CloseDayInput>, extra: { badNews: string; evidenceLink: string }, nowIso: string): WeekPlan {
  const next = nextWorkDay(plan, date);
  const todays = plan.tasks.filter((t) => t.day === date && t.status === 'OPEN' && t.group !== 4);
  const log: DayResult[] = todays.map((t) => ({
    taskId: t.id,
    title: t.title,
    hours: t.estimate,
    status: results[t.id]?.status || 'NOT_DONE',
    reason: (results[t.id]?.reason || '').trim().slice(0, 300),
  }));
  const byId = new Map(log.map((r) => [r.taskId, r]));
  const tasks = plan.tasks.map((t) => {
    const r = byId.get(t.id);
    if (!r) return t;
    if (r.status === 'DONE') return { ...t, status: 'DONE' as const, reason: '' };
    if (next) return { ...t, day: next, status: 'OPEN' as const, reason: r.reason, carriedFrom: t.carriedFrom || date };
    return { ...t, status: r.status, reason: r.reason };
  });
  const day = plan.days[date] || emptyDay();
  return {
    ...plan,
    tasks,
    days: {
      ...plan.days,
      [date]: {
        ...day,
        results: log,
        badNews: extra.badNews.trim().slice(0, 1000),
        evidenceLink: extra.evidenceLink.trim().slice(0, 500),
        closedAt: nowIso,
      },
    },
    updatedAt: nowIso,
  };
}

/** Mở lại ngày đã chốt: bỏ nhật ký, đưa việc đã chuyển về lại ngày đó. */
export function reopenDay(plan: WeekPlan, date: string, nowIso: string): WeekPlan {
  const day = plan.days[date];
  if (!day?.closedAt) return plan;
  const ids = new Set(day.results.map((r) => r.taskId));
  const tasks = plan.tasks.map((t) => (ids.has(t.id)
    ? { ...t, day: date, status: 'OPEN' as const, reason: '', carriedFrom: t.carriedFrom === date ? '' : t.carriedFrom }
    : t));
  return { ...plan, tasks, days: { ...plan.days, [date]: { ...day, results: [], closedAt: '' } }, updatedAt: nowIso };
}

// ---------- Báo cáo tuần (BM-04) ----------

/** Tỷ lệ hoàn thành tuần theo việc (không tính Nhóm 4). */
export function weekRate(plan: Pick<WeekPlan, 'tasks'>): number | null {
  const tasks = plan.tasks.filter((t) => t.group !== 4);
  if (!tasks.length) return null;
  return tasks.filter((t) => t.status === 'DONE').length / tasks.length;
}

/** Mục 1, 2 lấy lại từ dữ liệu tuần (số liệu luôn mới); mục 3 chỉ điền khi còn trống. */
export function reportDraft(plan: WeekPlan): WeekReport {
  const done = plan.tasks.filter((t) => t.status === 'DONE');
  const slipped = plan.tasks.filter((t) => t.status !== 'DONE' && t.group !== 4);
  const counted = plan.tasks.filter((t) => t.group !== 4).length;
  const badNews = weekDates(plan.weekStart)
    .map((d) => (plan.days[d]?.badNews ? `${dayLabel(d, plan.weekStart)}: ${plan.days[d].badNews}` : ''))
    .filter(Boolean);
  const r = plan.report;
  return {
    ...r,
    deliverables: done.map((t) => `- ${t.critical ? '⭐ ' : ''}${t.title}`).join('\n'),
    completion: [
      `Hoàn thành ${done.length}/${counted} việc (${percent(weekRate(plan))}).`,
      ...slipped.map((t) => `- Trượt: ${t.title}${t.reason ? `. Lý do: ${t.reason}` : ''}`),
    ].join('\n'),
    risks: r.risks || badNews.join('\n'),
  };
}

export function reportIssue(report: WeekReport): string {
  if (!report.deliverables.trim()) return 'Ghi kết quả bàn giao trong tuần (mục 1).';
  if (!report.risks.trim()) return 'Mục 3 "Rủi ro và điểm tiêu cực" là bắt buộc. Không có thì ghi rõ "Không có" và vì sao.';
  if (!report.nextWeek.trim()) return 'Đề xuất 3 đến 5 mục tiêu cho tuần tới (mục 5).';
  return '';
}

// ---------- Sổ nút thắt (BM-05) ----------

export function newBottleneck(input: Partial<Bottleneck> & { project: string; item: string }, random: () => number = Math.random): Bottleneck {
  return {
    id: shortId('n', random),
    project: input.project.trim().slice(0, 120),
    item: input.item.trim().slice(0, 300),
    critical: !!input.critical,
    contact: (input.contact || '').trim().slice(0, 120),
    dueDate: input.dueDate || '',
    lastCheckIn: input.lastCheckIn || '',
    status: input.status || 'XANH',
    note: (input.note || '').trim().slice(0, 500),
    closed: false,
  };
}

export function bottleneckAlerts(rows: Bottleneck[], today: string): PlanWarning[] {
  const open = rows.filter((r) => !r.closed);
  const out: PlanWarning[] = [];
  open.filter((r) => r.status === 'DO').forEach((r) => {
    out.push({ level: 'alert', text: `${r.project}: "${r.item}" đang ĐỎ. Báo quản lý ngay bằng lời, không chờ cuối ngày.` });
  });
  open.filter((r) => r.dueDate && r.dueDate < today).forEach((r) => {
    out.push({ level: 'alert', text: `${r.project}: "${r.item}" đã quá hạn cam kết ${r.dueDate.split('-').reverse().join('/')}.` });
  });
  const stale = open.filter((r) => r.lastCheckIn !== today).length;
  if (stale > 0) out.push({ level: 'warn', text: `${stale} dòng chưa check-in hôm nay.` });
  return out;
}

export function checkIn(rows: Bottleneck[], id: string, today: string, status?: RiskLevel): Bottleneck[] {
  return rows.map((r) => (r.id === id ? { ...r, lastCheckIn: today, status: status || r.status } : r));
}

// ---------- Quyền hiển thị và tổng hợp nhóm ----------

export interface PlanViewer {
  role?: string;
  departmentCode?: string;
  entity?: string;
  status?: string;
  accountKind?: string;
}

function activeStaff(user: PlanViewer | null | undefined): user is PlanViewer {
  return !!user && user.status === 'ACTIVE' && (!user.accountKind || user.accountKind === 'STAFF');
}

export function isPlanBoard(user: PlanViewer | null | undefined): boolean {
  return activeStaff(user) && (user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC');
}

export function canSeeTeam(user: PlanViewer | null | undefined): boolean {
  return isPlanBoard(user) || (activeStaff(user) && user.role === 'DEPT_HEAD' && !!user.departmentCode);
}

export type QueryPlan = Array<{ field: string; value: string }>;

/** Truy vấn mà rules chứng minh được: Ban TGĐ xem cả công ty, trưởng phòng xem phòng mình. */
export function teamQueries(user: PlanViewer | null | undefined, kind: 'WEEK' | 'BOTTLENECKS', weekId: string): QueryPlan[] {
  if (!canSeeTeam(user)) return [];
  const base: QueryPlan = [{ field: 'kind', value: kind }, ...(kind === 'WEEK' ? [{ field: 'weekId', value: weekId }] : [])];
  if (isPlanBoard(user)) return [base];
  const dept = { field: 'departmentCode', value: user!.departmentCode || '' };
  if (user!.entity === 'ALL') return ['MIG', 'MVN', 'MSG', 'ALL'].map((e) => [...base, dept, { field: 'entity', value: e }]);
  return [[...base, dept, { field: 'entity', value: user!.entity || 'MIG' }]];
}

export interface TeamRow {
  ownerUid: string;
  ownerName: string;
  departmentCode: string;
  entity: string;
  plan: WeekPlan | null;
  tasks: number;
  stars: number;
  hours: number;
  capacity: number;
  rate: number | null;
  lowDays: number;
  redRows: number;
  staleRows: number;
  reported: boolean;
  reviewed: boolean;
}

export function teamSummary(plans: WeekPlan[], books: BottleneckBook[], today: string): TeamRow[] {
  const rows = new Map<string, TeamRow>();
  const row = (p: { ownerUid: string; ownerName: string; departmentCode: string; entity: string }): TeamRow => {
    const hit = rows.get(p.ownerUid);
    if (hit) return hit;
    const fresh: TeamRow = {
      ownerUid: p.ownerUid, ownerName: p.ownerName, departmentCode: p.departmentCode, entity: p.entity,
      plan: null, tasks: 0, stars: 0, hours: 0, capacity: 0, rate: null, lowDays: 0, redRows: 0, staleRows: 0, reported: false, reviewed: false,
    };
    rows.set(p.ownerUid, fresh);
    return fresh;
  };
  plans.forEach((p) => {
    const r = row(p);
    r.plan = p;
    r.tasks = p.tasks.filter((t) => t.group !== 4).length;
    r.stars = p.tasks.filter((t) => t.critical).length;
    r.hours = plannedHours(p.tasks);
    r.capacity = weekCapacity(p);
    r.rate = weekRate(p);
    r.lowDays = Object.values(p.days).filter((d) => d.closedAt && (dayRate(d) ?? 1) < DAY_RATE_THRESHOLD).length;
    r.reported = !!p.report.submittedAt;
    r.reviewed = !!p.review.at;
  });
  books.forEach((b) => {
    const r = row(b);
    const open = b.rows.filter((x) => !x.closed);
    r.redRows = open.filter((x) => x.status === 'DO').length;
    r.staleRows = open.filter((x) => x.lastCheckIn !== today).length;
  });
  return Array.from(rows.values()).sort((a, b) => b.redRows - a.redRows || a.ownerName.localeCompare(b.ownerName, 'vi'));
}

/** 12 nguyên tắc (Khối A), tên ngắn để nhắc trên màn hình. Toàn văn ở Thư viện tài liệu. */
export const PRINCIPLES = [
  'Kết quả là thước đo, không phải số giờ làm',
  'Ưu tiên là bất khả xâm phạm, làm song song có kiểm soát',
  'Quản lý nút thắt cổ chai, gọi tên và bám sát hằng ngày',
  'Không giao rồi quên, theo sát nhà cung cấp và đối tác',
  'Hạng mục sống còn, bảo vệ như tài sản quý nhất',
  'Luôn có phương án và ngày dự phòng',
  'Nói sớm điểm tiêu cực, nhận lỗi để học',
  'Giao tiếp đúng tuyến, đúng cấp độ, có xác nhận',
  'Hỏi kèm bối cảnh và phương án',
  'Kiểm chứng mọi cam kết bên ngoài, không dừng ở lời từ chối đầu tiên',
  'Sáng tạo trước khi tăng chi phí, tận dụng chuyên gia',
  'Hồ sơ hóa bằng hình ảnh, cả đội cùng nắm thông tin',
];
