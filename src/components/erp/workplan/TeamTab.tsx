import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, MessageSquare } from 'lucide-react';
import { saveManagerReview, subscribeTeam } from '../../../lib/workPlanApi';
import { DOC_DEPARTMENTS } from '../../../utils/docControl';
import {
  isPlanBoard,
  percent,
  DAY_RATE_THRESHOLD,
  teamSummary,
  type BottleneckBook,
  type PlanViewer,
  type TeamRow,
  type WeekPlan,
} from '../../../utils/workPlan';
import type { ERPUserAccount } from '../../../types/erp';
import { activeExtraDepartments } from '../../../utils/extraDepartments';
import { BottleneckTab } from './BottleneckTab';
import { DayTab } from './DayTab';
import { btnGhost, btnPrimary, Card, field, fmtHours, fmtTime } from './parts';
import { ReportTab } from './ReportTab';
import { WeekTab } from './WeekTab';

interface Props {
  viewer: PlanViewer & { fullName?: string };
  uid: string;
  weekId: string;
  today: string;
  accounts: ERPUserAccount[];
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const deptLabel = (code: string) => DOC_DEPARTMENTS.find((d) => d.code === code)?.label || code || '—';

/** Trưởng phòng xem phòng mình, Ban TGĐ xem cả công ty; chỉ ghi nhận xét. */
export const TeamTab: React.FC<Props> = ({ viewer, uid, weekId, today, accounts, onShowToast }) => {
  const [plans, setPlans] = useState<WeekPlan[]>([]);
  const [books, setBooks] = useState<BottleneckBook[]>([]);
  const [error, setError] = useState('');
  const [openUid, setOpenUid] = useState<string | null>(null);
  const [view, setView] = useState<'week' | 'day' | 'bottleneck' | 'report'>('report');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setError('');
    return subscribeTeam(viewer, weekId, (p, b) => { setPlans(p); setBooks(b); }, setError);
  }, [viewer, weekId]);

  const rows = useMemo(() => teamSummary(plans, books, today), [plans, books, today]);
  const board = isPlanBoard(viewer);
  const missing = useMemo(() => {
    const emails = new Set(plans.map((p) => (p.ownerEmail || '').toLowerCase()));
    return accounts.filter((a) => a.status === 'ACTIVE' && (a.accountKind || 'STAFF') === 'STAFF' &&
      (board || ((a.departmentCode === viewer.departmentCode || activeExtraDepartments(a).includes(viewer.departmentCode || '')) && (viewer.entity === 'ALL' || a.entity === viewer.entity || a.entity === 'ALL'))) &&
      !emails.has((a.email || '').toLowerCase()));
  }, [accounts, plans, board, viewer]);

  const open = rows.find((r) => r.ownerUid === openUid) || null;
  useEffect(() => { setNote(open?.plan?.review.note || ''); }, [openUid, open?.plan?.review.at]); // eslint-disable-line react-hooks/exhaustive-deps

  if (open) return <Detail row={open} book={books.find((b) => b.ownerUid === open.ownerUid) || null} view={view} setView={setView} today={today} note={note} setNote={setNote} busy={busy} onBack={() => setOpenUid(null)}
    onSave={async () => {
      if (!open.plan) return;
      setBusy(true);
      try {
        await saveManagerReview(open.plan.id, { note: note.trim().slice(0, 2000), by: (viewer.fullName || 'Quản lý').slice(0, 120), byUid: uid, at: new Date().toISOString() });
        onShowToast('Đã lưu nhận xét.', 'success');
      } catch {
        onShowToast('Không lưu được nhận xét.', 'error');
      } finally {
        setBusy(false);
      }
    }} />;

  return (
    <div className="space-y-4">
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      <Card title={board ? 'Kế hoạch tuần cả công ty' : `Kế hoạch tuần phòng ${deptLabel(viewer.departmentCode || '')}`} hint="Bấm vào một người để xem chi tiết và ghi nhận xét. Ngưỡng cảnh báo: tỷ lệ ngày dưới 85%, nút thắt đỏ.">
        {rows.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">Tuần này chưa ai lập kế hoạch.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2 pr-2">Nhân sự</th>{board && <th className="pr-2">Phòng</th>}<th className="pr-2">Việc (⭐)</th><th className="pr-2">Giờ KH / quỹ</th>
                  <th className="pr-2">Hoàn thành tuần</th><th className="pr-2">Ngày dưới 85%</th><th className="pr-2">Nút thắt đỏ</th><th className="pr-2">Chưa check-in</th>
                  <th className="pr-2">Báo cáo</th><th className="pr-2">Nhận xét</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.ownerUid} className="cursor-pointer border-b border-slate-100 hover:bg-indigo-50/50" onClick={() => setOpenUid(r.ownerUid)}>
                    <td className="py-2 pr-2 font-semibold text-slate-800">{r.ownerName}<span data-export-skip className="ml-1 text-[10px] font-normal text-slate-400">{r.entity}</span></td>
                    {board && <td className="pr-2">{deptLabel(r.departmentCode)}</td>}
                    <td className="pr-2">{r.plan ? `${r.tasks} (${r.stars})` : '—'}</td>
                    <td className={`pr-2 ${r.capacity && r.hours > r.capacity * 0.8 ? 'text-red-600' : ''}`}>{r.plan ? `${fmtHours(r.hours)} / ${fmtHours(r.capacity)}` : '—'}</td>
                    <td className={`pr-2 font-semibold ${r.rate !== null && r.rate < DAY_RATE_THRESHOLD ? 'text-amber-700' : 'text-emerald-700'}`}>{percent(r.rate)}</td>
                    <td className={`pr-2 ${r.lowDays >= 2 ? 'font-semibold text-red-600' : ''}`}>{r.plan ? r.lowDays : '—'}</td>
                    <td className={`pr-2 ${r.redRows ? 'font-semibold text-red-600' : ''}`}>{r.redRows}</td>
                    <td className="pr-2">{r.staleRows}</td>
                    <td className="pr-2">{r.reported ? <span className="text-emerald-700">Đã gửi</span> : <span className="text-slate-400">Chưa</span>}</td>
                    <td className="pr-2">{r.reviewed ? 'Đã nhận xét' : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {missing.length > 0 && (
        <Card title={`Chưa lập kế hoạch tuần này (${missing.length})`}>
          <p className="text-xs leading-relaxed text-slate-700">{missing.slice(0, 80).map((a) => a.fullName).join(', ')}{missing.length > 80 ? '…' : ''}</p>
        </Card>
      )}
    </div>
  );
};

