import React, { useState } from 'react';
import { CheckCheck, Plus, Star } from 'lucide-react';
import {
  bottleneckAlerts,
  checkIn,
  MAX_BOTTLENECKS,
  newBottleneck,
  RISK_LABELS,
  type Bottleneck,
  type RiskLevel,
} from '../../../utils/workPlan';
import { btnGhost, btnPrimary, Card, field, fmtDate, RISK_SHORT, RISK_STYLE, Warnings } from './parts';

interface Props {
  rows: Bottleneck[];
  today: string;
  readOnly?: boolean;
  onChange?: (fn: (rows: Bottleneck[]) => Bottleneck[]) => void;
  onError?: (m: string) => void;
}

const LEVELS: RiskLevel[] = ['XANH', 'VANG', 'DO'];

/** BM-05: sổ theo dõi nút thắt và hạng mục sống còn, cập nhật hằng ngày trong khối check-in. */
export const BottleneckTab: React.FC<Props> = ({ rows, today, readOnly, onChange, onError }) => {
  const [form, setForm] = useState({ project: '', item: '', critical: false, contact: '', dueDate: '', status: 'XANH' as RiskLevel });
  const [showClosed, setShowClosed] = useState(false);
  const edit = (id: string, patch: Partial<Bottleneck>) => onChange?.((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const add = () => {
    if (!form.project.trim() || !form.item.trim()) return onError?.('Nhập dự án và nút thắt hiện tại.');
    if (rows.length >= MAX_BOTTLENECKS) return onError?.(`Sổ tối đa ${MAX_BOTTLENECKS} dòng. Xóa bớt dòng đã đóng.`);
    onChange?.((rs) => [...rs, newBottleneck({ ...form, lastCheckIn: today })]);
    setForm({ ...form, item: '', contact: '', dueDate: '', critical: false, status: 'XANH' });
  };
  const shown = rows.filter((r) => r.closed === showClosed);

  return (
    <div className="space-y-4">
      {!readOnly && <Warnings items={bottleneckAlerts(rows, today)} />}
      {!readOnly && (
        <Card title="Thêm nút thắt" hint="Mỗi dự án đang phụ trách phải có ít nhất một dòng. Gọi tên người hoặc việc đang là nút thắt, thống nhất ngày hoàn thành.">
          <div className="grid gap-2 md:grid-cols-12">
            <input className={`${field} md:col-span-2`} placeholder="Dự án" value={form.project} onChange={(e) => setForm({ ...form, project: e.target.value })} />
            <input className={`${field} md:col-span-4`} placeholder="Nút thắt / hạng mục hiện tại" value={form.item} onChange={(e) => setForm({ ...form, item: e.target.value })} />
            <input className={`${field} md:col-span-2`} placeholder="Đầu mối phụ trách" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} />
            <input type="date" className={`${field} md:col-span-2`} aria-label="Hạn cam kết" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            <label className="flex items-center gap-1 text-xs font-semibold text-amber-700 md:col-span-1"><input type="checkbox" checked={form.critical} onChange={(e) => setForm({ ...form, critical: e.target.checked })} />⭐</label>
            <button type="button" className={`${btnPrimary} justify-center md:col-span-1`} onClick={add}><Plus className="h-3.5 w-3.5" />Thêm</button>
          </div>
        </Card>
      )}

      <Card
        title={showClosed ? 'Nút thắt đã xử lý xong' : `Sổ nút thắt (${rows.filter((r) => !r.closed).length} đang theo dõi)`}
        hint="Xanh: đúng tiến độ. Vàng: có dấu hiệu, tăng tần suất check-in. Đỏ: báo quản lý ngay bằng lời."
        right={<button type="button" className={btnGhost} onClick={() => setShowClosed(!showClosed)}>{showClosed ? 'Xem đang theo dõi' : 'Xem đã đóng'}</button>}
      >
        {shown.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">{showClosed ? 'Chưa có dòng nào đã đóng.' : 'Chưa có nút thắt nào.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2 pr-2">Dự án</th><th className="pr-2">Nút thắt / ⭐</th><th className="pr-2">Đầu mối</th>
                  <th className="pr-2">Hạn cam kết</th><th className="pr-2">Check-in gần nhất</th><th className="pr-2">Rủi ro</th><th className="pr-2">Ghi chú</th>
                  {!readOnly && <th />}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 align-top">
                    <td className="py-2 pr-2 font-semibold text-slate-800">{r.project}</td>
                    <td className="py-2 pr-2">{r.critical && <Star className="mr-1 inline h-3.5 w-3.5 text-amber-500" fill="currentColor" />}{r.item}</td>
                    <td className="py-2 pr-2">{r.contact}</td>
                    <td className={`py-2 pr-2 ${r.dueDate && r.dueDate < today && !r.closed ? 'font-semibold text-red-600' : ''}`}>{fmtDate(r.dueDate)}</td>
                    <td className={`py-2 pr-2 ${r.lastCheckIn !== today && !r.closed ? 'text-amber-700' : 'text-slate-600'}`}>{fmtDate(r.lastCheckIn) || 'Chưa'}</td>
                    <td className="py-2 pr-2">
                      {readOnly ? <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${RISK_STYLE[r.status]}`}>{RISK_SHORT[r.status]}</span> : (
                        <select className={`${field} ${RISK_STYLE[r.status]}`} value={r.status} title={RISK_LABELS[r.status]} onChange={(e) => edit(r.id, { status: e.target.value as RiskLevel, lastCheckIn: today })}>
                          {LEVELS.map((l) => <option key={l} value={l}>{RISK_SHORT[l]}</option>)}
                        </select>
                      )}
                    </td>
                    <td className="py-2 pr-2">
                      {readOnly ? r.note : <input className={field} value={r.note} placeholder="Tiến độ, bằng chứng ảnh" onChange={(e) => edit(r.id, { note: e.target.value.slice(0, 500) })} />}
                    </td>
                    {!readOnly && (
                      <td className="space-y-1 py-2">
                        {!r.closed && (
                          <button type="button" className={`${btnGhost} w-full justify-center whitespace-nowrap`} onClick={() => onChange?.((rs) => checkIn(rs, r.id, today))}>
                            <CheckCheck className="h-3.5 w-3.5" />Check-in
                          </button>
                        )}
                        <button type="button" className="block w-full text-center text-[10px] text-slate-500 hover:underline" onClick={() => edit(r.id, { closed: !r.closed })}>
                          {r.closed ? 'Mở lại' : 'Đã xử lý xong'}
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
