import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CalendarDays, ChevronLeft, ChevronRight, ClipboardList, FileBarChart, ListTodo, Loader2, Target, Users } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { auth } from '../../../lib/firebase';
import { peekAssignIntent } from '../../../lib/workAssignApi';
import { fetchMyWeek, saveBottleneckBook, saveWeekPlan, subscribeMyBook, subscribeMyWeek } from '../../../lib/workPlanApi';
import {
  addDays,
  bottleneckAlerts,
  canSeeTeam,
  carryOver,
  dayLabel,
  isoWeekId,
  localDate,
  lowRateStreak,
  newBottleneckBook,
  newWeekPlan,
  percent,
  plannedHours,
  planWarnings,
  PRINCIPLES,
  weekCapacity,
  weekDates,
  weekRate,
  weekStartOf,
  type Bottleneck,
  type BottleneckBook,
  type PlanOwner,
  type WeekPlan,
} from '../../../utils/workPlan';
import { keepManagerReview } from '../../../utils/workPlanSave';
import { AssignTab } from './AssignTab';
import { BottleneckTab } from './BottleneckTab';
import { DayTab } from './DayTab';
import { btnGhost, btnPrimary, Card, fmtDate, fmtHours, Warnings } from './parts';
import { ReportTab } from './ReportTab';
import { TeamTab } from './TeamTab';
import { WeekTab } from './WeekTab';

