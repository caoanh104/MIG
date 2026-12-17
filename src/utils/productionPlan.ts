/**
 * Lưu đồ V10.03, giai đoạn V–VI:
 * - Kế hoạch sản xuất MVN: nhân lực, thiết bị, công suất theo mốc; tính tải so với công suất, cảnh báo quá tải.
 * - Mẫu kế hoạch riêng cho đơn R&D: thiết kế, mẫu, thử nghiệm, hoàn thiện, chuyển giao.
 * - Chặn quét sản xuất (MES) khi chưa có kế hoạch được duyệt.
 * Chỉ tính toán và hiển thị; quyền thật ở firestore.rules và hàm máy chủ.
 */
import type { ExecutionPlan, PlanMilestone } from '../types/erp';
import { isRdOrderType } from './rdOrder';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function dayIndex(day: string): number | null {
  if (!DAY_RE.test(day)) return null;
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isNaN(t) ? null : Math.round(t / DAY_MS);
}

/** Ngày làm việc từ ngày bắt đầu tới ngày xong (tính cả hai đầu), thứ 2 đến thứ 7, bỏ Chủ nhật. */
export function workingDaysBetween(startDate: string, dueDate: string): number {
  const a = dayIndex(startDate);
  const b = dayIndex(dueDate);
  if (a === null || b === null || b < a) return 0;
  let days = 0;
  for (let d = a; d <= b; d += 1) {
    // 1970-01-01 là thứ Năm: (d + 4) % 7 === 0 là Chủ nhật.
    if ((d + 4) % 7 !== 0) days += 1;
  }
  return days;
}

const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

export interface MilestoneLoad {
  id: string;
  title: string;
  days: number;
  plannedQty: number;
  capacity: number;
  /** Tải so với công suất (%), null khi thiếu số liệu. */
  loadPercent: number | null;
  overloaded: boolean;
  headcount: number;
  equipment: string;
}

export function milestoneLoad(m: PlanMilestone): MilestoneLoad {
  const days = workingDaysBetween(m.startDate, m.dueDate);
  const plannedQty = positive(m.plannedQty) ? m.plannedQty : 0;
  const capacity = positive(m.capacityPerDay) ? m.capacityPerDay * days : 0;
  const loadPercent = plannedQty > 0 && capacity > 0 ? Math.round((plannedQty / capacity) * 1000) / 10 : null;
  return {
    id: m.id,
    title: m.title,
    days,
    plannedQty,
    capacity,
    loadPercent,
    overloaded: plannedQty > 0 && (capacity <= 0 ? positive(m.capacityPerDay) : plannedQty > capacity),
    headcount: positive(m.headcount) ? Math.round(m.headcount) : 0,
    equipment: (m.equipment || '').trim()
  };
}

export interface PlanLoadSummary {
  rows: MilestoneLoad[];
  totalPlanned: number;
  /** Số người cần cao nhất trong một ngày (các mốc chồng ngày cộng dồn). */
  peakHeadcount: number;
  peakDay: string;
  headcountOverloaded: boolean;
  /** Thiết bị bị hai mốc chồng ngày cùng dùng. */
  equipmentClashes: string[];
  warnings: string[];
}

function dayString(index: number): string {
  return new Date(index * DAY_MS).toISOString().slice(0, 10);
}

