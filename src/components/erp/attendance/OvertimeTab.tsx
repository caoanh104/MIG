import React, { useMemo, useState } from 'react';
import { attendanceError, commitDecision, submitRequest, withdrawStored } from '../../../lib/attendanceApi';
import {
  OT_LABEL,
  requestStatusLabel,
  canActOnRequest,
  dayKindIssue,
  managerFilesForOther,
  otDocId,
  otHoursOnDate,
  otLimitWarning,
  otPeriodHours,
  roundHalf,
  selfLink,
  validOtHours,
  type AccountMatch,
  type AttActor,
  type EmployeeMatch,
  type EntityCode,
  type OtDayKind,
  type OtDoc,
  type RequestDoc,
  type WorkCalendar
} from '../../../utils/attendance';
import { Card, btnGhost, btnPrimary, field, monthNow } from './parts';

interface Props {
  actor: AttActor;
  email: string;
  entity: EntityCode;
  items: OtDoc[];
  employees: EmployeeMatch[];
  accounts: AccountMatch[];
  calendar: WorkCalendar;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const OvertimeTab: React.FC<Props> = ({ actor, email, entity, items, employees, accounts, calendar, onShowToast }) => {
  const mine = selfLink(actor, employees.find((item) => item.email.trim().toLowerCase() === email.trim().toLowerCase()));
  const teammates = useMemo(() => accounts
    .filter((item) => item.status !== 'LOCKED' && item.status !== 'DELETED' && item.departmentCode === actor.departmentCode && item.id !== actor.profileId && item.id !== actor.uid && (item.entity === entity || item.entity === 'ALL'))
    .map((item) => ({
      personKey: item.id,
      ownerUid: item.id,
      profileId: item.id,
      employeeId: item.id,
      employeeCode: '',
      employeeName: item.fullName,
      departmentCode: item.departmentCode,
      departmentName: item.departmentName,
      entity
    }))
    .filter((item) => managerFilesForOther(actor, item)), [accounts, actor, entity]);
  const [form, setForm] = useState({ date: '', hours: '2', dayKind: 'THUONG' as OtDayKind, reason: '', personKey: mine.personKey });
  const [month, setMonth] = useState(monthNow());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const subject = form.personKey === mine.personKey ? { ...mine, entity } : (teammates.find((item) => item.personKey === form.personKey) || { ...mine, entity });
  const forOther = subject.personKey !== mine.personKey;
  const queue = items.filter((item) => canActOnRequest(actor, item));
  const mineRows = items.filter((item) => item.ownerUid === actor.uid || item.createdByUid === actor.uid || item.personKey === actor.profileId);
  const monthRows = items.filter((item) => item.yearMonth === month && item.status === 'DUYET');
  const summary = useMemo(() => {
    const map = new Map<string, { name: string; thuong: number; nghi: number; le: number }>();
    monthRows.forEach((item) => {
      const row = map.get(item.personKey) || { name: item.employeeName, thuong: 0, nghi: 0, le: 0 };
      if (item.dayKind === 'THUONG') row.thuong = roundHalf(row.thuong + item.hours);
      else if (item.dayKind === 'NGHI') row.nghi = roundHalf(row.nghi + item.hours);
      else row.le = roundHalf(row.le + item.hours);
      map.set(item.personKey, row);
    });
    return Array.from(map.values());
  }, [monthRows]);
  const previewHours = Number(form.hours);
  const previewPeriod = form.date ? otPeriodHours(items, subject.personKey, form.date.slice(0, 7), Number(form.date.slice(0, 4))) : { month: 0, yearTotal: 0 };
  const previewWarn = form.date && Number.isFinite(previewHours)
    ? otLimitWarning(roundHalf(previewPeriod.month + previewHours), roundHalf(previewPeriod.yearTotal + previewHours))
    : null;

  const send = async () => {
    const hours = Number(form.hours);
    if (!form.reason.trim()) {
      onShowToast('Cần nhập lý do làm thêm.', 'error');
      return;
    }
    if (!form.date || !validOtHours(hours)) {
      onShowToast('Giờ làm thêm là bội số 0,5 và không quá 12 giờ.', 'error');
      return;
    }
    const sameDay = items.find((item) => item.personKey === subject.personKey && item.date === form.date);
    if (sameDay && sameDay.status !== 'TU_CHOI' && sameDay.status !== 'CHO_QUAN_LY') {
      onShowToast('Ngày này đã có đơn làm thêm đã xử lý.', 'error');
      return;
    }
    if (sameDay?.status === 'TU_CHOI' && forOther) {
      onShowToast('Ngày này đã có đơn rút. Người đó cần gửi lại.', 'error');
      return;
    }
    const already = otHoursOnDate(items, subject.personKey, form.date, sameDay?.id);
    if (already + hours > 12) {
      onShowToast(`Ngày này đã đăng ký ${already} giờ. Tổng không quá 12 giờ.`, 'error');
      return;
    }
    if (forOther && subject.departmentCode !== actor.departmentCode) {
      onShowToast('Chỉ đăng ký giúp người cùng phòng.', 'error');
      return;
    }
    const kindIssue = dayKindIssue(form.date, form.dayKind, calendar);
    if (kindIssue) {
      onShowToast(kindIssue, 'error');
      return;
    }
    const period = otPeriodHours(items, subject.personKey, form.date.slice(0, 7), Number(form.date.slice(0, 4)));
    const limitNote = otLimitWarning(roundHalf(period.month + hours), roundHalf(period.yearTotal + hours));
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const id = otDocId(entity, subject.personKey, form.date);
      const doc: OtDoc = {
        id,
        kind: 'OT',
        ...subject,
        entity,
        departmentCode: forOther ? actor.departmentCode : subject.departmentCode,
        date: form.date,
        yearMonth: form.date.slice(0, 7),
        hours,
        dayKind: form.dayKind,
        reason: form.reason.trim().slice(0, 2000),
        status: forOther ? 'CHO_HCNS' : 'CHO_QUAN_LY',
        approvalId: `apr-${id}`,
        createdByUid: actor.uid,
        managerUid: forOther ? actor.uid : '',
        managerName: forOther ? actor.name : '',
        managerAt: forOther ? now : '',
        managerNote: '',
        hrUid: '',
        hrName: '',
        hrAt: '',
        hrNote: '',
        createdAt: now,
        updatedAt: now
      };
      await submitRequest(doc, actor);
      setForm({ date: '', hours: '2', dayKind: 'THUONG', reason: '', personKey: mine.personKey });
      onShowToast(`${forOther ? 'Đã đăng ký giúp nhân sự và chuyển Hành chính – Nhân sự.' : 'Đã gửi đăng ký làm thêm giờ.'}${limitNote ? ` ${limitNote}` : ''}`, limitNote ? 'info' : 'success');
    } catch (error) {
      onShowToast(attendanceError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const act = async (item: RequestDoc, action: 'APPROVE' | 'REJECT') => {
    setBusy(true);
    try {
      const extra = await commitDecision({ request: item, action, note, actor });
      onShowToast(action === 'APPROVE' ? `Đã duyệt. ${extra}` : 'Đã từ chối.', 'success');
    } catch (error) {
      onShowToast(attendanceError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card title="Đăng ký làm thêm giờ" hint="Quản lý có thể đăng ký giúp người trong phòng; đơn đó vào thẳng bước Hành chính – Nhân sự.">
        <div className="grid gap-2 sm:grid-cols-2">
          {teammates.length > 0 && (
            <label className="text-[11px] text-slate-500 sm:col-span-2">Người làm thêm
              <select className={field} value={form.personKey} onChange={(event) => setForm({ ...form, personKey: event.target.value })}>
                <option value={mine.personKey}>{mine.employeeName} (tôi)</option>
                {teammates.map((item) => <option key={item.personKey} value={item.personKey}>{item.employeeName}</option>)}
              </select>
            </label>
          )}
          <label className="text-[11px] text-slate-500">Ngày<input type="date" className={field} value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></label>
          <label className="text-[11px] text-slate-500">Số giờ<input className={field} value={form.hours} onChange={(event) => setForm({ ...form, hours: event.target.value })} /></label>
          <label className="text-[11px] text-slate-500">Loại ngày
            <select className={field} value={form.dayKind} onChange={(event) => setForm({ ...form, dayKind: event.target.value as OtDayKind })}>
              {(Object.keys(OT_LABEL) as OtDayKind[]).map((key) => <option key={key} value={key}>{OT_LABEL[key]}</option>)}
            </select>
          </label>
          <label className="text-[11px] text-slate-500">Lý do<input className={field} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} /></label>
        </div>
        {previewWarn && <p className="mt-2 text-xs text-amber-800">{previewWarn} Vẫn gửi được; đây là cảnh báo, không chặn.</p>}
        <button type="button" className={`${btnPrimary} mt-2`} disabled={busy} onClick={() => void send()}>Gửi đăng ký</button>
      </Card>
      <Card title="Đơn của tôi">
        {!mineRows.length && <p className="text-xs text-slate-500">Chưa có đăng ký.</p>}
        <ul className="space-y-2">
          {mineRows.map((item) => (
            <li key={item.id} className="rounded-lg border border-slate-100 px-3 py-2 text-xs">
              <div className="flex justify-between gap-2"><strong>{item.employeeName}</strong><span>{requestStatusLabel(item)}</span></div>
              <p>{item.date} · {item.hours} giờ · {OT_LABEL[item.dayKind]}</p>
              {item.status === 'CHO_QUAN_LY' && item.createdByUid === actor.uid && (
                <button type="button" className={`${btnGhost} mt-1`} onClick={() => void withdrawStored(item, actor).then(() => onShowToast('Đã rút đăng ký.', 'success')).catch((error: unknown) => onShowToast(attendanceError(error), 'error'))}>Rút</button>
              )}
            </li>
          ))}
        </ul>
      </Card>
      {queue.length > 0 && (
        <Card title="Chờ tôi duyệt">
          <textarea className={`${field} mb-2`} rows={2} placeholder="Ý kiến (bắt buộc khi từ chối)" value={note} onChange={(event) => setNote(event.target.value)} />
          <ul className="space-y-2">
            {queue.map((item) => (
              <li key={item.id} className="rounded-lg border border-slate-100 px-3 py-2 text-xs">
                <strong>{item.employeeName}</strong> · {item.date} · {item.hours} giờ · {OT_LABEL[item.dayKind]} · {requestStatusLabel(item)}
                <div className="mt-1 flex gap-2">
                  <button type="button" className={btnPrimary} disabled={busy} onClick={() => void act(item, 'APPROVE')}>Duyệt</button>
                  <button type="button" className={btnGhost} disabled={busy} onClick={() => void act(item, 'REJECT')}>Từ chối</button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="Tổng hợp OT trong tháng" right={<input type="month" className={field} value={month} onChange={(event) => setMonth(event.target.value)} />}>
        {!summary.length && <p className="text-xs text-slate-500">Chưa có giờ làm thêm đã duyệt trong tháng này.</p>}
        {summary.map((row) => (
          <p key={row.name} className="text-xs text-slate-700">{row.name}: thường {row.thuong} · nghỉ {row.nghi} · lễ {row.le} · tổng {roundHalf(row.thuong + row.nghi + row.le)} giờ</p>
        ))}
      </Card>
    </div>
  );
};

export default OvertimeTab;
