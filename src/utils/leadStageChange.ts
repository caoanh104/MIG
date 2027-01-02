/**
 * Đổi bước phễu của cơ hội và cộng giá trị phễu. Hàm thuần.
 * Xác suất đi theo bước (cùng bảng với cột phễu KD03); trước đây đổi bước ở bảng cơ hội giữ nguyên xác suất cũ,
 * nên cơ hội đã thất bại vẫn được cộng vào doanh thu dự báo.
 */
import type { ERPLead, LeadStage, OpportunityStageLog } from '../types/erp';

export const STAGE_PROBABILITY: Partial<Record<LeadStage, number>> = {
  NEW: 20,
  QUALIFIED: 40,
  SURVEY: 40,
  SOLUTION: 60,
  DEMO_SAMPLE: 60,
  QUOTING: 75,
  NEGOTIATION: 90,
  WON: 100,
  LOST: 0
};

const DAY_MS = 86_400_000;

/** Ngày trong chuỗi giờ kiểu Việt ("14:20:05 2/1/2027", "2/1/2027"). null khi không đọc được. */
function dayOf(text: string | undefined): number | null {
  const m = String(text || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : null;
}

/** Bản cơ hội ở bước mới: kèm xác suất của bước và một dòng lịch sử. Bước không đổi thì trả nguyên bản. */
export function withLeadStage(lead: ERPLead, stage: LeadStage, by: string, note: string, now: Date = new Date()): ERPLead {
  if (lead.stage === stage) return lead;
  const history: OpportunityStageLog[] = lead.stageHistory || [];
  const today = now.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const since = dayOf(history[history.length - 1]?.changedAt);
  const end = dayOf(today);
  return {
    ...lead,
    stage,
    probability: STAGE_PROBABILITY[stage] ?? lead.probability,
    stageHistory: [
      ...history,
      {
        id: `stg-${now.getTime()}`,
        fromStage: lead.stage,
        toStage: stage,
        changedAt: today,
        changedBy: by,
        durationDays: since !== null && end !== null ? Math.max(0, Math.round((end - since) / DAY_MS)) : 0,
        note
      }
    ],
    updatedAt: now.toISOString()
  };
}

type Weighted = { stage?: string; estimatedValue?: number; probability?: number };

/** Xác suất dùng để cộng dự báo: thắng là 100, thất bại là 0, còn lại theo số trên cơ hội rồi tới số của bước. */
export function leadProbability(lead: Weighted): number {
  if (lead.stage === 'WON' || lead.stage === 'LOST') return STAGE_PROBABILITY[lead.stage] ?? 0;
  return lead.probability ?? STAGE_PROBABILITY[lead.stage as LeadStage] ?? 0;
}

/** Tổng giá trị phễu và doanh thu có trọng số. Cơ hội đã thất bại không tính. */
export function pipelineTotals(leads: readonly Weighted[]): { value: number; weighted: number } {
  let value = 0;
  let weighted = 0;
  for (const lead of leads) {
    if (lead.stage === 'LOST') continue;
    const amount = Number(lead.estimatedValue) || 0;
    value += amount;
    weighted += (amount * leadProbability(lead)) / 100;
  }
  return { value, weighted: Math.round(weighted) };
}

const CLOSED = new Set(['WON', 'LOST']);

/** Cơ hội mà báo cáo hoạt động cập nhật: cơ hội đã gắn, không thì cơ hội còn mở của khách. Không đụng cơ hội đã đóng. */
export function leadForReport<T extends Pick<ERPLead, 'id' | 'customerId' | 'stage'>>(
  leads: readonly T[],
  activity: { opportunityId?: string; customerId?: string }
): T | undefined {
  const linked = activity.opportunityId ? leads.find((lead) => lead.id === activity.opportunityId) : undefined;
  if (linked) return linked;
  return activity.customerId
    ? leads.find((lead) => lead.customerId === activity.customerId && !CLOSED.has(lead.stage))
    : undefined;
}

/** Bước gợi ý khi báo cáo: bước kế tiếp; từ đàm phán trở đi giữ nguyên, không kéo cơ hội đã thắng lùi lại. */
export function suggestedReportStage(lead: Pick<ERPLead, 'stage'> | undefined): LeadStage {
  if (!lead) return 'SOLUTION';
  if (lead.stage === 'NEW') return 'QUALIFIED';
  if (lead.stage === 'QUALIFIED' || lead.stage === 'SURVEY') return 'SOLUTION';
  if (lead.stage === 'SOLUTION' || lead.stage === 'DEMO_SAMPLE') return 'QUOTING';
  if (lead.stage === 'QUOTING') return 'NEGOTIATION';
  return lead.stage;
}
