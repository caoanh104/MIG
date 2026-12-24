/**
 * Chi phí đầu vào cho báo giá.
 * Đánh giá của Ban Công nghệ (phân hệ 06, `ptech-`) là thông tin tham khảo: Kinh doanh vẫn trình
 * duyệt nhận làm đơn khi chưa có đánh giá. Lập báo giá vẫn cần bản đánh giá này.
 * Quản lý sản xuất vẫn gửi được báo giá sản xuất, không bắt buộc.
 *
 * Lưu trong `erp_ecn` với `recordKind: 'PRODUCTION_COST'`, mỗi cơ hội tối đa một bản của mỗi nguồn
 * (`ptech-` Ban Công nghệ, `pcost-` Quản lý sản xuất), luôn ở trạng thái DRAFT nên firestore.rules hiện có
 * cho nhân sự nội bộ cùng pháp nhân tạo và sửa. Ai được nhập và các cổng mới chỉ kiểm ở giao diện.
 */
import type { EcnRecord } from './qualityLifecycle';
import { isAccountActive, isExecutiveUser } from './dutyRoles';
import type { ProductionCostAttachment } from './productionCostFile';
import { isDeptMember } from './extraDepartments';

export const PRODUCTION_COST_KIND = 'PRODUCTION_COST';

/** CONG_NGHE: Ban Công nghệ đánh giá. SAN_XUAT: Quản lý sản xuất báo giá sản xuất (bản cũ không có trường này). */
export type CostSource = 'CONG_NGHE' | 'SAN_XUAT';

export interface ProductionCost extends EcnRecord {
  recordKind: typeof PRODUCTION_COST_KIND;
  leadId: string;
  leadCode: string;
  customerName: string;
  /** Giá thành sản xuất cho cả đơn, chưa gồm lợi nhuận và thuế. */
  costVnd: number;
  /** Thời gian sản xuất dự kiến, tính bằng ngày. */
  leadTimeDays: number;
  /** Cách tính, điều kiện, rủi ro. */
  costNote: string;
  sentAt: string;
  costSource?: CostSource;
  /** Chỉ bản của Ban Công nghệ: false = đánh giá không khả thi. */
  feasible?: boolean;
  /** Một tệp Excel của báo giá sản xuất. Bản cũ và bản Công nghệ không có. */
  attachments?: ProductionCostAttachment[];
}

type Actor = Parameters<typeof isExecutiveUser>[0];
type LeadLike = { id: string; code?: string; entity?: string; stage?: string };

export const isProductionCostRecord = (item: unknown): item is ProductionCost =>
  Boolean(item) && (item as { recordKind?: unknown }).recordKind === PRODUCTION_COST_KIND;

export const productionCostDocId = (leadId: string): string =>
  `pcost-${leadId}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 120);

export const techCostDocId = (leadId: string): string =>
  `ptech-${leadId}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 120);

export const costSourceOf = (item: { costSource?: unknown }): CostSource =>
  item.costSource === 'CONG_NGHE' ? 'CONG_NGHE' : 'SAN_XUAT';

const legalOf = (entity: string | undefined) => (entity === 'MVN' || entity === 'MSG' ? entity : 'MIG');

/** Ban Công nghệ / Trung tâm nghiên cứu PTSP của đúng pháp nhân, hoặc Ban Tổng Giám đốc. */
export function canEnterTechCost(user: Actor, entity: string | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  if (isExecutiveUser(user)) return true;
  const actor = user as { departmentCode?: string; entity?: string };
  // Trung tâm nghiên cứu PTSP có nhóm quyền riêng từ 12/2026 (rules techProfileOk nhận cả hai).
  return (isDeptMember(user, 'KHOI_RD_CONG_NGHE') || isDeptMember(user, 'TT_NC_PTSP')) && (actor.entity === 'ALL' || actor.entity === legalOf(entity));
}

/** Quản lý sản xuất của đúng pháp nhân, hoặc Ban Tổng Giám đốc. */
export function canEnterProductionCost(user: Actor, entity: string | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  if (isExecutiveUser(user)) return true;
  const actor = user as { departmentCode?: string; entity?: string };
  return isDeptMember(user, 'KHOI_SAN_XUAT_MES') && (actor.entity === 'ALL' || actor.entity === legalOf(entity));
}