const Detail: React.FC<{
  row: TeamRow;
  book: BottleneckBook | null;
  view: 'week' | 'day' | 'bottleneck' | 'report';
  setView: (v: 'week' | 'day' | 'bottleneck' | 'report') => void;
  today: string;
  note: string;
  setNote: (s: string) => void;
  busy: boolean;
  onBack: () => void;
  onSave: () => void;
}> = ({ row, book, view, setView, today, note, setNote, busy, onBack, onSave }) => {
  const tabs: Array<[typeof view, string]> = [['report', 'Báo cáo tuần'], ['week', 'Kế hoạch tuần'], ['day', 'Kế hoạch ngày'], ['bottleneck', 'Sổ nút thắt']];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btnGhost} onClick={onBack}><ArrowLeft className="h-3.5 w-3.5" />Danh sách</button>
        <h3 className="text-sm font-bold text-slate-800">{row.ownerName}</h3>
        <span className="text-xs text-slate-500">{deptLabel(row.departmentCode)} · {row.entity}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setView(k)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${view === k ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{label}</button>
        ))}
      </div>
      {view === 'bottleneck' ? (
        <BottleneckTab rows={book?.rows || []} today={today} readOnly />
      ) : !row.plan ? (
        <p className="text-xs text-slate-500">Tuần này người này chưa lập kế hoạch.</p>
      ) : view === 'week' ? <WeekTab plan={row.plan} readOnly /> : view === 'day' ? <DayTab plan={row.plan} today={today} readOnly /> : <ReportTab plan={row.plan} readOnly />}
      {row.plan && (
        <Card title="Nhận xét của quản lý" hint="Người lập kế hoạch thấy nhận xét này ở thẻ Báo cáo tuần.">
          <textarea className={field} rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ví dụ: Đã xem. Ưu tiên datasheet, hạng mục pin cần thêm nguồn dự phòng." />
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[11px] text-slate-500">{row.plan.review.at ? `Lần cuối: ${row.plan.review.by}, ${fmtTime(row.plan.review.at)}` : ''}</span>
            <button type="button" className={btnPrimary} disabled={busy} onClick={onSave}><MessageSquare className="h-3.5 w-3.5" />Lưu nhận xét</button>
          </div>
        </Card>
      )}
    </div>
  );
};
