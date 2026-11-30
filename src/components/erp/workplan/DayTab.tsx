import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Plus, RotateCcw, Trash2, Wand2 } from 'lucide-react';
import {
  BLOCK_LABELS,
  closeDay,
  closeDayIssue,
  dayBudget,
  dayLabel,
  dayRate,
  DAY_RATE_THRESHOLD,
  emptyDay,
  MAX_BLOCKS,
  newTask,
  nextWorkDay,
  percent,
  reopenDay,
  RESULT_LABELS,
  shortId,
  suggestBlocks,
  triageIncoming,
  weekDates,
  type BlockKind,
  type CloseDayInput,
  type DayPlan,
  type ResultStatus,
  type WeekPlan,
} from '../../../utils/workPlan';
import { btnGhost, btnPrimary, Card, field, fmtDate, fmtHours, fmtTime, LoadBar, SafeLink } from './parts';

interface Props {
  plan: WeekPlan;
  today: string;
  readOnly?: boolean;
  onChange?: (fn: (p: WeekPlan) => WeekPlan) => void;
  onError?: (m: string) => void;
}

const KINDS: BlockKind[] = ['PLAN', 'CHECKIN', 'SUPPORT', 'BUFFER', 'REVIEW'];
const KIND_STYLE: Record<BlockKind, string> = {
  PLAN: 'border-l-indigo-500',
  CHECKIN: 'border-l-amber-500 bg-amber-50/50',
  SUPPORT: 'border-l-slate-400',
  BUFFER: 'border-l-emerald-500 bg-emerald-50/50',
  REVIEW: 'border-l-violet-500',
};
const RESULTS: ResultStatus[] = ['DONE', 'PARTIAL', 'NOT_DONE'];

