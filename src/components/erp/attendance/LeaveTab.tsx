import React, { useEffect, useMemo, useState } from 'react';
import { attendanceError, commitDecision, saveQuotaLimits, submitRequest, withdrawStored } from '../../../lib/attendanceApi';
import {
  LEAVE_LABEL,
  requestStatusLabel,
  availableDays,
  blankQuota,
  canActOnRequest,
  countLeaveDays,
  isHrActor,
  linkEmployee,
  newRequestId,
  quotaDocId,
  selfLink,
  type AccountMatch,
  type AttActor,
  type EmployeeMatch,
  type EntityCode,
  type Half,
  type LeaveDoc,
  type LeaveType,
  type QuotaDoc
} from '../../../utils/attendance';
import { Card, btnGhost, btnPrimary, field } from './parts';

interface Props {
  actor: AttActor;
  email: string;
  entity: EntityCode;
  leaves: LeaveDoc[];
  quotas: QuotaDoc[];
  employees: EmployeeMatch[];
  accounts: AccountMatch[];
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const LeaveTab: React.FC<Props> = ({ actor, email, entity, leaves, quotas, employees, accounts, onShowToast }) => {
  const mine = selfLink(actor, employees.find((item) => item.email.trim().toLowerCase() === email.trim().toLowerCase()));
  const person = mine.personKey;
  const [form, setForm] = useState({ type: 'PHEP_NAM' as LeaveType, from: '', to: '', startHalf: 'FULL' as Half, endHalf: 'FULL' as Half, reason: '' });
  const requestYear = /^\d{4}-\d{2}-\d{2}$/.test(form.from) ? Number(form.from.slice(0, 4)) : new Date().getFullYear();
  const [fundYear, setFundYear] = useState(new Date().getFullYear());
  const quota = quotas.find((item) => item.personKey === person && item.year === requestYear) || blankQuota({ ...mine, entity }, requestYear, new Date().toISOString());
  const [fundKey, setFundKey] = useState(person);
  const [quotaDraft, setQuotaDraft] = useState({ quota: String(quota.quota), carry: String(quota.carryOver) });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const sameDay = Boolean(form.from && form.from === form.to);
  const endHalf = sameDay ? form.startHalf : form.endHalf;
  const counted = form.from && form.to ? countLeaveDays(form.from, form.to, form.startHalf, endHalf) : { days: 0 };
  const hr = isHrActor(actor);
  const queue = leaves.filter((item) => canActOnRequest(actor, item));
  const mineRows = leaves.filter((item) => item.ownerUid === actor.uid || item.personKey === actor.profileId);
  const people = useMemo(() => employees.filter((item) => item.entity === entity).map((item) => linkEmployee(item, accounts)), [employees, accounts, entity]);

  const fundLink = people.find((item) => item.personKey === fundKey) || mine;
  const fundQuota = quotas.find((item) => item.personKey === fundLink.personKey && item.year === fundYear) || blankQuota({ ...fundLink, entity }, fundYear, new Date().toISOString());
  useEffect(() => {
    setQuotaDraft({ quota: String(fundQuota.quota), carry: String(fundQuota.carryOver) });
  }, [fundLink.personKey, fundQuota.quota, fundQuota.carryOver]);

  const send = async () => {
    if (!form.reason.trim()) {
      onShowToast('Cần nhập lý do nghỉ.', 'error');
      return;
    }
    if (counted.error || !(counted.days > 0)) {
      onShowToast(counted.error || 'Chưa đủ ngày nghỉ.', 'error');
      return;
    }
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const id = newRequestId('lv', actor.uid);
      const doc: LeaveDoc = {
        id,
        kind: 'LEAVE',
        ...mine,
        entity,
        leaveType: form.type,
        from: form.from,
        to: form.to,
        startHalf: form.startHalf,
        endHalf,
        days: counted.days,
        year: requestYear,
        reason: form.reason.trim().slice(0, 2000),
        status: 'CHO_QUAN_LY',
        approvalId: `apr-${id}`,
        createdByUid: actor.uid,
        managerUid: '',
        managerName: '',
        managerAt: '',
        managerNote: '',
        hrUid: '',
        hrName: '',
        hrAt: '',
        hrNote: '',
        createdAt: now,
        updatedAt: now
      };
      await submitRequest(doc, actor);
      setForm({ type: 'PHEP_NAM', from: '', to: '', startHalf: 'FULL', endHalf: 'FULL', reason: '' });
      onShowToast('Đã gửi đơn. Quản lý trực tiếp duyệt trước, sau đó tới Hành chính – Nhân sự.', 'success');
    } catch (error) {
      onShowToast(attendanceError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const act = async (item: LeaveDoc, action: 'APPROVE' | 'REJECT') => {
    setBusy(true);
    try {
      const extra = await commitDecision({ request: item, action, note, actor });
      onShowToast(action === 'APPROVE' ? `Đã duyệt.${extra ? ` ${extra}` : ''}` : 'Đã từ chối đơn.', action === 'APPROVE' ? 'success' : 'info');
      setNote('');
    } catch (error) {
      onShowToast(attendanceError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveFund = async () => {
    const quotaDays = Number(quotaDraft.quota);
    const carryOver = Number(quotaDraft.carry);
    if (!Number.isFinite(quotaDays) || !Number.isFinite(carryOver) || quotaDays < 0 || carryOver < 0) {
      onShowToast('Định mức và phép tồn phải là số không âm.', 'error');
      return;
    }
    setBusy(true);
    try {
      const current = fundQuota;
      await saveQuotaLimits({
        ...current,
        id: quotaDocId(entity, fundLink.personKey, fundYear),
        ...fundLink,
        entity,
        year: fundYear,
        quota: quotaDays,
        carryOver,
        used: current.used,
        updatedBy: actor.name,
        updatedAt: new Date().toISOString()
      }, actor);
      onShowToast('Đã lưu quỹ phép năm.', 'success');
    } catch (error) {
      onShowToast(attendanceError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card title={`Quỹ phép năm ${requestYear}`} hint="Số dư theo năm của ngày bắt đầu đơn. Định mức và phép tồn do Hành chính – Nhân sự nhập. Chỉ phép năm đã duyệt mới bị trừ.">
        <p className="text-sm text-slate-800">Còn <strong>{availableDays(quota)}</strong> ngày (định mức {quota.quota} + tồn {quota.carryOver} − đã dùng {quota.used}).</p>
        {hr && (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-[11px] text-slate-500">Nhân sự
              <select className={field} value={fundKey} onChange={(event) => setFundKey(event.target.value)}>
                <option value={person}>{mine.employeeName}</option>
                {people.filter((item) => item.personKey !== person).map((item) => <option key={item.personKey} value={item.personKey}>{item.employeeName}</option>)}
              </select>
            </label>
            <label className="text-[11px] text-slate-500">Năm<input className={field} value={String(fundYear)} onChange={(event) => setFundYear(Number(event.target.value) || fundYear)} /></label>
            <label className="text-[11px] text-slate-500">Định mức<input className={field} value={quotaDraft.quota} onChange={(event) => setQuotaDraft({ ...quotaDraft, quota: event.target.value })} /></label>
            <label className="text-[11px] text-slate-500">Phép tồn<input className={field} value={quotaDraft.carry} onChange={(event) => setQuotaDraft({ ...quotaDraft, carry: event.target.value })} /></label>
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => void saveFund()}>Lưu quỹ phép</button>
          </div>
        )}
        {hr && people.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="text-slate-500"><th className="py-1">Nhân sự</th><th>Định mức</th><th>Tồn</th><th>Đã dùng</th><th>Còn</th></tr></thead>
              <tbody>
                {people.map((link) => {
                  const row = quotas.find((item) => item.personKey === link.personKey && item.year === fundYear);
                  return (
                    <tr key={link.personKey} className="border-t border-slate-100">
                      <td className="py-1">{link.employeeName}</td>
                      <td>{row?.quota ?? 0}</td>
                      <td>{row?.carryOver ?? 0}</td>
                      <td>{row?.used ?? 0}</td>
                      <td>{availableDays(row || { quota: 0, carryOver: 0, used: 0 })}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card title="Gửi đơn nghỉ" hint="Thứ bảy và chủ nhật không tính. Nửa ngày chỉ trên ngày làm việc.">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-[11px] text-slate-500">Loại nghỉ
            <select className={field} value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as LeaveType })}>
              {(Object.keys(LEAVE_LABEL) as LeaveType[]).map((key) => <option key={key} value={key}>{LEAVE_LABEL[key]}</option>)}
            </select>
          </label>
          <label className="text-[11px] text-slate-500">Lý do<input className={field} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} /></label>
          <label className="text-[11px] text-slate-500">Từ ngày<input type="date" className={field} value={form.from} onChange={(event) => setForm({ ...form, from: event.target.value })} /></label>
          <label className="text-[11px] text-slate-500">Đến ngày<input type="date" className={field} value={form.to} onChange={(event) => setForm({ ...form, to: event.target.value })} /></label>
          <label className="text-[11px] text-slate-500">Đầu khoảng
            <select className={field} value={form.startHalf} onChange={(event) => setForm({ ...form, startHalf: event.target.value as Half })}>
              <option value="FULL">Cả ngày</option><option value="AM">Nửa buổi sáng</option><option value="PM">Nửa buổi chiều</option>
            </select>
          </label>
          {!sameDay && (
            <label className="text-[11px] text-slate-500">Cuối khoảng
              <select className={field} value={form.endHalf} onChange={(event) => setForm({ ...form, endHalf: event.target.value as Half })}>
                <option value="FULL">Cả ngày</option><option value="AM">Nửa buổi sáng</option><option value="PM">Nửa buổi chiều</option>
              </select>
            </label>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-600">{counted.error || `Số ngày tính: ${counted.days}`}</p>
        <button type="button" className={`${btnPrimary} mt-2`} disabled={busy} onClick={() => void send()}>Gửi đơn</button>
      </Card>
      <RequestTable title="Đơn của tôi" rows={mineRows} onWithdraw={(item) => void withdrawStored(item, actor).then(() => onShowToast('Đã rút đơn.', 'success')).catch((error: unknown) => onShowToast(attendanceError(error), 'error'))} />
      {queue.length > 0 && (
        <Card title="Chờ tôi duyệt" hint="Bước 1: quản lý trực tiếp. Bước 2: Hành chính – Nhân sự. Không tự duyệt đơn của mình.">
          <textarea className={`${field} mb-2`} rows={2} placeholder="Ý kiến (bắt buộc khi từ chối)" value={note} onChange={(event) => setNote(event.target.value)} />
          <RequestTable bare rows={queue} onApprove={(item) => void act(item, 'APPROVE')} onReject={(item) => void act(item, 'REJECT')} />
        </Card>
      )}
    </div>
  );
};

const RequestTable: React.FC<{
  title?: string;
  bare?: boolean;
  rows: LeaveDoc[];
  onWithdraw?: (item: LeaveDoc) => void;
  onApprove?: (item: LeaveDoc) => void;
  onReject?: (item: LeaveDoc) => void;
}> = ({ title, bare, rows, onWithdraw, onApprove, onReject }) => {
  const body = (
    <>
    {!rows.length && <p className="text-xs text-slate-500">Chưa có đơn.</p>}
    <ul className="space-y-2">
      {rows.map((item) => (
        <li key={item.id} className="rounded-lg border border-slate-100 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>{item.employeeName}</strong>
            <span>{requestStatusLabel(item)}</span>
          </div>
          <p>{LEAVE_LABEL[item.leaveType]} · {item.from} → {item.to} · {item.days} ngày</p>
          <p className="text-slate-500">{item.reason}</p>
          <div className="mt-1 flex gap-2">
            {onWithdraw && item.status === 'CHO_QUAN_LY' && <button type="button" className={btnGhost} onClick={() => onWithdraw(item)}>Rút đơn</button>}
            {onApprove && <button type="button" className={btnPrimary} onClick={() => onApprove(item)}>Duyệt</button>}
            {onReject && <button type="button" className={btnGhost} onClick={() => onReject(item)}>Từ chối</button>}
          </div>
        </li>
      ))}
    </ul>
    </>
  );
  if (bare) return body;
  return <Card title={title || 'Danh sách'}>{body}</Card>;
};

export default LeaveTab;
