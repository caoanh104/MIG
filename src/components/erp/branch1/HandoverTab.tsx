import React, { useMemo, useState } from 'react';
import { PackageCheck } from 'lucide-react';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import { vietnamIso } from '../../../utils/vietnamYear';
import { gateMilestoneLabel } from '../../../utils/gateReviews';
import { teamsOfUnit } from '../../../utils/orgTeams';
import {
  BRANCH1_UNIT_ID,
  HANDOVER_KIND,
  HANDOVER_STAGES,
  canCloseTechRecord,
  canLeadBranch1Work,
  canWriteHandover,
  checkCloseHandover,
  checkDeliverHandover,
  checkReceiveHandover,
  handoverIssue,
  handoverStage,
  handoverStageLabel,
  handoverTitle,
  lastDecision,
  newBase,
  ofKind,
  receiveHandover,
  withEdits,
  withStatus,
  type HandoverStage,
  type ProductHandover
} from '../../../utils/branch1';
import { BTN_DARK, BTN_OK, BTN_PRIMARY, BTN_SOFT, BTN_WARN, EmptyNote, Field, INPUT, Pill, Stat, Timeline, fmtDate, useAskText, type Branch1Ctx } from './shared';

/** Ý tưởng sản phẩm / biên bản chuyển giai đoạn đã có, để gắn vào phiếu chuyển giao. */
export interface RefRecord {
  id: string;
  code: string;
  recordKind: 'PRODUCT_IDEA' | 'GATE_REVIEW';
  title: string;
  status: string;
  subject?: string;
  milestone?: string;
}

type Form = {
  productName: string;
  productCode: string;
  version: string;
  documents: string;
  handoverDate: string;
  teamId: string;
  ideaId: string;
  gateReviewId: string;
  description: string;
};

const today = () => vietnamIso();
const EMPTY: Form = { productName: '', productCode: '', version: '', documents: '', handoverDate: today(), teamId: '', ideaId: '', gateReviewId: '', description: '' };

const toneOf = (stage: HandoverStage) =>
  stage === 'HOAN_TAT' ? 'emerald' : stage === 'TRA_LAI' ? 'rose' : stage === 'DA_NHAN' ? 'blue' : stage === 'DA_GIAO' ? 'amber' : 'slate';

