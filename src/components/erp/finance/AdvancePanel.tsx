import React, { useMemo, useState } from 'react';
import { useERP } from '../../../context/ERPContext';
import type { ERPContract, ERPExpense } from '../../../types/erp';
import { buildApprovalRequest } from '../../../utils/approvals';
import { canDecideApprovalItem, canPrepareFinance, isExecutiveUser } from '../../../utils/dutyRoles';
import { bankAccountLabel, vietnamToday } from '../../../accounting/bankCatalogue';
import { collectBankSources, selectableBanks } from '../../../accounting/bankSources';
import { effectiveChartFor } from '../../../accounting/chartCatalogue';
import { asCompanyEntity } from '../../../accounting/posting';
import { saveErrorText } from '../../../utils/saveErrorText';
import {
  ADVANCE_STAGE_LABELS,
  EXPENSE_CATEGORIES,
  advanceStates,
  buildAdvanceCashOut,
  buildAdvanceRequest,
  buildRefundEntry,
  buildSettlement,
  buildSettlementEntries,
  type AdvanceApproval,
  type AdvanceEntry,
  type AdvanceState,
  type SettlementLine
} from '../../../utils/advances';

/**
 * Tạm ứng và quyết toán chi phí đơn/dự án (mức cơ bản). Lưu đồ V10.03: P.TCKT "kiểm soát chi phí, hóa đơn, tạm ứng,
 * thanh toán" (giai đoạn VI) và "kiểm soát chi phí đầu vào, phát sinh" (giai đoạn IX / X). Xem utils/advances.ts.
 */
function money(value: number): string {
  return `${Math.round(value || 0).toLocaleString('vi-VN')} đ`;
}

const EMPTY_LINE: SettlementLine = { docNo: '', docDate: '', content: '', category: 'Vận hành & Triển khai', amount: 0 };

