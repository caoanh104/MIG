import React, { useMemo, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { buildApprovalRequest } from '../../../utils/approvals';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import { teamsOfUnit } from '../../../utils/orgTeams';
import {
  BRANCH1_MODULE,
  BRANCH1_UNIT_ID,
  CAMPAIGN_KIND,
  HANDOVER_KIND,
  PARTNER_KIND,
  PLAN_KIND,
  PLAN_STAGES,
  canLeadBranch1Work,
  checkDecidePlan,
  checkSubmitPlan,
  dealerDiscountPercent,
  formatVnd,
  handoverStage,
  isBoard,
  lastDecision,
  newBase,
  ofKind,
  parseAmount,
  planIssue,
  planProgress,
  planStage,
  planStageLabel,
  planTitle,
  withEdits,
  withStatus,
  type BizPlan,
  type PlanStage,
  type SalesModel
} from '../../../utils/branch1';
import { BTN_DARK, BTN_OK, BTN_PRIMARY, BTN_SOFT, BTN_WARN, EmptyNote, Field, INPUT, Pill, Stat, Timeline, fmtDate, useAskText, type Branch1Ctx } from './shared';

type Form = {
  productName: string;
  handoverId: string;
  period: string;
  teamId: string;
  models: SalesModel[];
  channels: string;
  targetQty: string;
  targetRevenueVnd: string;
  retailPriceVnd: string;
  dealerPriceVnd: string;
  promoBudgetVnd: string;
  partnerPlan: string;
  description: string;
};

const EMPTY: Form = {
  productName: '',
  handoverId: '',
  period: '',
  teamId: '',
  models: [],
  channels: '',
  targetQty: '',
  targetRevenueVnd: '',
  retailPriceVnd: '',
  dealerPriceVnd: '',
  promoBudgetVnd: '',
  partnerPlan: '',
  description: ''
};

const toneOf = (stage: PlanStage) => (stage === 'DA_DUYET' ? 'emerald' : stage === 'TRA_LAI' ? 'rose' : stage === 'CHO_DUYET' ? 'amber' : 'slate');

const PlanTab: React.FC<{ ctx: Branch1Ctx }> = ({ ctx }) => {
  const { user, actor, uid, busy, save, toast } = ctx;
  const { currentUser, approvals, upsertApproval } = useERP();
  const plans = useMemo(() => ofKind(ctx.records, PLAN_KIND).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [ctx.records]);
  const handovers = useMemo(() => ofKind(ctx.records, HANDOVER_KIND).filter((h) => handoverStage(h) === 'HOAN_TAT' || handoverStage(h) === 'DA_NHAN'), [ctx.records]);
  const campaigns = useMemo(() => ofKind(ctx.records, CAMPAIGN_KIND), [ctx.records]);
  const partners = useMemo(() => ofKind(ctx.records, PARTNER_KIND), [ctx.records]);
  const [form, setForm] = useState<Form>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState<PlanStage | 'ALL'>('ALL');
  const { askText, dialog } = useAskText();
  const teams = teamsOfUnit(BRANCH1_UNIT_ID);
  const canWrite = canLeadBranch1Work(user);
  const board = isBoard(user);
  const actx = () => ({ by: actor, byUid: uid() });

  const fromForm = (f: Form) => {
    const handover = handovers.find((h) => h.id === f.handoverId);
    const productName = f.productName.trim() || handover?.productName || '';
    return {
      productName,
      handoverId: handover?.id || '',
      period: f.period.trim(),
      teamId: f.teamId,
      models: f.models,
      channels: f.channels.trim().slice(0, 2000),
      targetQty: parseAmount(f.targetQty),
      targetRevenueVnd: parseAmount(f.targetRevenueVnd),
      retailPriceVnd: parseAmount(f.retailPriceVnd),
      dealerPriceVnd: parseAmount(f.dealerPriceVnd),
      promoBudgetVnd: parseAmount(f.promoBudgetVnd),
      partnerPlan: f.partnerPlan.trim().slice(0, 4000),
      title: planTitle(productName, f.period),
      description: (f.description.trim() || `Kế hoạch kinh doanh ${productName}`).slice(0, 4000)
    };
  };
  const preview = fromForm(form);
  const previewDiscount = dealerDiscountPercent(preview);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const data = fromForm(form);
    if (!data.productName) return toast('Cần chọn hoặc nhập sản phẩm.', 'error');
    if (!data.period) return toast('Cần ghi kỳ kế hoạch.', 'error');
    if (editing) {
      const current = plans.find((p) => p.id === editing);
      if (!current) return;
      if (await save(withEdits(current, data), `Đã cập nhật ${current.code}.`, 'CN1_SUA_KE_HOACH')) {
        setEditing(null);
        setForm(EMPTY);
      }
      return;
    }
    const record: BizPlan = {
      ...newBase(PLAN_KIND, { title: data.title, description: data.description, entity: ctx.entity }, actx(), 'Lập kế hoạch kinh doanh'),
      recordKind: PLAN_KIND,
      ...data
    };
    if (await save(record, `Đã lập kế hoạch ${record.code}.`, 'CN1_LAP_KE_HOACH')) setForm(EMPTY);
  };

  const startEdit = (p: BizPlan) => {
    setEditing(p.id);
    setForm({
      productName: p.productName,
      handoverId: p.handoverId || '',
      period: p.period,
      teamId: p.teamId || '',
      models: p.models || [],
      channels: p.channels,
      targetQty: p.targetQty ? String(p.targetQty) : '',
      targetRevenueVnd: p.targetRevenueVnd ? String(p.targetRevenueVnd) : '',
      retailPriceVnd: p.retailPriceVnd ? String(p.retailPriceVnd) : '',
      dealerPriceVnd: p.dealerPriceVnd ? String(p.dealerPriceVnd) : '',
      promoBudgetVnd: p.promoBudgetVnd ? String(p.promoBudgetVnd) : '',
      partnerPlan: p.partnerPlan,
      description: p.description
    });
  };

  const submitToBoard = async (p: BizPlan) => {
    const check = checkSubmitPlan(p, user);
    if (check.ok === false) return toast(check.reason, 'error');
    const next = withStatus(p, 'PENDING_APPROVAL', actx(), 'Trình Ban Tổng Giám đốc duyệt');
    if (!(await save(next, `${p.code}: đã trình Ban Tổng Giám đốc.`, 'CN1_TRINH_KE_HOACH'))) return;
    // Vào hộp phê duyệt (phân hệ 19) để Ban TGĐ thấy việc chờ. Mỗi lần trình là một mục mới.
    await upsertApproval(
      buildApprovalRequest({
        id: `apr-ecn-${p.id}-${next.history.length}`,
        title: `Duyệt kế hoạch kinh doanh Chi nhánh 1 ${p.code}: ${p.productName} – ${p.period}`.slice(0, 300),
        dept: currentUser?.departmentName || 'Chi nhánh 1',
        requester: actor,
        requesterUid: uid(),
        entity: p.entity,
        sourceType: 'erp_ecn',
        sourceId: p.id,
        moduleCode: BRANCH1_MODULE
      })
    ).catch(() => toast('Đã trình, nhưng chưa tạo được mục trong hộp phê duyệt. Ban TGĐ vẫn duyệt được tại màn hình này.', 'info'));
  };

  const decide = async (p: BizPlan, to: 'APPROVED' | 'REJECTED', reason = '') => {
    const check = checkDecidePlan(p, user, uid(), to, reason);
    if (check.ok === false) return toast(check.reason, 'error');
    const next = withStatus(p, to, actx(), reason || 'Duyệt kế hoạch', to === 'REJECTED' ? { rejectReason: reason } : {});
    if (!(await save(next, `${p.code}: ${to === 'APPROVED' ? 'đã duyệt' : 'trả lại bổ sung'}.`, to === 'APPROVED' ? 'CN1_DUYET_KE_HOACH' : 'CN1_TRA_KE_HOACH'))) return;
    const pending = approvals.find((a) => a.sourceType === 'erp_ecn' && a.sourceId === p.id && a.status === 'Chờ phê duyệt');
    if (pending) {
      await upsertApproval({
        ...pending,
        status: to === 'APPROVED' ? 'Đã phê duyệt' : 'Từ chối',
        rejectReason: to === 'REJECTED' ? reason : pending.rejectReason,
        decisionComment: reason,
        approvedBy: actor,
        approvedAt: new Date().toLocaleString('vi-VN'),
        updatedAt: new Date().toISOString()
      }).catch(() => undefined);
    }
  };

  const reopen = async (p: BizPlan) => {
    if (!canWrite) return toast('Chỉ Chi nhánh 1 mở lại kế hoạch để bổ sung.', 'error');
    await save(withStatus(p, 'DRAFT', actx(), 'Mở lại để bổ sung theo ý kiến Ban TGĐ'), `${p.code}: đã mở lại.`, 'CN1_MO_LAI_KE_HOACH');
  };

  const exportSheet = () =>
    void downloadXlsx(
      'chi-nhanh-1-ke-hoach-kinh-doanh.xlsx',
      [
        ['Mã', 'Sản phẩm', 'Kỳ', 'Tổ', 'Mô hình', 'Kênh', 'Mục tiêu SL', 'Mục tiêu doanh số', 'Giá lẻ', 'Giá đại lý', 'Chiết khấu ĐL %', 'Ngân sách quảng bá', 'Đã chi', 'Doanh số chiến dịch', 'Trạng thái'],
        ...plans.map((p) => {
          const prog = planProgress(p, campaigns, partners);
          return [
            p.code,
            p.productName,
            p.period,
            teams.find((t) => t.id === p.teamId)?.name || '',
            (p.models || []).join(', '),
            p.channels,
            p.targetQty,
            p.targetRevenueVnd,
            p.retailPriceVnd,
            p.dealerPriceVnd,
            dealerDiscountPercent(p) ?? '',
            p.promoBudgetVnd,
            prog.spentVnd,
            prog.revenueVnd,
            planStageLabel(planStage(p))
          ];
        })
      ],
      { sheetName: 'Kế hoạch kinh doanh' }
    ).catch((error: unknown) => toast(xlsxFailureMessage(error), 'error'));

  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
  const toggleModel = (m: SalesModel) =>
    setForm((prev) => ({ ...prev, models: prev.models.includes(m) ? prev.models.filter((x) => x !== m) : [...prev.models, m] }));
  const stages = plans.map(planStage);
  const visible = plans.filter((p) => filter === 'ALL' || planStage(p) === filter);
  const totalTarget = plans.filter((p) => p.status === 'APPROVED').reduce((s, p) => s + (p.targetRevenueVnd || 0), 0);
  const money = (key: 'targetRevenueVnd' | 'retailPriceVnd' | 'dealerPriceVnd' | 'promoBudgetVnd') => {
    const v = parseAmount(form[key]);
    return v ? formatVnd(v) : undefined;
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Kế hoạch" value={plans.length} />
        <Stat label="Chờ Ban TGĐ duyệt" value={stages.filter((s) => s === 'CHO_DUYET').length} />
        <Stat label="Đã duyệt" value={stages.filter((s) => s === 'DA_DUYET').length} />
        <Stat label="Tổng mục tiêu đã duyệt" value={formatVnd(totalTarget)} />
      </div>

      {canWrite ? (
        <form onSubmit={submit} className="grid grid-cols-1 gap-2 rounded-xl border border-teal-200 bg-teal-50/50 p-3 md:grid-cols-4">
          <div className="text-xs font-bold text-teal-900 md:col-span-4">{editing ? 'Sửa kế hoạch kinh doanh' : 'Lập kế hoạch kinh doanh cho sản phẩm'}</div>
          <Field label="Sản phẩm đã nhận từ Ban CN">
            <select
              value={form.handoverId}
              onChange={(e) => {
                const h = handovers.find((x) => x.id === e.target.value);
                setForm((prev) => ({ ...prev, handoverId: e.target.value, productName: h ? h.productName : prev.productName }));
              }}
              className={INPUT}
            >
              <option value="">— Chọn hoặc nhập tên bên cạnh —</option>
              {handovers.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.code} · {h.productName} ({h.version})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tên sản phẩm *">
            <input value={form.productName} onChange={set('productName')} maxLength={200} className={INPUT} />
          </Field>
          <Field label="Kỳ kế hoạch *" hint="Ví dụ: Năm 2027, Quý 1/2027">
            <input value={form.period} onChange={set('period')} maxLength={60} className={INPUT} />
          </Field>
          <Field label="Tổ phụ trách">
            <select value={form.teamId} onChange={set('teamId')} className={INPUT}>
              <option value="">— Cả Chi nhánh 1 —</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Mô hình kinh doanh *">
            <div className="flex gap-3 rounded-lg border border-slate-300 bg-white p-2 text-xs">
              {(['B2C', 'B2B'] as SalesModel[]).map((m) => (
                <label key={m} className="flex items-center gap-1">
                  <input type="checkbox" checked={form.models.includes(m)} onChange={() => toggleModel(m)} />
                  {m === 'B2C' ? 'B2C (bán lẻ)' : 'B2B (đại lý, dự án)'}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Kênh bán cụ thể *" hint="Showroom, sàn TMĐT, đại lý, dự án, chuỗi điện máy…" className="md:col-span-3">
            <input value={form.channels} onChange={set('channels')} maxLength={2000} className={INPUT} />
          </Field>
          <Field label="Mục tiêu số lượng">
            <input inputMode="numeric" value={form.targetQty} onChange={set('targetQty')} className={INPUT} />
          </Field>
          <Field label="Mục tiêu doanh số (đồng) *" hint={money('targetRevenueVnd')}>
            <input inputMode="numeric" value={form.targetRevenueVnd} onChange={set('targetRevenueVnd')} className={INPUT} />
          </Field>
          <Field label="Giá bán lẻ (đồng) *" hint={money('retailPriceVnd')}>
            <input inputMode="numeric" value={form.retailPriceVnd} onChange={set('retailPriceVnd')} className={INPUT} />
          </Field>
          <Field
            label="Giá đại lý (đồng)"
            hint={`${money('dealerPriceVnd') || ''}${previewDiscount !== null ? ` · chiết khấu đại lý ${previewDiscount}%` : ''}`}
          >
            <input inputMode="numeric" value={form.dealerPriceVnd} onChange={set('dealerPriceVnd')} className={INPUT} />
          </Field>
          <Field label="Ngân sách quảng bá (đồng)" hint={money('promoBudgetVnd')}>
            <input inputMode="numeric" value={form.promoBudgetVnd} onChange={set('promoBudgetVnd')} className={INPUT} />
          </Field>
          <Field label="Kế hoạch tìm đối tác phân phối" className="md:col-span-3">
            <input value={form.partnerPlan} onChange={set('partnerPlan')} maxLength={4000} placeholder="Khu vực ưu tiên, số đại lý cần có, tiêu chí chọn" className={INPUT} />
          </Field>
          <Field label="Thuyết minh (thị trường, đối thủ, rủi ro)" className="md:col-span-4">
            <textarea rows={2} value={form.description} onChange={set('description')} maxLength={4000} className={INPUT} />
          </Field>
          <div className="flex items-center gap-2 md:col-span-4">
            <button disabled={busy} className={BTN_PRIMARY}>
              <ClipboardList className="mr-1 inline h-3.5 w-3.5" />
              {editing ? 'Lưu thay đổi' : 'Lưu kế hoạch (nháp)'}
            </button>
            {editing && (
              <button type="button" className={BTN_SOFT} onClick={() => (setEditing(null), setForm(EMPTY))}>
                Hủy sửa
              </button>
            )}
            {planIssue(preview) && <span className="text-[10px] text-amber-700">Để trình Ban TGĐ: {planIssue(preview)}</span>}
          </div>
        </form>
      ) : (
        <EmptyNote>Chi nhánh 1 lập kế hoạch; Ban Tổng Giám đốc duyệt tại đây hoặc ở hộp phê duyệt (phân hệ 19).</EmptyNote>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-slate-600">Lọc:</span>
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Lọc kế hoạch" className={`${INPUT} w-auto`}>
          <option value="ALL">Tất cả</option>
          {PLAN_STAGES.map((s) => (
            <option key={s.code} value={s.code}>
              {s.label}
            </option>
          ))}
        </select>
        <button type="button" onClick={exportSheet} className={`${BTN_SOFT} ml-auto`}>
          Xuất Excel
        </button>
      </div>

      {visible.length === 0 && <EmptyNote>Chưa có kế hoạch kinh doanh.</EmptyNote>}
      {visible.map((p) => {
        const stage = planStage(p);
        const decision = lastDecision(p);
        const issue = planIssue(p);
        const prog = planProgress(p, campaigns, partners);
        const discount = dealerDiscountPercent(p);
        const mineToDecide = stage === 'CHO_DUYET' && board && p.requestedByUid !== uid();
        return (
          <article key={p.id} className="rounded-xl border border-slate-200 p-3 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div>
                  <span className="font-mono font-bold text-teal-700">{p.code}</span>
                  <span className="ml-2 font-bold text-slate-900">{p.productName}</span>
                  <span className="ml-1 text-slate-500">· {p.period}</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Mô hình: {(p.models || []).join(' + ') || '—'} · Kênh: {p.channels || '—'}
                  {p.teamId ? ` · ${teams.find((t) => t.id === p.teamId)?.name || ''}` : ''} · Lập: {p.requestedBy}
                </p>
                <p className="text-[11px] text-slate-700">
                  Mục tiêu: {p.targetQty ? `${p.targetQty.toLocaleString('vi-VN')} sp · ` : ''}
                  {formatVnd(p.targetRevenueVnd)} · Giá lẻ {formatVnd(p.retailPriceVnd)} · Giá đại lý {formatVnd(p.dealerPriceVnd)}
                  {discount !== null ? ` (CK ${discount}%)` : ''} · Ngân sách quảng bá {formatVnd(p.promoBudgetVnd)}
                </p>
                {p.partnerPlan && <p className="text-[11px] text-slate-600">Tìm đối tác: {p.partnerPlan}</p>}
                {p.description && <p className="text-[11px] text-slate-600">Thuyết minh: {p.description}</p>}
                {stage === 'NHAP' && issue && <p className="text-[11px] font-semibold text-amber-700">Chưa trình được: {issue}</p>}
                {decision && (
                  <p className={`text-[11px] font-semibold ${stage === 'TRA_LAI' ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {stage === 'TRA_LAI' ? 'Ban TGĐ trả lại' : 'Ban TGĐ duyệt'}: {decision.by} · {fmtDate(decision.at)}
                    {decision.note ? ` — ${decision.note}` : ''}
                  </p>
                )}
                {stage === 'DA_DUYET' && (
                  <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg bg-emerald-50 p-2 text-[11px] text-emerald-900 md:grid-cols-4">
                    <span>
                      Chi quảng bá: <strong>{formatVnd(prog.spentVnd)}</strong>
                      {prog.budgetUsedPercent !== null ? ` (${prog.budgetUsedPercent}% ngân sách)` : ''}
                    </span>
                    <span>
                      Doanh số từ chiến dịch: <strong>{formatVnd(prog.revenueVnd)}</strong>
                      {prog.revenuePercent !== null ? ` (${prog.revenuePercent}% mục tiêu)` : ''}
                    </span>
                    <span>
                      Khách tiềm năng / đơn: <strong>{prog.leads}</strong> / <strong>{prog.orders}</strong>
                    </span>
                    <span>
                      Đại lý đang hợp tác: <strong>{prog.activePartners}</strong>
                    </span>
                    {prog.overBudget && <span className="font-bold text-rose-700 md:col-span-4">Chi quảng bá đã vượt ngân sách được duyệt.</span>}
                  </div>
                )}
              </div>
              <Pill tone={toneOf(stage)}>{planStageLabel(stage)}</Pill>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {stage === 'NHAP' && canWrite && (
                <>
                  <button type="button" disabled={busy} onClick={() => startEdit(p)} className={BTN_DARK}>
                    Sửa
                  </button>
                  <button type="button" disabled={busy || !!issue} onClick={() => submitToBoard(p)} className={BTN_PRIMARY}>
                    Trình Ban TGĐ duyệt
                  </button>
                </>
              )}
              {mineToDecide && (
                <>
                  <button type="button" disabled={busy} onClick={() => decide(p, 'APPROVED')} className={BTN_OK}>
                    Duyệt kế hoạch
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      askText({
                        title: `Trả lại ${p.code}`,
                        message: 'Chi nhánh 1 sẽ mở lại kế hoạch để bổ sung.',
                        fieldLabel: 'Nội dung cần bổ sung',
                        confirmLabel: 'Trả lại',
                        run: (reason) => void decide(p, 'REJECTED', reason)
                      })
                    }
                    className={BTN_WARN}
                  >
                    Trả lại bổ sung
                  </button>
                </>
              )}
              {stage === 'CHO_DUYET' && !mineToDecide && <span className="text-[10px] text-slate-500">Đang chờ Ban Tổng Giám đốc duyệt (người lập không tự duyệt).</span>}
              {stage === 'TRA_LAI' && canWrite && (
                <button type="button" disabled={busy} onClick={() => reopen(p)} className={BTN_PRIMARY}>
                  Mở lại để bổ sung
                </button>
              )}
            </div>
            <Timeline history={p.history} />
          </article>
        );
      })}
      {dialog(busy)}
    </div>
  );
};

export default PlanTab;
