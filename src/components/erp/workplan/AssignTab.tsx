import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import type { ERPEmployee, ERPTask, ERPUserAccount } from '../../../types/erp';
import { clearAssignIntent, subscribeAssigned, writeAssign } from '../../../lib/workAssignApi';
import type { OfficeActor } from '../../../utils/officeAdmin';
import {
  daysLate,
  dueState,
  inScope,
  matchesFilter,
  mayAssign,
  meetingTasks,
  SCOPE_TEXT,
  scopesFor,
  searchTask,
  sortTasks,
  statusText,
  viewerActor,
  vnDay,
  type AssignedTask,
  type Scope,
  type StatusFilter,
} from '../../../utils/workAssign';
import { Modal } from '../../common/Modal';
import { AssignDetail } from './AssignDetail';
import { AssignForm } from './AssignForm';
import { btnPrimary, field, fmtDate } from './parts';

interface Props {
  user: ERPUserAccount;
  authUid: string;
  accounts: ERPUserAccount[];
  employees?: ERPEmployee[];
  tasks: ERPTask[];
  openForm: boolean;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const FILTERS: Array<{ key: StatusFilter; label: string }> = [
  { key: 'open', label: 'Đang thực hiện' },
  { key: 'overdue', label: 'Quá hạn' },
  { key: 'soon', label: 'Sắp đến hạn' },
  { key: 'review', label: 'Chờ xác nhận' },
  { key: 'closed', label: 'Đã xong' },
];

export const AssignTab: React.FC<Props> = ({ user, authUid, accounts, employees = [], tasks, openForm, onShowToast }) => {
  const me = useMemo(() => viewerActor(user, authUid), [user, authUid]);
  const actor: OfficeActor = useMemo(() => ({
    uid: authUid, name: user.fullName || 'Nhân sự', departmentCode: user.departmentCode || '', departmentName: user.departmentName || '',
    entity: user.entity || 'MIG', role: user.role, status: user.status, accountKind: user.accountKind,
  }), [user, authUid]);
  const today = vnDay(Date.now());
  const [openRows, setOpenRows] = useState<AssignedTask[] | null>(null);
  const [closedRows, setClosedRows] = useState<AssignedTask[] | null>(null);
  const [capped, setCapped] = useState(false);
  const [closedCapped, setClosedCapped] = useState(false);
  const [error, setError] = useState('');
  const [scope, setScope] = useState<Scope>(() => (me?.board ? 'all' : me?.heads.length ? 'dept' : 'mine'));
  const [filter, setFilter] = useState<StatusFilter>('open');
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(openForm);
  const [openId, setOpenId] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actError, setActError] = useState('');

