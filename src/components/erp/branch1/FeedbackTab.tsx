import React, { useMemo, useState } from 'react';
import { MessageSquareText, Route } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_KIND,
  FEEDBACK_SEVERITIES,
  FEEDBACK_SOURCES,
  FEEDBACK_STAGES,
  HANDOVER_KIND,
  PLAN_KIND,
  ROADMAP_STATES,
  canCloseTechRecord,
  canLeadBranch1Work,
  canUpdateRoadmap,
  careCandidates,
  checkCloseFeedback,
  checkForwardFeedback,
  checkRoadmapUpdate,
  feedbackByProduct,
  feedbackCategoryLabel,
  feedbackDraftFromCare,
  feedbackIssue,
  feedbackSeverityLabel,
  feedbackSourceLabel,
  feedbackStage,
  feedbackStageLabel,
  feedbackTitle,
  forwardFeedback,
  lastDecision,
  newBase,
  ofKind,
  roadmapStateLabel,
  updateRoadmap,
  withEdits,
  withStatus,
  type CustomerFeedback,
  type FeedbackCategory,
  type FeedbackSeverity,
  type FeedbackSource,
  type FeedbackStage,
  type RoadmapState
} from '../../../utils/branch1';
import { BTN_DARK, BTN_OK, BTN_PRIMARY, BTN_SOFT, BTN_WARN, EmptyNote, Field, INPUT, Pill, Stat, Timeline, fmtDate, useAskText, type Branch1Ctx } from './shared';

type Form = {
  customerName: string;
  customerId: string;
  productName: string;
  category: FeedbackCategory;
  severity: FeedbackSeverity;
  source: FeedbackSource;
  content: string;
  careRecordId: string;
  careCode: string;
  csatScore?: number;
};

const EMPTY: Form = { customerName: '', customerId: '', productName: '', category: 'LOI_KY_THUAT', severity: 'TRUNG_BINH', source: 'TRUC_TIEP', content: '', careRecordId: '', careCode: '' };

const toneOf = (s: FeedbackStage) =>
  s === 'DA_PHAT_HANH' ? 'emerald' : s === 'KHONG_DUA_VAO' ? 'rose' : s === 'GHI_NHAN' ? 'slate' : s === 'CHO_XEM_XET' ? 'amber' : 'blue';

type RoadmapDraft = { state: RoadmapState; targetRelease: string; techOwner: string; techNote: string };