const HandoverTab: React.FC<{ ctx: Branch1Ctx; refs: RefRecord[] }> = ({ ctx, refs }) => {
  const { user, actor, uid, busy, save, toast } = ctx;
  const list = useMemo(
    () => ofKind(ctx.records, HANDOVER_KIND).sort((a, b) => String(b.handoverDate || b.createdAt).localeCompare(String(a.handoverDate || a.createdAt))),
    [ctx.records]
  );
  const [form, setForm] = useState<Form>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<HandoverStage | 'ALL'>('ALL');
  const { askText, dialog } = useAskText();
  const teams = teamsOfUnit(BRANCH1_UNIT_ID);
  const ideas = refs.filter((r) => r.recordKind === 'PRODUCT_IDEA' && r.status === 'APPROVED');
  const gates = refs.filter((r) => r.recordKind === 'GATE_REVIEW' && r.status === 'APPROVED');
  const canWrite = canWriteHandover(user);
  const actx = () => ({ by: actor, byUid: uid() });

  const fromForm = (f: Form) => {
    const idea = ideas.find((i) => i.id === f.ideaId);
    const gate = gates.find((g) => g.id === f.gateReviewId);
    return {
      productName: f.productName.trim(),
      productCode: f.productCode.trim().slice(0, 64),
      version: f.version.trim(),
      documents: f.documents.trim().slice(0, 4000),
      handoverDate: f.handoverDate,
      teamId: f.teamId,
      ideaId: idea?.id || '',
      ideaCode: idea?.code || '',
      gateReviewId: gate?.id || '',
      gateReviewCode: gate?.code || '',
      title: handoverTitle(f.productName, f.version),
      description: (f.description.trim() || `Ban Công nghệ chuyển giao ${f.productName.trim()}`).slice(0, 4000)
    };
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const issue = handoverIssue(form);
    if (issue) return toast(issue, 'error');
    if (editing) {
      const current = list.find((h) => h.id === editing);
      if (!current) return;
      if (await save(withEdits(current, fromForm(form)), `Đã cập nhật ${current.code}.`, 'CN1_SUA_CHUYEN_GIAO')) {
        setEditing(null);
        setForm(EMPTY);
      }
      return;
    }
    const data = fromForm(form);
    const record: ProductHandover = {
      ...newBase(HANDOVER_KIND, { title: data.title, description: data.description, entity: ctx.entity }, actx(), 'Ban Công nghệ lập phiếu chuyển giao'),
      recordKind: HANDOVER_KIND,
      ...data,
      deliveredBy: actor
    };
    if (await save(record, `Đã lập phiếu chuyển giao ${record.code}.`, 'CN1_LAP_CHUYEN_GIAO')) setForm(EMPTY);
  };

  const startEdit = (h: ProductHandover) => {
    setEditing(h.id);
    setForm({
      productName: h.productName,
      productCode: h.productCode || '',
      version: h.version,
      documents: h.documents,
      handoverDate: h.handoverDate,
      teamId: h.teamId || '',
      ideaId: h.ideaId || '',
      gateReviewId: h.gateReviewId || '',
      description: h.description
    });
  };

  const deliver = async (h: ProductHandover) => {
    const check = checkDeliverHandover(h, user);
    if (check.ok === false) return toast(check.reason, 'error');
    await save(withStatus(h, 'PENDING_APPROVAL', actx(), 'Giao sản phẩm cho Chi nhánh 1'), `${h.code}: đã giao, chờ Chi nhánh 1 nhận.`, 'CN1_GIAO_SAN_PHAM');
  };

  const receive = async (h: ProductHandover) => {
    const check = checkReceiveHandover(h, user);
    if (check.ok === false) return toast(check.reason, 'error');
    await save(receiveHandover(h, actx(), notes[h.id] || ''), `${h.code}: Chi nhánh 1 đã nhận sản phẩm.`, 'CN1_NHAN_SAN_PHAM');
  };

  const close = async (h: ProductHandover) => {
    const check = checkCloseHandover(h, user, 'APPROVED');
    if (check.ok === false) return toast(check.reason, 'error');
    await save(withStatus(h, 'APPROVED', actx(), 'Chốt chuyển giao'), `${h.code}: hoàn tất chuyển giao.`, 'CN1_CHOT_CHUYEN_GIAO');
  };

  const giveBack = (h: ProductHandover) =>
    askText({
      title: `Trả lại ${h.code}`,
      message: 'Ban Công nghệ sẽ mở lại phiếu để bổ sung tài liệu / sửa phiên bản.',
      fieldLabel: 'Lý do trả lại (Chi nhánh 1 báo thiếu gì)',
      confirmLabel: 'Trả lại',
      run: (reason) => {
        const check = checkCloseHandover(h, user, 'REJECTED', reason);
        if (check.ok === false) return toast(check.reason, 'error');
        void save(withStatus(h, 'REJECTED', actx(), reason, { rejectReason: reason }), `${h.code}: đã trả lại Ban Công nghệ.`, 'CN1_TRA_CHUYEN_GIAO');
      }
    });

  const reopen = async (h: ProductHandover) => {
    if (!canWrite) return toast('Chỉ Ban Công nghệ mở lại phiếu để bổ sung.', 'error');
    await save(
      withStatus(h, 'DRAFT', actx(), 'Mở lại để bổ sung', { receivedAt: '', receivedBy: '', receivedByUid: '', receiptNote: '' }),
      `${h.code}: đã mở lại để bổ sung.`,
      'CN1_MO_LAI_CHUYEN_GIAO'
    );
  };

  const exportSheet = () =>
    void downloadXlsx(
      'chi-nhanh-1-tiep-nhan-san-pham.xlsx',
      [
        ['Mã', 'Sản phẩm', 'Phiên bản', 'Tài liệu', 'Ngày giao', 'Người giao', 'Tổ nhận', 'Người nhận', 'Ngày nhận', 'Ý tưởng', 'Biên bản giai đoạn', 'Trạng thái'],
        ...list.map((h) => [
          h.code,
          h.productName,
          h.version,
          h.documents,
          h.handoverDate,
          h.deliveredBy,
          teams.find((t) => t.id === h.teamId)?.name || '',
          h.receivedBy || '',
          h.receivedAt ? fmtDate(h.receivedAt) : '',
          h.ideaCode || '',
          h.gateReviewCode || '',
          handoverStageLabel(handoverStage(h))
        ])
      ],
      { sheetName: 'Tiếp nhận sản phẩm' }
    ).catch((error: unknown) => toast(xlsxFailureMessage(error), 'error'));

  const stages = list.map(handoverStage);
  const visible = list.filter((h) => filter === 'ALL' || handoverStage(h) === filter);
  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Phiếu chuyển giao" value={list.length} />
        <Stat label="Chờ CN1 nhận" value={stages.filter((s) => s === 'DA_GIAO').length} />
        <Stat label="Đã nhận, chờ chốt" value={stages.filter((s) => s === 'DA_NHAN').length} />
        <Stat label="Hoàn tất" value={stages.filter((s) => s === 'HOAN_TAT').length} />
      </div>

      {canWrite ? (
        <form onSubmit={submit} className="grid grid-cols-1 gap-2 rounded-xl border border-teal-200 bg-teal-50/50 p-3 md:grid-cols-4">
          <div className="text-xs font-bold text-teal-900 md:col-span-4">
            {editing ? 'Sửa phiếu chuyển giao' : 'Ban Công nghệ lập phiếu chuyển giao sản phẩm sang Chi nhánh 1'}
          </div>
          <Field label="Sản phẩm *">
            <input required list="cn1-products" value={form.productName} onChange={set('productName')} maxLength={200} className={INPUT} />
            <datalist id="cn1-products">
              {[...ideas.map((i) => i.title), ...gates.map((g) => g.subject || g.title)].map((name, i) => (
                <option key={`${name}-${i}`} value={name} />
              ))}
            </datalist>
          </Field>
          <Field label="Mã sản phẩm *" hint="Trùng mã thành phẩm trong kho và mã trên bảng giá. Hợp đồng phân phối chọn sản phẩm theo mã này.">
            <input required value={form.productCode} onChange={set('productCode')} maxLength={64} className={INPUT} />
          </Field>
          <Field label="Phiên bản *" hint="Phần cứng / firmware / dịch vụ, ví dụ HW v2 – FW 1.4.0">
            <input required value={form.version} onChange={set('version')} maxLength={120} className={INPUT} />
          </Field>
          <Field label="Ngày chuyển giao *">
            <input required type="date" value={form.handoverDate} onChange={set('handoverDate')} className={INPUT} />
          </Field>
          <Field label="Tổ nhận">
            <select value={form.teamId} onChange={set('teamId')} className={INPUT}>
              <option value="">— Cả Chi nhánh 1 —</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tài liệu bàn giao *" hint="Mỗi dòng một tài liệu hoặc đường dẫn: catalogue, bảng giá thành, HDSD, hướng dẫn lắp đặt, chính sách bảo hành…" className="md:col-span-2">
            <textarea required rows={3} value={form.documents} onChange={set('documents')} maxLength={4000} className={INPUT} />
          </Field>
          <Field label="Ghi chú cho bán hàng" hint="Điểm bán hàng chính, giá thành tham khảo, điều kiện bảo hành, lưu ý kỹ thuật" className="md:col-span-2">
            <textarea rows={3} value={form.description} onChange={set('description')} maxLength={4000} className={INPUT} />
          </Field>
          <Field label="Gắn ý tưởng sản phẩm đã Go (KD04)">
            <select value={form.ideaId} onChange={set('ideaId')} className={INPUT}>
              <option value="">— Không gắn —</option>
              {ideas.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.code} · {i.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Gắn biên bản chuyển giai đoạn đã duyệt (06)">
            <select value={form.gateReviewId} onChange={set('gateReviewId')} className={INPUT}>
              <option value="">— Không gắn —</option>
              {gates.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.code} · {gateMilestoneLabel(g.milestone)} · {g.subject || g.title}
                </option>
              ))}
            </select>
          </Field>
          <div className="flex items-end gap-2 md:col-span-2">
            <button disabled={busy} className={BTN_PRIMARY}>
              <PackageCheck className="mr-1 inline h-3.5 w-3.5" />
              {editing ? 'Lưu thay đổi' : 'Lập phiếu chuyển giao'}
            </button>
            {editing && (
              <button type="button" className={BTN_SOFT} onClick={() => (setEditing(null), setForm(EMPTY))}>
                Hủy sửa
              </button>
            )}
          </div>
        </form>
      ) : (
        <EmptyNote>Ban Công nghệ lập và giao phiếu; Chi nhánh 1 bấm "Đã nhận" khi đủ tài liệu, hoặc báo thiếu để Ban CN bổ sung.</EmptyNote>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-slate-600">Lọc:</span>
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Lọc phiếu chuyển giao" className={`${INPUT} w-auto`}>
          <option value="ALL">Tất cả</option>
          {HANDOVER_STAGES.map((s) => (
            <option key={s.code} value={s.code}>
              {s.label}
            </option>
          ))}
        </select>
        <button type="button" onClick={exportSheet} className={`${BTN_SOFT} ml-auto`}>
          Xuất Excel
        </button>
      </div>

      {visible.length === 0 && <EmptyNote>Chưa có phiếu chuyển giao.</EmptyNote>}
      {visible.map((h) => {
        const stage = handoverStage(h);
        const decision = lastDecision(h);
        return (
          <article key={h.id} className="rounded-xl border border-slate-200 p-3 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div>
                  <span className="font-mono font-bold text-teal-700">{h.code}</span>
                  <span className="ml-2 font-bold text-slate-900">{h.productName}</span>
                  {h.productCode ? <span className="ml-1 font-mono text-slate-500">[{h.productCode}]</span> : null}
                  <span className="ml-1 text-slate-500">· {h.version}</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Giao: {h.deliveredBy} · {h.handoverDate ? new Date(h.handoverDate).toLocaleDateString('vi-VN') : '—'}
                  {h.teamId ? ` · Tổ nhận: ${teams.find((t) => t.id === h.teamId)?.name || h.teamId}` : ''}
                  {h.ideaCode ? ` · Ý tưởng ${h.ideaCode}` : ''}
                  {h.gateReviewCode ? ` · Biên bản ${h.gateReviewCode}` : ''}
                </p>
                <pre className="whitespace-pre-wrap font-sans text-[11px] text-slate-700">Tài liệu: {h.documents}</pre>
                {h.description && <p className="text-[11px] text-slate-600">Ghi chú: {h.description}</p>}
                {h.receivedAt && (
                  <p className="text-[11px] font-semibold text-blue-800">
                    Nhận: {h.receivedBy} · {fmtDate(h.receivedAt)}
                    {h.receiptNote ? ` — ${h.receiptNote}` : ''}
                  </p>
                )}
                {decision && stage === 'TRA_LAI' && <p className="text-[11px] font-semibold text-rose-700">Trả lại: {decision.by} — {decision.note}</p>}
                {decision && stage === 'HOAN_TAT' && <p className="text-[11px] font-semibold text-emerald-700">Chốt: {decision.by} · {fmtDate(decision.at)}</p>}
              </div>
              <Pill tone={toneOf(stage)}>{handoverStageLabel(stage)}</Pill>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              {stage === 'NHAP' && canWrite && (
                <>
                  <button type="button" disabled={busy} onClick={() => startEdit(h)} className={BTN_DARK}>
                    Sửa
                  </button>
                  <button type="button" disabled={busy} onClick={() => deliver(h)} className={BTN_PRIMARY}>
                    Giao cho Chi nhánh 1
                  </button>
                </>
              )}
              {stage === 'DA_GIAO' && canLeadBranch1Work(user) && (
                <>
                  <input
                    value={notes[h.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [h.id]: e.target.value }))}
                    placeholder="Ghi chú khi nhận (tùy chọn)"
                    maxLength={2000}
                    className={`${INPUT} w-64`}
                  />
                  <button type="button" disabled={busy} onClick={() => receive(h)} className={BTN_OK}>
                    Đã nhận sản phẩm
                  </button>
                </>
              )}
              {(stage === 'DA_GIAO' || stage === 'DA_NHAN') && canCloseTechRecord(user) && (
                <>
                  {stage === 'DA_NHAN' && (
                    <button type="button" disabled={busy} onClick={() => close(h)} className={BTN_OK}>
                      Chốt hoàn tất chuyển giao
                    </button>
                  )}
                  <button type="button" disabled={busy} onClick={() => giveBack(h)} className={BTN_WARN}>
                    Trả lại bổ sung
                  </button>
                </>
              )}
              {stage === 'DA_GIAO' && canLeadBranch1Work(user) && !canCloseTechRecord(user) && (
                <span className="text-[10px] text-slate-500">Thiếu tài liệu? Báo Trưởng Ban Công nghệ trả lại phiếu để bổ sung.</span>
              )}
              {stage === 'TRA_LAI' && canWrite && (
                <button type="button" disabled={busy} onClick={() => reopen(h)} className={BTN_PRIMARY}>
                  Mở lại để bổ sung
                </button>
              )}
            </div>
            <Timeline history={h.history} />
          </article>
        );
      })}
      {dialog(busy)}
    </div>
  );
};

export default HandoverTab;
