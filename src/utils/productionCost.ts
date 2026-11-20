/**
 * Giá thành sản xuất do Quản lý sản xuất nhập trước khi Kinh doanh lập báo giá
 * (cơ cấu mới giao "báo giá sản xuất" cho Quản lý sản xuất).
 *
 * Lưu trong `erp_ecn` với `recordKind: 'PRODUCTION_COST'`, mỗi cơ hội một bản ghi, luôn ở trạng thái
 * DRAFT nên firestore.rules hiện có cho nhân sự nội bộ cùng pháp nhân tạo và sửa. Ai được nhập và
 * cổng "chưa có giá thành thì chưa báo giá" mới chỉ kiểm ở giao diện.
 */
import type { EcnRecord } from './qualityLifecycle';
import { isAccountActive, isExecutiveUser } from './dutyRoles';

export const PRODUCTION_COST_KIND = 'PRODUCTION_COST';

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
}

type Actor = Parameters<typeof isExecutiveUser>[0];
type LeadLike = { id: string; code?: string; entity?: string; stage?: string };

export const isProductionCostRecord = (item: unknown): item is ProductionCost =>
  Boolean(item) && (item as { recordKind?: unknown }).recordKind === PRODUCTION_COST_KIND;

export const productionCostDocId = (leadId: string): string =>
  `pcost-${leadId}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 120);

/** Quản lý sản xuất của đúng pháp nhân, hoặc Ban Tổng Giám đốc. */
export function canEnterProductionCost(user: Actor, entity: string | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  if (isExecutiveUser(user)) return true;
  const actor = user as { departmentCode?: string; entity?: string };
  const legal = entity === 'MVN' || entity === 'MSG' ? entity : 'MIG';
  return actor.departmentCode === 'KHOI_SAN_XUAT_MES' && (actor.entity === 'ALL' || actor.entity === legal);
}

export function productionCostIssue(input: { costVnd: number; leadTimeDays: number; costNote: string }): string {
  if (!Number.isFinite(input.costVnd) || input.costVnd <= 0) return 'Nhập giá thành sản xuất lớn hơn 0.';
  if (!Number.isInteger(input.leadTimeDays) || input.leadTimeDays <= 0 || input.leadTimeDays > 3650) {
    return 'Nhập thời gian sản xuất, tính bằng ngày.';
  }
  if (input.costNote.trim().length > 2000) return 'Ghi chú tối đa 2000 ký tự.';
  return '';
}

export function productionCostFor<T extends { leadId?: string }>(leadId: string, records: T[]): T | undefined {
  return records.find((item) => item.leadId === leadId);
}

/** Cơ hội còn mở mà chưa có giá thành: việc đang chờ Quản lý sản xuất. */
export function leadsAwaitingCost<L extends LeadLike>(leads: L[], records: Array<{ leadId?: string }>): L[] {
  const done = new Set(records.map((item) => item.leadId));
  return leads.filter((lead) => lead.stage !== 'WON' && lead.stage !== 'LOST' && lead.stage !== 'ON_HOLD' && !done.has(lead.id));
}

export type ProductionCostGate = { ok: true; costVnd: number } | { ok: false; message: string };

/** Chưa có giá thành của Quản lý sản xuất thì chưa lập báo giá cho cơ hội. */
export function productionCostGate(lead: LeadLike, records: Array<{ leadId?: string; costVnd?: number }>): ProductionCostGate {
  const found = productionCostFor(lead.id, records);
  if (found && typeof found.costVnd === 'number' && found.costVnd > 0) return { ok: true, costVnd: found.costVnd };
  return {
    ok: false,
    message: 'Quản lý sản xuất chưa nhập giá thành sản xuất cho cơ hội này (phân hệ 10). Có giá thành rồi mới lập báo giá.'
  };
}

/** Báo giá nhập giá vốn theo dòng: tổng giá vốn không được bỏ trống khi đã có giá thành sản xuất. */
export function quoteCostIssue(enteredCostVnd: number, productionCostVnd: number): string {
  if (Number.isFinite(enteredCostVnd) && enteredCostVnd > 0) return '';
  return `Chưa nhập giá vốn. Quản lý sản xuất đã gửi giá thành ${Math.round(productionCostVnd).toLocaleString('vi-VN')} đ, nhập giá vốn các dòng theo số này.`;
}
