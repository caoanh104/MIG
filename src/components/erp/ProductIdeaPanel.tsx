import React, { useEffect, useMemo, useState } from 'react';
import { Lightbulb, Plus } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { auth, saveErpDocument, subscribeErpCollection } from '../../lib/firebase';
import { buildApprovalRequest } from '../../utils/approvals';
import { downloadXlsx, xlsxFailureMessage } from '../../utils/xlsxExport';
import { isExecutiveUser, listEntityScope } from '../../utils/dutyRoles';
import { findOrgUnitById, orgUnitOfAccount } from '../../utils/orgStructure';
import { RejectReasonDialog } from './RejectReasonDialog';
import { IdeaPlanInputs, IdeaPlanMissing, IdeaPlanSummary } from './ttptsp/IdeaPlanInputs';
import { ideaLeadUnitId, readIdeaPlanForm } from '../../utils/productIdeaPlan';
import { TTPTSP_SHORT, TTPTSP_UNIT_ID, canProcessIdea } from '../../utils/ttptsp';
import {
  IDEA_STAGES,
  PRODUCT_IDEA_KIND,
  applyIdeaMove,
  checkIdeaMove,
  ideaDecision,
  ideaIntakeIssue,
  ideaStageLabel,
  ideaStageOf,
  ideaStats,
  isIdeaOpen,
  missingIdeaFields,
  nextIdeaStage,
  type IdeaStage,
  type ProductIdea
} from '../../utils/productIdeas';

