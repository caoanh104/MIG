import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, GitBranch } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { auth, saveErpDocument, subscribeErpCollection } from '../../lib/firebase';
import { buildApprovalRequest } from '../../utils/approvals';
import { listEntityScope } from '../../utils/dutyRoles';
import { downloadXlsx, xlsxFailureMessage } from '../../utils/xlsxExport';
import { productCodeIssue } from '../../../functions/src/selfDevProduct';
import {
  CHAIN_STEPS,
  DEV_CHAIN_MODULE,
  DEV_PROJECT_KIND,
  READINESS_KIND,
  TT_PTSP_NAME,
  canRunDevProject,
  canViewDevChain,
  chainCounts,
  chainRows,
  chainStepIndex,
  chainStepLabel,
  newDevProject,
  openProjectIssue,
  type ChainRow
} from '../../utils/productDevChain';
import { PRODUCT_IDEA_KIND } from '../../utils/productIdeas';
import { GATE_REVIEW_KIND } from '../../utils/gateReviews';
import { HANDOVER_KIND } from '../../utils/branch1';
import { BTN_PRIMARY, Field, INPUT, Pill } from './branch1/shared';
import ProjectBlock from './productDev/ProjectBlock';
import StagesBlock from './productDev/StagesBlock';
import { fmtDay, type AnyRecord, type ChainUser, type DevCtx } from './productDev/shared';

interface ProductDevChainPanelProps {
  subsystem: string;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const KINDS = [PRODUCT_IDEA_KIND, DEV_PROJECT_KIND, GATE_REVIEW_KIND, READINESS_KIND, HANDOVER_KIND];
const localDay = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Thanh 10 bước, tô tới bước hiện tại. */
const StepBar: React.FC<{ row: ChainRow }> = ({ row }) => {
  const at = chainStepIndex(row.step);
  return (
    <div className="flex gap-0.5" aria-label={`Đang ở bước ${chainStepLabel(row.step)}`}>
      {CHAIN_STEPS.map((s, i) => (
        <span
          key={s.code}
          title={s.label}
          className={`h-1.5 w-4 rounded-full ${
            row.stopped && i === at ? 'bg-slate-400' : i < at || row.step === 'DANG_BAN' ? 'bg-emerald-500' : i === at ? (row.waitingDecision ? 'bg-amber-500' : 'bg-blue-500') : 'bg-slate-200'
          }`}
        />
      ))}
    </div>
  );
};

const OpenProjectForm: React.FC<{ ctx: DevCtx; row: ChainRow }> = ({ ctx, row }) => {
  const [form, setForm] = useState({
    title: `Dự án phát triển ${row.idea.title}`,
    productCode: row.idea.productCode || '',
    leadName: ctx.actor,
    startDate: ctx.today,
    endDate: '',
    budget: '',
    goal: ''
  });
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const issue = openProjectIssue(row.idea, form);
    if (issue) return ctx.toast(issue, 'error');
    const record = newDevProject(
      row.idea,
      { ...form, budgetPlannedVnd: Number(form.budget.replace(/[.,\s]/g, '')) || 0 },
      { by: ctx.actor, byUid: ctx.uid() }
    );
    await ctx.save(record, `Đã mở dự án ${record.code}.`, 'DAPT_MO_DU_AN');
  };
  return (
    <form onSubmit={submit} className="grid gap-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 md:grid-cols-4">
      <div className="text-xs font-bold text-indigo-900 md:col-span-4">Mở dự án phát triển sản phẩm (ý tưởng {row.ideaCode} đã Go)</div>
      <Field label="Tên dự án" className="md:col-span-2">
        <input className={INPUT} value={form.title} maxLength={300} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      </Field>
      <Field label="Mã sản phẩm *" hint={productCodeIssue(form.productCode) ? 'Trùng mã thành phẩm trong kho và bảng giá.' : undefined}>
        <input className={INPUT} value={form.productCode} maxLength={64} onChange={(e) => setForm({ ...form, productCode: e.target.value })} />
      </Field>
      <Field label="Chủ nhiệm dự án *">
        <input className={INPUT} value={form.leadName} onChange={(e) => setForm({ ...form, leadName: e.target.value })} />
      </Field>
      <Field label="Bắt đầu *">
        <input type="date" className={INPUT} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
      </Field>
      <Field label="Kết thúc dự kiến *">
        <input type="date" className={INPUT} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
      </Field>
      <Field label="Kinh phí dự kiến (₫)">
        <input className={INPUT} inputMode="numeric" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} />
      </Field>
      <Field label="Mục tiêu, yêu cầu sản phẩm, kết quả cần đạt" className="md:col-span-4">
        <textarea rows={2} className={INPUT} value={form.goal} maxLength={4000} onChange={(e) => setForm({ ...form, goal: e.target.value })} />
      </Field>
      <div className="md:col-span-4">
        <button type="submit" className={BTN_PRIMARY} disabled={ctx.busy}>Mở dự án (master plan điền sẵn 7 gói việc)</button>
      </div>
    </form>
  );
};

