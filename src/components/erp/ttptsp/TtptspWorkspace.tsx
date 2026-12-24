import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, FlaskConical, Plus, Trash2 } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { auth, saveErpDocument, subscribeErpCollection } from '../../../lib/firebase';
import { buildApprovalRequest } from '../../../utils/approvals';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import { isExecutiveUser, listEntityScope } from '../../../utils/dutyRoles';
import { PRODUCT_IDEA_KIND, ideaStageLabel, ideaStageOf, type ProductIdea } from '../../../utils/productIdeas';
import {
  REVIEW_DECISION_LABEL,
  REVIEW_ROUND_KIND,
  ROUND_STATUS_LABEL,
  SCORE_MAX,
  SCORE_MIN,
  addIdeaToRound,
  applyCloseRound,
  applyDecision,
  applySubmitRound,
  decideIssue,
  eligibleIdeas,
  itemDecision,
  newReviewRound,
  nextQuarter,
  quarterLabel,
  quarterOf,
  quarterReminder,
  rankItems,
  removeIdeaFromRound,
  setItemScore,
  setRoundCriteria,
  submitRoundIssue,
  type ReviewCriterion,
  type ReviewDecision,
  type ReviewRound,
  type RoundResult
} from '../../../utils/productReviewRounds';
import {
  TTPTSP_DUTIES,
  TTPTSP_DUTY_WHERE,
  TTPTSP_FUNCTIONS,
  TTPTSP_HEAD_TITLE,
  TTPTSP_NAME,
  TTPTSP_UNIT_ID,
  canProcessIdea,
  canSubmitReviewRound,
  isTtptspHead,
  ttptspLegacyAccounts,
  ttptspMembers
} from '../../../utils/ttptsp';
import { RejectReasonDialog } from '../RejectReasonDialog';
import { leadersOfUnit } from '../../../utils/orgTeams';

