import React, { useState } from 'react';
import { doc, writeBatch } from 'firebase/firestore';
import { auth, db, sanitizeDocId, sanitizeErpPayload } from '../../lib/firebase';
import { useERP } from '../../context/ERPContext';
import type { ERPQuote, PriceCostLine } from '../../types/erp';
import { canDecideSalesProcess } from '../../utils/dutyRoles';
import {
  buildPriceConfirm,
  buildPriceRejection,
  canConfirmPrice,
  canRejectPrice,
  priceConfirmIssue,
  priceRejectIssue
} from '../../utils/priceConfirm';
import { buildSalesApproval, resolveSalesSettings } from '../../utils/salesProcess';
import {
  applyPriceRevision,
  canMarkQuoteSent,
  priceSheetForQuote,
  quoteIssueLabel,
  quoteIssueStep,
  priceRevisionMessage,
  quoteLines,
  quoteUsesMigPriceGate,
  reopenPriceSheet,
  sellingFingerprint
} from '../../utils/quoteIssue';
import { useLeadInputQuotes, SupplierCostSelect } from './SupplierQuotesPanel';
import { QuoteNegotiationBlock, reviseAfterNegotiation } from './QuoteNegotiationPanel';

export function QuoteIssueBar({
  quote,
  onToast
}: {
  quote: ERPQuote;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { approvals, currentUser, salesSettings, upsertApproval, upsertQuote, decideApproval } = useERP();
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [editing, setEditing] = useState(false);
  const [lines, setLines] = useState<PriceCostLine[]>([]);
  const [busy, setBusy] = useState(false);
  const sourcing = useLeadInputQuotes({ leadId: quote.opportunityId });
  if (!quoteUsesMigPriceGate(quote)) return null;

  const sheet = priceSheetForQuote(quote.id, approvals);
  const step = quoteIssueStep(quote, sheet);
  const label = quoteIssueLabel(step, quote.status);
  const settings = resolveSalesSettings(salesSettings, quote.entity);
  const uid = auth.currentUser?.uid;
  const confirm = sheet ? canConfirmPrice(currentUser, sheet, uid) : false;
  const reject = sheet ? canRejectPrice(currentUser, sheet, uid) : false;
  const decide = Boolean(
    sheet &&
      sheet.status === 'Chờ phê duyệt' &&
      sheet.financeConfirm &&
      canDecideSalesProcess(currentUser, sheet)
  );
  const ownsSheet = Boolean(
    sheet &&
      (sheet.requesterUid === currentUser?.id || sheet.createdByUid === currentUser?.id || sheet.createdByUid === uid)
  );
  const salesDesk =
    currentUser?.departmentCode === 'PHONG_KINH_DOANH' || currentUser?.role === 'SUPREME_ADMIN';
  const revise = quote.status !== 'ACCEPTED' && quote.status !== 'CONVERTED' && (ownsSheet || (!sheet && salesDesk));
  const send = canMarkQuoteSent(step, quote.status);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      const raw = error instanceof Error ? error.message : '';
      onToast(
        raw.includes('permission') || raw.includes('PERMISSION')
          ? 'Không lưu được vì báo giá đã phát hành hoặc chưa đủ duyệt giá.'
          : raw || 'Không lưu được.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-1 space-y-1 text-[11px]">
      {label && (
        <p
          className={`inline-block rounded px-1.5 py-0.5 font-semibold ${
            step === 'READY' || step === 'GRANDFATHERED'
              ? 'bg-emerald-50 text-emerald-800'
              : step === 'RETURNED' || step === 'STALE'
                ? 'bg-rose-50 text-rose-800'
                : 'bg-amber-50 text-amber-900'
          }`}
        >
          {label}
        </p>
      )}
      {sheet?.financeConfirm && step !== 'WAIT_TCKT' && (
        <p className="text-emerald-800">
          TCKT đã xác nhận giá: {sheet.financeConfirm.by}
          {sheet.financeConfirm.note ? ` · ${sheet.financeConfirm.note}` : ''}
        </p>
      )}
      {sheet?.status === 'Từ chối' && sheet.rejectReason && <p className="text-rose-800">Lý do: {sheet.rejectReason}</p>}
      {confirm && sheet && (
        <form
          className="flex flex-wrap items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            const issue = priceConfirmIssue(note);
            if (issue) {
              onToast(issue, 'error');
              return;
            }
            if (!uid || !currentUser) return;
            void run(async () => {
              await upsertApproval({
                ...sheet,
                financeConfirm: buildPriceConfirm(currentUser.fullName || 'Kế toán', uid, note),
                updatedAt: new Date().toISOString()
              });
              setNote('');
              onToast('Đã xác nhận giá bán.', 'success');
            });
          }}
        >
          <input
            aria-label="Ý kiến của TCKT về giá bán"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Ý kiến biên lợi nhuận, điều khoản thanh toán"
            className="min-w-[180px] flex-1 rounded border border-slate-300 bg-white p-1"
          />
          <button disabled={busy} className="rounded bg-emerald-600 px-2 py-1 font-bold text-white disabled:opacity-60">
            Xác nhận giá bán
          </button>
        </form>
      )}
      {reject && sheet && (
        <form
          className="flex flex-wrap items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            const issue = priceRejectIssue(reason);
            if (issue) {
              onToast(issue, 'error');
              return;
            }
            void run(async () => {
              const now = new Date().toISOString();
              const rejected = buildPriceRejection(sheet, reason);
              const batch = writeBatch(db);
              const approvalId = sanitizeDocId(rejected.id);
              const approvalClean = sanitizeErpPayload({ ...rejected, id: approvalId, updatedAt: now });
              batch.set(doc(db, 'erp_approvals', approvalId), JSON.parse(JSON.stringify(approvalClean)), { merge: true });
              if (quote.status === 'DRAFT' || quote.status === 'PENDING_APPROVAL' || quote.status === 'APPROVED') {
                batch.update(doc(db, 'erp_quotes', sanitizeDocId(quote.id)), { status: 'REJECTED', updatedAt: now });
              }
              await batch.commit();
              setReason('');
              onToast('Đã trả tờ trình giá về Kinh doanh.', 'info');
            });
          }}
        >
          <input
            aria-label="Lý do TCKT trả lại giá"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Lý do trả lại cho Kinh doanh"
            className="min-w-[180px] flex-1 rounded border border-slate-300 bg-white p-1"
          />
          <button disabled={busy} className="rounded bg-rose-600 px-2 py-1 font-bold text-white disabled:opacity-60">
            Trả lại
          </button>
        </form>
      )}
      {decide && sheet && (
        <form
          className="flex flex-wrap items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (!comment.trim()) {
              onToast('Cần nhập ý kiến khi duyệt hoặc trả lại.', 'error');
              return;
            }
            void run(async () => {
              await decideApproval(sheet.id, 'Đã phê duyệt', comment.trim());
              setComment('');
              onToast('Đã duyệt giá bán.', 'success');
            });
          }}
        >
          <input
            aria-label="Ý kiến duyệt giá"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="Ý kiến duyệt giá"
            className="min-w-[160px] flex-1 rounded border border-slate-300 bg-white p-1"
          />
          <button disabled={busy} className="rounded bg-emerald-700 px-2 py-1 font-bold text-white disabled:opacity-60">
            Duyệt giá
          </button>
          <button
            type="button"
            disabled={busy}
            className="rounded bg-rose-600 px-2 py-1 font-bold text-white disabled:opacity-60"
            onClick={() => {
              if (!comment.trim()) {
                onToast('Cần nhập lý do trả lại.', 'error');
                return;
              }
              void run(async () => {
                await decideApproval(sheet.id, 'Từ chối', comment.trim());
                setComment('');
                onToast('Đã trả tờ trình giá về Kinh doanh.', 'info');
              });
            }}
          >
            Trả lại
          </button>
        </form>
      )}
      {send && (
        <button
          type="button"
          disabled={busy}
          className="rounded bg-indigo-600 px-2 py-1 font-bold text-white disabled:opacity-60"
          onClick={() =>
            void run(async () => {
              await upsertQuote({ ...quote, status: 'SENT', updatedAt: new Date().toISOString() });
              onToast(`Đã gửi báo giá ${quote.code} cho khách.`, 'success');
            })
          }
        >
          Gửi báo giá cho khách
        </button>
      )}
      <QuoteNegotiationBlock quote={quote} sheet={sheet} busy={busy} run={run} onToast={onToast} />
      {revise && (
        <div>
          <button
            type="button"
            className="font-bold text-indigo-700"
            onClick={() => {
              setLines(quoteLines(quote));
              setEditing((value) => !value);
            }}
          >
            Sửa giá bán
          </button>
          {editing && (
            <form
              className="mt-1 space-y-1 rounded border border-slate-200 bg-white p-2"
              onSubmit={(event) => {
                event.preventDefault();
                const filled = lines.filter((line) => line.description.trim() && line.quantity > 0);
                if (filled.length === 0) {
                  onToast('Cần ít nhất một dòng giá.', 'error');
                  return;
                }
                const blocked = priceRevisionMessage(quote);
                if (blocked) {
                  onToast(blocked, 'error');
                  return;
                }
                const priced = applyPriceRevision(quote, filled);
                // Báo giá cũ chưa có tờ trình (kể cả MVN/MSG trước khi áp cổng): lập tờ trình dù giá không đổi.
                if (sheet && sellingFingerprint(quote) === sellingFingerprint(priced)) {
                  onToast('Giá bán không đổi.', 'info');
                  return;
                }
                // Khách đề nghị chỉnh giá: đóng vòng thương lượng và ghi lý do vào tờ trình trình lại.
                const { quote: revised, sheet: sheetBase } = reviseAfterNegotiation(
                  priced,
                  sheet,
                  currentUser?.fullName || 'Kinh doanh'
                );
                void run(async () => {
                  await upsertQuote(revised);
                  const nextSheet = sheetBase
                    ? reopenPriceSheet(sheetBase, filled, revised.totalAmount, settings, new Date(), revised.items as ERPQuote['items'])
                    : buildSalesApproval({
                        id: `apr-quote-${quote.id}`,
                        title: `Tờ trình giá ${quote.code} — ${quote.customerName}`,
                        dept: currentUser?.departmentName || 'Phòng Kinh doanh',
                        requester: currentUser?.fullName || 'Kinh doanh',
                        requesterUid: currentUser?.id,
                        createdByUid: uid || currentUser?.id,
                        entity: quote.entity,
                        sourceType: 'erp_quotes',
                        sourceId: quote.id,
                        moduleCode: 'KD05',
                        kind: 'PRICE_SHEET',
                        amountVnd: revised.totalAmount,
                        orderType: quote.orderType,
                        thresholdVnd: settings.amountThresholdVnd,
                        slaWorkingDays: settings.slaWorkingDays,
                        priceLines: filled,
                        quoteItems: revised.items as ERPQuote['items']
                      });
                  await upsertApproval(nextSheet);
                  setEditing(false);
                  onToast('Đã sửa giá. TCKT xác nhận lại, rồi mới duyệt và gửi khách.', 'success');
                });
              }}
            >
              {lines.map((line) => (
                <div key={line.id} className="grid grid-cols-12 gap-1">
                  <SupplierCostSelect
                    line={line}
                    quotes={sourcing.rows}
                    onChange={(next) => setLines(lines.map((item) => (item.id === line.id ? next : item)))}
                  />
                  <input
                    className="col-span-5 rounded border border-slate-300 p-1"
                    value={line.description}
                    aria-label="Hạng mục"
                    onChange={(event) =>
                      setLines(lines.map((item) => (item.id === line.id ? { ...item, description: event.target.value } : item)))
                    }
                  />
                  <input
                    type="number"
                    className="col-span-2 rounded border border-slate-300 p-1"
                    value={line.quantity}
                    aria-label="Số lượng"
                    onChange={(event) =>
                      setLines(lines.map((item) => (item.id === line.id ? { ...item, quantity: Number(event.target.value) } : item)))
                    }
                  />
                  <input
                    type="number"
                    className="col-span-2 rounded border border-slate-300 p-1"
                    value={line.costUnit}
                    aria-label="Giá vốn"
                    onChange={(event) =>
                      setLines(lines.map((item) => (item.id === line.id ? { ...item, costUnit: Number(event.target.value) } : item)))
                    }
                  />
                  <input
                    type="number"
                    className="col-span-3 rounded border border-slate-300 p-1"
                    value={line.sellUnit}
                    aria-label="Giá bán"
                    onChange={(event) =>
                      setLines(lines.map((item) => (item.id === line.id ? { ...item, sellUnit: Number(event.target.value) } : item)))
                    }
                  />
                </div>
              ))}
              <button disabled={busy} className="rounded bg-indigo-600 px-2 py-1 font-bold text-white disabled:opacity-60">
                Lưu giá và trình lại
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