interface ProductIdeaPanelProps {
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const EMPTY = { title: '', description: '', buyerGroup: '', targetMarket: '', source: '', reason: '' };
const INPUT = 'rounded-lg border border-slate-300 bg-white p-2 text-xs';

function entityOf(user: { entity?: string } | null): 'MIG' | 'MVN' | 'MSG' {
  if (user?.entity === 'MVN' || user?.entity === 'MSG') return user.entity;
  return 'MIG';
}

const STATUS_TEXT: Record<string, string> = {
  DRAFT: 'Bản nháp',
  PENDING_APPROVAL: 'Chờ quyết định chủ trương',
  APPROVED: 'Được duyệt (Go)',
  REJECTED: 'Trả lại'
};

/** Gộp lịch sử đổi trạng thái và nhật ký bước làm việc theo thời gian. */
function timeline(idea: ProductIdea): Array<{ at: string; by: string; text: string }> {
  const status = (idea.history || []).map((e) => ({
    at: e.at,
    by: e.by,
    text: `${e.from ? `${STATUS_TEXT[e.from] || e.from} → ` : ''}${STATUS_TEXT[e.to] || e.to}${e.comment ? ` — ${e.comment}` : ''}`
  }));
  const work = (idea.stageLog || []).map((e) => ({
    at: e.at,
    by: e.by,
    text: `${ideaStageLabel(e.from)} → ${ideaStageLabel(e.to)}${e.comment ? ` — ${e.comment}` : ''}`
  }));
  return [...status, ...work].sort((a, b) => a.at.localeCompare(b.at));
}

const ProductIdeaPanel: React.FC<ProductIdeaPanelProps> = ({ onShowToast }) => {
  const { currentUser, approvals, upsertApproval, recordAuditLog, userAccounts } = useERP();
  const [ideas, setIdeas] = useState<ProductIdea[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [filter, setFilter] = useState<IdeaStage | 'ALL' | 'OPEN'>('OPEN');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ id: string; to: 'BO_SUNG' | 'DUNG' } | null>(null);
  const canDecide = isExecutiveUser(currentUser);
  // Ý tưởng do TT Nghiên cứu PTSP chủ trì: đơn vị khác ghi nhận, TT làm các bước sau (chỉ ở giao diện).
  const canProcess = canProcessIdea(currentUser, userAccounts);

  useEffect(() => {
    const scope = listEntityScope(currentUser);
    const constraints = [
      ...(scope ? [{ field: 'entity', value: scope }] : []),
      { field: 'recordKind', value: PRODUCT_IDEA_KIND }
    ];
    return subscribeErpCollection<ProductIdea>('erp_ecn', setIdeas, 500, undefined, constraints);
  }, [currentUser]);

  const sorted = useMemo(
    () => [...ideas].sort((a, b) => String(b.receivedAt || '').localeCompare(String(a.receivedAt || ''))),
    [ideas]
  );
  const visible = sorted.filter((idea) => {
    const stage = ideaStageOf(idea);
    if (filter === 'ALL') return true;
    if (filter === 'OPEN') return isIdeaOpen(stage);
    return stage === filter;
  });
  const stats = useMemo(() => ideaStats(ideas), [ideas]);
  const actor = currentUser?.fullName || 'Nhân sự MIG';
  const uid = () => auth.currentUser?.uid || currentUser?.id || '';

  const save = async (idea: ProductIdea, summary: string) => {
    setBusy(true);
    try {
      await saveErpDocument('erp_ecn', idea);
      await recordAuditLog({
        moduleCode: 'KD04',
        action: 'CAP_NHAT_Y_TUONG_SAN_PHAM',
        targetCode: idea.code,
        summary
      });
      onShowToast(summary, 'success');
      return true;
    } catch (error) {
      onShowToast(error instanceof Error ? error.message : 'Không lưu được ý tưởng.', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    const issue = ideaIntakeIssue(form);
    if (issue) {
      onShowToast(issue, 'error');
      return;
    }
    const now = new Date();
    const stamp = now.getTime();
    const idea: ProductIdea = {
      id: `idea-${stamp}`,
      code: `YT-${now.getFullYear()}-${String(stamp).slice(-6)}`,
      recordKind: PRODUCT_IDEA_KIND,
      title: form.title.trim(),
      productCode: '',
      description: form.description.trim(),
      status: 'DRAFT',
      entity: entityOf(currentUser),
      buyerGroup: form.buyerGroup.trim(),
      targetMarket: form.targetMarket.trim(),
      source: form.source.trim(),
      reason: form.reason.trim(),
      requestedBy: actor,
      requestedByUid: uid(),
      receivedAt: now.toISOString(),
      ...(currentUser && orgUnitOfAccount(currentUser) ? { ownerUnitId: orgUnitOfAccount(currentUser)?.id } : {}),
      stage: 'GHI_NHAN',
      screeningNote: '',
      leadUnitId: TTPTSP_UNIT_ID,
      history: [{ at: now.toISOString(), by: actor, byUid: uid(), from: '', to: 'DRAFT', comment: 'Ghi nhận ý tưởng' }],
      stageLog: [],
      updatedAt: now.toISOString()
    };
    if (await save(idea, `Đã ghi nhận ý tưởng ${idea.code}.`)) setForm(EMPTY);
  };

  /** Các ô đang gõ trên dòng ý tưởng, để "Chuyển bước" dùng đúng dữ liệu vừa nhập chứ không phải bản đã lưu. */
  const withEdits = (idea: ProductIdea, formEl: HTMLFormElement | null): ProductIdea => {
    if (!formEl) return idea;
    const data = new FormData(formEl);
    const text = (key: string, max: number) => String(data.get(key) ?? '').trim().slice(0, max);
    return {
      ...idea,
      buyerGroup: text('buyerGroup', 1000),
      targetMarket: text('targetMarket', 1000),
      reason: text('reason', 1000),
      screeningNote: text('screeningNote', 2000),
      ...readIdeaPlanForm(data, idea)
    };
  };

  const move = async (base: ProductIdea, to: IdeaStage, comment = '') => {
    const check = checkIdeaMove(base, to, { canDecide, comment });
    if (check.ok === false) {
      onShowToast(check.reason, 'error');
      return;
    }
    const from = ideaStageOf(base);
    const next = applyIdeaMove(base, to, { by: actor, byUid: uid(), comment });
    const saved = await save(next, `${base.code}: ${ideaStageLabel(from)} → ${ideaStageLabel(ideaStageOf(next))}.`);
    if (!saved) return;
    if (next.status === 'PENDING_APPROVAL') {
      // Đưa vào hộp phê duyệt (phân hệ 19) để Ban Tổng Giám đốc thấy việc chờ quyết định.
      await upsertApproval(
        buildApprovalRequest({
          // Mỗi lần trình là một mục mới: mục của lần trước đã đóng và bị rules khóa.
          id: `apr-ecn-${base.id}-${next.history.length}`,
          title: `Quyết định chủ trương ý tưởng sản phẩm ${base.code}: ${base.title}`.slice(0, 300),
          dept: currentUser?.departmentName || 'Kinh doanh',
          requester: actor,
          requesterUid: uid(),
          entity: base.entity,
          sourceType: 'erp_ecn',
          sourceId: base.id,
          moduleCode: 'KD04'
        })
      ).catch(() => undefined);
    } else if (base.status === 'PENDING_APPROVAL') {
      // Vừa quyết định: đóng mục tương ứng trong hộp phê duyệt. Rules từ chối nếu người quyết định
      // cũng là người trình; khi đó hồ sơ vẫn đã có quyết định, chỉ mục hộp thư còn treo.
      const pending = approvals.find(
        (a) => a.sourceType === 'erp_ecn' && a.sourceId === base.id && a.status === 'Chờ phê duyệt'
      );
      if (pending) {
        await upsertApproval({
          ...pending,
          status: next.status === 'APPROVED' ? 'Đã phê duyệt' : 'Từ chối',
          rejectReason: next.status === 'REJECTED' ? comment : pending.rejectReason,
          decisionComment: comment,
          approvedBy: actor,
          approvedAt: new Date().toLocaleString('vi-VN'),
          updatedAt: new Date().toISOString()
        }).catch(() => undefined);
      }
    }
  };

  const exportSheet = () =>
    void downloadXlsx('danh-muc-y-tuong-san-pham.xlsx', [
      ['Mã', 'Tên/nhóm sản phẩm', 'Vấn đề khách hàng', 'Nhóm người mua', 'Thị trường', 'Nguồn đề xuất', 'Lý do xem xét', 'Ngày nhận', 'Người tiếp nhận', 'Đơn vị', 'Trạng thái', 'Bước tiếp theo', 'Kết luận sàng lọc'],
      ...sorted.map((i) => [
        i.code,
        i.title,
        i.description,
        i.buyerGroup,
        i.targetMarket,
        i.source,
        i.reason,
        i.receivedAt ? new Date(i.receivedAt).toLocaleDateString('vi-VN') : '',
        i.requestedBy,
        findOrgUnitById(i.ownerUnitId || '')?.name || '',
        ideaStageLabel(ideaStageOf(i)),
        ideaStageLabel(nextIdeaStage(ideaStageOf(i)) || '') || '',
        i.screeningNote || ''
      ])
    ], { sheetName: 'Ý tưởng' }).catch((error: unknown) => onShowToast(xlsxFailureMessage(error), 'error'));

  const field = (key: keyof typeof EMPTY, placeholder: string, required = false) => (
    <input
      required={required}
      value={form[key]}
      onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
      placeholder={placeholder}
      maxLength={key === 'title' ? 300 : 1000}
      className={INPUT}
    />
  );

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Lightbulb className="h-4 w-4 text-amber-500" /> Danh mục ý tưởng sản phẩm
          </h3>
          <p className="text-xs text-slate-500">
            Ghi nhận → Sàng lọc → Nghiên cứu thị trường → Phương án kinh doanh → Ban Tổng Giám đốc quyết định (Go / Bổ sung / Dừng).
          </p>
        </div>
        <button type="button" onClick={exportSheet} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50">
          Xuất Excel
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {[
          ['Tổng ý tưởng', String(stats.total)],
          ['Đủ 6 trường', stats.total ? `${stats.complete}/${stats.total}` : '0'],
          ['Chờ sàng lọc', stats.waitingScreen ? `${stats.waitingScreen} (lâu nhất ${stats.oldestWaitingDays} ngày)` : '0'],
          ['Chờ quyết định', String(stats.waitingDecision)],
          ['Go / Dừng', `${stats.go} / ${stats.stopped}`]
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500">{label}</div>
            <div className="text-sm font-bold text-slate-900">{value}</div>
          </div>
        ))}
      </div>

      <form onSubmit={create} className="grid grid-cols-1 gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 md:grid-cols-3">
        {field('title', 'Tên / nhóm sản phẩm *', true)}
        {field('description', 'Vấn đề khách hàng cần giải quyết *', true)}
        {field('source', 'Nguồn đề xuất (ai, từ đâu) *', true)}
        {field('buyerGroup', 'Nhóm người mua')}
        {field('targetMarket', 'Thị trường dự kiến')}
        {field('reason', 'Lý do xem xét')}
        <button disabled={busy} className="inline-flex items-center justify-center gap-1 rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60 md:col-span-3">
          <Plus className="h-3.5 w-3.5" /> Ghi nhận ý tưởng
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-slate-600">Lọc:</span>
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Lọc ý tưởng theo trạng thái" className={`${INPUT} font-semibold`}>
          <option value="OPEN">Đang xử lý</option>
          <option value="ALL">Tất cả</option>
          {IDEA_STAGES.map((s) => (
            <option key={s.stage} value={s.stage}>
              {s.label}
            </option>
          ))}
        </select>
        {!canDecide && <span className="text-[11px] text-slate-500">Quyết định Go / Bổ sung / Dừng ở bước cuối do Ban Tổng Giám đốc thực hiện.</span>}
      </div>

      <div className="space-y-2">
        {visible.length === 0 && <p className="text-xs text-slate-500">Chưa có ý tưởng trong bộ lọc này.</p>}
        {visible.map((idea) => {
          const stage = ideaStageOf(idea);
          const next = nextIdeaStage(stage);
          const missing = missingIdeaFields(idea);
          const decision = ideaDecision(idea);
          return (
            <article key={idea.id} className="rounded-xl border border-slate-200 p-3 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-blue-700">{idea.code}</span>
                  <span className="ml-2 font-bold text-slate-900">{idea.title}</span>
                  <p className="text-slate-600">{idea.description}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Nguồn: {idea.source || '—'} · Người mua: {idea.buyerGroup || '—'} · Thị trường: {idea.targetMarket || '—'} · Tiếp nhận: {idea.requestedBy}
                    {findOrgUnitById(idea.ownerUnitId || '') ? ` (${findOrgUnitById(idea.ownerUnitId || '')?.name})` : ''}
                    {idea.receivedAt ? ` · ${new Date(idea.receivedAt).toLocaleDateString('vi-VN')}` : ''}
                    {` · Chủ trì: ${ideaLeadUnitId(idea) === TTPTSP_UNIT_ID ? TTPTSP_SHORT : findOrgUnitById(ideaLeadUnitId(idea))?.name || TTPTSP_SHORT}`}
                  </p>
                  {idea.status !== 'DRAFT' && <IdeaPlanSummary idea={idea} />}
                  {stage === 'PHUONG_AN' && <IdeaPlanMissing idea={idea} />}
                  {missing.length > 0 && <p className="text-[11px] font-semibold text-amber-700">Còn thiếu: {missing.join(', ')}</p>}
                  {idea.status !== 'DRAFT' && (idea.reason || idea.screeningNote) && (
                    <p className="text-[11px] text-slate-600">
                      {idea.reason ? `Lý do xem xét: ${idea.reason}` : ''}
                      {idea.reason && idea.screeningNote ? ' · ' : ''}
                      {idea.screeningNote ? `Kết luận sàng lọc: ${idea.screeningNote}` : ''}
                    </p>
                  )}
                  {idea.status === 'DRAFT' && idea.stopped && idea.screeningNote && (
                    <p className="text-[11px] text-slate-600">Kết luận sàng lọc: {idea.screeningNote}</p>
                  )}
                  {decision && (
                    <p className="text-[11px] font-semibold text-indigo-800">
                      Quyết định: {decision.by}
                      {decision.at ? ` · ${decision.at}` : ''}
                      {decision.note ? ` — ${decision.note}` : ''}
                    </p>
                  )}
                  {idea.stopReason && <p className="text-[11px] font-semibold text-rose-700">Lý do dừng: {idea.stopReason}</p>}
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">{ideaStageLabel(stage)}</span>
              </div>

              {isIdeaOpen(stage) && (
                <form
                  className="mt-2 space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const edited = withEdits(idea, event.currentTarget);
                    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
                    if (submitter?.value === 'next' && next) void move(edited, next);
                    else void save({ ...edited, updatedAt: new Date().toISOString() }, `Đã cập nhật ${idea.code}.`);
                  }}
                >
                  {idea.status === 'DRAFT' && (
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-5">
                      <input name="buyerGroup" defaultValue={idea.buyerGroup} placeholder="Nhóm người mua" maxLength={1000} className="rounded-lg border border-slate-300 p-1.5" />
                      <input name="targetMarket" defaultValue={idea.targetMarket} placeholder="Thị trường dự kiến" maxLength={1000} className="rounded-lg border border-slate-300 p-1.5" />
                      <input name="reason" defaultValue={idea.reason} placeholder="Lý do xem xét" maxLength={1000} className="rounded-lg border border-slate-300 p-1.5" />
                      <input name="screeningNote" defaultValue={idea.screeningNote} placeholder="Kết luận sàng lọc: điều kiện cần đạt, dữ liệu còn thiếu" maxLength={2000} className="rounded-lg border border-slate-300 p-1.5 md:col-span-2" />
                    </div>
                  )}
                  {idea.status === 'DRAFT' && stage !== 'DUNG' && <IdeaPlanInputs idea={idea} stage={idea.stage} />}
                  <div className="flex flex-wrap gap-2">
                    {idea.status === 'DRAFT' && (
                      <button name="action" value="save" disabled={busy} className="rounded-lg bg-slate-800 px-2.5 py-1 font-bold text-white disabled:opacity-60">
                        Lưu
                      </button>
                    )}
                    {next && idea.status === 'DRAFT' && canProcess && (
                      <button name="action" value="next" disabled={busy} className="rounded-lg bg-blue-600 px-2.5 py-1 font-bold text-white disabled:opacity-60">
                        Chuyển: {ideaStageLabel(next)}
                      </button>
                    )}
                    {next && stage === 'BO_SUNG' && canProcess && (
                      <button type="button" disabled={busy} onClick={() => move(idea, next)} className="rounded-lg bg-blue-600 px-2.5 py-1 font-bold text-white disabled:opacity-60">
                        Mở lại để bổ sung
                      </button>
                    )}
                    {stage === 'CHO_QUYET_DINH' && canDecide && (
                      <>
                        <button type="button" disabled={busy} onClick={() => move(idea, 'GO')} className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white disabled:opacity-60">
                          Duyệt (Go)
                        </button>
                        <button type="button" disabled={busy} onClick={() => setAsk({ id: idea.id, to: 'BO_SUNG' })} className="rounded-lg bg-amber-600 px-2.5 py-1 font-bold text-white disabled:opacity-60">
                          Yêu cầu bổ sung
                        </button>
                      </>
                    )}
                    {stage === 'CHO_QUYET_DINH' && !canDecide && (
                      <span className="rounded bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500">Chờ Ban Tổng Giám đốc quyết định</span>
                    )}
                    {next && idea.status === 'DRAFT' && !canProcess && (
                      <span className="rounded bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500">{TTPTSP_SHORT} chủ trì các bước tiếp theo</span>
                    )}
                    {(stage === 'CHO_QUYET_DINH' ? canDecide : canProcess) && (
                      <button type="button" disabled={busy} onClick={() => setAsk({ id: idea.id, to: 'DUNG' })} className="rounded-lg bg-slate-200 px-2.5 py-1 font-semibold text-slate-700 disabled:opacity-60">
                        Dừng
                      </button>
                    )}
                  </div>
                </form>
              )}

              {timeline(idea).length > 0 && (
                <ol className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-[10px] text-slate-500">
                  {timeline(idea).map((event, index) => (
                    <li key={`${event.at}-${index}`}>
                      {new Date(event.at).toLocaleString('vi-VN')} · {event.by}: {event.text}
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
        title={ask?.to === 'BO_SUNG' ? 'Yêu cầu bổ sung hồ sơ ý tưởng' : 'Dừng ý tưởng'}
        message="Nội dung được lưu vào lịch sử của ý tưởng."
        fieldLabel={ask?.to === 'BO_SUNG' ? 'Nội dung cần bổ sung' : 'Lý do dừng'}
        confirmLabel={ask?.to === 'BO_SUNG' ? 'Yêu cầu bổ sung' : 'Dừng ý tưởng'}
        busy={busy}
        onClose={() => setAsk(null)}
        onConfirm={(reason) => {
          const target = ask;
          const idea = ideas.find((item) => item.id === target?.id);
          setAsk(null);
          if (idea && target) void move(idea, target.to, reason);
        }}
      />
    </div>
  );
};

export default ProductIdeaPanel;
