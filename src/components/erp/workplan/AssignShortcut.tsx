import React, { useEffect, useMemo, useState } from 'react';
import { ListTodo } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { auth } from '../../../lib/firebase';
import { requestAssignTab, subscribeAssigned, type AssignIntent } from '../../../lib/workAssignApi';
import { countTasks, mayAssign, meetingTasks, viewerActor, vnDay, type AssignedTask } from '../../../utils/workAssign';
import { btnGhost, btnPrimary } from './parts';

/** Lối tắt ở Điều hành & Tổng quan: số việc được giao, quá hạn, chờ xác nhận. */
const AssignShortcut: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const { currentUser, userAccounts, tasks } = useERP();
  const uid = auth.currentUser?.uid || '';
  const me = useMemo(() => viewerActor(currentUser, uid), [currentUser, uid]);
  const [rows, setRows] = useState<AssignedTask[]>([]);
  const key = me ? [me.ids.join(), me.board, me.heads.join(), me.entity].join('|') : '';
  useEffect(() => (me ? subscribeAssigned(me, true, setRows, () => setRows([])) : undefined), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => (me ? countTasks(me, [...rows, ...meetingTasks(tasks, userAccounts, me)], vnDay(Date.now())) : null), [me, rows, tasks, userAccounts]);
  if (!me || !counts) return null;
  const go = (intent: AssignIntent) => { requestAssignTab(intent); onOpen(); };
  const parts = [
    `Việc của tôi: ${counts.mine}${counts.mineLate ? `, quá hạn ${counts.mineLate}` : ''}`,
    ...(mayAssign(me) || counts.review ? [`Việc tôi giao chờ xác nhận: ${counts.review}`] : []),
    ...(me.board ? [`Toàn công ty: ${counts.all}, quá hạn ${counts.allLate}`] : []),
  ];
  return (
    <section aria-label="Giao việc" className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs">
      <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900"><ListTodo className="h-4 w-4 text-indigo-600" />Giao việc</h3>
      {parts.map((p) => <span key={p} className={p.includes('quá hạn') && !p.endsWith('quá hạn 0') ? 'font-semibold text-red-700' : 'text-slate-600'}>{p}</span>)}
      <div className="ml-auto flex gap-2">
        <button type="button" className={btnGhost} onClick={() => go('list')}>Xem việc</button>
        {mayAssign(me) && <button type="button" className={btnPrimary} onClick={() => go('new')}>Giao việc mới</button>}
      </div>
    </section>
  );
};

export default AssignShortcut;
