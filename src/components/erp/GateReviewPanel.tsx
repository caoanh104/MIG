import React, { useEffect, useMemo, useState } from 'react';
import { Flag, Plus } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { auth, saveErpDocument, subscribeErpCollection } from '../../lib/firebase';
import { buildApprovalRequest } from '../../utils/approvals';
import { downloadXlsx, xlsxFailureMessage } from '../../utils/xlsxExport';
import { listEntityScope } from '../../utils/dutyRoles';
import { appendHistory, canTransit, ecnStatusOf, type EcnStatus } from '../../utils/qualityLifecycle';
import {
  GATE_MILESTONES,
  GATE_PROPOSALS,
  GATE_REVIEW_KIND,
  canDecideGate,
  gateDraftIssue,
  gateMilestoneLabel,
  gateOutcomeLabel,
  gateProposalLabel,
  gateTitle,
  type GateMilestone,
  type GateProposal,
  type GateReview
} from '../../utils/gateReviews';
import { RejectReasonDialog } from './RejectReasonDialog';

interface GateReviewPanelProps {
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const INPUT = 'rounded-lg border border-slate-300 bg-white p-2 text-xs';
const EMPTY = { subject: '', productCode: '', description: '', conditions: '' };
const OUTCOME_STYLE: Record<EcnStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-700',
  PENDING_APPROVAL: 'bg-amber-100 text-amber-900',
  APPROVED: 'bg-emerald-100 text-emerald-900',
  REJECTED: 'bg-rose-100 text-rose-900'
};

function entityOf(user: { entity?: string } | null): 'MIG' | 'MVN' | 'MSG' {
  if (user?.entity === 'MVN' || user?.entity === 'MSG') return user.entity;
  return 'MIG';
}

