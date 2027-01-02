/**
 * Lưu đồ V10.03, bước III, nhánh "khách không đồng ý giá → thương lượng".
 * Báo giá đã gửi: Kinh doanh ghi khách đề nghị chỉnh giá (NEGOTIATING). Sau đó hoặc sửa giá
 * (nút "Sửa giá bán": báo giá về chờ duyệt, tờ trình mở lại kèm lý do), hoặc khách đồng ý giữ giá cũ
 * (gửi lại đúng báo giá đã duyệt). Lịch sử các vòng hiện ngay dưới báo giá.
 */
import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import type { ERPApprovalRequest, ERPQuote } from '../../types/erp';
import { isExecutiveUser } from '../../utils/dutyRoles';
import { isDeptMember } from '../../utils/extraDepartments';
import { withLeadStage } from '../../utils/leadStageChange';
import { shouldAdvanceLeadStage } from '../../utils/pipeline';
import { pricesMatchSheet } from '../../utils/quoteIssue';
import {
  appendBrief,
  canRecordNegotiation,
  keepApprovedPrice,
  markRoundRevised,
  negotiationBriefLine,
  negotiationIssue,
  openRoundOf,
  recordCustomerCounter,
  roundOutcomeLabel
} from '../../utils/quoteNegotiation';

type Toast = (message: string, type?: 'success' | 'info' | 'error') => void;

/** Sửa giá sau khi khách đề nghị: đóng vòng đang mở và ghi lý do vào brief của tờ trình trình lại. */
export function reviseAfterNegotiation<Q extends ERPQuote>(
  quote: Q,
  sheet: ERPApprovalRequest | undefined,
  by: string,
  now: Date = new Date()
): { quote: Q; sheet: ERPApprovalRequest | undefined } {
  const round = openRoundOf(quote);
  if (!round) return { quote, sheet };
  const closed = markRoundRevised(quote, quote.totalAmount, by, now);
  const line = negotiationBriefLine(round);
  return { quote: closed, sheet: sheet ? { ...sheet, brief: appendBrief(sheet.brief, line) } : sheet };
}

function vnd(value: number): string {
  return `${Math.round(value || 0).toLocaleString('vi-VN')} đ`;
}

export function QuoteNegotiationBlock({
  quote,
  sheet,
  busy,
  run,
  onToast
}: {
  quote: ERPQuote;
  sheet: ERPApprovalRequest | undefined;
  busy: boolean;
  run: (work: () => Promise<void>) => Promise<void>;
  onToast: Toast;
}) {
  const { currentUser, upsertQuote, upsertLead, leads } = useERP();
  const [open, setOpen] = useState(false);
  const [request, setRequest] = useState('');
  const [target, setTarget] = useState('');
  const salesDesk = isExecutiveUser(currentUser) || isDeptMember(currentUser, 'PHONG_KINH_DOANH');
  const rounds = quote.negotiationRounds || [];
  const current = openRoundOf(quote);
  const canKeep =
    quote.status === 'NEGOTIATING' &&
    Boolean(sheet && sheet.status === 'Đã phê duyệt' && sheet.financeConfirm && pricesMatchSheet(sheet, quote));
  const by = currentUser?.fullName || 'Kinh doanh';

  return (
    <div className="space-y-1">
      {quote.status === 'NEGOTIATING' && current && (
        <p className="rounded bg-orange-50 px-1.5 py-0.5 text-orange-900">
          Vòng {current.round}: khách đề nghị “{current.customerRequest}”
          {current.customerTargetTotal ? `, mong muốn ${vnd(current.customerTargetTotal)} (đang báo ${vnd(current.previousTotal)})` : ''}.
          {' '}Bấm “Sửa giá bán” để trình lại tờ trình giá.
        </p>
      )}
      {salesDesk && canRecordNegotiation(quote) && !open && (
        <button type="button" className="font-bold text-orange-700" onClick={() => setOpen(true)}>
          Khách đề nghị chỉnh giá
        </button>
      )}
      {open && (
        <form
          className="flex flex-wrap items-center gap-1 rounded border border-orange-200 bg-orange-50 p-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            const targetTotal = Number(target) || 0;
            const issue = negotiationIssue(request, targetTotal);
            if (issue) {
              onToast(issue, 'error');
              return;
            }
            void run(async () => {
              await upsertQuote(recordCustomerCounter(quote, request, targetTotal, by));
              const lead = leads.find((item) => item.id === quote.opportunityId);
              if (lead && shouldAdvanceLeadStage(lead.stage, 'NEGOTIATION')) {
                await upsertLead(withLeadStage(lead, 'NEGOTIATION', by, 'Khách đề nghị chỉnh giá'));
              }
              setOpen(false);
              setRequest('');
              setTarget('');
              onToast('Đã ghi đề nghị của khách. Sửa giá rồi trình lại, hoặc gửi lại nếu khách giữ giá cũ.', 'info');
            });
          }}
        >
          <input
            aria-label="Khách đề nghị chỉnh gì"
            value={request}
            onChange={(event) => setRequest(event.target.value)}
            placeholder="Khách đề nghị gì (giảm giá, đổi số lượng, điều khoản...)"
            className="min-w-[200px] flex-1 rounded border border-slate-300 bg-white p-1"
          />
          <input
            aria-label="Tổng tiền khách đề nghị"
            type="number"
            min={0}
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            placeholder="Giá khách muốn (gồm VAT)"
            className="w-40 rounded border border-slate-300 bg-white p-1 font-mono"
          />
          <button disabled={busy} className="rounded bg-orange-600 px-2 py-1 font-bold text-white disabled:opacity-60">
            Ghi đề nghị
          </button>
          <button type="button" className="rounded bg-slate-100 px-2 py-1" onClick={() => setOpen(false)}>
            Hủy
          </button>
        </form>
      )}
      {salesDesk && canKeep && (
        <button
          type="button"
          disabled={busy}
          className="rounded bg-indigo-50 px-2 py-1 font-bold text-indigo-800 disabled:opacity-60"
          onClick={() =>
            void run(async () => {
              await upsertQuote(keepApprovedPrice(quote, by));
              onToast(`Khách giữ giá cũ. Đã gửi lại báo giá ${quote.code}.`, 'success');
            })
          }
        >
          Khách đồng ý giữ giá cũ, gửi lại
        </button>
      )}
      {rounds.length > 0 && (
        <details>
          <summary className="cursor-pointer text-slate-600">Lịch sử thương lượng ({rounds.length} vòng)</summary>
          <ol className="mt-1 space-y-0.5 pl-4 text-slate-700" style={{ listStyle: 'decimal' }}>
            {rounds.map((round) => (
              <li key={round.round}>
                {new Date(round.requestedAt).toLocaleDateString('vi-VN')}: {round.customerRequest}
                {round.customerTargetTotal ? ` (khách muốn ${vnd(round.customerTargetTotal)})` : ''}; giá lúc đó {vnd(round.previousTotal)}.{' '}
                <strong>{roundOutcomeLabel(round)}</strong>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