/** BM-02 kế hoạch ngày theo 60–20–20 và BM-03 nhật ký đánh giá cuối ngày. */
export const DayTab: React.FC<Props> = ({ plan, today, readOnly, onChange, onError }) => {
  const dates = weekDates(plan.weekStart);
  const [date, setDate] = useState(dates.includes(today) ? today : dates[0]);
  useEffect(() => {
    if (!dates.includes(date)) setDate(dates.includes(today) ? today : dates[0]);
  }, [plan.weekStart]); // eslint-disable-line react-hooks/exhaustive-deps

  const day: DayPlan = plan.days[date] || emptyDay();
  const budget = dayBudget(plan, date);
  const todays = plan.tasks.filter((t) => t.day === date && t.group !== 4);
  const openToday = todays.filter((t) => t.status === 'OPEN');
  const setDay = (patch: Partial<DayPlan>) => onChange?.((p) => ({ ...p, days: { ...p.days, [date]: { ...(p.days[date] || emptyDay()), ...patch } } }));
  const setBlocks = (fn: (b: DayPlan['blocks']) => DayPlan['blocks']) => setDay({ blocks: fn(day.blocks).slice(0, MAX_BLOCKS) });

  // Đánh giá cuối ngày
  const [results, setResults] = useState<Record<string, CloseDayInput>>({});
  const [badNews, setBadNews] = useState('');
  const [evidence, setEvidence] = useState('');
  useEffect(() => {
    setResults({});
    setBadNews(day.badNews);
    setEvidence(day.evidenceLink);
  }, [date, day.closedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const preview = useMemo(() => {
    const picked = openToday.filter((t) => results[t.id]);
    return openToday.length ? picked.filter((t) => results[t.id].status === 'DONE').length / openToday.length : null;
  }, [openToday, results]);

  // Việc phát sinh (Bước 5)
  const [inc, setInc] = useState({ title: '', urgent: true, important: true, under2Min: false, hours: '1' });
  const bufferLeft = Math.max(0, budget.capacity - budget.planned - Math.max(budget.support, budget.supportPlanned));
  const triage = triageIncoming({ ...inc, hours: Number(inc.hours.replace(',', '.')) || 0, bufferLeft });

  const close = () => {
    const issue = closeDayIssue(plan, date, results);
    if (issue) return onError?.(issue);
    onChange?.((p) => closeDay(p, date, results, { badNews, evidenceLink: evidence }, new Date().toISOString()));
  };
  const next = nextWorkDay(plan, date);
  const rate = dayRate(day);
  const criticalMissed = day.closedAt && day.results.some((r) => r.status !== 'DONE' && plan.tasks.find((t) => t.id === r.taskId)?.critical);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {dates.map((d) => {
          const r = dayRate(plan.days[d]);
          return (
            <button
              key={d} type="button" onClick={() => setDate(d)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${d === date ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
            >
              {dayLabel(d, plan.weekStart)}{d === today ? ' · hôm nay' : ''}
              {plan.days[d]?.closedAt && <span className={`ml-1.5 rounded px-1 text-[10px] ${r !== null && r < DAY_RATE_THRESHOLD ? 'bg-red-200 text-red-800' : 'bg-emerald-200 text-emerald-800'}`}>{percent(r)}</span>}
            </button>
          );
        })}
      </div>

      <Card title={`Kế hoạch ngày ${dayLabel(date, plan.weekStart)}`} hint="Quy tắc 60–20–20: 60% việc kế hoạch, 20% dự phòng cho phát sinh, 20% việc bổ trợ (email, phối hợp, họp ngắn).">
        {budget.capacity === 0 ? (
          <p className="text-xs text-slate-500">Ngày này không có quỹ giờ. Đặt quỹ giờ ở thẻ Kế hoạch tuần nếu có làm.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            <LoadBar value={budget.planned} limit={budget.plan} capacity={budget.plan} label="60% việc kế hoạch (Nhóm 1, 2)" />
            <LoadBar value={budget.supportPlanned} limit={budget.support} capacity={budget.support} label="20% việc bổ trợ (Nhóm 3)" />
            <div className="text-[11px] text-slate-600">20% dự phòng: <b>{fmtHours(budget.buffer)}</b>. Còn trống cho phát sinh: <b>{fmtHours(bufferLeft)}</b></div>
          </div>
        )}
        <div className="mt-3">
          <label className="text-[11px] font-semibold text-slate-600">Mục tiêu chính trong ngày</label>
          {readOnly ? <p className="text-xs text-slate-800">{day.mainGoal || '—'}</p> : (
            <input className={field} value={day.mainGoal} onChange={(e) => setDay({ mainGoal: e.target.value.slice(0, 300) })} placeholder="Một câu: hôm nay bàn giao được gì" />
          )}
        </div>
      </Card>

      <Card
        title="Lịch theo khung giờ"
        hint="Khối 60 đến 90 phút, mỗi khối một đầu việc và một đầu ra. Có khối check-in nút thắt 15 đến 30 phút và một khối đệm buổi chiều."
        right={!readOnly && (
          <div className="flex gap-1.5">
            <button type="button" className={btnGhost} onClick={() => setBlocks(() => suggestBlocks(plan, date))}><Wand2 className="h-3.5 w-3.5" />Tạo lịch mẫu</button>
            <button type="button" className={btnGhost} onClick={() => setBlocks((b) => [...b, { id: shortId('b'), start: '', end: '', title: '', kind: 'PLAN', taskId: '' }])}><Plus className="h-3.5 w-3.5" />Thêm khối</button>
          </div>
        )}
      >
        {day.blocks.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">{readOnly ? 'Chưa lập lịch ngày.' : 'Bấm "Tạo lịch mẫu" để xếp sẵn khung giờ theo các việc của ngày.'}</p>
        ) : (
          <ul className="space-y-1.5">
            {day.blocks.map((b) => (
              <li key={b.id} className={`grid items-center gap-2 rounded-lg border border-l-4 border-slate-200 p-2 sm:grid-cols-12 ${KIND_STYLE[b.kind]}`}>
                {readOnly ? (
                  <>
                    <span className="text-xs font-semibold text-slate-700 sm:col-span-2">{b.start}–{b.end}</span>
                    <span className="text-[11px] text-slate-500 sm:col-span-2">{BLOCK_LABELS[b.kind]}</span>
                    <span className="text-xs text-slate-800 sm:col-span-8">{b.title}</span>
                  </>
                ) : (
                  <>
                    <div className="flex gap-1 sm:col-span-3">
                      <input type="time" className={field} value={b.start} aria-label="Bắt đầu" onChange={(e) => setBlocks((bs) => bs.map((x) => (x.id === b.id ? { ...x, start: e.target.value } : x)))} />
                      <input type="time" className={field} value={b.end} aria-label="Kết thúc" onChange={(e) => setBlocks((bs) => bs.map((x) => (x.id === b.id ? { ...x, end: e.target.value } : x)))} />
                    </div>
                    <select className={`${field} sm:col-span-2`} value={b.kind} onChange={(e) => setBlocks((bs) => bs.map((x) => (x.id === b.id ? { ...x, kind: e.target.value as BlockKind } : x)))}>
                      {KINDS.map((k) => <option key={k} value={k}>{BLOCK_LABELS[k]}</option>)}
                    </select>
                    <input className={`${field} sm:col-span-6`} value={b.title} placeholder="Đầu việc và đầu ra của khối" onChange={(e) => setBlocks((bs) => bs.map((x) => (x.id === b.id ? { ...x, title: e.target.value.slice(0, 300) } : x)))} />
                    <button type="button" className={`${btnGhost} justify-center px-2 sm:col-span-1`} aria-label="Xóa khối" onClick={() => setBlocks((bs) => bs.filter((x) => x.id !== b.id))}><Trash2 className="h-3.5 w-3.5" /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {!readOnly && !day.closedAt && (
        <Card title="Có việc phát sinh" hint="Bốn câu hỏi trước khi nhận thêm việc. Không âm thầm nhận việc rồi làm quá giờ.">
          <div className="grid gap-2 md:grid-cols-12">
            <input className={`${field} md:col-span-5`} placeholder="Việc phát sinh" value={inc.title} onChange={(e) => setInc({ ...inc, title: e.target.value })} />
            <label className="flex items-center gap-1 text-xs md:col-span-2"><input type="checkbox" checked={inc.urgent} onChange={(e) => setInc({ ...inc, urgent: e.target.checked })} />Khẩn cấp</label>
            <label className="flex items-center gap-1 text-xs md:col-span-2"><input type="checkbox" checked={inc.important} onChange={(e) => setInc({ ...inc, important: e.target.checked })} />Quan trọng</label>
            <label className="flex items-center gap-1 text-xs md:col-span-2"><input type="checkbox" checked={inc.under2Min} onChange={(e) => setInc({ ...inc, under2Min: e.target.checked })} />Dưới 2 phút</label>
            <label className="flex items-center gap-1 text-xs md:col-span-1">Giờ<input className={field} inputMode="decimal" value={inc.hours} onChange={(e) => setInc({ ...inc, hours: e.target.value })} /></label>
          </div>
          <div className={`mt-2 rounded-lg px-3 py-2 text-xs ${triage.decision === 'TRADE_OFF' ? 'bg-red-50 text-red-800' : triage.decision === 'NEGOTIATE' ? 'bg-slate-100 text-slate-700' : 'bg-emerald-50 text-emerald-800'}`}>
            {triage.text}
          </div>
          {(triage.decision === 'BUFFER' || triage.decision === 'TRADE_OFF') && (
            <button
              type="button" className={`${btnGhost} mt-2`}
              onClick={() => {
                if (!inc.title.trim()) return onError?.('Nhập tên việc phát sinh.');
                const task = newTask({ title: inc.title, group: 1, estimate: Number(inc.hours.replace(',', '.')) || 1, day: date, doneCriteria: triage.decision === 'TRADE_OFF' ? 'Phát sinh vượt dự phòng: đã trao đổi đánh đổi với quản lý' : 'Phát sinh trong quỹ dự phòng' });
                onChange?.((p) => ({ ...p, tasks: [...p.tasks, task] }));
                setInc({ ...inc, title: '' });
              }}
            >
              <Plus className="h-3.5 w-3.5" />Thêm vào việc hôm nay
            </button>
          )}
        </Card>
      )}

      <Card
        title="Đánh giá cuối ngày"
        hint="10 phút cuối ngày: đối chiếu theo kết quả. Việc chưa xong ghi một dòng lý do và tự chuyển sang ngày làm việc kế tiếp."
        right={day.closedAt && !readOnly && (
          <button type="button" className={btnGhost} onClick={() => onChange?.((p) => reopenDay(p, date, new Date().toISOString()))}><RotateCcw className="h-3.5 w-3.5" />Mở lại để sửa</button>
        )}
      >
        {day.closedAt ? (
          <div className="space-y-2">
            <p className="text-xs text-slate-600">
              Đã chốt lúc {fmtTime(day.closedAt)}. Tỷ lệ hoàn thành:{' '}
              <b className={rate !== null && rate < DAY_RATE_THRESHOLD ? 'text-red-600' : 'text-emerald-700'}>{percent(rate)}</b>
            </p>
            {criticalMissed && <p className="rounded-lg bg-red-50 px-3 py-1.5 text-xs text-red-800">Có hạng mục ⭐ chưa xong. Báo quản lý ngay bằng lời, không chờ báo cáo tuần.</p>}
            <table className="w-full text-xs">
              <thead><tr className="text-left text-[11px] uppercase text-slate-500"><th className="py-1">Đầu việc</th><th>KH</th><th>Kết quả</th><th>Lý do / chuyển tiếp</th></tr></thead>
              <tbody>
                {day.results.map((r) => (
                  <tr key={r.taskId} className="border-t border-slate-100">
                    <td className="py-1.5 pr-2">{r.title}</td>
                    <td className="pr-2">{fmtHours(r.hours)}</td>
                    <td className="pr-2">{RESULT_LABELS[r.status]}</td>
                    <td className="text-slate-600">{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {day.badNews && <p className="text-xs"><b>Tin xấu / rủi ro mới:</b> {day.badNews}</p>}
            {day.evidenceLink && <p className="text-xs"><b>Ảnh, video hiện trường:</b> <SafeLink href={day.evidenceLink} /></p>}
          </div>
        ) : readOnly ? (
          <p className="text-xs text-slate-500">Chưa chốt ngày.</p>
        ) : openToday.length === 0 ? (
          <p className="text-xs text-slate-500">Không còn việc kế hoạch nào của ngày này. Xếp việc ở thẻ Kế hoạch tuần.</p>
        ) : (
          <div className="space-y-2">
            {openToday.map((t) => {
              const r = results[t.id];
              return (
                <div key={t.id} className="grid items-center gap-2 border-b border-slate-100 pb-2 md:grid-cols-12">
                  <div className="text-xs md:col-span-4">
                    {t.critical && <span className="mr-1 text-amber-500">⭐</span>}{t.title}
                    <span className="ml-1 text-[10px] text-slate-400">{fmtHours(t.estimate)}</span>
                  </div>
                  <div className="flex gap-1 md:col-span-4">
                    {RESULTS.map((s) => (
                      <button
                        key={s} type="button"
                        className={`rounded-md border px-2 py-1 text-[11px] ${r?.status === s ? (s === 'DONE' ? 'border-emerald-600 bg-emerald-600 text-white' : s === 'PARTIAL' ? 'border-amber-500 bg-amber-500 text-white' : 'border-red-600 bg-red-600 text-white') : 'border-slate-300 bg-white text-slate-700'}`}
                        onClick={() => setResults({ ...results, [t.id]: { status: s, reason: r?.reason || '' } })}
                      >
                        {RESULT_LABELS[s]}
                      </button>
                    ))}
                  </div>
                  {r && r.status !== 'DONE' && (
                    <input className={`${field} md:col-span-4`} placeholder="Một dòng lý do" value={r.reason} onChange={(e) => setResults({ ...results, [t.id]: { ...r, reason: e.target.value } })} />
                  )}
                </div>
              );
            })}
            <textarea className={field} rows={2} placeholder="Tin xấu / rủi ro mới phát hiện (nếu có)" value={badNews} onChange={(e) => setBadNews(e.target.value)} />
            <input className={field} placeholder="Đường dẫn ảnh, video hiện trường (nếu có)" value={evidence} onChange={(e) => setEvidence(e.target.value)} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-600">
                Tỷ lệ dự kiến: <b className={preview !== null && preview < DAY_RATE_THRESHOLD ? 'text-red-600' : 'text-emerald-700'}>{percent(preview)}</b>
                {next ? ` · Việc chưa xong chuyển sang ${dayLabel(next, plan.weekStart)}` : ' · Ngày cuối tuần: việc chưa xong đưa vào báo cáo tuần'}
              </span>
              <button type="button" className={btnPrimary} onClick={close}><CheckCircle2 className="h-3.5 w-3.5" />Chốt ngày {fmtDate(date)}</button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};