  const key = me ? [me.ids.join(), me.board, me.heads.join(), me.entity].join('|') : '';
  useEffect(() => { clearAssignIntent(); }, []);
  useEffect(() => {
    if (!me) return undefined;
    setOpenRows(null);
    setError('');
    return subscribeAssigned(me, true, (rows, full) => { setOpenRows(rows); setCapped(full); }, (m) => { setError(m); setOpenRows([]); });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Việc đã xong chỉ tải khi cần xem.
  const wantClosed = filter === 'closed' || !!openId;
  useEffect(() => {
    if (!me || !wantClosed) return undefined;
    return subscribeAssigned(me, false, (rows, full) => { setClosedRows(rows); setClosedCapped(full); }, (m) => { setError(m); setClosedRows([]); });
  }, [key, wantClosed]); // eslint-disable-line react-hooks/exhaustive-deps

  const old = useMemo(() => (me ? meetingTasks(tasks, accounts, me) : []), [tasks, accounts, me]);
  const rows = useMemo(() => {
    const map = new Map<string, AssignedTask>();
    [...old, ...(closedRows || []), ...(openRows || [])].forEach((t) => map.set(t.id, t));
    return [...map.values()];
  }, [old, closedRows, openRows]);

  if (!me) return null;
  const scopes = scopesFor(me, rows);
  const scoped = rows.filter((t) => inScope(me, t, scope));
  const shown = sortTasks(scoped.filter((t) => matchesFilter(t, filter, today) && searchTask(t, q)), filter === 'closed');
  const current = rows.find((t) => t.id === openId) || null;
  const loading = openRows === null || (filter === 'closed' && closedRows === null);

  const act = async (payload: Record<string, unknown>, done: string, after: () => void) => {
    setBusy(true);
    setActError('');
    try {
      await writeAssign(actor, payload);
      onShowToast(done, 'success');
      after();
    } catch (err) {
      setActError(err instanceof Error ? err.message : 'Không lưu được. Thử lại sau.');
    } finally {
      setBusy(false);
    }
  };
  const closeDetail = () => { setOpenId(''); setEditing(false); setActError(''); };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Phạm vi">
          {scopes.map((k) => (
            <button key={k} type="button" aria-pressed={scope === k} onClick={() => setScope(k)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${scope === k ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
              {SCOPE_TEXT[k]} ({rows.filter((t) => inScope(me, t, k) && matchesFilter(t, 'open', today)).length})
            </button>
          ))}
        </div>
        {mayAssign(me) && (
          <button type="button" className={btnPrimary} onClick={() => { setActError(''); setCreating(true); }}><Plus className="h-3.5 w-3.5" />Giao việc mới</button>
        )}
      </div>
      {!mayAssign(me) && <p className="text-[11px] text-slate-500">Bạn xem và cập nhật việc được giao ở đây. Giao việc cho người khác là quyền của Ban Tổng Giám đốc, trợ lý Ban Tổng Giám đốc và trưởng phòng.</p>}

      <div className="flex flex-wrap items-center gap-1.5">
        {FILTERS.map((f) => {
          const n = f.key === 'closed' ? '' : ` (${scoped.filter((t) => matchesFilter(t, f.key, today)).length})`;
          const alert = f.key === 'overdue' && n !== ' (0)';
          return (
            <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${filter === f.key ? 'border-indigo-600 bg-indigo-50 text-indigo-800' : alert ? 'border-red-200 bg-red-50 text-red-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
              {f.label}{n}
            </button>
          );
        })}
        <input className={`${field} ml-auto max-w-60`} aria-label="Tìm việc" placeholder="Tìm việc, người, cuộc họp" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      {capped && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Đang có rất nhiều việc mở nên danh sách chưa hiện hết. Xác nhận hoặc hủy bớt việc cũ.</p>}

      {closedCapped && filter === 'closed' && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Có rất nhiều việc đã xong nên danh sách chưa hiện hết.</p>}

      {loading ? (
        <div className="flex items-center gap-2 p-6 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Đang tải danh sách việc…</div>
      ) : shown.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
          {q || filter !== 'open' ? 'Không có việc nào khớp.' : scope === 'mine' ? 'Bạn chưa có việc nào được giao.' : 'Chưa có việc nào đang thực hiện.'}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[760px] text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] text-slate-500">
                <th className="px-3 py-2 font-semibold">Việc</th><th className="px-3 font-semibold">Người phụ trách</th><th className="px-3 font-semibold">Người giao</th>
                <th className="px-3 font-semibold">Hạn</th><th className="px-3 font-semibold">Tiến độ</th><th className="px-3 font-semibold">Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => {
                const due = dueState(t, today);
                return (
                  <tr key={t.id} className="cursor-pointer border-b border-slate-100 align-top hover:bg-indigo-50/50" onClick={() => setOpenId(t.id)}>
                    <td className="max-w-md px-3 py-2">
                      <button type="button" className="text-left font-semibold text-slate-800 hover:underline">{t.title}</button>
                      <div className="text-[11px] text-slate-500">
                        {t.priority === 'HIGH' && <span className="font-semibold text-red-700">Ưu tiên cao. </span>}
                        {t.sourceKind === 'DIRECTIVE' ? `Kết luận của ${t.sourceText}` : t.sourceText}
                      </div>
                    </td>
                    <td className="px-3 py-2">{t.assignee}<div className="text-[11px] text-slate-500">{t.targetKind === 'DEPT' ? `Giao cho ${t.department}` : t.department}</div></td>
                    <td className="px-3 py-2">{t.giverName || '—'}</td>
                    <td className={`whitespace-nowrap px-3 py-2 ${due === 'overdue' ? 'font-semibold text-red-700' : due === 'soon' ? 'font-semibold text-amber-700' : ''}`}>
                      {fmtDate(t.dueIso) || 'Chưa đặt'}{due === 'overdue' && <div className="text-[11px]">Quá {daysLate(t.dueIso, today)} ngày</div>}
                    </td>
                    <td className="px-3 py-2">{t.progress}%</td>
                    <td className="px-3 py-2">{statusText(t)}{t.lateReason && t.status !== 'DONE' && <div className="max-w-52 text-[11px] text-amber-800">Chậm: {t.lateReason}</div>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {creating && mayAssign(me) && (
        <Sheet title="Giao việc mới" onClose={() => setCreating(false)}>
          <AssignForm me={me} authUid={authUid} accounts={accounts} employees={employees} today={today} busy={busy} error={actError} onClose={() => setCreating(false)}
            onSubmit={(payload) => void act(payload, 'Đã giao việc và báo cho người nhận.', () => { setCreating(false); setScope('given'); setFilter('open'); setQ(''); })} />
        </Sheet>
      )}
      {current && (
        <Sheet title={current.title} onClose={closeDetail}>
          {editing ? (
            <AssignForm me={me} authUid={authUid} accounts={accounts} employees={employees} today={today} editing={current} busy={busy} error={actError} onClose={() => { setEditing(false); setActError(''); }}
              onSubmit={(payload) => void act(payload, 'Đã lưu thay đổi.', () => setEditing(false))} />
          ) : (
            <AssignDetail key={`${current.id}-${current.updatedAt}`} me={me} task={current} accounts={accounts} today={today} busy={busy} error={actError}
              onAct={(payload, done) => void act(payload, done, () => undefined)} onEdit={() => { setActError(''); setEditing(true); }} />
          )}
        </Sheet>
      )}
    </div>
  );
};

const Sheet: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => (
  <Modal open onClose={onClose} className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 p-3 sm:p-6">
    <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-2xl rounded-2xl bg-white shadow-xl">
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <button type="button" aria-label="Đóng cửa sổ" className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={onClose}><X className="h-4 w-4" /></button>
      </div>
      <div className="p-4">{children}</div>
    </div>
  </Modal>
);
