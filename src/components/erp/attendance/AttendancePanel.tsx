import React, { useEffect, useMemo, useState } from 'react';
import { useERP } from '../../../context/ERPContext';
import { vietnamIso } from '../../../utils/vietnamYear';
import { auth } from '../../../lib/firebase';
import { readCalendar, readLock, subscribeDepartment, subscribeEntity, subscribeMine } from '../../../lib/attendanceApi';
import { DEFAULT_CALENDAR, entityCode, isBoardActor, isHrActor, type AttendanceDoc, type AttActor, type CalendarDoc, type EntityCode, type LeaveDoc, type LockDoc, type OtDoc, type QuotaDoc, type TimesheetDoc, type WorkCalendar } from '../../../utils/attendance';
import { listEntityScope } from '../../../utils/dutyRoles';
import LeaveTab from './LeaveTab';
import OvertimeTab from './OvertimeTab';
import ReportTab from './ReportTab';
import TimesheetTab from './TimesheetTab';
import { field } from './parts';

interface Props {
  selectedEntity: string;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

type Tab = 'sheet' | 'leave' | 'ot' | 'report';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'sheet', label: 'Bảng công' },
  { id: 'leave', label: 'Nghỉ phép' },
  { id: 'ot', label: 'Làm thêm giờ' },
  { id: 'report', label: 'Báo cáo tháng' }
];

const AttendancePanel: React.FC<Props> = ({ selectedEntity, onShowToast }) => {
  const { currentUser, employees, userAccounts } = useERP();
  const uid = auth.currentUser?.uid || '';
  const pinned = listEntityScope(currentUser);
  const headerEntity = selectedEntity === 'MVN' || selectedEntity === 'MSG' || selectedEntity === 'MIG' ? selectedEntity : null;
  const [picked, setPicked] = useState<EntityCode>(headerEntity || 'MIG');
  const entity = pinned || headerEntity || picked;
  const [tab, setTab] = useState<Tab>('sheet');
  const [rows, setRows] = useState<AttendanceDoc[]>([]);
  const [error, setError] = useState('');
  const actor: AttActor | null = useMemo(() => (currentUser && uid ? {
    uid,
    profileId: currentUser.id || uid,
    name: currentUser.fullName || 'Nhân sự',
    role: currentUser.role,
    departmentCode: currentUser.departmentCode,
    departmentName: currentUser.departmentName,
    entity: currentUser.entity,
    status: currentUser.status
  } : null), [currentUser, uid]);
  const hr = !!actor && isHrActor(actor);
  const head = !!actor && actor.role === 'DEPT_HEAD' && !hr && !isBoardActor(actor);

  useEffect(() => {
    if (!actor) return undefined;
    setError('');
    if (hr || isBoardActor(actor)) return subscribeEntity(entity, setRows, setError);
    if (head) return subscribeDepartment(entity, actor.departmentCode, setRows, setError);
    return subscribeMine(entity, uid, setRows, setError);
  }, [actor, entity, hr, head, uid]);

  const [extraLock, setExtraLock] = useState<LockDoc | null>(null);
  const lockMonth = vietnamIso().slice(0, 7);
  useEffect(() => {
    if (hr) return undefined;
    let stop = false;
    readLock(entity, lockMonth).then((row) => { if (!stop) setExtraLock(row); }).catch(() => { if (!stop) setExtraLock(null); });
    return () => { stop = true; };
  }, [entity, hr, lockMonth, rows]);

  const [calendar, setCalendar] = useState<WorkCalendar>(DEFAULT_CALENDAR);
  useEffect(() => {
    let stop = false;
    readCalendar(entity).then((row) => { if (!stop) setCalendar(row); }).catch(() => { if (!stop) setCalendar(DEFAULT_CALENDAR); });
    return () => { stop = true; };
  }, [entity, rows]);
  const calendarDoc = rows.find((item): item is CalendarDoc => item.kind === 'CAL' && item.entity === entity) || null;

  const sheets = rows.filter((item): item is TimesheetDoc => item.kind === 'SHEET');
  const leaves = rows.filter((item): item is LeaveDoc => item.kind === 'LEAVE');
  const ots = rows.filter((item): item is OtDoc => item.kind === 'OT');
  const quotas = rows.filter((item): item is QuotaDoc => item.kind === 'QUOTA');
  const locks = useMemo(() => {
    const list = rows.filter((item): item is LockDoc => item.kind === 'LOCK');
    if (extraLock && !list.some((item) => item.id === extraLock.id)) return [...list, extraLock];
    return list;
  }, [rows, extraLock]);
  const employeeRows = employees.map((item) => ({
    id: item.id,
    code: item.code,
    fullName: item.fullName,
    email: item.email,
    entity: item.entity,
    department: item.department
  }));
  const accountRows = userAccounts.map((item) => ({
    id: item.id,
    email: item.email,
    fullName: item.fullName,
    departmentCode: item.departmentCode,
    departmentName: item.departmentName,
    entity: item.entity,
    status: item.status
  }));

  if (!actor) return <p className="text-sm text-slate-500">Đăng nhập nhân sự để dùng chấm công và nghỉ phép.</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">Chấm công và nghỉ phép</h2>
          <p className="text-xs text-slate-500">Pháp nhân {entity}. Hành chính – Nhân sự nhập công và chốt tháng. Nhân sự xem bảng của mình, gửi đơn nghỉ và làm thêm.</p>
        </div>
        {!pinned && !headerEntity && (
          <select className={field} value={entity} onChange={(event) => setPicked(entityCode(event.target.value))}>
            <option value="MIG">MIG</option>
            <option value="MVN">MVN</option>
            <option value="MSG">MSG</option>
          </select>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${tab === item.id ? 'bg-sky-700 text-white' : 'bg-white text-slate-700 border border-slate-200'}`}>
            {item.label}
          </button>
        ))}
      </div>
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
      {tab === 'sheet' && (
        <TimesheetTab actor={actor} entity={entity} sheets={sheets} locks={locks} employees={employeeRows} accounts={accountRows} hr={hr || isBoardActor(actor)} calendar={calendar} calendarDoc={calendarDoc} onCalendar={setCalendar} onShowToast={onShowToast} />
      )}
      {tab === 'leave' && (
        <LeaveTab actor={actor} email={currentUser?.email || ''} entity={entity} leaves={leaves} quotas={quotas} employees={employeeRows} accounts={accountRows} calendar={calendar} onShowToast={onShowToast} />
      )}
      {tab === 'ot' && (
        <OvertimeTab actor={actor} email={currentUser?.email || ''} entity={entity} items={ots} employees={employeeRows} accounts={accountRows} calendar={calendar} onShowToast={onShowToast} />
      )}
      {tab === 'report' && (hr || head || isBoardActor(actor) ? (
        <ReportTab entity={entity} sheets={sheets} leaves={leaves} ots={ots} locks={locks} calendar={calendar} onShowToast={onShowToast} />
      ) : (
        <p className="text-xs text-slate-500">Báo cáo tháng dành cho Hành chính – Nhân sự và Ban Giám đốc.</p>
      ))}
    </div>
  );
};

export default AttendancePanel;
