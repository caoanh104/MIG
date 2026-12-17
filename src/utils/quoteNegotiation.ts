/**
 * Lưu đồ V10.03, bước III, nhánh "khách hàng không đồng ý giá bán → thương lượng":
 * báo giá đã gửi chuyển sang NEGOTIATING kèm đề nghị của khách. Kinh doanh sửa giá thì báo giá về
 * chờ duyệt và tờ trình giá mở lại (TCKT xác nhận lại, Ban TGĐ duyệt lại) rồi mới gửi khách lần nữa.
 * Khách đồng ý giữ giá cũ thì gửi lại đúng báo giá đã duyệt. Mỗi vòng lưu trong negotiationRounds.
 * Rules không cần đổi: NEGOTIATING không phải trạng thái phát hành; quay lại SENT vẫn phải khớp tờ trình đã duyệt.
 */
import type { ERPQuote, QuoteNegotiationRound } from '../types/erp';

export const NEGOTIATION_REQUEST_MAX = 1000;
export const NEGOTIATION_ROUNDS_MAX = 30;

type NegotiableQuote = Pick<ERPQuote, 'status' | 'totalAmount' | 'negotiationRounds'>;

export function canRecordNegotiation(quote: Pick<ERPQuote, 'status'>): boolean {
  return quote.status === 'SENT';
}

export function negotiationIssue(request: string, targetTotal: number): string {
  const text = request.trim();
  if (!text) return 'Ghi khách đề nghị chỉnh gì (giá, số lượng, điều khoản).';
  if (text.length > NEGOTIATION_REQUEST_MAX) return `Đề nghị của khách tối đa ${NEGOTIATION_REQUEST_MAX} ký tự.`;
  if (!Number.isFinite(targetTotal) || targetTotal < 0) return 'Giá khách đề nghị không hợp lệ.';
  return '';
}

export function openRoundOf(quote: Pick<ERPQuote, 'negotiationRounds'>): QuoteNegotiationRound | undefined {
  const rounds = quote.negotiationRounds || [];
  const last = rounds[rounds.length - 1];
  return last && !last.outcome ? last : undefined;
}

/** Ghi một vòng khách đề nghị chỉnh giá. Báo giá chuyển NEGOTIATING (không còn gửi được). */
export function recordCustomerCounter<T extends NegotiableQuote>(
  quote: T,
  request: string,
  targetTotal: number,
  by: string,
  now: Date = new Date()
): T & { status: 'NEGOTIATING'; negotiationRounds: QuoteNegotiationRound[] } {
  const rounds = quote.negotiationRounds || [];
  const round: QuoteNegotiationRound = {
    round: rounds.length + 1,
    requestedAt: now.toISOString(),
    requestedBy: by.slice(0, 120) || 'Kinh doanh',
    customerRequest: request.trim().slice(0, NEGOTIATION_REQUEST_MAX),
    previousTotal: Math.round(Number(quote.totalAmount) || 0)
  };
  if (targetTotal > 0) round.customerTargetTotal = Math.round(targetTotal);
  return {
    ...quote,
    status: 'NEGOTIATING',
    negotiationRounds: [...rounds, round].slice(-NEGOTIATION_ROUNDS_MAX),
    updatedAt: now.toISOString()
  } as T & { status: 'NEGOTIATING'; negotiationRounds: QuoteNegotiationRound[] };
}

function closeLast(
  rounds: QuoteNegotiationRound[] | undefined,
  patch: Partial<QuoteNegotiationRound>
): QuoteNegotiationRound[] | undefined {
  if (!rounds || rounds.length === 0) return rounds;
  const last = rounds[rounds.length - 1];
  if (last.outcome) return rounds;
  return [...rounds.slice(0, -1), { ...last, ...patch }];
}

/** Kinh doanh sửa giá theo đề nghị của khách: đóng vòng đang mở với kết quả REVISED. */
export function markRoundRevised<T extends Pick<ERPQuote, 'negotiationRounds'>>(
  quote: T,
  revisedTotal: number,
  by: string,
  now: Date = new Date()
): T {
  const rounds = closeLast(quote.negotiationRounds, {
    outcome: 'REVISED',
    revisedTotal: Math.round(revisedTotal),
    closedAt: now.toISOString(),
    closedBy: by.slice(0, 120)
  });
  return rounds ? { ...quote, negotiationRounds: rounds } : quote;
}

/** Khách đồng ý giữ giá đã duyệt: đóng vòng (KEPT) và gửi lại đúng báo giá cũ. */
export function keepApprovedPrice<T extends NegotiableQuote>(
  quote: T,
  by: string,
  now: Date = new Date()
): T & { status: 'SENT' } {
  const rounds = closeLast(quote.negotiationRounds, {
    outcome: 'KEPT',
    closedAt: now.toISOString(),
    closedBy: by.slice(0, 120)
  });
  return {
    ...quote,
    ...(rounds ? { negotiationRounds: rounds } : {}),
    status: 'SENT',
    updatedAt: now.toISOString()
  } as T & { status: 'SENT' };
}

/** Dòng ghi vào brief của tờ trình giá trình lại, để TCKT và Ban TGĐ biết vì sao giá đổi. */
export function negotiationBriefLine(round: QuoteNegotiationRound | undefined): string {
  if (!round) return '';
  const target = round.customerTargetTotal
    ? ` Khách đề nghị ${round.customerTargetTotal.toLocaleString('vi-VN')} đ (giá cũ ${round.previousTotal.toLocaleString('vi-VN')} đ).`
    : '';
  return `Thương lượng vòng ${round.round}: ${round.customerRequest}.${target}`;
}

/** Thêm một dòng vào brief, giữ trong giới hạn 2000 ký tự của firestore.rules. */
export function appendBrief(brief: string | undefined, line: string): string | undefined {
  if (!line) return brief;
  const base = (brief || '').trim();
  const text = base ? `${base}\n${line}` : line;
  return text.length > 2000 ? text.slice(text.length - 2000) : text;
}

export function roundOutcomeLabel(round: QuoteNegotiationRound): string {
  if (round.outcome === 'REVISED') {
    return `Đã sửa giá ${round.revisedTotal != null ? `còn ${round.revisedTotal.toLocaleString('vi-VN')} đ` : ''}, trình lại`.replace('  ', ' ');
  }
  if (round.outcome === 'KEPT') return 'Khách đồng ý giữ giá cũ';
  return 'Đang thương lượng';
}
