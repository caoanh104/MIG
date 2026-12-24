import React, { useState } from 'react';
import { GATE_PROPOSALS, gateDraftIssue, gateMilestoneLabel, gateOutcomeLabel, type GateMilestone, type GateProposal } from '../../../utils/gateReviews';
import { BRANCH1_UNIT_ID, handoverStage, handoverStageLabel } from '../../../utils/branch1';
import { teamsOfUnit } from '../../../utils/orgTeams';
import {
  DEV_GATES,
  READINESS_STATES,
  canDecideReadiness,
  confirmItem,
  confirmItemIssue,
  gateOpenIssue,
  handoverFromProject,
  handoverOpenIssue,
  newProjectGate,
  newReadiness,
  readinessOpenIssue,
  readinessOutcome,
  readinessStateLabel,
  readinessSubmitIssue,
  suggestedProposal,
  withStatus,
  type ChainRow,
  type DevProject,
  type LaunchReadiness,
  type ReadinessItem,
  type ReadinessState
} from '../../../utils/productDevChain';
import { BTN_DARK, BTN_OK, BTN_PRIMARY, BTN_SOFT, BTN_WARN, Field, INPUT, Pill, Timeline, useAskText } from '../branch1/shared';
import { fmtDay, type DevCtx } from './shared';

const toneOf = (status?: string) => (status === 'APPROVED' ? 'emerald' : status === 'REJECTED' ? 'rose' : status === 'PENDING_APPROVAL' ? 'amber' : 'slate');