export function AdvancePanel({
  contract,
  planId,
  entity,
  onToast,
  heading = 'Tạm ứng và quyết toán chi phí dự án'
}: {
  contract?: ERPContract | null;
  planId?: string;
  entity: string;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  heading?: string;
}) {
  const {
    currentUser,
    approvals,
    financeEntries,
    contracts,
    upsertApproval,
    decideApproval,
    addExpense,
    upsertFinanceEntry,
    canConfirmAccountingCash,
    canAccessSubsystem
  } = useERP();
  const today = vietnamToday();
  const ledgerVisible = canAccessSubsystem('15_TAI_CHINH');
  const preparer = canPrepareFinance(currentUser);
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ amount: '', purpose: '', settleBy: '', contractId: contract?.id || '' });
  const [settleFor, setSettleFor] = useState<string | null>(null);
  const [lines, setLines] = useState<SettlementLine[]>([{ ...EMPTY_LINE }]);
  const [pay, setPay] = useState<{ method: 'Chuyển khoản Ngân hàng' | 'Tiền mặt'; bankAccountId: string; refundNow: boolean }>({
    method: 'Tiền mặt',
    bankAccountId: '',
    refundNow: true
  });
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const states = useMemo(() => {
    const all = advanceStates(approvals as AdvanceApproval[], financeEntries as unknown as AdvanceEntry[], today.iso);
    return all.filter((s) =>
      contract ? s.contractId === contract.id : entity === 'ALL' || s.request.entity === entity
    );
  }, [approvals, financeEntries, today.iso, contract, entity]);

  const banksFor = (state: AdvanceState) =>
    selectableBanks(collectBankSources(financeEntries, asCompanyEntity(state.request.entity)), 'VND');

  const run = async (work: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await work();
      onToast(ok, 'success');
    } catch (error) {
      onToast(saveErrorText(error, 'Không lưu được.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const createRequest = (event: React.FormEvent) => {
    event.preventDefault();
    const linked = contract || contracts.find((c) => c.id === form.contractId) || null;
    const built = buildAdvanceRequest({
      amount: form.amount,
      purpose: form.purpose,
      settleBy: form.settleBy,
      entity: linked?.entity || (entity === 'ALL' ? asCompanyEntity(currentUser?.entity) : entity),
      contract: linked,
      planId,
      requester: currentUser?.fullName || 'Nhân sự MIG',
      requesterUid: currentUser?.id || '',
      dept: currentUser?.departmentName || '',
      today: today.iso
    });
    if (!built.ok) {
      onToast(built.message, 'error');
      return;
    }
    void run(async () => {
      await upsertApproval(built.value);
      setForm({ amount: '', purpose: '', settleBy: '', contractId: contract?.id || '' });
      setFormOpen(false);
    }, 'Đã trình đề nghị tạm ứng. Kế toán trưởng / Ban TGĐ duyệt như phiếu chi.');
  };

  const decide = (item: AdvanceApproval, decision: 'Đã phê duyệt' | 'Từ chối') => {
    const reason = (reasons[item.id] || '').trim();
    if (decision === 'Từ chối' && !reason) {
      onToast('Cần nhập lý do từ chối.', 'error');
      return;
    }
    void run(() => decideApproval(item.id, decision, reason || undefined), decision === 'Đã phê duyệt' ? 'Đã duyệt.' : 'Đã từ chối.');
  };

  const cashOut = (state: AdvanceState, role: 'PAYOUT' | 'TOPUP') => {
    const built = buildAdvanceCashOut({
      state,
      role,
      method: pay.method,
      bankAccountId: pay.bankAccountId,
      banks: banksFor(state),
      accounts: effectiveChartFor(financeEntries, asCompanyEntity(state.request.entity)),
      today: today.iso,
      todayVi: today.vi
    });
    if (!built.ok) {
      onToast(built.message, 'error');
      return;
    }
    const entry = built.value;
    void run(async () => {
      await addExpense(entry as unknown as ERPExpense);
      await upsertApproval(
        buildApprovalRequest({
          id: `apr-exp-${entry.id}`,
          title: `Trình duyệt phiếu chi ${entry.code} — ${role === 'PAYOUT' ? 'tạm ứng' : 'chi bổ sung tạm ứng'} ${entry.recipient}`,
          dept: currentUser?.departmentName || 'Tài chính',
          requester: currentUser?.fullName || 'Kế toán',
          requesterUid: currentUser?.id,
          entity: String(entry.entity || 'MIG'),
          sourceType: 'erp_finance_entries',
          sourceId: entry.id,
          moduleCode: '15_TAI_CHINH'
        })
      );
    }, `Đã lập phiếu chi ${entry.code} (Nợ 141) và trình duyệt.`);
  };

  const submitSettlement = (state: AdvanceState) => {
    const built = buildSettlement({
      request: state.request,
      lines,
      requester: currentUser?.fullName || 'Nhân sự MIG',
      requesterUid: currentUser?.id || '',
      dept: currentUser?.departmentName || ''
    });
    if (!built.ok) {
      onToast(built.message, 'error');
      return;
    }
    void run(async () => {
      await upsertApproval(built.value);
      setSettleFor(null);
      setLines([{ ...EMPTY_LINE }]);
    }, 'Đã trình quyết toán tạm ứng.');
  };

  const postSettlement = (state: AdvanceState) => {
    const built = buildSettlementEntries({
      state,
      today: today.iso,
      todayVi: today.vi,
      approver: currentUser?.fullName || 'Kế toán trưởng',
      refundNow: pay.refundNow
    });
    if (!built.ok) {
      onToast(built.message, 'error');
      return;
    }
    void run(async () => {
      for (const entry of built.value) await upsertFinanceEntry(entry as { id: string } & Record<string, unknown>);
    }, `Đã ghi sổ quyết toán ${state.advanceId} (${built.value.length} chứng từ).`);
  };

  const postRefund = (state: AdvanceState) => {
    const built = buildRefundEntry({ state, today: today.iso, todayVi: today.vi, approver: currentUser?.fullName || 'Kế toán trưởng' });
    if (!built.ok) {
      onToast(built.message, 'error');
      return;
    }
    void run(() => upsertFinanceEntry(built.value as { id: string } & Record<string, unknown>), `Đã lập phiếu thu hoàn ứng ${built.value.code}.`);
  };

  const input = 'rounded-lg border border-slate-300 p-2';
  const decider = (item: AdvanceApproval) =>
    item.status === 'Chờ phê duyệt' && canDecideApprovalItem(currentUser, item, canConfirmAccountingCash);

  // Hàm vẽ (không phải component lồng) để ô nhập không mất focus mỗi lần gõ.
  const decideRow = (item: AdvanceApproval, label: string) => (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-bold">{label}:</span>
      <input
        className={`${input} min-w-[160px] flex-1`}
        placeholder="Lý do (bắt buộc khi từ chối)"
        value={reasons[item.id] || ''}
        onChange={(e) => setReasons((prev) => ({ ...prev, [item.id]: e.target.value }))}
      />
      <button type="button" disabled={busy} className="rounded-lg bg-emerald-700 px-2 py-1 font-bold text-white" onClick={() => decide(item, 'Đã phê duyệt')}>
        Duyệt
      </button>
      <button type="button" disabled={busy} className="rounded-lg bg-rose-700 px-2 py-1 font-bold text-white" onClick={() => decide(item, 'Từ chối')}>
        Từ chối
      </button>
    </div>
  );

  const payChoice = (state: AdvanceState) => (
    <span className="flex flex-wrap items-center gap-1">
      <select className={input} value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value as typeof pay.method })}>
        <option value="Tiền mặt">Tiền mặt (1111)</option>
        <option value="Chuyển khoản Ngân hàng">Chuyển khoản</option>
      </select>
      {pay.method === 'Chuyển khoản Ngân hàng' && (
        <select className={input} value={pay.bankAccountId} onChange={(e) => setPay({ ...pay, bankAccountId: e.target.value })}>
          <option value="">— Tài khoản —</option>
          {banksFor(state).map((b) => (
            <option key={b.id} value={b.id}>
              {bankAccountLabel(b)} · TK {b.ledgerAccount}
            </option>
          ))}
        </select>
      )}
    </span>
  );

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h5 className="font-bold text-slate-900">{heading}</h5>
        <button type="button" className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white" onClick={() => setFormOpen((v) => !v)}>
          {formOpen ? 'Đóng biểu mẫu' : 'Đề nghị tạm ứng'}
        </button>
      </div>
      <p className="text-slate-500">
        Người đề nghị trình; Kế toán trưởng / Ban TGĐ duyệt (như phiếu chi). Kế toán chi tạm ứng (Nợ 141). Người ứng quyết toán theo chứng từ chi;
        quyết toán được duyệt thì ghi Nợ chi phí / Có 141, tiền thừa thu hoàn (Nợ 1111 / Có 141), thiếu thì chi bổ sung.
        {!ledgerVisible ? ' Bạn không xem được sổ tài chính nên trạng thái chi tiền có thể chưa hiện.' : ''}
      </p>

      {formOpen && (
        <form onSubmit={createRequest} className="grid gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-2">
          {!contract && (
            <label className="grid gap-1 sm:col-span-2">
              Gắn hợp đồng / dự án
              <select className={input} value={form.contractId} onChange={(e) => setForm({ ...form, contractId: e.target.value })}>
                <option value="">— Không gắn (chi phí chung) —</option>
                {contracts
                  .filter((c) => entity === 'ALL' || c.entity === entity)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.partnerName}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label className="grid gap-1">
            Số tiền (đ)
            <input className={input} inputMode="numeric" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </label>
          <label className="grid gap-1">
            Hạn quyết toán
            <input className={input} type="date" value={form.settleBy} onChange={(e) => setForm({ ...form, settleBy: e.target.value })} />
          </label>
          <label className="grid gap-1 sm:col-span-2">
            Nội dung tạm ứng
            <textarea className={input} rows={2} value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} />
          </label>
          <button type="submit" disabled={busy} className="rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white sm:col-span-2">
            Trình đề nghị tạm ứng
          </button>
        </form>
      )}

      {states.length === 0 ? (
        <p className="text-slate-400">Chưa có đề nghị tạm ứng{contract ? ' cho hợp đồng này' : ''}.</p>
      ) : (
        <ul className="space-y-2">
          {states.map((state) => {
            const req = state.request;
            const mine = Boolean(currentUser?.id && req.requesterUid === currentUser.id);
            const canSettle =
              (mine || preparer || isExecutiveUser(currentUser)) &&
              (state.stage === 'CHO_QUYET_TOAN' || (state.stage === 'CHO_CHI' && !ledgerVisible));
            return (
              <li key={state.advanceId} className="space-y-1 rounded-lg border border-slate-200 p-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>
                    {req.requester} · {money(Number(req.amount) || 0)}
                    {req.contractCode ? ` · HĐ ${req.contractCode}` : ''}
                  </strong>
                  <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${state.overdue ? 'bg-rose-100 text-rose-800' : 'bg-slate-100'}`}>
                    {ADVANCE_STAGE_LABELS[state.stage]}
                    {state.overdue ? ' · quá hạn quyết toán' : ''}
                  </span>
                </div>
                <div className="text-slate-600">
                  {req.brief} · Hạn quyết toán {req.settleBy || '—'}
                  {req.status === 'Từ chối' && req.rejectReason ? ` · Lý do từ chối: ${req.rejectReason}` : ''}
                </div>
                {ledgerVisible && (state.paidOut > 0 || state.spent > 0) && (
                  <div className="text-slate-600">
                    Đã chi tạm ứng {money(state.paidOut)}
                    {state.spent > 0 ? ` · Quyết toán ${money(state.spent)} · ${state.difference >= 0 ? `Thừa ${money(state.difference)}` : `Thiếu ${money(-state.difference)}`}` : ''}
                    {state.refunded > 0 ? ` · Đã thu hoàn ${money(state.refunded)}` : ''}
                    {state.toppedUp > 0 ? ` · Đã chi bổ sung ${money(state.toppedUp)}` : ''}
                  </div>
                )}
                {state.settlement && (
                  <div className="text-slate-600">
                    Quyết toán: {state.settlement.status} · {(state.settlement.lines || []).length} chứng từ
                    {state.linesMismatch ? ' · CẢNH BÁO: chứng từ không khớp số đã trình' : ''}
                  </div>
                )}

                {decider(req) && decideRow(req, 'Duyệt tạm ứng')}
                {state.settlement && decider(state.settlement) && decideRow(state.settlement, 'Duyệt quyết toán')}

                {state.stage === 'CHO_CHI' && preparer && ledgerVisible && state.payoutPending === 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {payChoice(state)}
                    <button type="button" disabled={busy} className="rounded-lg bg-emerald-700 px-2 py-1 font-bold text-white" onClick={() => cashOut(state, 'PAYOUT')}>
                      Lập phiếu chi tạm ứng (Nợ 141)
                    </button>
                  </div>
                )}
                {state.payoutPending > 0 && <div className="text-amber-800">Phiếu chi tạm ứng đang chờ duyệt.</div>}

                {canSettle && settleFor !== state.advanceId && (
                  <button type="button" className="rounded-lg bg-slate-200 px-2 py-1 font-bold" onClick={() => setSettleFor(state.advanceId)}>
                    Lập quyết toán
                  </button>
                )}
                {canSettle && settleFor === state.advanceId && (
                  <div className="space-y-1 rounded-lg bg-slate-50 p-2">
                    {lines.map((line, index) => (
                      <div key={index} className="grid gap-1 sm:grid-cols-6">
                        <input className={input} placeholder="Số chứng từ" value={line.docNo} onChange={(e) => setLines(lines.map((l, i) => (i === index ? { ...l, docNo: e.target.value } : l)))} />
                        <input className={input} type="date" value={line.docDate} onChange={(e) => setLines(lines.map((l, i) => (i === index ? { ...l, docDate: e.target.value } : l)))} />
                        <input className={`${input} sm:col-span-2`} placeholder="Nội dung chi" value={line.content} onChange={(e) => setLines(lines.map((l, i) => (i === index ? { ...l, content: e.target.value } : l)))} />
                        <select className={input} value={line.category} onChange={(e) => setLines(lines.map((l, i) => (i === index ? { ...l, category: e.target.value as ERPExpense['category'] } : l)))}>
                          {EXPENSE_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <input className={input} type="number" min={0} placeholder="Số tiền" value={line.amount || ''} onChange={(e) => setLines(lines.map((l, i) => (i === index ? { ...l, amount: Number(e.target.value) } : l)))} />
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className="rounded-lg bg-slate-200 px-2 py-1" onClick={() => setLines([...lines, { ...EMPTY_LINE }])}>
                        + Thêm chứng từ
                      </button>
                      {lines.length > 1 && (
                        <button type="button" className="rounded-lg bg-slate-200 px-2 py-1" onClick={() => setLines(lines.slice(0, -1))}>
                          Bớt dòng cuối
                        </button>
                      )}
                      <span className="text-slate-600">
                        Tổng chi {money(lines.reduce((s, l) => s + (Number(l.amount) || 0), 0))} / tạm ứng {money(Number(req.amount) || 0)}
                      </span>
                      <button type="button" disabled={busy} className="rounded-lg bg-emerald-700 px-2 py-1 font-bold text-white" onClick={() => submitSettlement(state)}>
                        Trình quyết toán
                      </button>
                      <button type="button" className="rounded-lg bg-slate-100 px-2 py-1" onClick={() => setSettleFor(null)}>
                        Hủy
                      </button>
                    </div>
                  </div>
                )}

                {state.stage === 'CHO_GHI_SO' && canConfirmAccountingCash && (
                  <div className="flex flex-wrap items-center gap-2">
                    {state.difference > 0 && (
                      <label className="flex items-center gap-1">
                        <input type="checkbox" checked={pay.refundNow} onChange={(e) => setPay({ ...pay, refundNow: e.target.checked })} />
                        Thu hoàn {money(state.difference)} tiền mặt ngay
                      </label>
                    )}
                    <button type="button" disabled={busy} className="rounded-lg bg-slate-900 px-2 py-1 font-bold text-white" onClick={() => postSettlement(state)}>
                      Ghi sổ quyết toán (Nợ chi phí / Có 141)
                    </button>
                  </div>
                )}
                {state.stage === 'CHO_HOAN_UNG' && canConfirmAccountingCash && (
                  <button type="button" disabled={busy} className="rounded-lg bg-emerald-700 px-2 py-1 font-bold text-white" onClick={() => postRefund(state)}>
                    Lập phiếu thu hoàn ứng {money(state.difference - state.refunded)} (Nợ 1111 / Có 141)
                  </button>
                )}
                {state.stage === 'CHO_CHI_BO_SUNG' && preparer && state.topUpPending === 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {payChoice(state)}
                    <button type="button" disabled={busy} className="rounded-lg bg-emerald-700 px-2 py-1 font-bold text-white" onClick={() => cashOut(state, 'TOPUP')}>
                      Lập phiếu chi bổ sung {money(-state.difference - state.toppedUp)} (Nợ 141)
                    </button>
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
