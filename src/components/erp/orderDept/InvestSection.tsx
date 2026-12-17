/**
 * Làn P. Đầu tư trên hồ sơ đơn: nhu cầu đầu tư (thiết bị, máy móc, mở rộng công suất) gắn với đơn,
 * phương án (số tiền, hiệu quả, thời gian hoàn vốn), ý kiến Tài chính – Kế toán, Ban TGĐ duyệt, theo dõi triển khai.
 */
import React, { useState } from 'react';
import {
  INVEST_CATEGORIES,
  INVEST_SOURCES,
  canEditInvest,
  isFinanceStaff,
  isInvestStaff,
  isOrderStaff,
  paybackMonths
} from '../../../../functions/src/orderDept';
import { entityOk, isActive, isBoard } from '../../../../functions/src/orderFlow';
import {
  INVEST_CATEGORY_LABEL,
  INVEST_SOURCE_LABEL,
  INVEST_STATUS_LABEL,
  vnd,
  vnTime,
  type DeptDoc,
  type PlanAlerts
} from '../../../utils/orderOffice';
import { Badge, Block, Field, danger, ghost, input, primary, toneOf, type SectionProps } from './common';

interface Draft {
  id?: string;
  ifMatch?: string;
  source: string;
  category: string;
  title: string;
  need: string;
  amount: number;
  monthlyBenefit: number;
  benefitNote: string;
  risk: string;
  expectedStart: string;
  expectedDone: string;
}

function blank(alerts: PlanAlerts): Draft {
  return {
    source: alerts.source || 'KHAC',
    category: alerts.source === 'CONG_SUAT' ? 'MO_RONG_CONG_SUAT' : alerts.source === 'THIET_BI_TRUNG' ? 'THIET_BI' : 'MAY_MOC',
    title: '',
    need: alerts.invest.join(' '),
    amount: 0,
    monthlyBenefit: 0,
    benefitNote: '',
    risk: '',
    expectedStart: '',
    expectedDone: ''
  };
}

function fromDoc(d: DeptDoc): Draft {
  const s = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : '');
  const n = (k: string) => (typeof d[k] === 'number' ? (d[k] as number) : 0);
  return {
    id: d.id,
    ifMatch: d.updatedAt,
    source: s('source') || 'KHAC',
    category: s('category') || 'KHAC',
    title: s('title'),
    need: s('need'),
    amount: n('amount'),
    monthlyBenefit: n('monthlyBenefit'),
    benefitNote: s('benefitNote'),
    risk: s('risk'),
    expectedStart: s('expectedStart'),
    expectedDone: s('expectedDone')
  };
}