/** Bốn mốc biên bản của dự án. Mốc sau chỉ lập khi mốc trước đã Go (rules cũng chặn). */
const GatesRow: React.FC<{ ctx: DevCtx; row: ChainRow; project: DevProject }> = ({ ctx, row, project }) => {
  const [open, setOpen] = useState<GateMilestone | null>(null);
  const [form, setForm] = useState({ description: '', proposal: 'GO' as GateProposal, conditions: '', needsBoard: false });

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!open) return;
    const blocked = gateOpenIssue(ctx.records, project.ideaId, open);
    if (blocked) return ctx.toast(blocked, 'error');
    const issue = gateDraftIssue({ subject: project.productName, ...form });
    if (issue) return ctx.toast(issue, 'error');
    const record = newProjectGate(project, open, form, { by: ctx.actor, byUid: ctx.uid() });
    if (await ctx.save(record, `Đã lập biên bản mốc ${gateMilestoneLabel(open)}. Trình quyết định ở mục "Biên bản duyệt chuyển giai đoạn" (phân hệ 06).`, 'DAPT_LAP_BIEN_BAN')) {
      setOpen(null);
      setForm({ description: '', proposal: 'GO', conditions: '', needsBoard: false });
    }
  };

  return (
    <section className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
      <div className="text-[11px] font-bold uppercase text-emerald-900">Mốc duyệt chuyển giai đoạn</div>
      <p className="text-[11px] text-slate-600">
        TT PTSP thiết kế và làm mẫu thử, rồi bàn giao Ban Công nghệ chuẩn hóa hồ sơ kỹ thuật; Phòng Quản lý sản xuất sản xuất thử. Mốc sau chỉ mở khi mốc trước đã Go.
      </p>
      <ol className="grid gap-2 md:grid-cols-4">
        {DEV_GATES.map((m) => {
          const gate = row.gates[m];
          const blocked = gate ? null : gateOpenIssue(ctx.records, project.ideaId, m);
          return (
            <li key={m} className="rounded-lg border border-slate-200 bg-white p-2 text-[11px]">
              <div className="font-bold">{gateMilestoneLabel(m)}</div>
              {gate ? (
                <>
                  <Pill tone={toneOf(gate.status)}>{gateOutcomeLabel(gate)}</Pill>
                  <div className="mt-1 text-slate-500">{gate.code}{gate.needsBoard ? ' · trình Ban TGĐ' : ''}</div>
                  {gate.status === 'REJECTED' && gate.rejectReason && <div className="text-rose-700">No-go: {gate.rejectReason}</div>}
                  {gate.status !== 'APPROVED' && <div className="text-slate-500">Trình / quyết định ở mục Biên bản duyệt chuyển giai đoạn.</div>}
                </>
              ) : blocked ? (
                <div className="text-slate-500">{blocked}</div>
              ) : ctx.canRun && project.status !== 'APPROVED' ? (
                <button type="button" className={BTN_PRIMARY} onClick={() => setOpen(m)}>Lập biên bản</button>
              ) : (
                <div className="text-slate-500">Chưa lập biên bản.</div>
              )}
            </li>
          );
        })}
      </ol>
      {open && (
        <form onSubmit={create} className="grid gap-2 rounded-lg border border-emerald-300 bg-white p-2 md:grid-cols-2">
          <div className="text-xs font-bold md:col-span-2">Biên bản mốc {gateMilestoneLabel(open)} – {project.productName}</div>
          <Field label="Hồ sơ, bằng chứng sẵn sàng đã review *" className="md:col-span-2">
            <textarea rows={2} className={INPUT} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <Field label="Đề xuất">
            <select className={INPUT} value={form.proposal} onChange={(e) => setForm({ ...form, proposal: e.target.value as GateProposal })}>
              {GATE_PROPOSALS.map((p) => (
                <option key={p.code} value={p.code}>{p.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Điều kiện còn mở: việc gì – ai – hạn">
            <input className={INPUT} value={form.conditions} onChange={(e) => setForm({ ...form, conditions: e.target.value })} />
          </Field>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input type="checkbox" checked={form.needsBoard} onChange={(e) => setForm({ ...form, needsBoard: e.target.checked })} />
            Vượt thẩm quyền Ban Công nghệ, trình Ban Tổng Giám đốc
          </label>
          <div className="flex gap-1">
            <button type="submit" className={BTN_PRIMARY} disabled={ctx.busy}>Lập biên bản</button>
            <button type="button" className={BTN_SOFT} onClick={() => setOpen(null)}>Hủy</button>
          </div>
        </form>
      )}
    </section>
  );
};

/** Họp sẵn sàng sản xuất / ra mắt (Excel V.33). */
const ReadinessRow: React.FC<{ ctx: DevCtx; project: DevProject; readiness?: LaunchReadiness }> = ({ ctx, project, readiness }) => {
  const [meetingDate, setMeetingDate] = useState(ctx.today);
  const [editing, setEditing] = useState<string | null>(null);
  const [item, setItem] = useState({ state: 'DAT' as ReadinessState, confirmedBy: '', note: '', ownerName: '', dueDate: '' });
  const { askText, dialog } = useAskText();
  const actx = () => ({ by: ctx.actor, byUid: ctx.uid() });

  if (!readiness) {
    const blocked = readinessOpenIssue(ctx.records, project.ideaId);
    return (
      <section className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/40 p-3 text-[11px]">
        <div className="font-bold uppercase text-amber-900">Họp sẵn sàng sản xuất / ra mắt</div>
        {blocked ? (
          <p className="text-slate-600">{blocked}</p>
        ) : ctx.canRun ? (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Ngày họp">
              <input type="date" className={INPUT} value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} />
            </Field>
            <button
              type="button"
              className={BTN_PRIMARY}
              disabled={ctx.busy}
              onClick={() => void ctx.save(newReadiness(project, actx(), meetingDate), `Đã lập biên bản họp sẵn sàng cho ${project.productName}.`, 'DAPT_LAP_SAN_SANG')}
            >
              Lập biên bản họp sẵn sàng
            </button>
          </div>
        ) : (
          <p className="text-slate-600">Chưa lập biên bản.</p>
        )}
      </section>
    );
  }

  const editable = ctx.canRun && (readiness.status === 'DRAFT');
  const canDecide = readiness.status === 'PENDING_APPROVAL' && ctx.user
    ? canDecideReadiness(ctx.user as Parameters<typeof canDecideReadiness>[0], readiness, ctx.uid())
    : false;

  const startItem = (i: ReadinessItem) => {
    setEditing(i.key);
    setItem({ state: i.state === 'CHUA_XET' ? 'DAT' : i.state, confirmedBy: i.confirmedBy || ctx.actor, note: i.note, ownerName: i.ownerName, dueDate: i.dueDate });
  };

  const saveItem = async () => {
    if (!editing) return;
    const issue = confirmItemIssue(item);
    if (issue) return ctx.toast(issue, 'error');
    const next = confirmItem(readiness, editing, item, actx());
    if (await ctx.save({ ...next, proposal: suggestedProposal(next.items) === 'GO_CO_DIEU_KIEN' && next.proposal === 'GO' ? 'GO_CO_DIEU_KIEN' : next.proposal }, `${readiness.code}: đã ghi xác nhận.`, 'DAPT_XAC_NHAN_SAN_SANG')) setEditing(null);
  };

  const submit = async () => {
    const issue = readinessSubmitIssue(readiness);
    if (issue) return ctx.toast(issue, 'error');
    const next = withStatus(readiness, 'PENDING_APPROVAL', actx(), 'Trình quyết định sau họp sẵn sàng', { rejectReason: '' });
    if (await ctx.save(next, `${readiness.code}: đã trình quyết định.`, 'DAPT_TRINH_SAN_SANG')) {
      await ctx.openApproval(next, `${readiness.title} – quyết định tại phân hệ 06`);
    }
  };

  const decide = (to: 'APPROVED' | 'REJECTED') => {
    const run = async (comment: string) => {
      const decision = readiness.proposal === 'GO_CO_DIEU_KIEN' ? 'GO_CO_DIEU_KIEN' : 'GO';
      const next = withStatus(readiness, to, actx(), comment, {
        rejectReason: to === 'REJECTED' ? comment.trim() : '',
        approvedBy: ctx.actor,
        approvedAt: new Date().toLocaleString('vi-VN'),
        ...(to === 'APPROVED' ? { decision } : {})
      });
      if (await ctx.save(next, `${readiness.code}: ${to === 'APPROVED' ? 'Go' : 'No-go'}.`, 'DAPT_QUYET_DINH_SAN_SANG')) {
        await ctx.closeApproval(readiness.id, to === 'APPROVED', comment);
      }
    };
    if (to === 'APPROVED') return void run(readiness.proposal === 'GO_CO_DIEU_KIEN' ? 'Go có điều kiện' : 'Go');
    askText({ title: 'No-go', message: 'Ghi lý do và việc cần làm trước khi họp lại.', fieldLabel: 'Lý do', confirmLabel: 'No-go', run });
  };

  return (
    <section className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/40 p-3 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-bold uppercase text-amber-900">Họp sẵn sàng sản xuất / ra mắt · {readiness.code}</div>
        <Pill tone={toneOf(readiness.status)}>{readinessOutcome(readiness)}</Pill>
      </div>
      <div className="grid gap-2 md:grid-cols-4">
        <Field label="Ngày họp">
          {editable ? (
            <input type="date" className={INPUT} defaultValue={readiness.meetingDate} onBlur={(e) => e.target.value !== readiness.meetingDate && void ctx.save({ ...readiness, meetingDate: e.target.value }, 'Đã lưu ngày họp.', 'DAPT_SUA_SAN_SANG')} />
          ) : (
            <div>{fmtDay(readiness.meetingDate)}</div>
          )}
        </Field>
        <Field label="Thành phần dự họp" className="md:col-span-2">
          {editable ? (
            <input className={INPUT} defaultValue={readiness.attendees} onBlur={(e) => e.target.value !== readiness.attendees && void ctx.save({ ...readiness, attendees: e.target.value.slice(0, 1000) }, 'Đã lưu thành phần.', 'DAPT_SUA_SAN_SANG')} />
          ) : (
            <div>{readiness.attendees || '—'}</div>
          )}
        </Field>
        <Field label="Đề xuất">
          {editable ? (
            <select className={INPUT} value={readiness.proposal} onChange={(e) => void ctx.save({ ...readiness, proposal: e.target.value as LaunchReadiness['proposal'] }, 'Đã đổi đề xuất.', 'DAPT_SUA_SAN_SANG')}>
              {GATE_PROPOSALS.map((p) => (
                <option key={p.code} value={p.code}>{p.label}</option>
              ))}
            </select>
          ) : (
            <div>{GATE_PROPOSALS.find((p) => p.code === readiness.proposal)?.label}</div>
          )}
        </Field>
      </div>
      <table className="w-full text-[11px]">
        <thead className="bg-white text-left text-slate-600">
          <tr>
            <th className="p-1">Điều kiện</th>
            <th className="p-1">Đơn vị xác nhận</th>
            <th className="p-1">Kết quả</th>
            <th className="p-1">Người xác nhận</th>
            <th className="p-1">Ghi chú / người chịu trách nhiệm, hạn</th>
            {editable && <th className="p-1" />}
          </tr>
        </thead>
        <tbody>
          {readiness.items.map((i) => (
            <tr key={i.key} className="border-t border-amber-100 align-top">
              <td className="p-1 font-semibold">{i.label}</td>
              <td className="p-1 text-slate-600">{i.unit}</td>
              <td className="p-1">
                <Pill tone={i.state === 'DAT' ? 'emerald' : i.state === 'CHUA_DAT' ? 'rose' : i.state === 'KHONG_AP_DUNG' ? 'slate' : 'amber'}>{readinessStateLabel(i.state)}</Pill>
              </td>
              <td className="p-1">
                {i.confirmedBy || '—'}
                {i.recordedBy && i.recordedBy !== i.confirmedBy ? <div className="text-slate-500">ghi bởi {i.recordedBy}</div> : null}
              </td>
              <td className="p-1">
                {i.note}
                {i.state === 'CHUA_DAT' && <div className={i.dueDate < ctx.today ? 'font-semibold text-rose-700' : 'text-amber-800'}>{i.ownerName} · hạn {fmtDay(i.dueDate)}</div>}
              </td>
              {editable && (
                <td className="p-1">
                  <button type="button" className="text-[10px] font-bold text-teal-700 hover:underline" onClick={() => startItem(i)}>
                    Xác nhận
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {editing && (
        <div className="grid gap-2 rounded-lg border border-amber-300 bg-white p-2 md:grid-cols-5">
          <div className="text-xs font-bold md:col-span-5">{readiness.items.find((i) => i.key === editing)?.label}</div>
          <Field label="Kết quả">
            <select className={INPUT} value={item.state} onChange={(e) => setItem({ ...item, state: e.target.value as ReadinessState })}>
              {READINESS_STATES.filter((s) => s.code !== 'CHUA_XET').map((s) => (
                <option key={s.code} value={s.code}>{s.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Người xác nhận *">
            <input className={INPUT} value={item.confirmedBy} onChange={(e) => setItem({ ...item, confirmedBy: e.target.value })} />
          </Field>
          <Field label="Ghi chú">
            <input className={INPUT} value={item.note} onChange={(e) => setItem({ ...item, note: e.target.value })} />
          </Field>
          {item.state === 'CHUA_DAT' && (
            <>
              <Field label="Người chịu trách nhiệm *">
                <input className={INPUT} value={item.ownerName} onChange={(e) => setItem({ ...item, ownerName: e.target.value })} />
              </Field>
              <Field label="Hạn đóng *">
                <input type="date" className={INPUT} value={item.dueDate} onChange={(e) => setItem({ ...item, dueDate: e.target.value })} />
              </Field>
            </>
          )}
          <div className="flex gap-1 md:col-span-5">
            <button type="button" className={BTN_PRIMARY} disabled={ctx.busy} onClick={saveItem}>Lưu xác nhận</button>
            <button type="button" className={BTN_SOFT} onClick={() => setEditing(null)}>Hủy</button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {editable && (
          <>
            <label className="flex items-center gap-1 font-semibold text-slate-700">
              <input type="checkbox" checked={readiness.needsBoard} onChange={(e) => void ctx.save({ ...readiness, needsBoard: e.target.checked }, 'Đã đổi cấp quyết định.', 'DAPT_SUA_SAN_SANG')} />
              Trình Ban Tổng Giám đốc quyết định (bỏ chọn: Trưởng Ban Công nghệ quyết định)
            </label>
            <button type="button" className={BTN_DARK} disabled={ctx.busy} onClick={submit}>Trình quyết định</button>
          </>
        )}
        {readiness.status === 'PENDING_APPROVAL' && (canDecide ? (
          <>
            <button type="button" className={BTN_OK} disabled={ctx.busy} onClick={() => decide('APPROVED')}>{readiness.proposal === 'GO_CO_DIEU_KIEN' ? 'Go có điều kiện' : 'Go'}</button>
            <button type="button" className={BTN_WARN} disabled={ctx.busy} onClick={() => decide('REJECTED')}>No-go</button>
          </>
        ) : (
          <span className="text-amber-800">Chờ {readiness.needsBoard ? 'Ban Tổng Giám đốc' : 'Trưởng Ban Công nghệ'} quyết định.</span>
        ))}
        {readiness.status === 'REJECTED' && ctx.canRun && (
          <>
            {readiness.rejectReason && <span className="text-rose-700">No-go: {readiness.rejectReason}</span>}
            <button type="button" className={BTN_DARK} disabled={ctx.busy} onClick={() => void ctx.save(withStatus(readiness, 'DRAFT', actx(), 'Mở lại để họp lại'), `${readiness.code}: đã mở lại.`, 'DAPT_MO_LAI_SAN_SANG')}>
              Mở lại để họp lại
            </button>
          </>
        )}
      </div>
      <Timeline history={readiness.history} />
      {dialog(ctx.busy)}
    </section>
  );
};

/** Chuyển giao sang Chi nhánh 1: lập phiếu điền sẵn từ dự án; giao / nhận / chốt ở màn Chi nhánh 1. */
const HandoverRow: React.FC<{ ctx: DevCtx; row: ChainRow; project: DevProject }> = ({ ctx, row, project }) => {
  const teams = teamsOfUnit(BRANCH1_UNIT_ID);
  const [form, setForm] = useState({ version: '', handoverDate: ctx.today, teamId: teams[0]?.id || '' });
  const handover = row.handover;
  if (handover) {
    const stage = handoverStage(handover);
    return (
      <section className="rounded-xl border border-teal-200 bg-teal-50/40 p-3 text-[11px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold uppercase text-teal-900">Chuyển giao Chi nhánh 1 · {handover.code}</div>
          <Pill tone={stage === 'HOAN_TAT' ? 'emerald' : stage === 'TRA_LAI' ? 'rose' : 'amber'}>{handoverStageLabel(stage)}</Pill>
        </div>
        <p className="mt-1 text-slate-600">
          {stage === 'HOAN_TAT'
            ? 'Sản phẩm đã được duyệt phân phối: chọn được trong hợp đồng "Sản phẩm tự phát triển, phân phối".'
            : 'Giao, xác nhận nhận và chốt phiếu ở màn Chi nhánh 1, tab "Tiếp nhận sản phẩm".'}
        </p>
      </section>
    );
  }
  const blocked = handoverOpenIssue(ctx.records, project.ideaId);
  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (blocked) return ctx.toast(blocked, 'error');
    if (!form.version.trim()) return ctx.toast('Cần ghi phiên bản (phần cứng / firmware / dịch vụ).', 'error');
    const record = handoverFromProject(project, row.readiness || null, row.gates.HANG_LOAT || null, form, { by: ctx.actor, byUid: ctx.uid() });
    await ctx.save(record, `Đã lập phiếu chuyển giao ${record.code}. Ban Công nghệ giao ở màn Chi nhánh 1.`, 'DAPT_LAP_CHUYEN_GIAO');
  };
  return (
    <section className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/40 p-3 text-[11px]">
      <div className="font-bold uppercase text-teal-900">Chuyển giao Chi nhánh 1</div>
      {blocked ? (
        <p className="text-slate-600">{blocked}</p>
      ) : ctx.canRun ? (
        <form onSubmit={create} className="flex flex-wrap items-end gap-2">
          <Field label="Phiên bản *">
            <input className={INPUT} value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} />
          </Field>
          <Field label="Ngày chuyển giao">
            <input type="date" className={INPUT} value={form.handoverDate} onChange={(e) => setForm({ ...form, handoverDate: e.target.value })} />
          </Field>
          <Field label="Tổ nhận">
            <select className={INPUT} value={form.teamId} onChange={(e) => setForm({ ...form, teamId: e.target.value })}>
              <option value="">— Chưa chọn —</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </Field>
          <button type="submit" className={BTN_PRIMARY} disabled={ctx.busy}>Lập phiếu chuyển giao (điền sẵn từ dự án)</button>
        </form>
      ) : (
        <p className="text-slate-600">Chờ Ban Công nghệ lập phiếu chuyển giao.</p>
      )}
    </section>
  );
};

const StagesBlock: React.FC<{ ctx: DevCtx; row: ChainRow; project: DevProject }> = ({ ctx, row, project }) => (
  <div className="space-y-3">
    <GatesRow ctx={ctx} row={row} project={project} />
    <ReadinessRow ctx={ctx} project={project} readiness={row.readiness} />
    <HandoverRow ctx={ctx} row={row} project={project} />
  </div>
);

export default StagesBlock;
