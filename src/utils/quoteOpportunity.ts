/**
 * Lưu đồ V10.03, bước III: báo giá cho khách chỉ lập trên cơ hội đã được Ban TGĐ duyệt nhận làm đơn.
 * Trước đây báo giá lập tay không gắn cơ hội thì bỏ qua cả cổng nhận đơn lẫn cổng chi phí đầu vào.
 * Chủ repo chốt Ban TGĐ duyệt mọi đơn (ngưỡng 0), nên không còn miễn cho sản phẩm cũ dưới ngưỡng.
 * Máy chủ kiểm lại khi tạo báo giá: firestore.rules (quoteIssueCreateOk) đọc phiếu apr-feas-<opportunityId>.
 */
import type { ERPLead } from '../types/erp';

export type QuoteOpportunityGate = { ok: true } | { ok: false; message: string };

type GateLead = Pick<ERPLead, 'id' | 'code' | 'feasibilityStatus' | 'feasibilityApprovalId'>;

/**
 * `approval`: phiếu duyệt nhận làm đơn đọc được. null = đã đọc và không có; undefined = chưa đọc được.
 * Chỉ coi là đã duyệt khi phiếu nói đã duyệt, hoặc cơ hội ghi APPROVED và phiếu chưa đọc được.
 */
export function quoteOpportunityGate(
  lead: GateLead | undefined,
  approval: { status?: string } | null | undefined
): QuoteOpportunityGate {
  if (!lead) {
    return {
      ok: false,
      message: 'Báo giá phải gắn một cơ hội đã được duyệt nhận làm đơn. Chọn cơ hội, hoặc tạo cơ hội và trình duyệt trước.'
    };
  }
  if (approval?.status === 'Đã phê duyệt') return { ok: true };
  if (lead.feasibilityStatus === 'APPROVED' && approval === undefined) return { ok: true };
  if (approval?.status === 'Chờ phê duyệt' || lead.feasibilityStatus === 'PENDING') {
    return { ok: false, message: `Cơ hội ${lead.code} đang chờ duyệt nhận làm đơn. Chờ Ban TGĐ duyệt rồi mới lập báo giá.` };
  }
  if (approval?.status === 'Từ chối' || lead.feasibilityStatus === 'REJECTED') {
    return { ok: false, message: `Duyệt nhận làm đơn của cơ hội ${lead.code} đã bị trả lại. Sửa và trình lại trước khi lập báo giá.` };
  }
  return {
    ok: false,
    message: `Cơ hội ${lead.code} chưa được duyệt nhận làm đơn. Ban TGĐ duyệt mọi đơn, kể cả sản phẩm cũ, trước khi lập báo giá.`
  };
}

/** Như feasibilityApprovalIdOf, không kéo theo kết nối Firestore. Rules đọc đúng apr-feas-<id>. */
export function feasibilityIdForQuote(lead: Pick<ERPLead, 'id'>): string {
  return `apr-feas-${lead.id}`;
}

/** Cơ hội còn mở của khách để chọn khi lập báo giá tay: đã duyệt nhận đơn xếp trước. */
export function quoteCandidateLeads<T extends Pick<ERPLead, 'id' | 'customerId' | 'stage' | 'feasibilityStatus' | 'updatedAt'>>(
  leads: T[],
  customerId: string
): T[] {
  return leads
    .filter((lead) => lead.customerId === customerId && lead.stage !== 'LOST' && lead.stage !== 'WON' && lead.stage !== 'ON_HOLD')
    .sort((a, b) => {
      const rank = (lead: T) => (lead.feasibilityStatus === 'APPROVED' ? 0 : 1);
      return rank(a) - rank(b) || (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
}
