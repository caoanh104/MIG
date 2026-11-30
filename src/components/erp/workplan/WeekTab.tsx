import React, { useState } from 'react';
import { Plus, Star, Trash2 } from 'lucide-react';
import {
  dayLabel,
  hoursOf,
  MAX_TASKS,
  newTask,
  plannedHours,
  PLAN_LOAD_LIMIT,
  PRIORITY_HINTS,
  PRIORITY_LABELS,
  roundEstimate,
  WEEKDAY_LABELS,
  weekCapacity,
  weekDates,
  type PlanTask,
  type PriorityGroup,
  type WeekPlan,
} from '../../../utils/workPlan';
import { btnGhost, btnPrimary, Card, field, fmtDate, LoadBar, StatusBadge } from './parts';

interface Props {
  plan: WeekPlan;
  readOnly?: boolean;
  onChange?: (fn: (p: WeekPlan) => WeekPlan) => void;
  onError?: (m: string) => void;
}

const GROUPS: PriorityGroup[] = [1, 2, 3, 4];

/** BM-01: kế hoạch công việc tuần. */
export const WeekTab: React.FC<Props> = ({ plan, readOnly, onChange, onError }) => {
  const dates = weekDates(plan.weekStart);
  const [form, setForm] = useState({ title: '', doneCriteria: '', group: 2 as PriorityGroup, estimate: '1', day: '', critical: false, backupPlan: '' });
  const edit = (id: string, patch: Partial<PlanTask>) => onChange?.((p) => ({ ...p, tasks: p.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));

  const add = () => {
    if (!form.title.trim()) return onError?.('Nhập đầu ra cần đạt.');
    if (form.critical && !form.backupPlan.trim()) return onError?.('Hạng mục ⭐ bắt buộc có phương án dự phòng.');
    if (plan.tasks.length >= MAX_TASKS) return onError?.(`Mỗi tuần tối đa ${MAX_TASKS} việc.`);
    const task = newTask({ ...form, estimate: Number(form.estimate.replace(',', '.')) });
    onChange?.((p) => ({ ...p, tasks: [...p.tasks, task] }));
    setForm({ ...form, title: '', doneCriteria: '', group: 2, critical: false, backupPlan: '' });
  };

  const cap = weekCapacity(plan);
  return (
    <div className="space-y-4">
      <Card title="Quỹ giờ trong tuần" hint="Giờ làm việc thực của từng ngày. Tổng giờ kế hoạch không vượt 80% quỹ giờ, phần còn lại để dành cho việc phát sinh.">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {dates.map((d, i) => (
            <div key={d} className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">{dayLabel(d, plan.weekStart)}</label>
              {readOnly ? (
                <div className="text-xs text-slate-700">{plan.dayHours[i]} giờ</div>
              ) : (
                <input
                  type="number" min={0} max={16} step={0.5} className={field} value={plan.dayHours[i]}
                  aria-label={`Quỹ giờ ${WEEKDAY_LABELS[i]}`}
                  onChange={(e) => {
                    const v = Math.max(0, Math.min(16, Number(e.target.value) || 0));
                    onChange?.((p) => ({ ...p, dayHours: p.dayHours.map((h, j) => (j === i ? v : h)) }));
                  }}
                />
              )}
              <LoadBar value={plannedHours(plan.tasks, d)} limit={hoursOf(plan, d) * PLAN_LOAD_LIMIT} capacity={hoursOf(plan, d)} label="Đã xếp" />
            </div>
          ))}
        </div>
        <div className="mt-3">
          <LoadBar value={plannedHours(plan.tasks)} limit={cap * PLAN_LOAD_LIMIT} capacity={cap} label="Cả tuần (vạch đứng là mốc 80%)" />
        </div>
      </Card>

      {!readOnly && (
        <Card title="Thêm việc" hint="Viết dưới dạng kết quả đầu ra, ví dụ: Hoàn thành datasheet bản tiếng Anh. Ước lượng theo bước 0,5 giờ, đã nhân hệ số 1,3 đến 1,5 cho gián đoạn.">
          <div className="grid gap-2 md:grid-cols-12">
            <input className={`${field} md:col-span-5`} placeholder="Đầu ra cần đạt" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <input className={`${field} md:col-span-4`} placeholder="Thế nào là xong" value={form.doneCriteria} onChange={(e) => setForm({ ...form, doneCriteria: e.target.value })} />
            <select className={`${field} md:col-span-3`} value={form.group} onChange={(e) => setForm({ ...form, group: Number(e.target.value) as PriorityGroup })} title={PRIORITY_HINTS[form.group]}>
              {GROUPS.map((g) => <option key={g} value={g}>{PRIORITY_LABELS[g]}</option>)}
            </select>
            <label className="flex items-center gap-1 text-xs text-slate-600 md:col-span-2">
              Giờ
              <input className={field} inputMode="decimal" value={form.estimate} onChange={(e) => setForm({ ...form, estimate: e.target.value })} />
            </label>
            <select className={`${field} md:col-span-2`} value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })}>
              <option value="">Chưa xếp ngày</option>
              {dates.map((d) => <option key={d} value={d}>{dayLabel(d, plan.weekStart)}</option>)}
            </select>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 md:col-span-2">
              <input type="checkbox" checked={form.critical} onChange={(e) => setForm({ ...form, critical: e.target.checked })} />
              ⭐ Sống còn
            </label>
            <input
              className={`${field} md:col-span-5`} placeholder={form.critical ? 'Phương án dự phòng (bắt buộc với ⭐)' : 'Phương án dự phòng'}
              value={form.backupPlan} onChange={(e) => setForm({ ...form, backupPlan: e.target.value })}
            />
            <button type="button" className={`${btnPrimary} justify-center md:col-span-1`} onClick={add}><Plus className="h-3.5 w-3.5" />Thêm</button>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">{PRIORITY_HINTS[form.group]}</p>
        </Card>
      )}

      <Card title={`Kế hoạch tuần (${plan.tasks.length} việc)`} hint="⭐ là hạng mục sống còn: có phương án dự phòng và kiểm tra hằng ngày. Tuần chỉ nên có 1 đến 3 hạng mục ⭐.">
        {plan.tasks.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">Chưa có việc nào. Bắt đầu từ 3 đến 5 mục tiêu kết quả của tuần.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2 pr-2">#</th>
                  <th className="pr-2">Công việc (đầu ra)</th>
                  <th className="pr-2 text-center">⭐</th>
                  <th className="pr-2">Nhóm</th>
                  <th className="pr-2">Giờ</th>
                  <th className="pr-2">Ngày</th>
                  <th className="pr-2">Phương án dự phòng</th>
                  <th className="pr-2">Trạng thái</th>
                  {!readOnly && <th />}
                </tr>
              </thead>
              <tbody>
                {plan.tasks.map((t, i) => (
                  <tr key={t.id} className={`border-b border-slate-100 align-top ${t.group === 4 ? 'opacity-60' : ''}`}>
                    <td className="py-2 pr-2 text-slate-400">{i + 1}</td>
                    <td className="py-2 pr-2">
                      {readOnly ? <div className="font-medium text-slate-800">{t.title}</div> : (
                        <input className={field} value={t.title} onChange={(e) => edit(t.id, { title: e.target.value.slice(0, 300) })} aria-label="Đầu ra" />
                      )}
                      {readOnly ? (t.doneCriteria && <div className="mt-0.5 text-[11px] text-slate-500">Xong khi: {t.doneCriteria}</div>) : (
                        <input className={`${field} mt-1 text-[11px]`} placeholder="Thế nào là xong" value={t.doneCriteria} onChange={(e) => edit(t.id, { doneCriteria: e.target.value.slice(0, 500) })} />
                      )}
                      {t.carriedFrom && <div className="mt-0.5 text-[10px] text-amber-700">Chuyển từ {fmtDate(t.carriedFrom)}{t.reason ? `: ${t.reason}` : ''}</div>}
                    </td>
                    <td className="py-2 pr-2 text-center">
                      <button
                        type="button" disabled={readOnly} aria-label="Đánh dấu sống còn"
                        className={t.critical ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'}
                        onClick={() => edit(t.id, { critical: !t.critical })}
                      >
                        <Star className="h-4 w-4" fill={t.critical ? 'currentColor' : 'none'} />
                      </button>
                    </td>
                    <td className="w-44 py-2 pr-2">
                      {readOnly ? PRIORITY_LABELS[t.group] : (
                        <select className={field} value={t.group} onChange={(e) => edit(t.id, { group: Number(e.target.value) as PriorityGroup })}>
                          {GROUPS.map((g) => <option key={g} value={g}>{PRIORITY_LABELS[g]}</option>)}
                        </select>
                      )}
                    </td>
                    <td className="w-16 py-2 pr-2">
                      {readOnly ? t.estimate : (
                        <input
                          type="number" min={0.5} max={40} step={0.5} className={field} value={t.estimate}
                          onChange={(e) => edit(t.id, { estimate: roundEstimate(Number(e.target.value)) })}
                        />
                      )}
                    </td>
                    <td className="w-32 py-2 pr-2">
                      {readOnly ? (t.day ? dayLabel(t.day, plan.weekStart) : 'Chưa xếp') : (
                        <select className={field} value={t.day} onChange={(e) => edit(t.id, { day: e.target.value })}>
                          <option value="">Chưa xếp</option>
                          {dates.map((d) => <option key={d} value={d}>{dayLabel(d, plan.weekStart)}</option>)}
                        </select>
                      )}
                    </td>
                    <td className="py-2 pr-2">
                      {readOnly ? (t.backupPlan || (t.critical ? <span className="text-red-600">Chưa có</span> : '')) : (
                        <input
                          className={`${field} ${t.critical && !t.backupPlan.trim() ? 'border-red-400' : ''}`} value={t.backupPlan}
                          placeholder={t.critical ? 'Bắt buộc với ⭐' : ''} onChange={(e) => edit(t.id, { backupPlan: e.target.value.slice(0, 500) })}
                        />
                      )}
                    </td>
                    <td className="py-2 pr-2">
                      <StatusBadge status={t.status} />
                      {!readOnly && t.status !== 'OPEN' && (
                        <button type="button" className="mt-1 block text-[10px] text-indigo-600 hover:underline" onClick={() => edit(t.id, { status: 'OPEN' })}>Mở lại</button>
                      )}
                    </td>
                    {!readOnly && (
                      <td className="py-2">
                        <button type="button" className={`${btnGhost} px-2`} aria-label="Xóa việc" onClick={() => onChange?.((p) => ({ ...p, tasks: p.tasks.filter((x) => x.id !== t.id) }))}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};