const ProductDevChainPanel: React.FC<ProductDevChainPanelProps> = ({ subsystem, onShowToast }) => {
  const { currentUser, approvals, upsertApproval, recordAuditLog } = useERP();
  const user = currentUser as unknown as ChainUser | null;
  const [records, setRecords] = useState<AnyRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showStopped, setShowStopped] = useState(false);
  const [search, setSearch] = useState('');
  const allowed = canViewDevChain(user);

  useEffect(() => {
    if (!allowed) return undefined;
    const scope = listEntityScope(currentUser);
    return subscribeErpCollection<AnyRecord>('erp_ecn', setRecords, 1000, undefined, scope ? [{ field: 'entity', value: scope }] : [], [
      { field: 'recordKind', values: KINDS }
    ]);
  }, [currentUser, allowed]);

  const today = localDay();
  const rows = useMemo(() => chainRows(records, today), [records, today]);
  const counts = useMemo(() => chainCounts(rows), [rows]);
  const shown = rows.filter(
    (r) =>
      (showStopped || !r.stopped) &&
      (!search.trim() || `${r.productName} ${r.productCode} ${r.ideaCode}`.toLowerCase().includes(search.trim().toLowerCase()))
  );
  const actor = currentUser?.fullName || 'Nhân sự MIG';
  const uid = () => auth.currentUser?.uid || currentUser?.id || '';

  const ctx: DevCtx = {
    user,
    actor,
    uid,
    busy,
    canRun: canRunDevProject(user),
    records,
    today,
    toast: onShowToast,
    save: async (record, summary, action) => {
      setBusy(true);
      try {
        await saveErpDocument('erp_ecn', record);
        await recordAuditLog({ moduleCode: DEV_CHAIN_MODULE, action, targetCode: record.code, summary }).catch(() => undefined);
        onShowToast(summary, 'success');
        return true;
      } catch (error) {
        onShowToast(error instanceof Error ? error.message : 'Không lưu được hồ sơ.', 'error');
        return false;
      } finally {
        setBusy(false);
      }
    },
    openApproval: async (record, title) => {
      await upsertApproval(
        buildApprovalRequest({
          // Mỗi lần trình là một mục mới: mục của lần trước đã đóng và bị rules khóa.
          id: `apr-ecn-${record.id}-${record.history.length}`,
          title: title.slice(0, 300),
          dept: currentUser?.departmentName || TT_PTSP_NAME,
          requester: actor,
          requesterUid: uid(),
          entity: record.entity,
          sourceType: 'erp_ecn',
          sourceId: record.id,
          moduleCode: DEV_CHAIN_MODULE
        })
      ).catch(() => undefined);
    },
    closeApproval: async (recordId, approved, comment) => {
      const pending = approvals.find((a) => a.sourceType === 'erp_ecn' && a.sourceId === recordId && a.status === 'Chờ phê duyệt');
      if (!pending) return;
      await upsertApproval({
        ...pending,
        status: approved ? 'Đã phê duyệt' : 'Từ chối',
        rejectReason: approved ? pending.rejectReason : comment,
        decisionComment: comment,
        approvedBy: actor,
        approvedAt: new Date().toLocaleString('vi-VN'),
        updatedAt: new Date().toISOString()
      }).catch(() => undefined);
    }
  };

  const exportSheet = () =>
    void downloadXlsx(
      'luong-san-pham-tu-phat-trien.xlsx',
      [
        ['Sản phẩm', 'Mã sản phẩm', 'Ý tưởng', 'Dự án', 'Bước hiện tại', 'Chờ quyết định', 'Người giữ việc', 'Hạn', 'Việc quá hạn', 'Tiến độ dự án (%)', 'Đã dừng'],
        ...rows.map((r) => [
          r.productName,
          r.productCode,
          r.ideaCode,
          r.project?.code || '',
          chainStepLabel(r.step),
          r.waitingDecision ? 'Có' : '',
          r.holder,
          r.dueDate,
          r.overdue.map((o) => `${o.label} (${o.owner}, hạn ${o.dueDate})`).join('; '),
          r.percent,
          r.stopped ? r.stopNote : ''
        ])
      ],
      { sheetName: 'Luồng SP tự phát triển' }
    ).catch((error: unknown) => onShowToast(xlsxFailureMessage(error), 'error'));

  if (!allowed) return null;

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <GitBranch className="h-4 w-4 text-indigo-600" /> Luồng sản phẩm tự phát triển
          </h3>
          <p className="text-xs text-slate-500">
            Từ ý tưởng tới lúc bán: {TT_PTSP_NAME} chủ trì dự án; Ban Công nghệ duyệt các mốc; họp sẵn sàng; chuyển giao Chi nhánh 1.
            {subsystem !== DEV_CHAIN_MODULE ? ' Quản lý dự án ở phân hệ 06.' : ''}
          </p>
        </div>
        <button type="button" onClick={exportSheet} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50">
          Xuất Excel
        </button>
      </div>

      <ol className="flex flex-wrap items-center gap-1 text-[11px]">
        {CHAIN_STEPS.map((s, i) => (
          <li key={s.code} className="flex items-center gap-1">
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
              <span className="font-semibold">{s.label}</span> <span className="font-bold text-indigo-700">{counts[s.code]}</span>
            </span>
            {i < CHAIN_STEPS.length - 1 && <ArrowRight className="h-3 w-3 text-slate-400" aria-hidden />}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        <input className={`${INPUT} max-w-xs`} placeholder="Tìm sản phẩm, mã" aria-label="Tìm sản phẩm" value={search} onChange={(e) => setSearch(e.target.value)} />
        <label className="flex items-center gap-1 font-semibold text-slate-700">
          <input type="checkbox" checked={showStopped} onChange={(e) => setShowStopped(e.target.checked)} /> Hiện cả sản phẩm đã dừng
        </label>
      </div>

      {shown.length === 0 ? (
        <p className="text-xs text-slate-500">Chưa có ý tưởng sản phẩm nào. Ghi nhận ý tưởng ở mục Danh mục ý tưởng sản phẩm.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-xs">
            <thead className="border-b border-slate-200 text-left text-[11px] text-slate-600">
              <tr>
                <th className="p-2">Sản phẩm</th>
                <th className="p-2">Đang ở bước</th>
                <th className="p-2">Người giữ việc</th>
                <th className="p-2">Hạn</th>
                <th className="p-2">Quá hạn</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const isOpen = openId === r.ideaId;
                return (
                  <React.Fragment key={r.ideaId}>
                    <tr className={`border-b border-slate-100 align-top ${r.stopped ? 'opacity-60' : ''}`}>
                      <td className="p-2">
                        <div className="font-bold text-slate-900">{r.productName}</div>
                        <div className="text-[10px] text-slate-500">
                          {r.ideaCode}
                          {r.productCode ? ` · ${r.productCode}` : ''}
                          {r.project ? ` · ${r.project.code} · ${r.percent}%` : ''}
                        </div>
                      </td>
                      <td className="p-2 space-y-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <Pill tone={r.stopped ? 'slate' : r.step === 'DANG_BAN' ? 'emerald' : r.waitingDecision ? 'amber' : 'blue'}>
                            {r.stopped ? `Đã dừng ở ${chainStepLabel(r.step)}` : chainStepLabel(r.step)}
                          </Pill>
                          {r.waitingDecision && <Pill tone="amber">Chờ quyết định</Pill>}
                        </div>
                        <StepBar row={r} />
                        {r.stopped && r.stopNote && <div className="text-[10px] text-slate-500">{r.stopNote}</div>}
                      </td>
                      <td className="p-2">{r.holder}</td>
                      <td className={`p-2 ${r.dueDate && r.dueDate < today && !r.stopped && r.step !== 'DANG_BAN' ? 'font-bold text-rose-700' : ''}`}>{fmtDay(r.dueDate)}</td>
                      <td className="p-2">
                        {r.overdue.length > 0 ? (
                          <details>
                            <summary className="cursor-pointer font-bold text-rose-700">{r.overdue.length} việc</summary>
                            <ul className="mt-1 space-y-0.5 text-[10px]">
                              {r.overdue.map((o, i) => (
                                <li key={i}>
                                  {o.label} · {o.owner || '—'} · hạn {fmtDay(o.dueDate)}
                                </li>
                              ))}
                            </ul>
                          </details>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="p-2 text-right">
                        {chainStepIndex(r.step) >= chainStepIndex('DU_AN') && (
                          <button type="button" className="text-[11px] font-bold text-indigo-700 hover:underline" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : r.ideaId)}>
                            {isOpen ? 'Thu gọn' : r.project ? 'Mở dự án' : 'Chi tiết'}
                          </button>
                        )}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={6} className="space-y-3 bg-slate-50/60 p-3">
                          {r.project ? (
                            <>
                              <ProjectBlock ctx={ctx} project={r.project} handoverDone={r.step === 'DANG_BAN'} />
                              <StagesBlock ctx={ctx} row={r} project={r.project} />
                            </>
                          ) : ctx.canRun ? (
                            <OpenProjectForm ctx={ctx} row={r} />
                          ) : (
                            <p className="text-xs text-slate-500">Chờ {TT_PTSP_NAME} mở dự án.</p>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default ProductDevChainPanel;
