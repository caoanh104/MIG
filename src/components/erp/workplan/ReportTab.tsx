import React from 'react';
import { Send, Wand2 } from 'lucide-react';
import { percent, reportDraft, reportIssue, weekRate, type WeekPlan, type WeekReport } from '../../../utils/workPlan';
import { btnGhost, btnPrimary, Card, field, fmtTime } from './parts';

interface Props {
  plan: WeekPlan;
  readOnly?: boolean;
  onChange?: (fn: (p: WeekPlan) => WeekPlan) => void;
  onError?: (m: string) => void;
  onSubmitted?: () => void;
}

const SECTIONS: Array<{ key: keyof Omit<WeekReport, 'submittedAt'>; label: string; hint: string; required?: boolean }> = [
  { key: 'deliverables', label: '1. Kết quả bàn giao', hint: 'Các đầu ra đã hoàn thành, so với mục tiêu tuần.', required: true },
  { key: 'completion', label: '2. Tỷ lệ hoàn thành tuần', hint: 'Tỷ lệ và các việc bị trượt kèm lý do ngắn.' },
  { key: 'risks', label: '3. Rủi ro và điểm tiêu cực cần biết (bắt buộc)', hint: 'Điều gì KHÔNG ổn mà quản lý cần biết sớm. Không có thì ghi rõ "Không có" và vì sao.', required: true },
  { key: 'tradeoffs', label: '4. Việc phát sinh và quyết định đánh đổi', hint: 'Phát sinh đáng kể, đã hoãn hoặc chuyển việc nào, đã trao đổi với ai.' },
  { key: 'nextWeek', label: '5. Đề xuất tuần tới', hint: '3 đến 5 mục tiêu kết quả, trình theo bối cảnh, phương án, kiến nghị.', required: true },
  { key: 'support', label: '6. Hỗ trợ cần từ quản lý', hint: 'Nguồn lực, quyết định hoặc kết nối cần quản lý giúp.' },
];

/** BM-04: báo cáo và đề xuất kế hoạch tuần. */
export const ReportTab: React.FC<Props> = ({ plan, readOnly, onChange, onError, onSubmitted }) => {
  const r = plan.report;
  const set = (key: keyof WeekReport, value: string) => onChange?.((p) => ({ ...p, report: { ...p.report, [key]: value.slice(0, 4000) } }));
  const submit = () => {
    const issue = reportIssue(plan.report);
    if (issue) return onError?.(issue);
    onChange?.((p) => ({ ...p, report: { ...p.report, submittedAt: new Date().toISOString() } }));
    onSubmitted?.();
  };
  return (
    <div className="space-y-4">
      <Card
        title="Báo cáo và đề xuất kế hoạch tuần"
        hint={`Gửi cuối tuần hoặc đầu tuần kế tiếp. Tỷ lệ hoàn thành tuần hiện tại: ${percent(weekRate(plan))}.`}
        right={!readOnly && (
          <button type="button" className={btnGhost} onClick={() => onChange?.((p) => ({ ...p, report: reportDraft(p) }))}>
            <Wand2 className="h-3.5 w-3.5" />Lấy số liệu tuần vào mục 1, 2
          </button>
        )}
      >
        <div className="space-y-3">
          {SECTIONS.map((s) => (
            <div key={s.key}>
              <label className="block text-xs font-semibold text-slate-700">{s.label}</label>
              <p className="text-[11px] text-slate-500">{s.hint}</p>
              {readOnly ? (
                <p className="mt-1 whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-xs text-slate-800">{r[s.key] || '—'}</p>
              ) : (
                <textarea className={`${field} mt-1`} rows={s.key === 'deliverables' || s.key === 'completion' ? 4 : 3} value={r[s.key]} onChange={(e) => set(s.key, e.target.value)} />
              )}
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-600">{r.submittedAt ? `Đã gửi lúc ${fmtTime(r.submittedAt)}` : 'Chưa gửi'}</span>
          {!readOnly && (
            <button type="button" className={btnPrimary} onClick={submit}><Send className="h-3.5 w-3.5" />{r.submittedAt ? 'Gửi lại bản đã sửa' : 'Gửi báo cáo'}</button>
          )}
        </div>
      </Card>
      {plan.review.at && (
        <Card title="Nhận xét của quản lý">
          <p className="whitespace-pre-wrap text-xs text-slate-800">{plan.review.note || 'Đã xem.'}</p>
          <p className="mt-1 text-[11px] text-slate-500">{plan.review.by} · {fmtTime(plan.review.at)}</p>
        </Card>
      )}
    </div>
  );
};
