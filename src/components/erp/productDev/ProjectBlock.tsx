import React, { useEffect, useState } from 'react';
import { canApproveEcn } from '../../../utils/dutyRoles';
import {
  ISSUE_KINDS,
  PACKAGE_MILESTONES,
  addIssue,
  addSpend,
  addWeekly,
  budgetSummary,
  checkSubmitClose,
  closeIssue,
  closeKindLabel,
  editProject,
  isoWeek,
  issueIssue,
  issueKindLabel,
  issueOverdue,
  normalizePackage,
  packageIssue,
  packageOverdue,
  projectLocked,
  projectPercent,
  spendIssue,
  weeklyIssue,
  weeklyMissing,
  withStatus,
  type CloseKind,
  type DevProject,
  type IssueKind,
  type PackageMilestone,
  type WorkPackage
} from '../../../utils/productDevChain';
import { BTN_DARK, BTN_OK, BTN_PRIMARY, BTN_SOFT, BTN_WARN, Field, INPUT, Pill, Timeline, useAskText } from '../branch1/shared';
import { fmtDay, fmtVnd, type DevCtx } from './shared';

const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Đang chạy',
  PENDING_APPROVAL: 'Chờ duyệt đóng',
  APPROVED: 'Đã đóng',
  REJECTED: 'Trả lại đề nghị đóng'
};

