import React, { useEffect, useMemo, useState } from 'react';
import { auth, saveErpDocument, subscribeErpCollection } from '../../../lib/firebase';
import { useERP } from '../../../context/ERPContext';
import type { ERPContract } from '../../../types/erp';
import type { OrderLot, OrderShipment } from '../../../utils/orderFulfillment';
import {
  AFTERSALE_KIND,
  ISSUE_STATE_LABELS,
  ISSUE_TYPE_LABELS,
  RESOLUTION_LABELS,
  approvedCredits,
  buildCreditApproval,
  creditStatusOf,
  moveIssue,
  newAfterSaleIssue,
  type AfterSaleIssue,
  type IssueDraft,
  type IssueResolution,
  type IssueState,
  type IssueType
} from '../../../utils/afterSale';
import { saveErrorText } from '../../../utils/saveErrorText';

/**
 * Lưu đồ V10.03 giai đoạn VIII.1 (đơn MIG) / IX.1 (đơn R&D): "Xử lý vấn đề phát sinh: giao thiếu hàng, hàng lỗi,...".
 * Ghi nhận theo lô, số lượng, nguyên nhân, hướng xử lý (giao bù / đổi / sửa theo bảo hành / giảm trừ công nợ).
 */
function money(value: number): string {
  return `${Math.round(value || 0).toLocaleString('vi-VN')} đ`;
}

const EMPTY: IssueDraft = {
  issueType: 'SHORT_DELIVERY',
  lotId: '',
  shipmentId: '',
  quantity: '',
  cause: '',
  resolution: 'REDELIVER',
  creditAmount: '',
  warrantyTicketId: '',
  ncrId: ''
};

const CREDIT_STATUS_TEXT: Record<string, string> = {
  NONE: 'Chưa trình giảm trừ',
  UNKNOWN: 'Đã trình giảm trừ (bạn không xem được tờ trình)',
  PENDING: 'Giảm trừ đang chờ Kế toán trưởng / Ban TGĐ duyệt',
  APPROVED: 'Giảm trừ đã được duyệt — đã trừ vào công nợ phải thu',
  REJECTED: 'Giảm trừ bị từ chối — có thể trình lại'
};