interface Props {
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

type Tab = 'assign' | 'day' | 'week' | 'bottleneck' | 'report' | 'team';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Lưu tự động có chống ghi đè: ảnh chụp từ máy chủ chỉ thay bản nháp khi không còn sửa dở,
 * và lượt lưu xong chỉ xóa cờ "đang sửa" nếu người dùng không sửa thêm trong lúc lưu.
 */
function useAutosave<T extends { id: string; updatedAt: string }>(remote: T | null, save: (doc: T) => Promise<void>, onError: () => void, keep?: (draft: T, remote: T | null) => T) {
  const [draft, setDraft] = useState<T | null>(remote);
  const [state, setState] = useState<SaveState>('idle');
  const version = useRef(0);
  const saved = useRef(0);
  const latestRemote = useRef<T | null>(remote);
  // Bản mới nhất từ máy chủ theo từng tài liệu: lượt lưu của tuần cũ vẫn tìm đúng bản của tuần đó sau khi đã chuyển tuần.
  const remoteById = useRef(new Map<string, T>());
  useEffect(() => {
    latestRemote.current = remote;
    if (remote) remoteById.current.set(remote.id, remote);
    if (version.current === saved.current) setDraft(remote);
  }, [remote]);
  useEffect(() => {
    if (!draft || version.current === saved.current) return undefined;
    const v = version.current;
    const timer = window.setTimeout(async () => {
      setState('saving');
      try {
        // keep: mang theo phần chỉ người khác ghi được (nhận xét của quản lý) từ bản mới nhất trên máy chủ.
        await save({ ...(keep ? keep(draft, remoteById.current.get(draft.id) ?? null) : draft), updatedAt: new Date().toISOString() });
        if (version.current === v) {
          saved.current = v;
          // Đã chuyển sang tuần khác trong lúc chờ lưu: lấy lại bản của tuần đang xem.
          if (latestRemote.current && latestRemote.current.id !== draft.id) setDraft(latestRemote.current);
          // Cùng tài liệu: đưa phần người khác vừa ghi (nhận xét của quản lý) lên màn hình.
          else if (keep) setDraft((d) => (d && d.id === draft.id ? keep(d, remoteById.current.get(d.id) ?? null) : d));
        }
        setState('saved');
      } catch {
        setState('error');
        onError();
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps
  // Rời màn hình khi lượt lưu còn đang chờ 0,9 giây: lưu ngay, không bỏ phần vừa gõ hoặc báo cáo vừa gửi.
  const leave = useRef<() => void>(() => undefined);
  leave.current = () => {
    if (!draft || version.current === saved.current) return;
    saved.current = version.current;
    save({ ...(keep ? keep(draft, remoteById.current.get(draft.id) ?? null) : draft), updatedAt: new Date().toISOString() }).catch(onError);
  };
  useEffect(() => () => leave.current(), []);
  const update = useCallback((fn: (d: T) => T, seed?: T) => {
    version.current += 1;
    setDraft((d) => (d ? fn(d) : seed ? fn(seed) : d));
  }, []);
  return { draft, update, state };
}

const TABS: Array<{ key: Tab; label: string; icon: React.ElementType; form: string }> = [
  { key: 'assign', label: 'Giao việc', icon: ListTodo, form: '' },
  { key: 'day', label: 'Hôm nay', icon: CalendarDays, form: 'BM-02, BM-03' },
  { key: 'week', label: 'Kế hoạch tuần', icon: Target, form: 'BM-01' },
  { key: 'bottleneck', label: 'Sổ nút thắt', icon: ClipboardList, form: 'BM-05' },
  { key: 'report', label: 'Báo cáo tuần', icon: FileBarChart, form: 'BM-04' },
];

/** Kế hoạch công việc cá nhân theo HD-HC-KHCV-01: tuần, ngày, nhật ký, sổ nút thắt, báo cáo tuần. */
const WorkPlanPanel: React.FC<Props> = ({ onShowToast }) => {
  const { currentUser, userAccounts, tasks, employees, contracts } = useERP();
  const [assignIntent] = useState(peekAssignIntent);
  const uid = auth.currentUser?.uid || '';
  const today = localDate();
  const [anchor, setAnchor] = useState(today);
  const weekId = isoWeekId(anchor);
  const weekStart = weekStartOf(anchor);
  const [tab, setTab] = useState<Tab>(assignIntent ? 'assign' : 'day');
  const [remotePlan, setRemotePlan] = useState<WeekPlan | null>(null);
  const [remoteBook, setRemoteBook] = useState<BottleneckBook | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [showPrinciples, setShowPrinciples] = useState(false);
  const [creating, setCreating] = useState(false);

  const active = !!currentUser && currentUser.status === 'ACTIVE' && (currentUser.accountKind || 'STAFF') === 'STAFF';
  const owner: PlanOwner | null = useMemo(() => (active && uid ? {
    uid,
    name: currentUser!.fullName || 'Nhân sự',
    email: auth.currentUser?.email || currentUser!.email || '',
    departmentCode: currentUser!.departmentCode || '',
    entity: currentUser!.entity || 'MIG',
  } : null), [active, uid, currentUser]);

  useEffect(() => {
    setLoaded(false);
    setError('');
    return subscribeMyWeek(uid, weekId, (p) => { setRemotePlan(p); setLoaded(true); }, (m) => { setError(m); setLoaded(true); });
  }, [uid, weekId]);
  useEffect(() => subscribeMyBook(uid, setRemoteBook, setError), [uid]);

  const saveError = () => onShowToast('Chưa lưu được thay đổi. Kiểm tra mạng, thay đổi vẫn còn trên màn hình.', 'error');
  const week = useAutosave<WeekPlan>(remotePlan, saveWeekPlan, saveError, keepManagerReview);
  const book = useAutosave<BottleneckBook>(remoteBook, saveBottleneckBook, saveError);
  const plan = week.draft && week.draft.weekId === weekId ? week.draft : null;

  const startWeek = async (withCarry: boolean) => {
    if (!owner) return;
    setCreating(true);
    try {
      const fresh = newWeekPlan(owner, anchor, new Date().toISOString());
      if (withCarry) fresh.tasks = carryOver(await fetchMyWeek(uid, isoWeekId(addDays(weekStart, -7))));
      await saveWeekPlan(fresh);
      onShowToast(withCarry && fresh.tasks.length ? `Đã lập kế hoạch tuần, mang sang ${fresh.tasks.length} việc chưa xong.` : 'Đã lập kế hoạch tuần.', 'success');
      setTab('week');
    } catch {
      onShowToast('Không lập được kế hoạch tuần.', 'error');
    } finally {
      setCreating(false);
    }
  };
  const updateRows = (fn: (rows: Bottleneck[]) => Bottleneck[]) => {
    if (!owner) return;
    book.update((b) => ({ ...b, rows: fn(b.rows), ownerName: owner.name, departmentCode: owner.departmentCode, entity: owner.entity }), newBottleneckBook(owner, new Date().toISOString()));
  };
  // Phòng hoặc pháp nhân đổi thì lần lưu sau cập nhật theo hồ sơ (rules bắt khớp hồ sơ hiện tại).
  const updatePlan = (fn: (p: WeekPlan) => WeekPlan) => week.update((p) => (owner ? { ...fn(p), ownerName: owner.name, departmentCode: owner.departmentCode, entity: owner.entity } : fn(p)));

  if (!active || !owner) {
    return <div className="p-6 text-sm text-slate-500">Kế hoạch công việc dành cho nhân sự đang làm việc. Tài khoản của bạn chưa dùng được mục này.</div>;
  }

  const rows = book.draft?.rows || [];
  const alerts = [
    ...(plan ? planWarnings(plan).filter((w) => w.level === 'alert') : []),
    ...bottleneckAlerts(rows, today).filter((w) => w.level === 'alert'),
    ...(plan && lowRateStreak(plan).length ? [{ level: 'alert' as const, text: `Tỷ lệ hoàn thành ${lowRateStreak(plan).map((d) => dayLabel(d, plan.weekStart)).join(' và ')} đều dưới 85%. Chủ động trao đổi với quản lý ngay, không đợi cuối tuần.` }] : []),
  ];
  const dates = weekDates(weekStart);
  const tabs = canSeeTeam(currentUser) ? [...TABS, { key: 'team' as Tab, label: 'Nhóm của tôi', icon: Users, form: '' }] : TABS;
  const saveText = { idle: '', saving: 'Đang lưu…', saved: 'Đã lưu', error: 'Chưa lưu được' };
  const saving = week.state === 'saving' || book.state === 'saving' ? 'saving' : week.state === 'error' || book.state === 'error' ? 'error' : week.state === 'saved' || book.state === 'saved' ? 'saved' : 'idle';

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Kế hoạch & Giao việc</h2>
          <p className="text-xs text-slate-500">Giao việc và theo dõi việc được giao ở thẻ Giao việc. Kế hoạch cá nhân theo hướng dẫn HD-HC-KHCV-01: lập kế hoạch tuần, phân rã ra ngày, check-in nút thắt, đánh giá cuối ngày và báo cáo tuần.</p>
        </div>
        {tab !== 'assign' && <div className="flex items-center gap-1.5">
          <button type="button" className={btnGhost} aria-label="Tuần trước" onClick={() => setAnchor(addDays(weekStart, -7))}><ChevronLeft className="h-3.5 w-3.5" /></button>
          <div className="min-w-[170px] text-center text-xs">
            <div className="font-semibold text-slate-800">Tuần {weekId.split('-W')[1]}/{weekId.slice(0, 4)}</div>
            <div className="text-slate-500">{fmtDate(dates[0])} – {fmtDate(dates[5])}</div>
          </div>
          <button type="button" className={btnGhost} aria-label="Tuần sau" onClick={() => setAnchor(addDays(weekStart, 7))}><ChevronRight className="h-3.5 w-3.5" /></button>
          {weekStart !== weekStartOf(today) && <button type="button" className={btnGhost} onClick={() => setAnchor(today)}>Tuần này</button>}
        </div>}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
        {tabs.map((t) => (
          <button
            key={t.key} type="button" onClick={() => setTab(t.key)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${tab === t.key ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
          >
            <t.icon className="h-3.5 w-3.5" />{t.label}
            {t.form && <span className={`text-[10px] font-normal ${tab === t.key ? 'text-indigo-100' : 'text-slate-400'}`}>{t.form}</span>}
          </button>
        ))}
        <button type="button" className="ml-auto inline-flex items-center gap-1 text-xs text-indigo-700 hover:underline" onClick={() => setShowPrinciples(!showPrinciples)}>
          <BookOpen className="h-3.5 w-3.5" />12 nguyên tắc
        </button>
        {saving !== 'idle' && <span className={`text-[11px] ${saving === 'error' ? 'text-red-600' : 'text-slate-500'}`}>{saveText[saving]}</span>}
      </div>

      {showPrinciples && (
        <Card title="12 nguyên tắc văn hóa làm việc" hint="Không phải luật cứng: hiểu tinh thần và vận dụng theo tình huống. Toàn văn ở Văn thư & Lưu trữ, tài liệu HD-HC-KHCV-01.">
          <ol className="grid gap-x-6 gap-y-1 text-xs text-slate-700 md:grid-cols-2">
            {PRINCIPLES.map((p, i) => <li key={p}><b className="text-indigo-700">{String(i + 1).padStart(2, '0')}</b> {p}</li>)}
          </ol>
        </Card>
      )}

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

      {tab === 'assign' ? (
        <AssignTab contracts={contracts} user={currentUser!} authUid={uid} accounts={userAccounts} employees={employees} tasks={tasks} openForm={assignIntent === 'new'} onShowToast={onShowToast} />
      ) : tab === 'team' ? (
        <TeamTab viewer={currentUser!} uid={uid} weekId={weekId} today={today} accounts={userAccounts} onShowToast={onShowToast} />
      ) : tab === 'bottleneck' ? (
        <BottleneckTab rows={rows} today={today} onChange={updateRows} onError={(m) => onShowToast(m, 'error')} />
      ) : !loaded ? (
        <div className="flex items-center gap-2 p-6 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Đang tải kế hoạch…</div>
      ) : !plan ? (
        <Card title={`Chưa có kế hoạch tuần ${weekId.split('-W')[1]}`} hint="Bước 1: viết 3 đến 5 mục tiêu tuần dưới dạng kết quả đầu ra, đánh dấu ⭐ cho 1 đến 3 hạng mục sống còn.">
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={creating} onClick={() => startWeek(true)}>Lập kế hoạch, mang việc chưa xong tuần trước sang</button>
            <button type="button" className={btnGhost} disabled={creating} onClick={() => startWeek(false)}>Lập kế hoạch trống</button>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <Stat label="Hoàn thành tuần" value={percent(weekRate(plan))} />
            <Stat label="Giờ kế hoạch / quỹ giờ" value={`${fmtHours(plannedHours(plan.tasks))} / ${fmtHours(weekCapacity(plan))}`} />
            <Stat label="Hạng mục ⭐" value={String(plan.tasks.filter((t) => t.critical).length)} />
            <Stat label="Nút thắt đỏ" value={String(rows.filter((r) => !r.closed && r.status === 'DO').length)} warn={rows.some((r) => !r.closed && r.status === 'DO')} />
          </div>
          <Warnings items={tab === 'week' ? planWarnings(plan) : alerts} />
          {tab === 'week' && <WeekTab plan={plan} onChange={updatePlan} onError={(m) => onShowToast(m, 'error')} />}
          {tab === 'day' && <DayTab plan={plan} today={today} onChange={updatePlan} onError={(m) => onShowToast(m, 'error')} />}
          {tab === 'report' && <ReportTab plan={plan} onChange={updatePlan} onError={(m) => onShowToast(m, 'error')} onSubmitted={() => onShowToast('Đã gửi báo cáo tuần. Quản lý xem ở thẻ Nhóm của tôi.', 'success')} />}
        </>
      )}
    </div>
  );
};

const Stat: React.FC<{ label: string; value: string; warn?: boolean }> = ({ label, value, warn }) => (
  <div className={`rounded-xl border p-3 ${warn ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-white'}`}>
    <div className="text-[11px] text-slate-500">{label}</div>
    <div className={`text-lg font-bold ${warn ? 'text-red-700' : 'text-slate-900'}`}>{value}</div>
  </div>
);

export default WorkPlanPanel;
