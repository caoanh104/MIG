/**
 * Phễu KD03: cột "Đã gửi Báo giá" chỉ nhận cơ hội đã có báo giá thật.
 * Chọn giai đoạn 04 lúc tạo cơ hội không được hiện như đã gửi. Không ghi đè dữ liệu cũ.
 */
import type { LeadStage } from '../types/erp';
import { leadQuoteId } from './leadQuoteGuard';
import { CONTEXT_LIST_CAP } from './listCap';

/** Sổ báo giá trên máy đã chạm mức tải: chưa kết luận là cơ hội không có báo giá. */
export function quoteListComplete(quotes: readonly unknown[]): boolean {
  return quotes.length < CONTEXT_LIST_CAP;
}

export type FunnelLead = {
  id: string;
  customerId?: string;
  stage: LeadStage | string;
};

export type FunnelQuote = {
  id: string;
  opportunityId?: string;
  customerId?: string;
};

const QUOTE_STAGES = new Set(['QUOTING', 'NEGOTIATION']);

/** Báo giá gắn cơ hội, hoặc báo giá cũ chưa có opportunityId nhưng cùng khách với cơ hội đang ở bước báo giá. */
export function quoteBelongsToLead(quote: FunnelQuote, lead: FunnelLead): boolean {
  if (quote.opportunityId) return quote.opportunityId === lead.id;
  if (quote.id === leadQuoteId(lead.id)) return true;
  return Boolean(
    quote.customerId &&
      lead.customerId &&
      quote.customerId === lead.customerId &&
      (lead.stage === 'QUOTING' || lead.stage === 'NEGOTIATION' || lead.stage === 'WON')
  );
}

export function leadHasRealQuote(lead: FunnelLead, quotes: FunnelQuote[]): boolean {
  return quotes.some((quote) => quoteBelongsToLead(quote, lead));
}

/**
 * Cột phễu. Cơ hội lưu QUOTING mà chưa có báo giá hiện ở cột tư vấn / giải pháp,
 * không vào "Đã gửi Báo giá". Các giai đoạn khác giữ nguyên.
 */
export function funnelDisplayStage(lead: FunnelLead, quotes: FunnelQuote[]): LeadStage {
  const stage = lead.stage as LeadStage;
  if (stage === 'QUOTING' && !leadHasRealQuote(lead, quotes) && quoteListComplete(quotes)) return 'SOLUTION';
  return stage;
}

/** Câu chặn khi nhảy sang bước báo giá / đàm phán mà chưa lập báo giá. Rỗng khi được chuyển. */
export function quoteStageBlock(
  lead: FunnelLead,
  nextStage: string,
  quotes: FunnelQuote[]
): string {
  if (!QUOTE_STAGES.has(nextStage)) return '';
  if (lead.stage === nextStage) return '';
  if (leadHasRealQuote(lead, quotes)) return '';
  // Báo giá cũ chưa gắn opportunityId chỉ khớp khi cơ hội đã ở bước báo giá trở đi.
  // Khi nhảy từ bước trước, xét lại như thể cơ hội đã vào bước đích.
  if (leadHasRealQuote({ ...lead, stage: nextStage }, quotes)) return '';
  if (!quoteListComplete(quotes)) return '';
  return 'Chưa có báo giá cho cơ hội này. Lập báo giá trước khi chuyển sang bước đã gửi báo giá hoặc đàm phán.';
}

/**
 * Báo cáo hoạt động KD03: nếu bước đích bị cổng báo giá chặn thì giữ bước hiện tại
 * (cơ hội mới thì về tư vấn / giải pháp), không hủy cả lần lưu báo cáo.
 */
export function clampLeadStageForQuoteGate(
  lead: FunnelLead | null | undefined,
  requested: string,
  quotes: FunnelQuote[]
): { stage: string; held: string } {
  if (!lead) {
    const held = createLeadStageBlock(requested);
    return held ? { stage: 'SOLUTION', held } : { stage: requested, held: '' };
  }
  const held = quoteStageBlock(lead, requested, quotes);
  return held ? { stage: String(lead.stage), held } : { stage: requested, held: '' };
}

export function createLeadStageBlock(stage: string): string {
  if (stage === 'QUOTING' || stage === 'NEGOTIATION' || stage === 'WON') {
    return 'Không tạo cơ hội thẳng ở bước báo giá, đàm phán hoặc thắng thầu. Lập báo giá sau khi đủ điều kiện.';
  }
  return '';
}