export function productionCostIssue(
  input: { costVnd: number; leadTimeDays: number; costNote: string },
  source: CostSource = 'SAN_XUAT'
): string {
  const tech = source === 'CONG_NGHE';
  if (!Number.isFinite(input.costVnd) || input.costVnd <= 0) {
    return tech ? 'Nhập chi phí đầu vào dự kiến lớn hơn 0.' : 'Nhập giá thành sản xuất lớn hơn 0.';
  }
  if (!Number.isInteger(input.leadTimeDays) || input.leadTimeDays <= 0 || input.leadTimeDays > 3650) {
    return tech ? 'Nhập thời gian thực hiện dự kiến, tính bằng ngày.' : 'Nhập thời gian sản xuất, tính bằng ngày.';
  }
  if (tech && !input.costNote.trim()) return 'Ghi đánh giá khả thi: tính năng, yêu cầu kỹ thuật, rủi ro.';
  if (input.costNote.trim().length > 2000) return 'Ghi chú tối đa 2000 ký tự.';
  return '';
}

type CostLike = { leadId?: string; costVnd?: number; costSource?: unknown; feasible?: unknown };

/** Bản của một nguồn cho cơ hội. Bản cũ không có costSource được coi là của Quản lý sản xuất. */
export function productionCostFor<T extends { leadId?: string; costSource?: unknown }>(
  leadId: string,
  records: T[],
  source: CostSource = 'SAN_XUAT'
): T | undefined {
  return records.find((item) => item.leadId === leadId && costSourceOf(item) === source);
}

/** Cơ hội còn mở mà nguồn này chưa gửi: việc đang chờ Ban Công nghệ (hoặc Quản lý sản xuất). */
export function leadsAwaitingCost<L extends LeadLike>(
  leads: L[],
  records: Array<{ leadId?: string; costSource?: unknown }>,
  source: CostSource = 'SAN_XUAT'
): L[] {
  const done = new Set(records.filter((item) => costSourceOf(item) === source).map((item) => item.leadId));
  return leads.filter((lead) => lead.stage !== 'WON' && lead.stage !== 'LOST' && lead.stage !== 'ON_HOLD' && !done.has(lead.id));
}

export type ProductionCostGate = { ok: true; costVnd: number } | { ok: false; message: string };

/**
 * Cổng lập báo giá: cần đánh giá khả thi và chi phí đầu vào của Ban Công nghệ.
 * Duyệt nhận làm đơn không dùng cổng này.
 */
export function productionCostGate(lead: LeadLike, records: CostLike[]): ProductionCostGate {
  const found = productionCostFor(lead.id, records, 'CONG_NGHE');
  if (found && found.feasible === false) {
    return {
      ok: false,
      message: 'Ban Công nghệ đánh giá đơn này không khả thi (phân hệ 06). Trao đổi lại với khách hàng hoặc đề nghị Ban Công nghệ đánh giá lại.'
    };
  }
  if (found && typeof found.costVnd === 'number' && found.costVnd > 0) return { ok: true, costVnd: found.costVnd };
  // Cổng này chỉ chặn lập báo giá (xem chú thích trên), nên câu báo không nhắc tới trình duyệt.
  if (found) {
    return {
      ok: false,
      message: 'Ban Công nghệ đã đánh giá cơ hội này nhưng chưa ghi chi phí đầu vào dự kiến (phân hệ 06). Có chi phí đầu vào rồi mới lập báo giá.'
    };
  }
  return {
    ok: false,
    message: 'Ban Công nghệ chưa đánh giá khả thi và chi phí đầu vào dự kiến cho cơ hội này (phân hệ 06). Có đánh giá rồi mới lập báo giá.'
  };
}

/** Báo giá nhập giá vốn theo dòng: tổng giá vốn không được bỏ trống khi đã có chi phí đầu vào dự kiến. */
export function quoteCostIssue(enteredCostVnd: number, estimatedCostVnd: number): string {
  if (Number.isFinite(enteredCostVnd) && enteredCostVnd > 0) return '';
  return `Chưa nhập giá vốn. Ban Công nghệ ước tính chi phí đầu vào ${Math.round(estimatedCostVnd).toLocaleString('vi-VN')} đ; nhập giá vốn các dòng theo báo giá nhà cung cấp.`;
}