const GateReviewPanel: React.FC<GateReviewPanelProps> = ({ onShowToast }) => {
  const { currentUser, approvals, upsertApproval, recordAuditLog } = useERP();
  const [rows, setRows] = useState<GateReview[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [milestone, setMilestone] = useState<GateMilestone>('THIET_KE');
  const [proposal, setProposal] = useState<GateProposal>('GO');
  const [needsBoard, setNeedsBoard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ id: string; kind: 'NO_GO' | 'GO_CO_DIEU_KIEN' } | null>(null);

  useEffect(() => {
    const scope = listEntityScope(currentUser);
    const constraints = [
      ...(scope ? [{ field: 'entity', value: scope }] : []),
      { field: 'recordKind', value: GATE_REVIEW_KIND }
    ];
    return subscribeErpCollection<GateReview>('erp_ecn', setRows, 300, undefined, constraints);
  }, [currentUser]);

  const sorted = useMemo(
    () => [...rows].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))),
    [rows]
  );
  const actor = currentUser?.fullName || 'Nhân sự MIG';
  const uid = () => auth.currentUser?.uid || currentUser?.id || '';

  const save = async (record: GateReview, summary: string) => {
    setBusy(true);
    try {
      await saveErpDocument('erp_ecn', record);
      await recordAuditLog({
        moduleCode: '06_RD_NPI',
        action: 'CAP_NHAT_BIEN_BAN_CHUYEN_GIAI_DOAN',
        targetCode: record.code,
        summary
      });
      onShowToast(summary, 'success');
      return true;
    } catch (error) {
      onShowToast(error instanceof Error ? error.message : 'Không lưu được biên bản.', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    const issue = gateDraftIssue({ ...form, proposal });
    if (issue) {
      onShowToast(issue, 'error');
      return;
    }
    const stamp = Date.now();
    const record: GateReview = {
      id: `gate-${stamp}`,
      code: `GR-${stamp}`,
      recordKind: GATE_REVIEW_KIND,
      title: gateTitle(milestone, form.subject),
      subject: form.subject.trim(),
      productCode: form.productCode.trim(),
      description: form.description.trim(),
      milestone,
      proposal,
      conditions: form.conditions.trim(),
      needsBoard,
      status: 'DRAFT',
      entity: entityOf(currentUser),
      requestedBy: actor,
      requestedByUid: uid(),
      history: appendHistory([], { by: actor, byUid: uid(), from: '', to: 'DRAFT', comment: 'Lập biên bản review' }),
      updatedAt: new Date().toISOString()
    };
    if (await save(record, `Đã lập biên bản ${record.code}.`)) {
      setForm(EMPTY);
      setNeedsBoard(false);
    }
  };

  const move = async (row: GateReview, to: EcnStatus, comment: string, extra: Partial<GateReview> = {}) => {
    const from = ecnStatusOf(row);
    if (!canTransit('ecn', from, to)) {
      onShowToast('Không chuyển được trạng thái này.', 'error');
      return;
    }
    if ((to === 'APPROVED' || to === 'REJECTED') && !canDecideGate(currentUser, row, uid())) {
      onShowToast(
        row.requestedByUid === uid()
          ? 'Người lập biên bản không tự quyết định biên bản của mình.'
          : row.needsBoard
            ? 'Biên bản này trình Ban Tổng Giám đốc quyết định.'
            : 'Chỉ Trưởng Ban Công nghệ hoặc Ban Tổng Giám đốc quyết định.',
        'error'
      );
      return;
    }
    if (to === 'PENDING_APPROVAL') {
      const issue = gateDraftIssue(row);
      if (issue) {
        onShowToast(issue, 'error');
        return;
      }
    }
    const decided = to === 'APPROVED' || to === 'REJECTED';
    const next: GateReview = {
      ...row,
      ...extra,
      status: to,
      history: appendHistory(row.history, { by: actor, byUid: uid(), from, to, comment }),
      // Lý do No-go của lần trước nằm trong lịch sử; không để dính vào biên bản đã mở lại hoặc đã Go.
      rejectReason: to === 'REJECTED' ? comment : '',
      // Chỉ biên bản đang có quyết định mới mang người và thời điểm quyết định; mở lại hay trình lại thì xóa.
      approvedBy: decided ? actor : '',
      approvedAt: decided ? new Date().toLocaleString('vi-VN') : '',
      updatedAt: new Date().toISOString()
    };
    const saved = await save(next, `${row.code}: ${gateOutcomeLabel(row)} → ${gateOutcomeLabel(next)}.`);
    if (saved && decided) {
      // Đóng luôn mục tương ứng trong hộp phê duyệt (phân hệ 19). Rules có thể từ chối khi người
      // quyết định cũng là người lập; khi đó biên bản vẫn đã có quyết định, chỉ mục hộp thư còn treo.
      const pending = approvals.find(
        (a) => a.sourceType === 'erp_ecn' && a.sourceId === row.id && a.status === 'Chờ phê duyệt'
      );
      if (pending) {
        await upsertApproval({
          ...pending,
          status: to === 'APPROVED' ? 'Đã phê duyệt' : 'Từ chối',
          rejectReason: to === 'REJECTED' ? comment : pending.rejectReason,
          decisionComment: comment,
          approvedBy: actor,
          approvedAt: new Date().toLocaleString('vi-VN'),
          updatedAt: new Date().toISOString()
        }).catch(() => undefined);
      }
    }
    if (saved && to === 'PENDING_APPROVAL') {
      await upsertApproval(
        buildApprovalRequest({
          // Mỗi lần trình là một mục mới: mục của lần trước đã đóng và bị rules khóa.
          id: `apr-ecn-${row.id}-${next.history.length}`,
          title: `${row.title} – quyết định tại phân hệ 06 (đề xuất: ${gateProposalLabel(row.proposal)})`.slice(0, 300),
          dept: currentUser?.departmentName || 'Ban Công nghệ',
          requester: actor,
          requesterUid: uid(),
          entity: row.entity,
          sourceType: 'erp_ecn',
          sourceId: row.id,
          moduleCode: '06_RD_NPI'
        })
      );
    }
  };

  const exportSheet = () =>
    void downloadXlsx('bien-ban-chuyen-giai-doan.xlsx', [
      ['Mã', 'Mốc', 'Sản phẩm / dự án', 'Mã sản phẩm', 'Bằng chứng sẵn sàng', 'Đề xuất', 'Điều kiện', 'Trình BTGĐ', 'Kết quả', 'Người quyết định', 'Thời điểm', 'Lý do No-go'],
      ...sorted.map((r) => [
        r.code,
        gateMilestoneLabel(r.milestone),
        r.subject,
        r.productCode || '',
        r.description,
        gateProposalLabel(r.proposal),
        r.conditions || '',
        r.needsBoard ? 'Có' : 'Không',
        gateOutcomeLabel(r),
        r.approvedBy || '',
        r.approvedAt || '',
        r.rejectReason || ''
      ])
    ], { sheetName: 'Chuyển giai đoạn' }).catch((error: unknown) => onShowToast(xlsxFailureMessage(error), 'error'));

  const text = (key: keyof typeof EMPTY, placeholder: string, extraClass = '') => (
    <input
      value={form[key]}
      onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
      placeholder={placeholder}
      maxLength={key === 'subject' ? 200 : key === 'productCode' ? 64 : 2000}
      className={`${INPUT} ${extraClass}`}
    />
  );

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Flag className="h-4 w-4 text-emerald-600" /> Biên bản duyệt chuyển giai đoạn (Go / No-go)
          </h3>
          <p className="text-xs text-slate-500">
            Ban Công nghệ review hồ sơ và bằng chứng sẵn sàng tại từng mốc. Trưởng Ban Công nghệ quyết định trong thẩm quyền; việc vượt thẩm quyền thì trình Ban Tổng Giám đốc.
          </p>
        </div>
        <button type="button" onClick={exportSheet} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50">
          Xuất Excel
        </button>
      </div>

      <form onSubmit={create} className="grid grid-cols-1 gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 md:grid-cols-4">
        <select value={milestone} onChange={(e) => setMilestone(e.target.value as GateMilestone)} aria-label="Mốc chuyển giai đoạn" className={`${INPUT} font-semibold`}>
          {GATE_MILESTONES.map((m) => (
            <option key={m.code} value={m.code}>
              Mốc: {m.label}
            </option>
          ))}
        </select>
        {text('subject', 'Sản phẩm / dự án *')}
        {text('productCode', 'Mã sản phẩm / BOM')}
        <select value={proposal} onChange={(e) => setProposal(e.target.value as GateProposal)} aria-label="Đề xuất" className={`${INPUT} font-semibold`}>
          {GATE_PROPOSALS.map((p) => (
            <option key={p.code} value={p.code}>
              Đề xuất: {p.label}
            </option>
          ))}
        </select>
        {text('description', 'Hồ sơ, bằng chứng sẵn sàng đã review *', 'md:col-span-2')}
        {text('conditions', 'Điều kiện còn mở: việc gì – ai – hạn', 'md:col-span-2')}
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 md:col-span-2">
          <input type="checkbox" checked={needsBoard} onChange={(e) => setNeedsBoard(e.target.checked)} />
          Vượt thẩm quyền Ban Công nghệ, trình Ban Tổng Giám đốc quyết định
        </label>
        <button disabled={busy} className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 md:col-span-2">
          <Plus className="h-3.5 w-3.5" /> Lập biên bản
        </button>
      </form>

      <div className="space-y-2">
        {sorted.length === 0 && <p className="text-xs text-slate-500">Chưa có biên bản nào.</p>}
        {sorted.map((row) => {
          const status = ecnStatusOf(row);
          const decider = canDecideGate(currentUser, row, uid());
          const own = row.requestedByUid === uid();
          return (
            <article key={row.id} className="rounded-xl border border-slate-200 p-3 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-blue-700">{row.code}</span>
                  <span className="ml-2 font-bold text-slate-900">
                    {gateMilestoneLabel(row.milestone)} · {row.subject}
                    {row.productCode ? ` (${row.productCode})` : ''}
                  </span>
                  <p className="text-slate-600">{row.description}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Đề xuất: {gateProposalLabel(row.proposal)} · Người lập: {row.requestedBy}
                    {row.needsBoard ? ' · Trình Ban Tổng Giám đốc' : ''}
                  </p>
                  {row.conditions && <p className="text-[11px] font-semibold text-amber-800">Điều kiện: {row.conditions}</p>}
                  {status === 'REJECTED' && row.rejectReason && <p className="text-[11px] font-semibold text-rose-700">Lý do No-go: {row.rejectReason}</p>}
                  {(status === 'APPROVED' || status === 'REJECTED') && row.approvedBy && (
                    <p className="text-[11px] font-semibold text-indigo-800">
                      Quyết định: {row.approvedBy} · {row.approvedAt}
                    </p>
                  )}
                </div>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${OUTCOME_STYLE[status]}`}>{gateOutcomeLabel(row)}</span>
              </div>
              {status === 'DRAFT' && (
                <form
                  className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-6"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    const value = (key: string, max: number) => String(data.get(key) ?? '').trim().slice(0, max);
                    const edited: GateReview = {
                      ...row,
                      description: value('description', 2000),
                      conditions: value('conditions', 2000),
                      proposal: value('proposal', 32) as GateProposal,
                      needsBoard: data.get('needsBoard') === 'on',
                      updatedAt: new Date().toISOString()
                    };
                    const issue = gateDraftIssue(edited);
                    if (issue) {
                      onShowToast(issue, 'error');
                      return;
                    }
                    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
                    if (submitter?.value === 'submit') void move(edited, 'PENDING_APPROVAL', 'Trình quyết định');
                    else void save(edited, `Đã cập nhật ${row.code}.`);
                  }}
                >
                  <input name="description" defaultValue={row.description} placeholder="Hồ sơ, bằng chứng sẵn sàng đã review" maxLength={2000} className="rounded-lg border border-slate-300 p-1.5 md:col-span-2" />
                  <input name="conditions" defaultValue={row.conditions} placeholder="Điều kiện còn mở: việc gì – ai – hạn" maxLength={2000} className="rounded-lg border border-slate-300 p-1.5 md:col-span-2" />
                  <select name="proposal" defaultValue={row.proposal} aria-label="Đề xuất của biên bản" className="rounded-lg border border-slate-300 p-1.5 font-semibold">
                    {GATE_PROPOSALS.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                    <input type="checkbox" name="needsBoard" defaultChecked={row.needsBoard} /> Trình Ban TGĐ
                  </label>
                  <div className="flex flex-wrap gap-2 md:col-span-6">
                    <button name="action" value="save" disabled={busy} className="rounded-lg bg-slate-800 px-2.5 py-1 font-bold text-white disabled:opacity-60">
                      Lưu
                    </button>
                    <button name="action" value="submit" disabled={busy} className="rounded-lg bg-blue-600 px-2.5 py-1 font-bold text-white disabled:opacity-60">
                      Trình quyết định
                    </button>
                  </div>
                </form>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {status === 'REJECTED' && (
                  <button type="button" disabled={busy} onClick={() => move(row, 'DRAFT', 'Mở lại để bổ sung')} className="rounded-lg bg-blue-600 px-2.5 py-1 font-bold text-white disabled:opacity-60">
                    Mở lại để bổ sung
                  </button>
                )}
                {status === 'PENDING_APPROVAL' && decider && (
                  <>
                    <button type="button" disabled={busy} onClick={() => move(row, 'APPROVED', 'Go', { decision: 'GO' })} className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white disabled:opacity-60">
                      Go
                    </button>
                    <button type="button" disabled={busy} onClick={() => setAsk({ id: row.id, kind: 'GO_CO_DIEU_KIEN' })} className="rounded-lg bg-amber-600 px-2.5 py-1 font-bold text-white disabled:opacity-60">
                      Go có điều kiện
                    </button>
                    <button type="button" disabled={busy} onClick={() => setAsk({ id: row.id, kind: 'NO_GO' })} className="rounded-lg bg-slate-200 px-2.5 py-1 font-semibold text-slate-700 disabled:opacity-60">
                      No-go
                    </button>
                  </>
                )}
                {status === 'PENDING_APPROVAL' && !decider && (
                  <span className="rounded bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500">
                    {own
                      ? 'Chờ người khác có thẩm quyền quyết định (người lập không tự duyệt)'
                      : row.needsBoard
                        ? 'Chờ Ban Tổng Giám đốc quyết định'
                        : 'Chờ Trưởng Ban Công nghệ hoặc Ban Tổng Giám đốc quyết định'}
                  </span>
                )}
              </div>
              {(row.history || []).length > 0 && (
                <ol className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-[10px] text-slate-500">
                  {(row.history || []).map((event, index) => (
                    <li key={`${event.at}-${index}`}>
                      {new Date(event.at).toLocaleString('vi-VN')} · {event.by}: {event.comment}
                    </li>
                  ))}
                </ol>
              )}
            </article>
          );
        })}
      </div>

      <RejectReasonDialog
        open={!!ask}
        title={ask?.kind === 'NO_GO' ? 'Quyết định No-go' : 'Quyết định Go có điều kiện'}
        message="Nội dung được lưu vào biên bản; biên bản đã Go thì khóa, không sửa được."
        fieldLabel={ask?.kind === 'NO_GO' ? 'Lý do chưa cho chuyển giai đoạn' : 'Điều kiện phải đóng: việc gì – ai – hạn'}
        confirmLabel={ask?.kind === 'NO_GO' ? 'No-go' : 'Go có điều kiện'}
        busy={busy}
        onClose={() => setAsk(null)}
        onConfirm={(reason) => {
          const target = ask;
          const row = rows.find((item) => item.id === target?.id);
          setAsk(null);
          if (!row || !target) return;
          if (target.kind === 'NO_GO') void move(row, 'REJECTED', reason);
          else void move(row, 'APPROVED', `Go có điều kiện: ${reason}`, { decision: 'GO_CO_DIEU_KIEN', conditions: reason });
        }}
      />
    </div>
  );
};

export default GateReviewPanel;