function equipmentList(text: string): string[] {
  return text
    .split(/[,;\n]/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

/** Tải của cả kế hoạch: từng mốc, đỉnh nhân lực, trùng thiết bị, so với số lượng đặt. */
export function planLoadSummary(
  milestones: PlanMilestone[],
  availableHeadcount?: number,
  orderQuantity?: number
): PlanLoadSummary {
  const rows = milestones.map(milestoneLoad);
  const warnings: string[] = [];
  rows.forEach((row) => {
    if (row.plannedQty > 0 && row.days === 0) {
      warnings.push(`Mốc "${row.title || row.id}" thiếu ngày bắt đầu/ngày xong hợp lệ.`);
    } else if (row.overloaded && row.capacity > 0) {
      warnings.push(
        `Mốc "${row.title || row.id}" quá tải: cần ${row.plannedQty.toLocaleString('vi-VN')} sp trong ${row.days} ngày, công suất ${row.capacity.toLocaleString('vi-VN')} sp (${row.loadPercent}%).`
      );
    } else if (row.plannedQty > 0 && row.capacity === 0) {
      warnings.push(`Mốc "${row.title || row.id}" có số lượng nhưng chưa nhập công suất / ngày.`);
    }
  });

  const perDay = new Map<number, number>();
  const equipmentByDay = new Map<string, Set<string>>();
  const clashes = new Set<string>();
  milestones.forEach((m, i) => {
    const a = dayIndex(m.startDate);
    const b = dayIndex(m.dueDate);
    if (a === null || b === null || b < a || b - a > 3660) return;
    const people = rows[i].headcount;
    const gear = equipmentList(rows[i].equipment);
    for (let d = a; d <= b; d += 1) {
      if ((d + 4) % 7 === 0) continue;
      if (people) perDay.set(d, (perDay.get(d) || 0) + people);
      gear.forEach((name) => {
        const key = `${d}`;
        const owners = equipmentByDay.get(`${key}|${name}`) || new Set<string>();
        owners.add(m.id);
        equipmentByDay.set(`${key}|${name}`, owners);
        if (owners.size > 1) clashes.add(name);
      });
    }
  });
  let peakHeadcount = 0;
  let peakDay = '';
  perDay.forEach((count, day) => {
    if (count > peakHeadcount) {
      peakHeadcount = count;
      peakDay = dayString(day);
    }
  });
  const headcountOverloaded = positive(availableHeadcount) && peakHeadcount > availableHeadcount;
  if (headcountOverloaded) {
    warnings.push(`Quá tải nhân lực: ngày ${peakDay} cần ${peakHeadcount} người, chỉ bố trí được ${availableHeadcount}.`);
  }
  const equipmentClashes = [...clashes];
  if (equipmentClashes.length) {
    warnings.push(`Thiết bị bị hai mốc dùng cùng ngày: ${equipmentClashes.join(', ')}. Kiểm tra lại lịch chuyền.`);
  }
  const totalPlanned = rows.reduce((sum, row) => sum + row.plannedQty, 0);
  if (positive(orderQuantity) && totalPlanned > 0 && totalPlanned < orderQuantity) {
    warnings.push(
      `Tổng số lượng các mốc (${totalPlanned.toLocaleString('vi-VN')}) chưa đủ số lượng đặt hàng (${orderQuantity.toLocaleString('vi-VN')}).`
    );
  }
  return { rows, totalPlanned, peakHeadcount, peakDay, headcountOverloaded, equipmentClashes, warnings };
}

/**
 * Kế hoạch sản xuất MVN phải có ít nhất một mốc sản xuất đủ số lượng, công suất / ngày, nhân lực và thiết bị.
 * Trả '' khi đạt. Pháp nhân khác không bắt buộc.
 */
export function productionPlanIssue(entity: string | undefined, milestones: PlanMilestone[]): string {
  if (entity !== 'MVN') return '';
  const full = milestones.some(
    (m) => positive(m.plannedQty) && positive(m.capacityPerDay) && positive(m.headcount) && Boolean((m.equipment || '').trim())
  );
  return full
    ? ''
    : 'Kế hoạch sản xuất MVN cần ít nhất một mốc sản xuất có số lượng, công suất / ngày, số người và thiết bị.';
}

/** Tổng số lượng đặt của hợp đồng (cộng các dòng hàng). */
export function contractOrderQuantity(items: Array<{ quantity?: number }> | undefined): number {
  return (items || []).reduce((sum, item) => sum + (positive(item.quantity) ? item.quantity : 0), 0);
}

// ---- Mẫu kế hoạch đơn R&D ----

export const RD_PHASE_LABELS: Record<string, string> = {
  THIET_KE: 'Thiết kế',
  MAU: 'Làm mẫu',
  THU_NGHIEM: 'Thử nghiệm',
  HOAN_THIEN: 'Hoàn thiện thiết kế',
  CHUYEN_GIAO: 'Chuyển giao sản xuất'
};

const RD_TEMPLATE: Array<{ phase: string; title: string; days: number }> = [
  { phase: 'THIET_KE', title: 'Thiết kế: yêu cầu kỹ thuật, sơ đồ, BOM sơ bộ', days: 15 },
  { phase: 'MAU', title: 'Làm mẫu (prototype)', days: 10 },
  { phase: 'THU_NGHIEM', title: 'Thử nghiệm, khắc phục lỗi', days: 10 },
  { phase: 'HOAN_THIEN', title: 'Hoàn thiện thiết kế, chốt tài liệu kỹ thuật', days: 7 },
  { phase: 'CHUYEN_GIAO', title: 'Chuyển giao thiết kế sang Công nghệ / Sản xuất', days: 3 }
];

function addDays(day: string, days: number): string {
  const index = dayIndex(day);
  return index === null ? '' : dayString(index + days);
}

/** Năm mốc mẫu cho đơn R&D, nối tiếp nhau từ ngày bắt đầu (có thể sửa sau). */
export function rdTemplateMilestones(owner: string, startDate: string, stamp = Date.now()): PlanMilestone[] {
  let cursor = DAY_RE.test(startDate) ? startDate : '';
  return RD_TEMPLATE.map((step, i) => {
    const start = cursor;
    const due = start ? addDays(start, step.days - 1) : '';
    cursor = due ? addDays(due, 1) : '';
    return { id: `ms-rd-${stamp}-${i + 1}`, title: step.title, owner, startDate: start, dueDate: due, phase: step.phase };
  });
}

/** Đơn R&D có dùng mẫu kế hoạch không (để hiện trạng thái từng mốc). */
export function isRdTemplatePlan(plan: Pick<ExecutionPlan, 'orderType' | 'milestones'> | null | undefined): boolean {
  return Boolean(plan && isRdOrderType(plan.orderType) && plan.milestones?.some((m) => m.phase && RD_PHASE_LABELS[m.phase]));
}

export const RD_STEP_LABELS: Record<string, string> = {
  CHUA_BAT_DAU: 'Chưa bắt đầu',
  DANG_LAM: 'Đang làm',
  VUONG: 'Vướng',
  XONG: 'Xong'
};

// ---- Chặn quét sản xuất khi kế hoạch chưa duyệt ----

/** Kế hoạch đã duyệt mà người quét được chọn (cùng pháp nhân, hoặc mọi pháp nhân với Ban TGĐ / ALL). */
export function scanPlanOptions<T extends Pick<ExecutionPlan, 'id' | 'entity' | 'status'>>(plans: T[], entity: string): T[] {
  return plans.filter((plan) => plan.status === 'APPROVED' && (entity === 'ALL' || plan.entity === entity));
}

export const SCAN_NO_PLAN =
  'Chưa có kế hoạch sản xuất / thực hiện nào được duyệt, chưa ghi nhận quét sản xuất được. Trình duyệt kế hoạch trước (KD07).';

/** '' khi quét được; ngược lại là lý do chặn. */
export function scanPlanBlock(
  plans: Array<Pick<ExecutionPlan, 'id' | 'entity' | 'status'>>,
  entity: string,
  planId: string
): string {
  const options = scanPlanOptions(plans, entity);
  if (options.length === 0) return SCAN_NO_PLAN;
  if (!planId) return 'Chọn kế hoạch sản xuất đã duyệt cho lần quét này.';
  return options.some((plan) => plan.id === planId) ? '' : 'Kế hoạch đã chọn chưa được duyệt hoặc thuộc pháp nhân khác.';
}