const ProjectBlock: React.FC<{ ctx: DevCtx; project: DevProject; handoverDone: boolean }> = ({ ctx, project, handoverDone }) => {
  const { busy, save, toast, actor, uid, today } = ctx;
  const locked = projectLocked(project);
  const canEdit = ctx.canRun && !locked;
  const [packages, setPackages] = useState<WorkPackage[]>(project.packages || []);
  const [dirty, setDirty] = useState(false);
  const [week, setWeek] = useState({ week: isoWeek(new Date()), done: '', blockers: '', next: '' });
  const [issue, setIssue] = useState({ kind: 'VAN_DE' as IssueKind, text: '', impact: '', ownerName: '', dueDate: '', action: '', level: '' });
  const [spend, setSpend] = useState({ date: today, item: '', amount: '' });
  const [planned, setPlanned] = useState(String(project.budgetPlannedVnd || ''));
  const { askText, dialog } = useAskText();

  useEffect(() => {
    if (!dirty) setPackages(project.packages || []);
  }, [project.packages, dirty]);

  const money = budgetSummary(project);
  const missingWeek = weeklyMissing(project, new Date());
  const lastSubmitter = [...(project.history || [])].reverse().find((e) => e.to === 'PENDING_APPROVAL')?.byUid;
  const canDecide = ctx.user ? canApproveEcn(ctx.user as Parameters<typeof canApproveEcn>[0]) && lastSubmitter !== uid() : false;
  const actx = () => ({ by: actor, byUid: uid() });

  const setPkg = (i: number, patch: Partial<WorkPackage>) => {
    setDirty(true);
    setPackages((list) => list.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  };

  const savePlan = async () => {
    for (const p of packages) {
      const issueText = packageIssue(p);
      if (issueText) return toast(issueText, 'error');
    }
    const at = new Date().toISOString();
    if (await save(editProject(project, { packages: packages.map((p) => normalizePackage(p, at)).slice(0, 60) }, at), `${project.code}: đã lưu master plan.`, 'DAPT_MASTER_PLAN')) setDirty(false);
  };

  const saveWeek = async (event: React.FormEvent) => {
    event.preventDefault();
    const issueText = weeklyIssue(week);
    if (issueText) return toast(issueText, 'error');
    if (await save(addWeekly(project, week, actx()), `${project.code}: đã cập nhật tiến độ ${week.week}.`, 'DAPT_CAP_NHAT_TUAN')) {
      setWeek({ week: isoWeek(new Date()), done: '', blockers: '', next: '' });
    }
  };

  const saveIssue = async (event: React.FormEvent) => {
    event.preventDefault();
    const issueText = issueIssue(issue);
    if (issueText) return toast(issueText, 'error');
    if (await save(addIssue(project, issue), `${project.code}: đã ghi ${issueKindLabel(issue.kind).toLowerCase()}.`, 'DAPT_VAN_DE')) {
      setIssue({ kind: 'VAN_DE', text: '', impact: '', ownerName: '', dueDate: '', action: '', level: '' });
    }
  };

  const saveSpend = async (event: React.FormEvent) => {
    event.preventDefault();
    const amountVnd = Number(spend.amount.replace(/[.,\s]/g, ''));
    const issueText = spendIssue({ item: spend.item, amountVnd, date: spend.date });
    if (issueText) return toast(issueText, 'error');
    if (await save(addSpend(project, { date: spend.date, item: spend.item, amountVnd, by: actor }), `${project.code}: đã ghi khoản chi.`, 'DAPT_KINH_PHI')) {
      setSpend({ date: today, item: '', amount: '' });
    }
  };

  const savePlanned = async () => {
    const value = Number(planned.replace(/[.,\s]/g, ''));
    if (!Number.isFinite(value) || value < 0) return toast('Kinh phí dự kiến không hợp lệ.', 'error');
    await save(editProject(project, { budgetPlannedVnd: Math.round(value) }), `${project.code}: đã lưu kinh phí dự kiến.`, 'DAPT_KINH_PHI');
  };

  const submitClose = (kind: CloseKind) =>
    askText({
      title: kind === 'DUNG' ? 'Đề xuất dừng dự án' : 'Trình đóng dự án',
      message: kind === 'DUNG' ? 'Ghi lý do dừng. Ban TGĐ hoặc Trưởng Ban Công nghệ quyết định.' : 'Ghi kết quả đạt được. Ban TGĐ hoặc Trưởng Ban Công nghệ duyệt đóng.',
      fieldLabel: kind === 'DUNG' ? 'Lý do dừng' : 'Kết quả',
      confirmLabel: 'Trình',
      run: async (note) => {
        const check = checkSubmitClose(project, kind, note, handoverDone);
        if (check.ok === false) return toast(check.reason, 'error');
        const next = withStatus(project, 'PENDING_APPROVAL', actx(), note, { closeKind: kind, closeNote: note.trim().slice(0, 2000), rejectReason: '' });
        if (await save(next, `${project.code}: đã trình ${closeKindLabel(kind).toLowerCase()}.`, 'DAPT_TRINH_DONG')) {
          await ctx.openApproval(next, `${closeKindLabel(kind)} dự án ${project.code}: ${project.title}`);
        }
      }
    });

  const decide = (approve: boolean) => {
    const run = async (comment: string) => {
      const next = withStatus(project, approve ? 'APPROVED' : 'REJECTED', actx(), comment, {
        rejectReason: approve ? '' : comment.trim(),
        approvedBy: actor,
        approvedAt: new Date().toLocaleString('vi-VN')
      });
      if (await save(next, `${project.code}: ${approve ? 'đã duyệt đóng' : 'đã trả lại đề nghị đóng'}.`, 'DAPT_QUYET_DINH_DONG')) {
        await ctx.closeApproval(project.id, approve, comment);
      }
    };
    if (approve) return void run('Duyệt đóng dự án');
    askText({ title: 'Trả lại đề nghị đóng', message: 'Ghi lý do để nhóm dự án bổ sung.', fieldLabel: 'Lý do', confirmLabel: 'Trả lại', run });
  };

  const reopen = () => save(withStatus(project, 'DRAFT', actx(), 'Mở lại dự án sau khi bị trả lại'), `${project.code}: đã mở lại.`, 'DAPT_MO_LAI');

  return (
    <section className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-indigo-900">
            Dự án {project.code} · {project.title}
          </div>
          <div className="text-[11px] text-slate-600">
            Ý tưởng {project.ideaCode} · Mã sản phẩm <span className="font-mono">{project.productCode}</span> · Chủ nhiệm {project.leadName} · {fmtDay(project.startDate)} – {fmtDay(project.endDate)}
          </div>
          <div className="mt-1 text-[11px] text-slate-600">{project.description}</div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Pill tone={locked ? 'emerald' : project.status === 'PENDING_APPROVAL' ? 'amber' : project.status === 'REJECTED' ? 'rose' : 'blue'}>
            {STATUS_LABEL[project.status] || project.status}
            {project.closeKind ? ` · ${closeKindLabel(project.closeKind)}` : ''}
          </Pill>
          <Pill tone="teal">Tiến độ {projectPercent(project)}%</Pill>
        </div>
      </div>
      {project.status === 'REJECTED' && project.rejectReason && <p className="text-[11px] text-rose-700">Lý do trả lại: {project.rejectReason}</p>}

      {/* Master plan */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-2 py-1.5">
          <span className="text-[11px] font-bold uppercase text-slate-600">Master plan – gói việc</span>
          {canEdit && (
            <div className="flex gap-1">
              <button
                type="button"
                className={BTN_SOFT}
                onClick={() => {
                  setDirty(true);
                  setPackages((list) => [
                    ...list,
                    { id: `wp-${Date.now()}`, name: '', ownerName: '', ownerUnit: '', partners: '', startDate: today, dueDate: '', output: '', milestone: '', percent: 0 }
                  ]);
                }}
              >
                Thêm gói việc
              </button>
              <button type="button" className={BTN_PRIMARY} disabled={busy || !dirty} onClick={savePlan}>
                Lưu master plan
              </button>
            </div>
          )}
        </div>
        <table className="w-full min-w-[960px] text-[11px]">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="p-1.5">Gói việc</th>
              <th className="p-1.5">Người / đơn vị chủ trì</th>
              <th className="p-1.5">Phối hợp</th>
              <th className="p-1.5">Bắt đầu</th>
              <th className="p-1.5">Hạn</th>
              <th className="p-1.5">Đầu ra</th>
              <th className="p-1.5">Mốc duyệt</th>
              <th className="p-1.5">%</th>
              {canEdit && <th className="p-1.5" />}
            </tr>
          </thead>
          <tbody>
            {packages.map((p, i) => {
              const late = packageOverdue(p, today);
              return (
                <tr key={p.id} className={`border-t border-slate-100 align-top ${late ? 'bg-rose-50' : ''}`}>
                  {canEdit ? (
                    <>
                      <td className="p-1"><input aria-label="Tên gói việc" className={INPUT} value={p.name} onChange={(e) => setPkg(i, { name: e.target.value })} /></td>
                      <td className="p-1 space-y-1">
                        <input aria-label="Người chủ trì" placeholder="Người chủ trì" className={INPUT} value={p.ownerName} onChange={(e) => setPkg(i, { ownerName: e.target.value })} />
                        <input aria-label="Đơn vị chủ trì" placeholder="Đơn vị" className={INPUT} value={p.ownerUnit} onChange={(e) => setPkg(i, { ownerUnit: e.target.value })} />
                      </td>
                      <td className="p-1"><input aria-label="Đơn vị phối hợp" className={INPUT} value={p.partners} onChange={(e) => setPkg(i, { partners: e.target.value })} /></td>
                      <td className="p-1"><input type="date" aria-label="Ngày bắt đầu" className={INPUT} value={p.startDate} onChange={(e) => setPkg(i, { startDate: e.target.value })} /></td>
                      <td className="p-1"><input type="date" aria-label="Hạn" className={INPUT} value={p.dueDate} onChange={(e) => setPkg(i, { dueDate: e.target.value })} /></td>
                      <td className="p-1"><input aria-label="Đầu ra" className={INPUT} value={p.output} onChange={(e) => setPkg(i, { output: e.target.value })} /></td>
                      <td className="p-1">
                        <select aria-label="Mốc duyệt" className={INPUT} value={p.milestone} onChange={(e) => setPkg(i, { milestone: e.target.value as PackageMilestone })}>
                          {PACKAGE_MILESTONES.map((m) => (
                            <option key={m.code} value={m.code}>{m.label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="p-1 w-16"><input type="number" min={0} max={100} aria-label="Phần trăm hoàn thành" className={INPUT} value={p.percent} onChange={(e) => setPkg(i, { percent: Number(e.target.value) })} /></td>
                      <td className="p-1">
                        {!(p.percent > 0) && (
                          <button
                            type="button"
                            className="text-[10px] font-bold text-rose-700 hover:underline"
                            onClick={() => {
                              setDirty(true);
                              setPackages((list) => list.filter((_, idx) => idx !== i));
                            }}
                          >
                            Bỏ
                          </button>
                        )}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="p-1.5 font-semibold">{p.name}</td>
                      <td className="p-1.5">{[p.ownerName, p.ownerUnit].filter(Boolean).join(' – ')}</td>
                      <td className="p-1.5">{p.partners}</td>
                      <td className="p-1.5">{fmtDay(p.startDate)}</td>
                      <td className="p-1.5">{fmtDay(p.dueDate)}{late ? ' (quá hạn)' : ''}</td>
                      <td className="p-1.5">{p.output}</td>
                      <td className="p-1.5">{PACKAGE_MILESTONES.find((m) => m.code === p.milestone)?.label || ''}</td>
                      <td className="p-1.5">{p.percent}%</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {/* Cập nhật tuần */}
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[11px] font-bold uppercase text-slate-600">Cập nhật tiến độ theo tuần</div>
          {missingWeek && !locked && <p className="text-[11px] font-semibold text-amber-700">Tuần {missingWeek} chưa có cập nhật.</p>}
          {canEdit && (
            <form onSubmit={saveWeek} className="grid gap-1.5 sm:grid-cols-2">
              <Field label="Tuần (dạng 2026-W51)">
                <input className={INPUT} value={week.week} onChange={(e) => setWeek({ ...week, week: e.target.value })} />
              </Field>
              <Field label="Đã làm *" className="sm:col-span-2">
                <textarea rows={2} className={INPUT} value={week.done} onChange={(e) => setWeek({ ...week, done: e.target.value })} />
              </Field>
              <Field label="Việc chờ, lý do trễ, biện pháp">
                <textarea rows={2} className={INPUT} value={week.blockers} onChange={(e) => setWeek({ ...week, blockers: e.target.value })} />
              </Field>
              <Field label="Tuần tới">
                <textarea rows={2} className={INPUT} value={week.next} onChange={(e) => setWeek({ ...week, next: e.target.value })} />
              </Field>
              <div className="sm:col-span-2">
                <button type="submit" className={BTN_PRIMARY} disabled={busy}>Lưu cập nhật tuần</button>
              </div>
            </form>
          )}
          <ol className="max-h-56 space-y-1 overflow-y-auto text-[11px]">
            {[...(project.weekly || [])].reverse().map((w) => (
              <li key={w.id} className="rounded border border-slate-100 p-1.5">
                <div className="font-semibold">{w.week} · {w.percent}% · {w.by}</div>
                <div>{w.done}</div>
                {w.blockers && <div className="text-amber-800">Vướng: {w.blockers}</div>}
                {w.next && <div className="text-slate-500">Tới: {w.next}</div>}
              </li>
            ))}
          </ol>
        </div>

        {/* Vấn đề / rủi ro */}
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2">
          <div className="text-[11px] font-bold uppercase text-slate-600">Vấn đề, rủi ro, phụ thuộc</div>
          {canEdit && (
            <form onSubmit={saveIssue} className="grid gap-1.5 sm:grid-cols-2">
              <Field label="Loại">
                <select className={INPUT} value={issue.kind} onChange={(e) => setIssue({ ...issue, kind: e.target.value as IssueKind })}>
                  {ISSUE_KINDS.map((k) => (
                    <option key={k.code} value={k.code}>{k.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Cấp cần quyết định">
                <input className={INPUT} value={issue.level} onChange={(e) => setIssue({ ...issue, level: e.target.value })} />
              </Field>
              <Field label="Mô tả *" className="sm:col-span-2">
                <input className={INPUT} value={issue.text} onChange={(e) => setIssue({ ...issue, text: e.target.value })} />
              </Field>
              <Field label="Tác động (chi phí, tiến độ, chất lượng, khách)">
                <input className={INPUT} value={issue.impact} onChange={(e) => setIssue({ ...issue, impact: e.target.value })} />
              </Field>
              <Field label="Phương án">
                <input className={INPUT} value={issue.action} onChange={(e) => setIssue({ ...issue, action: e.target.value })} />
              </Field>
              <Field label="Người xử lý *">
                <input className={INPUT} value={issue.ownerName} onChange={(e) => setIssue({ ...issue, ownerName: e.target.value })} />
              </Field>
              <Field label="Hạn *">
                <input type="date" className={INPUT} value={issue.dueDate} onChange={(e) => setIssue({ ...issue, dueDate: e.target.value })} />
              </Field>
              <div className="sm:col-span-2">
                <button type="submit" className={BTN_PRIMARY} disabled={busy}>Ghi vào danh sách</button>
              </div>
            </form>
          )}
          <ul className="max-h-56 space-y-1 overflow-y-auto text-[11px]">
            {[...(project.issues || [])].reverse().map((i) => (
              <li key={i.id} className={`rounded border p-1.5 ${issueOverdue(i, today) ? 'border-rose-200 bg-rose-50' : 'border-slate-100'}`}>
                <div className="flex flex-wrap items-center gap-1">
                  <Pill tone={i.closedAt ? 'emerald' : i.kind === 'RUI_RO' ? 'amber' : 'slate'}>{issueKindLabel(i.kind)}{i.closedAt ? ' · đã đóng' : ''}</Pill>
                  <span className="font-semibold">{i.text}</span>
                </div>
                <div className="text-slate-600">
                  {i.ownerName} · hạn {fmtDay(i.dueDate)}
                  {i.impact ? ` · tác động: ${i.impact}` : ''}
                  {i.level ? ` · cấp quyết định: ${i.level}` : ''}
                </div>
                {i.action && <div>Phương án: {i.action}</div>}
                {i.resolution && <div className="text-emerald-800">Kết quả: {i.resolution}</div>}
                {canEdit && !i.closedAt && (
                  <button
                    type="button"
                    className="mt-1 text-[10px] font-bold text-teal-700 hover:underline"
                    onClick={() =>
                      askText({
                        title: 'Đóng vấn đề',
                        message: i.text,
                        fieldLabel: 'Cách đã xử lý / quyết định',
                        confirmLabel: 'Đóng',
                        run: (value) => void save(closeIssue(project, i.id, value), `${project.code}: đã đóng một mục.`, 'DAPT_VAN_DE')
                      })
                    }
                  >
                    Đóng mục này
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Kinh phí */}
      <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase text-slate-600">Kinh phí (NV9)</span>
          <span className={`text-[11px] font-semibold ${money.over ? 'text-rose-700' : 'text-slate-700'}`}>
            Dự kiến {fmtVnd(money.planned)} · Đã chi {fmtVnd(money.spent)} ({money.percent}%) · Còn {fmtVnd(money.remaining)}
            {money.over ? ' · VƯỢT DỰ KIẾN' : ''}
          </span>
        </div>
        {canEdit && (
          <div className="grid gap-1.5 md:grid-cols-5">
            <Field label="Kinh phí dự kiến (₫)">
              <div className="flex gap-1">
                <input className={INPUT} inputMode="numeric" value={planned} onChange={(e) => setPlanned(e.target.value)} />
                <button type="button" className={BTN_SOFT} disabled={busy} onClick={savePlanned}>Lưu</button>
              </div>
            </Field>
            <form onSubmit={saveSpend} className="contents">
              <Field label="Ngày chi">
                <input type="date" className={INPUT} value={spend.date} onChange={(e) => setSpend({ ...spend, date: e.target.value })} />
              </Field>
              <Field label="Nội dung chi">
                <input className={INPUT} value={spend.item} onChange={(e) => setSpend({ ...spend, item: e.target.value })} />
              </Field>
              <Field label="Số tiền (₫)">
                <input className={INPUT} inputMode="numeric" value={spend.amount} onChange={(e) => setSpend({ ...spend, amount: e.target.value })} />
              </Field>
              <div className="flex items-end">
                <button type="submit" className={BTN_PRIMARY} disabled={busy}>Ghi khoản chi</button>
              </div>
            </form>
          </div>
        )}
        {(project.spends || []).length > 0 && (
          <ul className="max-h-40 overflow-y-auto text-[11px]">
            {[...(project.spends || [])].reverse().map((s) => (
              <li key={s.id} className="flex justify-between border-t border-slate-100 py-0.5">
                <span>{fmtDay(s.date)} · {s.item} · {s.by}</span>
                <span className="font-semibold">{fmtVnd(s.amountVnd)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Đóng / dừng dự án */}
      <div className="flex flex-wrap items-center gap-2">
        {canEdit && project.status === 'DRAFT' && (
          <>
            <button type="button" className={BTN_OK} disabled={busy || !handoverDone} title={handoverDone ? '' : 'Cần phiếu chuyển giao đã chốt'} onClick={() => submitClose('HOAN_THANH')}>
              Trình đóng dự án (hoàn thành)
            </button>
            <button type="button" className={BTN_WARN} disabled={busy} onClick={() => submitClose('DUNG')}>
              Đề xuất dừng
            </button>
          </>
        )}
        {project.status === 'PENDING_APPROVAL' && canDecide && (
          <>
            <button type="button" className={BTN_OK} disabled={busy} onClick={() => decide(true)}>Duyệt {closeKindLabel(project.closeKind).toLowerCase()}</button>
            <button type="button" className={BTN_WARN} disabled={busy} onClick={() => decide(false)}>Trả lại</button>
          </>
        )}
        {project.status === 'PENDING_APPROVAL' && !canDecide && (
          <span className="text-[11px] text-amber-800">Chờ Ban TGĐ hoặc Trưởng Ban Công nghệ quyết định ({closeKindLabel(project.closeKind)}).</span>
        )}
        {canEdit && project.status === 'REJECTED' && (
          <button type="button" className={BTN_DARK} disabled={busy} onClick={reopen}>Mở lại dự án</button>
        )}
      </div>
      <Timeline history={project.history} />
      {dialog(busy)}
    </section>
  );
};

export default ProjectBlock;