export function AfterSaleSection({
  contract,
  planId,
  lots,
  shipments,
  ncrs,
  onToast
}: {
  contract: ERPContract;
  planId: string;
  lots: OrderLot[];
  shipments: OrderShipment[];
  ncrs: Array<{ id: string; code?: string; title?: string; planId?: string; contractId?: string }>;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { currentUser, approvals, upsertApproval, warrantyTickets } = useERP();
  const [issues, setIssues] = useState<AfterSaleIssue[]>([]);
  const [draft, setDraft] = useState<IssueDraft>(EMPTY);
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const entity = contract.entity;

  useEffect(
    () =>
      subscribeErpCollection<AfterSaleIssue>('erp_ecn', setIssues, 100, undefined, [
        { field: 'entity', value: entity },
        { field: 'recordKind', value: AFTERSALE_KIND },
        { field: 'contractId', value: contract.id }
      ]),
    [entity, contract.id]
  );

  const credits = useMemo(
    () => approvedCredits(approvals as unknown as Array<Record<string, unknown>>).filter((c) => c.contractId === contract.id),
    [approvals, contract.id]
  );
  const creditTotal = credits.reduce((sum, c) => sum + c.amount, 0);
  const maxCredit = Math.max(0, (contract.value || 0) - (contract.paidAmount || 0) - creditTotal);
  const tickets = warrantyTickets.filter((t) => t.contractCode === contract.code);
  const myNcrs = ncrs.filter((n) => n.planId === planId || n.contractId === contract.id);
  const lotShipments = shipments.filter((s) => !draft.lotId || s.lotId === draft.lotId);
  const sorted = [...issues].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const byUid = () => auth.currentUser?.uid || '';
  const by = currentUser?.fullName || 'Nhân sự MIG';

  const save = async (issue: AfterSaleIssue, ok: string) => {
    setBusy(true);
    try {
      await saveErpDocument('erp_ecn', issue);
      onToast(ok, 'success');
      return true;
    } catch (error) {
      onToast(saveErrorText(error, 'Không lưu được hồ sơ.'), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    const lot = lots.find((l) => l.id === draft.lotId) || null;
    const built = newAfterSaleIssue({ draft, contract, planId, lot, maxCredit, by, byUid: byUid() });
    if (!built.ok) {
      onToast(built.message, 'error');
      return;
    }
    if (await save(built.value, `Đã ghi nhận ${built.value.code}.`)) {
      setDraft(EMPTY);
      setFormOpen(false);
    }
  };

  const move = async (issue: AfterSaleIssue, to: IssueState) => {
    const next = moveIssue(issue, to, {
      note: notes[issue.id] || '',
      by,
      byUid: byUid(),
      creditApproved: creditStatusOf(issue, approvals) === 'APPROVED'
    });
    if (!next.ok) {
      onToast(next.message, 'error');
      return;
    }
    if (await save(next.value, `${issue.code}: ${ISSUE_STATE_LABELS[to]}.`)) setNotes((prev) => ({ ...prev, [issue.id]: '' }));
  };

  const submitCredit = async (issue: AfterSaleIssue) => {
    const built = buildCreditApproval({
      issue,
      requester: by,
      requesterUid: currentUser?.id || '',
      dept: currentUser?.departmentName || 'Kinh doanh'
    });
    if (!built.ok) {
      onToast(built.message, 'error');
      return;
    }
    if (issue.creditAmount > maxCredit) {
      onToast('Số giảm trừ vượt số còn phải thu của hợp đồng.', 'error');
      return;
    }
    setBusy(true);
    try {
      await upsertApproval(built.value);
      await saveErpDocument('erp_ecn', {
        ...issue,
        creditApprovalId: built.value.id,
        issueState: issue.issueState === 'OPEN' ? 'IN_PROGRESS' : issue.issueState,
        log: [...(issue.log || []), { at: new Date().toISOString(), by, byUid: byUid(), action: 'CREDIT_SUBMITTED', note: built.value.title }].slice(-40),
        updatedAt: new Date().toISOString()
      });
      onToast('Đã trình giảm trừ công nợ cho Kế toán trưởng / Ban TGĐ.', 'success');
    } catch (error) {
      onToast(saveErrorText(error, 'Không trình được giảm trừ.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const input = 'rounded-lg border border-slate-300 p-2';

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h5 className="font-bold text-slate-900">5. Sau giao hàng: giao thiếu, hàng lỗi, đổi trả</h5>
        <button type="button" className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white" onClick={() => setFormOpen((v) => !v)}>
          {formOpen ? 'Đóng biểu mẫu' : 'Ghi nhận phát sinh'}
        </button>
      </div>
      <p className="text-slate-500">
        Kinh doanh ghi nhận và xử lý. Giảm trừ công nợ cần Kế toán trưởng hoặc Ban TGĐ duyệt; số đã duyệt tự trừ vào tuổi nợ và biên bản đối chiếu.
        {creditTotal > 0 ? ` Đã giảm trừ: ${money(creditTotal)}.` : ''}
      </p>

      {formOpen && (
        <form onSubmit={create} className="grid gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-2">
          <label className="grid gap-1">
            Loại phát sinh
            <select className={input} value={draft.issueType} onChange={(e) => setDraft({ ...draft, issueType: e.target.value as IssueType })}>
              {(Object.keys(ISSUE_TYPE_LABELS) as IssueType[]).map((k) => (
                <option key={k} value={k}>
                  {ISSUE_TYPE_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            Lô hàng
            <select className={input} value={draft.lotId} onChange={(e) => setDraft({ ...draft, lotId: e.target.value, shipmentId: '' })}>
              <option value="">— Chọn lô —</option>
              {lots.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.lotCode} (đạt {l.quantityAccepted})
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            Lô giao (nếu có)
            <select className={input} value={draft.shipmentId} onChange={(e) => setDraft({ ...draft, shipmentId: e.target.value })}>
              <option value="">— Không chọn —</option>
              {lotShipments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.packingList.slice(0, 40) || s.id} · {s.deliveredDate || s.shipDate || s.status}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            Số lượng thiếu / lỗi
            <input className={input} type="number" min={1} step={1} value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: e.target.value })} />
          </label>
          <label className="grid gap-1 sm:col-span-2">
            Nguyên nhân
            <textarea className={input} rows={2} value={draft.cause} onChange={(e) => setDraft({ ...draft, cause: e.target.value })} />
          </label>
          <label className="grid gap-1">
            Hướng xử lý
            <select className={input} value={draft.resolution} onChange={(e) => setDraft({ ...draft, resolution: e.target.value as IssueResolution })}>
              {(Object.keys(RESOLUTION_LABELS) as IssueResolution[]).map((k) => (
                <option key={k} value={k}>
                  {RESOLUTION_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          {draft.resolution === 'CREDIT_NOTE' && (
            <label className="grid gap-1">
              Số tiền giảm trừ (tối đa {money(maxCredit)})
              <input className={input} type="number" min={1} value={draft.creditAmount} onChange={(e) => setDraft({ ...draft, creditAmount: e.target.value })} />
            </label>
          )}
          <label className="grid gap-1">
            Phiếu bảo hành liên quan
            <select className={input} value={draft.warrantyTicketId} onChange={(e) => setDraft({ ...draft, warrantyTicketId: e.target.value })}>
              <option value="">— Không —</option>
              {tickets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} · {t.serialNumber}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            NCR liên quan
            <select className={input} value={draft.ncrId} onChange={(e) => setDraft({ ...draft, ncrId: e.target.value })}>
              <option value="">— Không —</option>
              {myNcrs.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.code || n.id} · {n.title || ''}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={busy} className="rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white sm:col-span-2">
            Lưu hồ sơ phát sinh
          </button>
        </form>
      )}

      {sorted.length === 0 ? (
        <p className="text-slate-400">Chưa có phát sinh sau giao hàng.</p>
      ) : (
        <ul className="space-y-2">
          {sorted.map((issue) => {
            const credit = creditStatusOf(issue, approvals);
            const ticket = tickets.find((t) => t.id === issue.warrantyTicketId);
            const closed = issue.issueState === 'CLOSED';
            return (
              <li key={issue.id} className="space-y-1 rounded-lg border border-slate-200 p-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>
                    {issue.code} · {ISSUE_TYPE_LABELS[issue.issueType]} {issue.quantity}
                    {issue.lotCode ? ` · lô ${issue.lotCode}` : ''}
                  </strong>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-bold">{ISSUE_STATE_LABELS[issue.issueState]}</span>
                </div>
                <div className="text-slate-600">Nguyên nhân: {issue.cause}</div>
                <div className="text-slate-600">
                  Hướng xử lý: <strong>{RESOLUTION_LABELS[issue.resolution]}</strong>
                  {issue.resolution === 'CREDIT_NOTE' ? ` ${money(issue.creditAmount)} — ${CREDIT_STATUS_TEXT[credit]}` : ''}
                  {ticket ? ` · Bảo hành ${ticket.code}` : issue.warrantyTicketId ? ` · Bảo hành ${issue.warrantyTicketId}` : ''}
                  {issue.ncrId ? ` · NCR ${myNcrs.find((n) => n.id === issue.ncrId)?.code || issue.ncrId}` : ''}
                </div>
                {issue.resolutionNote && <div className="text-emerald-800">Kết quả: {issue.resolutionNote}</div>}
                {!closed && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      className={`${input} min-w-[200px] flex-1`}
                      placeholder="Ghi kết quả / ghi chú bước này"
                      value={notes[issue.id] || ''}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [issue.id]: e.target.value }))}
                    />
                    {issue.resolution === 'CREDIT_NOTE' && (credit === 'NONE' || credit === 'REJECTED') && (
                      <button type="button" disabled={busy} className="rounded-lg bg-amber-600 px-2 py-1 font-bold text-white" onClick={() => void submitCredit(issue)}>
                        Trình giảm trừ công nợ
                      </button>
                    )}
                    {issue.issueState === 'OPEN' && (
                      <button type="button" disabled={busy} className="rounded-lg bg-slate-200 px-2 py-1 font-bold" onClick={() => void move(issue, 'IN_PROGRESS')}>
                        Bắt đầu xử lý
                      </button>
                    )}
                    {(issue.issueState === 'OPEN' || issue.issueState === 'IN_PROGRESS') && (
                      <button type="button" disabled={busy} className="rounded-lg bg-emerald-700 px-2 py-1 font-bold text-white" onClick={() => void move(issue, 'RESOLVED')}>
                        Đã xử lý xong
                      </button>
                    )}
                    {issue.issueState === 'RESOLVED' && (
                      <>
                        <button type="button" disabled={busy} className="rounded-lg bg-slate-900 px-2 py-1 font-bold text-white" onClick={() => void move(issue, 'CLOSED')}>
                          Đóng hồ sơ
                        </button>
                        <button type="button" disabled={busy} className="rounded-lg bg-slate-200 px-2 py-1 font-bold" onClick={() => void move(issue, 'IN_PROGRESS')}>
                          Mở lại
                        </button>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