const FeedbackTab: React.FC<{ ctx: Branch1Ctx }> = ({ ctx }) => {
  const { user, actor, uid, busy, save, toast } = ctx;
  const { customerCareRecords, customers } = useERP();
  const list = useMemo(() => ofKind(ctx.records, FEEDBACK_KIND).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [ctx.records]);
  const products = useMemo(
    () =>
      [...new Set([...ofKind(ctx.records, HANDOVER_KIND).map((h) => h.productName), ...ofKind(ctx.records, PLAN_KIND).map((p) => p.productName)].filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'vi')
      ),
    [ctx.records]
  );
  const candidates = useMemo(
    () => careCandidates(customerCareRecords || [], list).slice(0, 8),
    [customerCareRecords, list]
  );
  const [form, setForm] = useState<Form>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState<FeedbackStage | 'ALL' | 'OPEN'>('OPEN');
  const [drafts, setDrafts] = useState<Record<string, RoadmapDraft>>({});
  const { askText, dialog } = useAskText();
  const canWrite = canLeadBranch1Work(user);
  const canRoadmap = canUpdateRoadmap(user);
  const canClose = canCloseTechRecord(user);
  const actx = () => ({ by: actor, byUid: uid() });

  const data = (f: Form) => ({
    customerName: f.customerName.trim(),
    customerId: f.customerId,
    productName: f.productName.trim(),
    category: f.category,
    severity: f.severity,
    source: f.source,
    careRecordId: f.careRecordId,
    careCode: f.careCode,
    ...(typeof f.csatScore === 'number' ? { csatScore: f.csatScore } : {}),
    title: feedbackTitle(f.productName, f.category, f.customerName),
    description: f.content.trim().slice(0, 4000)
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const d = data(form);
    const issue = feedbackIssue(d);
    if (issue) return toast(issue, 'error');
    if (editing) {
      const current = list.find((f) => f.id === editing);
      if (!current) return;
      if (await save(withEdits(current, d), `Đã cập nhật ${current.code}.`, 'CN1_SUA_PHAN_HOI')) {
        setEditing(null);
        setForm(EMPTY);
      }
      return;
    }
    const record: CustomerFeedback = {
      ...newBase(FEEDBACK_KIND, { title: d.title, description: d.description, entity: ctx.entity }, actx(), 'Ghi nhận phản hồi khách'),
      recordKind: FEEDBACK_KIND,
      ...d,
      roadmapLog: []
    };
    if (await save(record, `Đã ghi nhận phản hồi ${record.code}.`, 'CN1_GHI_PHAN_HOI')) setForm(EMPTY);
  };

  const startEdit = (f: CustomerFeedback) => {
    setEditing(f.id);
    setForm({
      customerName: f.customerName,
      customerId: f.customerId || '',
      productName: f.productName,
      category: f.category,
      severity: f.severity,
      source: f.source,
      content: f.description,
      careRecordId: f.careRecordId || '',
      careCode: f.careCode || '',
      csatScore: f.csatScore
    });
  };

  const fromCare = (careId: string) => {
    const care = candidates.find((c) => c.id === careId);
    if (!care) return;
    const d = feedbackDraftFromCare(care);
    setEditing(null);
    setForm({ ...EMPTY, ...d, productName: '' });
    toast('Đã điền từ hồ sơ chăm sóc. Chọn sản phẩm và phân loại rồi lưu.', 'info');
  };

  const forward = async (f: CustomerFeedback) => {
    const check = checkForwardFeedback(f, user);
    if (check.ok === false) return toast(check.reason, 'error');
    await save(forwardFeedback(f, actx()), `${f.code}: đã chuyển Ban Công nghệ.`, 'CN1_CHUYEN_PHAN_HOI');
  };

  const draftOf = (f: CustomerFeedback): RoadmapDraft =>
    drafts[f.id] || { state: f.roadmapState || 'CHO_XEM_XET', targetRelease: f.targetRelease || '', techOwner: f.techOwner || '', techNote: f.techNote || '' };

  const saveRoadmap = async (f: CustomerFeedback) => {
    const d = draftOf(f);
    const check = checkRoadmapUpdate(f, user, d.state, d.targetRelease);
    if (check.ok === false) return toast(check.reason, 'error');
    if (await save(updateRoadmap(f, d.state, actx(), d), `${f.code}: ${roadmapStateLabel(d.state)}.`, 'CN1_CAP_NHAT_LO_TRINH')) {
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[f.id];
        return next;
      });
    }
  };

  const close = (f: CustomerFeedback, to: 'APPROVED' | 'REJECTED') =>
    askText({
      title: to === 'APPROVED' ? `Đã phát hành: ${f.code}` : `Không đưa vào lộ trình: ${f.code}`,
      message: to === 'APPROVED' ? 'Chi nhánh 1 sẽ thấy phiên bản đã xử lý phản hồi này để báo lại khách.' : 'Chi nhánh 1 sẽ thấy lý do để trả lời khách; có thể mở lại khi có thêm thông tin.',
      fieldLabel: to === 'APPROVED' ? 'Phiên bản đã phát hành' : 'Lý do',
      confirmLabel: to === 'APPROVED' ? 'Chốt đã phát hành' : 'Không đưa vào',
      run: (note) => {
        const check = checkCloseFeedback(f, user, to, note);
        if (check.ok === false) return toast(check.reason, 'error');
        const next = withStatus(f, to, actx(), note, to === 'APPROVED' ? { releasedVersion: note.slice(0, 200) } : { rejectReason: note });
        void save(next, `${f.code}: ${to === 'APPROVED' ? 'đã phát hành' : 'không đưa vào lộ trình'}.`, to === 'APPROVED' ? 'CN1_PHAT_HANH_PHAN_HOI' : 'CN1_TU_CHOI_PHAN_HOI');
      }
    });

  const reopen = async (f: CustomerFeedback) => {
    if (!canWrite) return toast('Chỉ Chi nhánh 1 mở lại phản hồi để bổ sung.', 'error');
    await save(withStatus(f, 'DRAFT', actx(), 'Mở lại để bổ sung thông tin', { roadmapState: 'CHO_XEM_XET' }), `${f.code}: đã mở lại.`, 'CN1_MO_LAI_PHAN_HOI');
  };

  const exportSheet = () =>
    void downloadXlsx(
      'chi-nhanh-1-phan-hoi-lo-trinh.xlsx',
      [
        ['Mã', 'Ngày', 'Khách hàng', 'Sản phẩm', 'Phân loại', 'Mức độ', 'Nguồn', 'Hồ sơ CSKH', 'CSAT', 'Nội dung', 'Trạng thái', 'Mốc dự kiến', 'Ban CN phụ trách', 'Ghi chú Ban CN', 'Phiên bản phát hành'],
        ...list.map((f) => [
          f.code,
          fmtDate(f.createdAt),
          f.customerName,
          f.productName,
          feedbackCategoryLabel(f.category),
          feedbackSeverityLabel(f.severity),
          feedbackSourceLabel(f.source),
          f.careCode || '',
          f.csatScore ?? '',
          f.description,
          feedbackStageLabel(feedbackStage(f)),
          f.targetRelease || '',
          f.techOwner || '',
          f.techNote || '',
          f.releasedVersion || ''
        ])
      ],
      { sheetName: 'Phản hồi & lộ trình' }
    ).catch((error: unknown) => toast(xlsxFailureMessage(error), 'error'));

  const stages = list.map(feedbackStage);
  const visible = list.filter((f) => {
    const s = feedbackStage(f);
    if (filter === 'ALL') return true;
    if (filter === 'OPEN') return s !== 'DA_PHAT_HANH' && s !== 'KHONG_DUA_VAO';
    return s === filter;
  });
  const summary = feedbackByProduct(list).slice(0, 8);
  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <Stat label="Phản hồi" value={list.length} />
        <Stat label="CN1 chưa chuyển" value={stages.filter((s) => s === 'GHI_NHAN').length} />
        <Stat label="Ban CN chờ xem xét" value={stages.filter((s) => s === 'CHO_XEM_XET').length} />
        <Stat label="Trong lộ trình / đang làm" value={stages.filter((s) => s === 'DUA_VAO_LO_TRINH' || s === 'DANG_PHAT_TRIEN').length} />
        <Stat label="Đã phát hành" value={stages.filter((s) => s === 'DA_PHAT_HANH').length} />
      </div>

      {canWrite && (
        <form onSubmit={submit} className="grid grid-cols-1 gap-2 rounded-xl border border-teal-200 bg-teal-50/50 p-3 md:grid-cols-4">
          <div className="flex items-center gap-1 text-xs font-bold text-teal-900 md:col-span-4">
            <MessageSquareText className="h-3.5 w-3.5" /> {editing ? 'Sửa phản hồi' : 'Ghi nhận phản hồi của khách'}
            {form.careCode && <span className="ml-2 font-normal text-slate-600">(từ hồ sơ chăm sóc {form.careCode}{typeof form.csatScore === 'number' ? `, CSAT ${form.csatScore}/5` : ''})</span>}
          </div>
          <Field label="Khách hàng">
            <input list="cn1-customers" value={form.customerName} onChange={set('customerName')} maxLength={200} className={INPUT} />
            <datalist id="cn1-customers">
              {(customers || []).slice(0, 300).map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          </Field>
          <Field label="Sản phẩm *">
            <input required list="cn1-fb-products" value={form.productName} onChange={set('productName')} maxLength={200} className={INPUT} />
            <datalist id="cn1-fb-products">
              {products.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </Field>
          <Field label="Phân loại *">
            <select value={form.category} onChange={set('category')} className={INPUT}>
              {FEEDBACK_CATEGORIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Mức độ">
              <select value={form.severity} onChange={set('severity')} className={INPUT}>
                {FEEDBACK_SEVERITIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Nguồn">
              <select value={form.source} onChange={set('source')} className={INPUT}>
                {FEEDBACK_SOURCES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Nội dung phản hồi *" className="md:col-span-3">
            <textarea required rows={2} value={form.content} onChange={set('content')} maxLength={4000} className={INPUT} />
          </Field>
          <div className="flex items-end gap-2">
            <button disabled={busy} className={BTN_PRIMARY}>
              {editing ? 'Lưu thay đổi' : 'Ghi nhận'}
            </button>
            {(editing || form.careRecordId) && (
              <button type="button" className={BTN_SOFT} onClick={() => (setEditing(null), setForm(EMPTY))}>
                Hủy
              </button>
            )}
          </div>
        </form>
      )}

      {canWrite && candidates.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
          <div className="mb-1 font-bold text-amber-900">Từ chăm sóc khách hàng (KD09): khiếu nại hoặc điểm hài lòng ≤ 3 chưa chuyển thành phản hồi sản phẩm</div>
          <ul className="space-y-1">
            {candidates.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-mono text-amber-800">{c.code}</span> · {c.customerName} · {c.careDate ? fmtDate(c.careDate) : ''}
                  {typeof c.csatScore === 'number' ? ` · CSAT ${c.csatScore}/5` : ''} — {c.feedbackSummary || c.feedback || c.title}
                </span>
                <button type="button" onClick={() => fromCare(c.id)} className={BTN_SOFT}>
                  Tạo phản hồi
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {summary.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="p-2">Sản phẩm</th>
                <th className="p-2">Tổng</th>
                <th className="p-2">Mức cao</th>
                <th className="p-2">Đang mở</th>
                {FEEDBACK_CATEGORIES.map((c) => (
                  <th key={c.code} className="p-2">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {summary.map((row) => (
                <tr key={row.productName} className="border-t border-slate-100">
                  <td className="p-2 font-semibold">{row.productName}</td>
                  <td className="p-2">{row.total}</td>
                  <td className="p-2 text-rose-700">{row.high || ''}</td>
                  <td className="p-2">{row.open || ''}</td>
                  {FEEDBACK_CATEGORIES.map((c) => (
                    <td key={c.code} className="p-2">
                      {row.byCategory[c.code] || ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-slate-600">Lọc:</span>
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Lọc phản hồi" className={`${INPUT} w-auto`}>
          <option value="OPEN">Đang xử lý</option>
          <option value="ALL">Tất cả</option>
          {FEEDBACK_STAGES.map((s) => (
            <option key={s.code} value={s.code}>
              {s.label}
            </option>
          ))}
        </select>
        <button type="button" onClick={exportSheet} className={`${BTN_SOFT} ml-auto`}>
          Xuất Excel
        </button>
      </div>

      {visible.length === 0 && <EmptyNote>Chưa có phản hồi trong bộ lọc này.</EmptyNote>}
      {visible.map((f) => {
        const stage = feedbackStage(f);
        const decision = lastDecision(f);
        const d = draftOf(f);
        const setD = (key: keyof RoadmapDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
          setDrafts((prev) => ({ ...prev, [f.id]: { ...draftOf(f), [key]: e.target.value } }));
        return (
          <article key={f.id} className="rounded-xl border border-slate-200 p-3 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div>
                  <span className="font-mono font-bold text-teal-700">{f.code}</span>
                  <span className="ml-2 font-bold text-slate-900">{f.productName}</span>
                  <span className="ml-1 text-slate-500">
                    · {feedbackCategoryLabel(f.category)} · mức {feedbackSeverityLabel(f.severity).toLowerCase()}
                  </span>
                </div>
                <p className="text-slate-700">{f.description}</p>
                <p className="text-[11px] text-slate-500">
                  {f.customerName || 'Khách chưa ghi tên'} · {feedbackSourceLabel(f.source)}
                  {f.careCode ? ` · hồ sơ CSKH ${f.careCode}` : ''}
                  {typeof f.csatScore === 'number' ? ` · CSAT ${f.csatScore}/5` : ''} · Ghi nhận: {f.requestedBy} {fmtDate(f.createdAt)}
                  {f.forwardedAt ? ` · Chuyển Ban CN: ${fmtDate(f.forwardedAt)}` : ''}
                </p>
                {(f.targetRelease || f.techOwner || f.techNote) && (
                  <p className="text-[11px] font-semibold text-blue-800">
                    <Route className="mr-1 inline h-3 w-3" />
                    Lộ trình: {f.targetRelease || '—'}
                    {f.techOwner ? ` · Ban CN phụ trách: ${f.techOwner}` : ''}
                    {f.techNote ? ` — ${f.techNote}` : ''}
                  </p>
                )}
                {stage === 'DA_PHAT_HANH' && decision && (
                  <p className="text-[11px] font-semibold text-emerald-700">
                    Đã phát hành {f.releasedVersion || decision.note} · {decision.by} · {fmtDate(decision.at)}
                  </p>
                )}
                {stage === 'KHONG_DUA_VAO' && decision && (
                  <p className="text-[11px] font-semibold text-rose-700">
                    Không đưa vào lộ trình: {decision.note} ({decision.by})
                  </p>
                )}
              </div>
              <Pill tone={toneOf(stage)}>{feedbackStageLabel(stage)}</Pill>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              {stage === 'GHI_NHAN' && canWrite && (
                <>
                  <button type="button" disabled={busy} onClick={() => startEdit(f)} className={BTN_DARK}>
                    Sửa
                  </button>
                  <button type="button" disabled={busy} onClick={() => forward(f)} className={BTN_PRIMARY}>
                    Chuyển Ban Công nghệ
                  </button>
                </>
              )}
              {stage === 'KHONG_DUA_VAO' && canWrite && (
                <button type="button" disabled={busy} onClick={() => reopen(f)} className={BTN_SOFT}>
                  Mở lại, bổ sung thông tin
                </button>
              )}
            </div>

            {f.status === 'PENDING_APPROVAL' && canRoadmap && (
              <div className="mt-2 grid grid-cols-1 gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2 md:grid-cols-5">
                <select aria-label="Trạng thái lộ trình" value={d.state} onChange={setD('state')} className={INPUT}>
                  {ROADMAP_STATES.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <input aria-label="Phiên bản / mốc dự kiến" placeholder="Phiên bản / mốc dự kiến" value={d.targetRelease} onChange={setD('targetRelease')} maxLength={200} className={INPUT} />
                <input aria-label="Người phụ trách Ban CN" placeholder="Người phụ trách Ban CN" value={d.techOwner} onChange={setD('techOwner')} maxLength={200} className={INPUT} />
                <input aria-label="Ghi chú Ban CN" placeholder="Hướng xử lý / ghi chú" value={d.techNote} onChange={setD('techNote')} maxLength={2000} className={`${INPUT} md:col-span-2`} />
                <div className="flex flex-wrap gap-2 md:col-span-5">
                  <button type="button" disabled={busy} onClick={() => saveRoadmap(f)} className={BTN_PRIMARY}>
                    Cập nhật lộ trình
                  </button>
                  {canClose && (
                    <>
                      <button type="button" disabled={busy} onClick={() => close(f, 'APPROVED')} className={BTN_OK}>
                        Chốt đã phát hành
                      </button>
                      <button type="button" disabled={busy} onClick={() => close(f, 'REJECTED')} className={BTN_WARN}>
                        Không đưa vào lộ trình
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
            <Timeline history={f.history} extra={f.roadmapLog} label={roadmapStateLabel} />
          </article>
        );
      })}
      {dialog(busy)}
    </div>
  );
};

export default FeedbackTab;