interface Props {
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const INPUT = 'rounded-lg border border-slate-300 bg-white p-1.5 text-xs';
const BTN = 'rounded-lg px-2.5 py-1 text-xs font-bold disabled:opacity-60';

const entityOf = (user: { entity?: string } | null): 'MIG' | 'MVN' | 'MSG' =>
  user?.entity === 'MVN' || user?.entity === 'MSG' ? user.entity : 'MIG';

/**
 * Trung tâm Nghiên cứu PTSP (phân hệ 06 và KD04): chức năng, người phụ trách theo vai trò và
 * đợt đánh giá đề xuất sản phẩm hằng quý trình Ban Tổng Giám đốc.
 */
const TtptspWorkspace: React.FC<Props> = ({ onShowToast }) => {
  const { currentUser, userAccounts, approvals, upsertApproval, recordAuditLog } = useERP();
  const [ideas, setIdeas] = useState<ProductIdea[]>([]);
  const [rounds, setRounds] = useState<ReviewRound[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [pickIdea, setPickIdea] = useState('');
  const [criteriaDraft, setCriteriaDraft] = useState<ReviewCriterion[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ ideaId: string; to: ReviewDecision } | null>(null);

  useEffect(() => {
    const scope = listEntityScope(currentUser);
    const base = scope ? [{ field: 'entity', value: scope }] : [];
    const stopIdeas = subscribeErpCollection<ProductIdea>('erp_ecn', setIdeas, 500, undefined, [
      ...base,
      { field: 'recordKind', value: PRODUCT_IDEA_KIND }
    ]);
    const stopRounds = subscribeErpCollection<ReviewRound>('erp_ecn', setRounds, 200, undefined, [
      ...base,
      { field: 'recordKind', value: REVIEW_ROUND_KIND }
    ]);
    return () => {
      stopIdeas();
      stopRounds();
    };
  }, [currentUser]);

  const entity = entityOf(currentUser);
  const accounts = userAccounts || [];
  const members = useMemo(() => ttptspMembers(accounts), [accounts]);
  const heads = members.filter((a) => isTtptspHead(a));
  const legacy = useMemo(() => ttptspLegacyAccounts(accounts), [accounts]);
  const canProcess = canProcessIdea(currentUser, accounts);
  const canSubmit = canSubmitReviewRound(currentUser, accounts);
  const canDecide = isExecutiveUser(currentUser);
  const actor = currentUser?.fullName || 'Nhân sự MIG';
  const uid = () => auth.currentUser?.uid || currentUser?.id || '';

  const sortedRounds = useMemo(
    () => [...rounds].sort((a, b) => b.quarter.localeCompare(a.quarter) || a.entity.localeCompare(b.entity)),
    [rounds]
  );
  const round = sortedRounds.find((r) => r.id === selectedId) || sortedRounds[0];
  const reminder = quarterReminder(rounds, entity);
  const current = quarterOf(new Date());
  const upcoming = nextQuarter(current);
  const missingQuarters = [current, upcoming].filter((q) => !rounds.some((r) => r.entity === entity && r.quarter === q.key));

  const audit = (targetCode: string, summary: string) =>
    recordAuditLog({ moduleCode: '06_RD_NPI', action: 'DOT_DANH_GIA_SAN_PHAM', targetCode, summary }).catch(() => undefined);

  const persist = async (records: Array<{ collection: 'erp_ecn'; data: ReviewRound | ProductIdea }>, summary: string, code: string) => {
    setBusy(true);
    try {
      for (const r of records) await saveErpDocument(r.collection, r.data);
      await audit(code, summary);
      onShowToast(summary, 'success');
      return true;
    } catch (error) {
      onShowToast(error instanceof Error ? error.message : 'Không lưu được.', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveRound = (next: RoundResult<ReviewRound>, summary: string) => {
    if (next.ok === false) {
      onShowToast(next.reason, 'error');
      return Promise.resolve(false);
    }
    return persist([{ collection: 'erp_ecn', data: { ...next.value, updatedAt: new Date().toISOString() } }], summary, next.value.code);
  };

  const createRound = async (quarterKey: string) => {
    const created = newReviewRound({ entity, quarterKey, by: actor, byUid: uid() });
    if (rounds.some((r) => r.id === created.id)) {
      onShowToast(`Đã có đợt ${quarterLabel(quarterKey)}.`, 'info');
      return;
    }
    if (await persist([{ collection: 'erp_ecn', data: created }], `Đã lập ${created.title}.`, created.code)) setSelectedId(created.id);
  };

  const submit = async (r: ReviewRound) => {
    const issue = submitRoundIssue(r, ideas);
    if (issue) {
      onShowToast(issue, 'error');
      return;
    }
    const result = applySubmitRound(r, ideas, { by: actor, byUid: uid() });
    const ok = await persist(
      [...result.ideas.map((data) => ({ collection: 'erp_ecn' as const, data })), { collection: 'erp_ecn', data: result.round }],
      `Đã trình Ban Tổng Giám đốc ${r.title} (${r.items.length} sản phẩm).`,
      r.code
    );
    if (!ok) return;
    // Một mục trong hộp phê duyệt cho cả đợt. Quyết định tại màn này (từng sản phẩm), không ở hộp phê duyệt.
    await upsertApproval(
      buildApprovalRequest({
        id: `apr-ecn-${r.id}-${result.round.history.length}`,
        title: `${r.title}: ${r.items.length} sản phẩm chờ quyết định chủ trương`.slice(0, 300),
        dept: currentUser?.departmentName || TTPTSP_NAME,
        requester: actor,
        requesterUid: uid(),
        entity: r.entity,
        sourceType: 'erp_ecn',
        sourceId: r.id,
        moduleCode: '06_RD_NPI'
      })
    ).catch(() => undefined);
  };

  const decide = async (r: ReviewRound, ideaId: string, decision: ReviewDecision, comment = '') => {
    const idea = ideas.find((i) => i.id === ideaId);
    const issue = decideIssue(r, idea, decision, { canDecide, comment });
    if (issue || !idea) {
      onShowToast(issue || 'Không tìm thấy ý tưởng.', 'error');
      return;
    }
    const ctx = { by: actor, byUid: uid(), comment };
    const result = applyDecision(r, idea, decision, ctx);
    const liveIdeas = ideas.map((i) => (i.id === idea.id ? result.idea : i));
    const closed = applyCloseRound(result.round, liveIdeas, ctx);
    const finalRound = closed.ok ? closed.value : result.round;
    const ok = await persist(
      [
        { collection: 'erp_ecn', data: result.idea },
        { collection: 'erp_ecn', data: finalRound }
      ],
      `${idea.code}: ${REVIEW_DECISION_LABEL[decision]}${closed.ok ? `. Đã chốt ${r.title}.` : '.'}`,
      r.code
    );
    if (!ok || !closed.ok) return;
    const pending = approvals.find((a) => a.sourceType === 'erp_ecn' && a.sourceId === r.id && a.status === 'Chờ phê duyệt');
    if (pending) {
      await upsertApproval({
        ...pending,
        status: 'Đã phê duyệt',
        decisionComment: finalRound.history[finalRound.history.length - 1]?.comment || '',
        approvedBy: actor,
        approvedAt: new Date().toLocaleString('vi-VN'),
        updatedAt: new Date().toISOString()
      }).catch(() => undefined);
    }
  };

  const closeRound = async (r: ReviewRound) => {
    const closed = applyCloseRound(r, ideas, { by: actor, byUid: uid() });
    await saveRound(closed, `Đã chốt ${r.title}.`);
  };

  const exportRound = (r: ReviewRound) =>
    void downloadXlsx(`danh-gia-de-xuat-san-pham-${r.quarter}.xlsx`, [
      ['Hạng', 'Mã ý tưởng', 'Sản phẩm', ...r.criteria.map((c) => `${c.label} (${c.weight})`), 'Điểm /100', 'Quyết định Ban TGĐ', 'Ghi chú quyết định'],
      ...rankItems(r).map((row) => [
        row.rank ?? '',
        row.ideaCode,
        row.title,
        ...r.criteria.map((c) => row.scores?.[c.id] ?? ''),
        row.score ?? '',
        (() => {
          const d = itemDecision(r, row, ideas);
          return d ? REVIEW_DECISION_LABEL[d] : '';
        })(),
        row.decisionNote || ''
      ])
    ], { sheetName: quarterLabel(r.quarter).replace('/', '-') }).catch((error: unknown) => onShowToast(xlsxFailureMessage(error), 'error'));

  const ranked = round ? rankItems(round) : [];
  const criteria = criteriaDraft || round?.criteria || [];
  const editable = !!round && round.status === 'DRAFT' && canProcess;
  const choices = round ? eligibleIdeas(ideas, rounds, round) : [];
  const submitIssue = round && round.status === 'DRAFT' ? submitRoundIssue(round, ideas) : null;

  return (
    <div className="space-y-4 rounded-2xl border border-cyan-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <FlaskConical className="h-4 w-4 text-cyan-600" /> {TTPTSP_NAME}
          </h3>
          <p className="text-xs text-slate-500">
            Chủ trì ý tưởng sản phẩm tự phát triển và đợt đánh giá đề xuất sản phẩm hằng quý. Ban Tổng Giám đốc quyết định Go / bổ sung / dừng.
          </p>
          {leadersOfUnit(TTPTSP_UNIT_ID).map((l) => (
            <p key={l.title + l.person} className="mt-0.5 text-[11px] text-slate-700">
              {l.title}: <span className="font-semibold">{l.person}</span>
              {l.note ? ` (${l.note})` : ''}
              {l.reportsTo ? ` · báo cáo ${l.reportsTo}` : ''}
            </p>
          ))}
          <p className="mt-1 text-[11px] text-slate-600">
            Tài khoản có quyền {TTPTSP_HEAD_TITLE} trên phần mềm:{' '}
            {heads.length > 0 ? heads.map((h) => h.fullName).join(', ') : <span className="font-semibold text-amber-700">chưa gán (gán ở phân hệ 20)</span>}
            {` · ${members.length} tài khoản thuộc Trung tâm`}
          </p>
          {legacy.length > 0 && (canDecide || currentUser?.role === 'SUPREME_ADMIN') && (
            <p className="text-[11px] font-semibold text-amber-700">
              {legacy.length} tài khoản Trung tâm còn ở nhóm quyền Ban Công nghệ: {legacy.map((a) => a.fullName).join(', ')}. Chuyển sang đơn vị Trung tâm ở phân hệ 20.
            </p>
          )}
        </div>
      </div>

      <details className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
        <summary className="cursor-pointer font-bold">Chức năng, 9 nhiệm vụ và nơi làm trên phần mềm</summary>
        <ul className="mt-2 list-disc space-y-0.5 pl-5">
          {TTPTSP_FUNCTIONS.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          {TTPTSP_DUTIES.map((d, i) => (
            <li key={d}>
              {d}
              {TTPTSP_DUTY_WHERE[i] && <div className="text-[10px] text-cyan-800">Trên phần mềm: {TTPTSP_DUTY_WHERE[i]}</div>}
            </li>
          ))}
        </ol>
        <p className="mt-2 text-[10px] text-slate-500">Căn cứ: sheet "Cấu trúc phòng ban " (ô R16–R17), bản đã ban hành.</p>
      </details>

      {reminder && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
          <span className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4" /> {reminder}
          </span>
          {canProcess && (
            <button type="button" disabled={busy} onClick={() => createRound(current.key)} className={`${BTN} bg-amber-600 text-white`}>
              Lập đợt {current.label}
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-slate-600">Đợt đánh giá:</span>
        {sortedRounds.length === 0 && <span className="text-slate-500">Chưa có đợt nào.</span>}
        {sortedRounds.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => {
              setSelectedId(r.id);
              setCriteriaDraft(null);
            }}
            className={`${BTN} border ${r.id === round?.id ? 'border-cyan-600 bg-cyan-600 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
          >
            {quarterLabel(r.quarter)}
            {r.entity !== 'MIG' ? ` ${r.entity}` : ''} · {ROUND_STATUS_LABEL[r.status]}
          </button>
        ))}
        {canProcess &&
          missingQuarters
            .filter((q) => !(reminder && q.key === current.key))
            .map((q) => (
              <button key={q.key} type="button" disabled={busy} onClick={() => createRound(q.key)} className={`${BTN} border border-dashed border-cyan-500 text-cyan-700`}>
                <Plus className="mr-1 inline h-3 w-3" />
                Lập đợt {q.label}
              </button>
            ))}
      </div>

      {round && (
        <section className="space-y-3 rounded-xl border border-slate-200 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono font-bold text-cyan-700">{round.code}</span>
              <span className="ml-2 font-bold text-slate-900">{round.title}</span>
              <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">{ROUND_STATUS_LABEL[round.status]}</span>
              <p className="text-[11px] text-slate-500">
                Lập: {round.requestedBy}
                {round.submittedAt ? ` · Trình: ${round.submittedBy} ${new Date(round.submittedAt).toLocaleDateString('vi-VN')}` : ''}
                {round.closedAt ? ` · Chốt: ${new Date(round.closedAt).toLocaleDateString('vi-VN')}` : ''}
              </p>
            </div>
            <button type="button" onClick={() => exportRound(round)} className={`${BTN} border border-slate-300 text-slate-700`}>
              Xuất Excel
            </button>
          </div>

          {editable && (
            <details className="rounded-lg border border-slate-200 p-2" open={!!criteriaDraft}>
              <summary className="cursor-pointer font-bold text-slate-700">Tiêu chí chấm điểm (thang {SCORE_MIN}–{SCORE_MAX}, quy về 100)</summary>
              <div className="mt-2 space-y-1">
                {criteria.map((c, index) => (
                  <div key={c.id} className="flex flex-wrap items-center gap-2">
                    <input
                      aria-label="Tên tiêu chí"
                      value={c.label}
                      maxLength={80}
                      onChange={(e) => setCriteriaDraft(criteria.map((x, i) => (i === index ? { ...x, label: e.target.value } : x)))}
                      className={`${INPUT} w-56`}
                    />
                    <input
                      aria-label="Trọng số"
                      type="number"
                      min={1}
                      max={100}
                      value={c.weight}
                      onChange={(e) => setCriteriaDraft(criteria.map((x, i) => (i === index ? { ...x, weight: Number(e.target.value) } : x)))}
                      className={`${INPUT} w-20`}
                    />
                    <span className="text-[10px] text-slate-500">{c.hint}</span>
                    <button type="button" aria-label="Bỏ tiêu chí" onClick={() => setCriteriaDraft(criteria.filter((_, i) => i !== index))} className="text-rose-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setCriteriaDraft([...criteria, { id: `c${Date.now().toString(36)}`, label: 'Tiêu chí mới', weight: 10 }])}
                    className={`${BTN} border border-slate-300 text-slate-700`}
                  >
                    Thêm tiêu chí
                  </button>
                  {criteriaDraft && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        if (await saveRound(setRoundCriteria(round, criteriaDraft.map((c) => ({ ...c, label: c.label.trim() }))), 'Đã lưu tiêu chí.')) setCriteriaDraft(null);
                      }}
                      className={`${BTN} bg-slate-800 text-white`}
                    >
                      Lưu tiêu chí
                    </button>
                  )}
                </div>
              </div>
            </details>
          )}

          {editable && (
            <div className="flex flex-wrap items-center gap-2">
              <select value={pickIdea} onChange={(e) => setPickIdea(e.target.value)} aria-label="Chọn ý tưởng đưa vào đợt" className={`${INPUT} min-w-64`}>
                <option value="">Chọn ý tưởng đưa vào đợt ({choices.length})</option>
                {choices.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.code} · {i.title} · {ideaStageLabel(ideaStageOf(i))}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !pickIdea}
                onClick={async () => {
                  const idea = ideas.find((i) => i.id === pickIdea);
                  if (idea && (await saveRound(addIdeaToRound(round, idea), `Đã thêm ${idea.code} vào đợt.`))) setPickIdea('');
                }}
                className={`${BTN} bg-cyan-600 text-white`}
              >
                Thêm vào đợt
              </button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] uppercase text-slate-500">
                  <th className="p-1">Hạng</th>
                  <th className="p-1">Sản phẩm</th>
                  {round.criteria.map((c) => (
                    <th key={c.id} className="p-1" title={c.hint}>
                      {c.label} ({c.weight})
                    </th>
                  ))}
                  <th className="p-1">Điểm</th>
                  <th className="p-1">{round.status === 'DRAFT' ? 'Sẵn sàng trình' : 'Quyết định'}</th>
                </tr>
              </thead>
              <tbody>
                {ranked.length === 0 && (
                  <tr>
                    <td colSpan={round.criteria.length + 4} className="p-2 text-slate-500">
                      Chưa có sản phẩm trong đợt.
                    </td>
                  </tr>
                )}
                {ranked.map((row) => {
                  const idea = ideas.find((i) => i.id === row.ideaId);
                  const stage = idea ? ideaStageOf(idea) : null;
                  const decision = itemDecision(round, row, ideas);
                  return (
                    <tr key={row.ideaId} className="border-b border-slate-100 align-top">
                      <td className="p-1 font-bold">{row.rank ?? '—'}</td>
                      <td className="p-1">
                        <span className="font-mono text-blue-700">{row.ideaCode}</span> {row.title}
                        {stage && <div className="text-[10px] text-slate-500">{ideaStageLabel(stage)}</div>}
                      </td>
                      {round.criteria.map((c) => (
                        <td key={c.id} className="p-1">
                          {editable ? (
                            <select
                              aria-label={`${c.label} ${row.ideaCode}`}
                              value={row.scores?.[c.id] ?? ''}
                              disabled={busy}
                              onChange={(e) =>
                                void saveRound(
                                  setItemScore(round, row.ideaId, c.id, e.target.value ? Number(e.target.value) : null),
                                  `Đã chấm ${row.ideaCode}.`
                                )
                              }
                              className={INPUT}
                            >
                              <option value="">–</option>
                              {Array.from({ length: SCORE_MAX - SCORE_MIN + 1 }, (_, i) => SCORE_MIN + i).map((n) => (
                                <option key={n} value={n}>
                                  {n}
                                </option>
                              ))}
                            </select>
                          ) : (
                            row.scores?.[c.id] ?? '—'
                          )}
                        </td>
                      ))}
                      <td className="p-1 font-bold">{row.score ?? '—'}</td>
                      <td className="p-1">
                        {round.status === 'DRAFT' && (
                          <div className="flex items-center gap-2">
                            <span className={stage === 'PHUONG_AN' ? 'text-emerald-700' : 'text-amber-700'}>
                              {stage === 'PHUONG_AN' ? 'Đã tới bước phương án' : 'Chưa tới bước phương án'}
                            </span>
                            {editable && (
                              <button
                                type="button"
                                aria-label={`Bỏ ${row.ideaCode} khỏi đợt`}
                                disabled={busy}
                                onClick={() => void saveRound(removeIdeaFromRound(round, row.ideaId), `Đã bỏ ${row.ideaCode} khỏi đợt.`)}
                                className="text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                        {round.status !== 'DRAFT' && decision && (
                          <span className="font-bold text-indigo-800">
                            {REVIEW_DECISION_LABEL[decision]}
                            {row.decisionNote ? ` — ${row.decisionNote}` : ''}
                          </span>
                        )}
                        {round.status === 'PENDING_APPROVAL' && !decision && canDecide && (
                          <div className="flex flex-wrap gap-1">
                            <button type="button" disabled={busy} onClick={() => void decide(round, row.ideaId, 'GO')} className={`${BTN} bg-emerald-600 text-white`}>
                              Go
                            </button>
                            <button type="button" disabled={busy} onClick={() => setAsk({ ideaId: row.ideaId, to: 'BO_SUNG' })} className={`${BTN} bg-amber-600 text-white`}>
                              Bổ sung
                            </button>
                            <button type="button" disabled={busy} onClick={() => setAsk({ ideaId: row.ideaId, to: 'DUNG' })} className={`${BTN} bg-slate-200 text-slate-700`}>
                              Dừng
                            </button>
                          </div>
                        )}
                        {round.status === 'PENDING_APPROVAL' && !decision && !canDecide && <span className="text-slate-500">Chờ Ban TGĐ</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {round.status === 'DRAFT' && (
            <div className="space-y-2">
              {editable && (
                <textarea
                  key={round.id}
                  defaultValue={round.description}
                  maxLength={4000}
                  rows={2}
                  placeholder="Ghi chú gửi Ban Tổng Giám đốc khi trình (định hướng, bối cảnh quý)"
                  onBlur={(e) => {
                    const description = e.target.value.trim();
                    if (description !== round.description) void saveRound({ ok: true, value: { ...round, description } }, 'Đã lưu ghi chú.');
                  }}
                  className={`${INPUT} w-full`}
                />
              )}
              {submitIssue && <p className="text-[11px] font-semibold text-amber-700">Chưa trình được: {submitIssue}</p>}
              {canSubmit ? (
                <button type="button" disabled={busy || !!submitIssue} onClick={() => void submit(round)} className={`${BTN} bg-blue-600 text-white`}>
                  Trình Ban Tổng Giám đốc cả đợt
                </button>
              ) : (
                <p className="text-[11px] text-slate-500">{TTPTSP_HEAD_TITLE} trình đợt lên Ban Tổng Giám đốc.</p>
              )}
            </div>
          )}
          {round.status !== 'DRAFT' && round.description && <p className="text-[11px] text-slate-600">Ghi chú khi trình: {round.description}</p>}
          {round.status === 'PENDING_APPROVAL' && canDecide && ranked.every((row) => itemDecision(round, row, ideas)) && (
            <button type="button" disabled={busy} onClick={() => void closeRound(round)} className={`${BTN} bg-indigo-600 text-white`}>
              Chốt đợt
            </button>
          )}
        </section>
      )}

      <RejectReasonDialog
        open={!!ask}
        title={ask?.to === 'BO_SUNG' ? 'Yêu cầu bổ sung hồ sơ sản phẩm' : 'Dừng sản phẩm'}
        message="Nội dung được lưu vào ý tưởng và kết quả đợt đánh giá."
        fieldLabel={ask?.to === 'BO_SUNG' ? 'Nội dung cần bổ sung' : 'Lý do dừng'}
        confirmLabel={ask?.to === 'BO_SUNG' ? 'Yêu cầu bổ sung' : 'Dừng sản phẩm'}
        busy={busy}
        onClose={() => setAsk(null)}
        onConfirm={(reason) => {
          const target = ask;
          setAsk(null);
          if (target && round) void decide(round, target.ideaId, target.to, reason);
        }}
      />
    </div>
  );
};

export default TtptspWorkspace;