export function InvestSection({
  contract,
  who,
  busy,
  run,
  invests,
  alerts,
  planId
}: SectionProps & { invests: DeptDoc[]; alerts: PlanAlerts; planId: string }) {
  const nowMs = Date.now();
  const [draft, setDraft] = useState<Draft | null>(null);
  const canCreate = isActive(who) && entityOk(who, contract.entity) && (isInvestStaff(who) || isOrderStaff(who, nowMs));

  return (
    <div className="space-y-3">
      {alerts.invest.length > 0 && (
        <div className="space-y-1 rounded-lg bg-amber-50 p-2 text-amber-900">
          <p className="font-semibold">Kế hoạch sản xuất của đơn đang quá tải (cảnh báo từ kế hoạch công suất):</p>
          <ul className="list-disc pl-5">
            {alerts.invest.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          {canCreate && !draft && (
            <button type="button" className={ghost} onClick={() => setDraft(blank(alerts))}>
              Báo nhu cầu đầu tư từ cảnh báo này
            </button>
          )}
        </div>
      )}
      {invests.length === 0 && <p className="text-slate-500">Đơn này chưa có đề xuất đầu tư.</p>}
      {invests.map((d) => (
        <InvestCard key={d.id} doc={d} who={who} busy={busy} run={run} onEdit={() => setDraft(fromDoc(d))} />
      ))}
      {canCreate && !draft && (
        <button type="button" className={ghost} onClick={() => setDraft(blank({ invest: [], headcount: '', source: '' }))}>
          Báo nhu cầu đầu tư cho đơn
        </button>
      )}
      {draft && (
        <InvestForm
          draft={draft}
          busy={busy}
          onCancel={() => setDraft(null)}
          onSave={async (next) => {
            const done = await run(
              {
                action: 'investSave',
                contractId: contract.id,
                ...(next.id ? { id: next.id, ifMatch: next.ifMatch } : { planId }),
                source: next.source,
                category: next.category,
                title: next.title,
                need: next.need,
                amount: next.amount,
                monthlyBenefit: next.monthlyBenefit,
                benefitNote: next.benefitNote,
                risk: next.risk,
                expectedStart: next.expectedStart,
                expectedDone: next.expectedDone
              },
              next.id ? 'Đã lưu phương án đầu tư.' : 'Đã ghi nhu cầu đầu tư. P. Đầu tư lập phương án và trình.'
            );
            if (done) setDraft(null);
          }}
        />
      )}
    </div>
  );
}

function InvestForm({
  draft,
  busy,
  onCancel,
  onSave
}: {
  draft: Draft;
  busy: boolean;
  onCancel: () => void;
  onSave: (d: Draft) => Promise<void>;
}) {
  const [d, setD] = useState<Draft>(draft);
  const set = (patch: Partial<Draft>) => setD({ ...d, ...patch });
  const payback = paybackMonths(d.amount, d.monthlyBenefit);
  return (
    <Block title={d.id ? 'Sửa phương án đầu tư' : 'Nhu cầu đầu tư mới'} step="VI. Thực hiện dự án">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Tên đề xuất">
            <input className={input} value={d.title} onChange={(e) => set({ title: e.target.value })} />
          </Field>
        </div>
        <Field label="Loại đầu tư">
          <select className={input} value={d.category} onChange={(e) => set({ category: e.target.value })}>
            {INVEST_CATEGORIES.map((k) => (
              <option key={k} value={k}>
                {INVEST_CATEGORY_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Phát sinh từ">
          <select className={input} value={d.source} onChange={(e) => set({ source: e.target.value })}>
            {INVEST_SOURCES.map((k) => (
              <option key={k} value={k}>
                {INVEST_SOURCE_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Nhu cầu (vì sao cần, cho mốc nào)">
            <textarea rows={2} className={input} value={d.need} onChange={(e) => set({ need: e.target.value })} />
          </Field>
        </div>
        <Field label="Số tiền đầu tư (đ)">
          <input type="number" min={0} className={input} value={d.amount || ''} onChange={(e) => set({ amount: Number(e.target.value) })} />
        </Field>
        <Field label="Lợi ích dự kiến mỗi tháng (đ)">
          <input type="number" min={0} className={input} value={d.monthlyBenefit || ''} onChange={(e) => set({ monthlyBenefit: Number(e.target.value) })} />
        </Field>
        <p className="sm:col-span-2 text-slate-600">
          Thời gian hoàn vốn dự kiến: <b>{payback === null ? 'chưa tính được' : `${payback.toLocaleString('vi-VN')} tháng`}</b>
        </p>
        <Field label="Hiệu quả khác (giảm thuê ngoài, rút ngắn tiến độ...)">
          <textarea rows={2} className={input} value={d.benefitNote} onChange={(e) => set({ benefitNote: e.target.value })} />
        </Field>
        <Field label="Rủi ro">
          <textarea rows={2} className={input} value={d.risk} onChange={(e) => set({ risk: e.target.value })} />
        </Field>
        <Field label="Dự kiến bắt đầu">
          <input type="date" className={input} value={d.expectedStart} onChange={(e) => set({ expectedStart: e.target.value })} />
        </Field>
        <Field label="Dự kiến đưa vào dùng">
          <input type="date" className={input} value={d.expectedDone} onChange={(e) => set({ expectedDone: e.target.value })} />
        </Field>
      </div>
      <div className="flex gap-2">
        <button type="button" className={primary} disabled={busy} onClick={() => void onSave(d)}>
          Lưu
        </button>
        <button type="button" className={ghost} onClick={onCancel}>
          Hủy
        </button>
      </div>
    </Block>
  );
}

function InvestCard({
  doc,
  who,
  busy,
  run,
  onEdit
}: {
  doc: DeptDoc;
  who: SectionProps['who'];
  busy: boolean;
  run: SectionProps['run'];
  onEdit: () => void;
}) {
  const nowMs = Date.now();
  const [note, setNote] = useState('');
  const [spent, setSpent] = useState(0);
  const [verdict, setVerdict] = useState<'OK' | 'CONCERN'>('OK');
  const status = doc.status;
  const finance = (doc.finance || null) as { verdict: string; note: string; by: string; at: string } | null;
  const decision = (doc.decision || null) as { approved: boolean; note: string; by: string; at: string } | null;
  const progress = Array.isArray(doc.progress) ? (doc.progress as Array<{ at: string; by: string; status: string; note: string; spent: number }>) : [];
  const entity = entityOk(who, doc.entity);
  const invest = isInvestStaff(who) && entity;
  const canEdit = canEditInvest(who, doc, nowMs);
  const canSubmit = invest && (status === 'DRAFT' || status === 'REJECTED');
  const canFinance = isFinanceStaff(who, nowMs) && entity && status === 'SUBMITTED' && doc.createdByUid !== who.uid && doc.submittedByUid !== who.uid;
  const canDecide = isBoard(who) && entity && status === 'SUBMITTED' && doc.createdByUid !== who.uid && doc.submittedByUid !== who.uid;
  const canProgress = invest && (status === 'APPROVED' || status === 'IMPLEMENTING');
  const base = { id: doc.id, ifMatch: doc.updatedAt };
  const payback = typeof doc.paybackMonths === 'number' ? `${doc.paybackMonths.toLocaleString('vi-VN')} tháng` : 'chưa tính';

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-bold text-slate-900">{String(doc.title || '')}</p>
          <p className="text-[11px] text-slate-500">
            {INVEST_CATEGORY_LABEL[String(doc.category)] || ''} · {INVEST_SOURCE_LABEL[String(doc.source)] || ''} · {String(doc.createdBy || '')} lập{' '}
            {vnTime(doc.createdAt)}
          </p>
        </div>
        <Badge text={INVEST_STATUS_LABEL[status] || status} tone={toneOf(status)} />
      </div>
      <p>{String(doc.need || '')}</p>
      <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
        <span>Số tiền: <b>{vnd(doc.amount)}</b></span>
        <span>Lợi ích / tháng: <b>{vnd(doc.monthlyBenefit)}</b></span>
        <span>Hoàn vốn: <b>{payback}</b></span>
        <span>Đã chi: <b>{vnd(doc.spent)}</b></span>
      </div>
      {doc.benefitNote ? <p>Hiệu quả: {String(doc.benefitNote)}</p> : null}
      {doc.risk ? <p>Rủi ro: {String(doc.risk)}</p> : null}
      {(doc.expectedStart || doc.expectedDone) ? (
        <p>
          Dự kiến: {String(doc.expectedStart || '?')} → {String(doc.expectedDone || '?')}
        </p>
      ) : null}
      {doc.submittedBy ? <p>Trình: {String(doc.submittedBy)} lúc {vnTime(doc.submittedAt)}</p> : null}
      {finance && (
        <p>
          Tài chính – Kế toán ({finance.by}, {vnTime(finance.at)}): {finance.verdict === 'OK' ? 'đủ nguồn vốn' : 'cần lưu ý'} — {finance.note}
        </p>
      )}
      {decision && (
        <p className={decision.approved ? 'text-emerald-700' : 'text-rose-700'}>
          Ban TGĐ ({decision.by}, {vnTime(decision.at)}): {decision.approved ? 'duyệt' : 'không duyệt'}
          {decision.note ? ` — ${decision.note}` : ''}
        </p>
      )}
      {progress.length > 0 && (
        <ul className="list-disc pl-5">
          {progress.map((p, i) => (
            <li key={`${p.at}-${i}`}>
              {vnTime(p.at)} · {p.by} · {INVEST_STATUS_LABEL[p.status] || p.status}: {p.note}
              {p.spent ? ` (chi ${vnd(p.spent)})` : ''}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <button type="button" className={ghost} onClick={onEdit}>
            Sửa phương án
          </button>
        )}
        {canSubmit && (
          <button type="button" className={primary} disabled={busy} onClick={() => void run({ action: 'investSubmit', ...base }, 'Đã trình Ban TGĐ.')}>
            Trình Ban TGĐ
          </button>
        )}
      </div>
      {isBoard(who) && entity && status === 'SUBMITTED' && !canDecide && (
        <p className="text-slate-500">Bạn đã lập hoặc trình đề xuất này nên không tự duyệt. Một thành viên Ban TGĐ khác duyệt.</p>
      )}
      {(canFinance || canDecide || canProgress) && (
        <div className="space-y-2 rounded-lg bg-slate-50 p-2">
          {canFinance && (
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-1">
                <input type="radio" checked={verdict === 'OK'} onChange={() => setVerdict('OK')} /> Đủ nguồn vốn
              </label>
              <label className="flex items-center gap-1">
                <input type="radio" checked={verdict === 'CONCERN'} onChange={() => setVerdict('CONCERN')} /> Cần lưu ý
              </label>
            </div>
          )}
          {canProgress && (
            <Field label="Số đã chi thêm (đ)">
              <input type="number" min={0} className={input} value={spent || ''} onChange={(e) => setSpent(Number(e.target.value))} />
            </Field>
          )}
          <Field label={canFinance ? 'Ý kiến nguồn vốn, giải ngân' : canDecide ? 'Ý kiến Ban TGĐ (bắt buộc khi không duyệt)' : 'Nội dung tiến độ'}>
            <textarea rows={2} className={input} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            {canFinance && (
              <button type="button" className={primary} disabled={busy} onClick={() => void run({ action: 'investFinance', ...base, verdict, note }, 'Đã ghi ý kiến Tài chính – Kế toán.')}>
                Ghi ý kiến
              </button>
            )}
            {canDecide && (
              <>
                <button
                  type="button"
                  className={primary}
                  disabled={busy || !finance}
                  title={finance ? '' : 'Chờ Tài chính – Kế toán cho ý kiến'}
                  onClick={() => void run({ action: 'investDecide', ...base, decision: 'APPROVE', note }, 'Đã duyệt đề xuất đầu tư.')}
                >
                  Duyệt
                </button>
                <button type="button" className={danger} disabled={busy} onClick={() => void run({ action: 'investDecide', ...base, decision: 'REJECT', note }, 'Đã trả đề xuất.')}>
                  Không duyệt
                </button>
              </>
            )}
            {canProgress && (
              <>
                <button type="button" className={ghost} disabled={busy} onClick={() => void run({ action: 'investProgress', ...base, status: 'IMPLEMENTING', note, spent }, 'Đã ghi tiến độ.')}>
                  Ghi tiến độ
                </button>
                <button type="button" className={primary} disabled={busy} onClick={() => void run({ action: 'investProgress', ...base, status: 'DONE', note, spent }, 'Đã ghi đưa vào sử dụng.')}>
                  Đưa vào sử dụng
                </button>
                <button type="button" className={danger} disabled={busy} onClick={() => void run({ action: 'investProgress', ...base, status: 'CANCELLED', note, spent }, 'Đã dừng đề xuất.')}>
                  Dừng
                </button>
              </>
            )}
          </div>
          {canFinance && !finance && <p className="text-[11px] text-slate-500">Ban TGĐ chỉ duyệt sau khi có ý kiến này.</p>}
        </div>
      )}
    </div>
  );
}
