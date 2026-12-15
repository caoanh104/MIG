import React, { useMemo, useState } from 'react';
import { printHtmlDocument } from '../../../utils/printUtils';
import type { ERPEmployee, ERPUserAccount } from '../../../types/erp';
import {
  DECISION_TYPES,
  decisionCode,
  decisionPrintHtml,
  decisionTypeLabel,
  decisionUpdatesAssignment,
  hrStatusLabel,
  makeHrDoc,
  nextDecisionSeq,
  payAmount,
  payDocId,
  payIssue,
  touchHrDoc,
  type HrDoc,
  type HrEntity
} from '../../../utils/hrOffice';
import { Field, ghostBtn, inputCls, Pill, primaryBtn } from './ui';

interface Props {
  rows: HrDoc[];
  entity: HrEntity;
  uid: string;
  manager: boolean;
  canPay: boolean;
  people: ERPUserAccount[];
  employees: ERPEmployee[];
  onSave: (doc: HrDoc, summary: string) => Promise<void>;
  onSubmit: (doc: HrDoc) => Promise<void>;
  onApply: (doc: HrDoc) => void;
  onError: (message: string) => void;
}

export function DecisionTab({ rows, entity, uid, manager, canPay, people, employees, onSave, onSubmit, onApply, onError }: Props) {
  const decisions = rows.filter((row) => row.kind === 'DEC' && (manager || row.owner === uid));
  const cases = rows.filter((row) => row.kind === 'CAS');
  const [filter, setFilter] = useState('');
  const [person, setPerson] = useState('');
  const [type, setType] = useState<string>(DECISION_TYPES[0].id);
  const [fromDept, setFromDept] = useState('');
  const [toDept, setToDept] = useState('');
  const [fromTitle, setFromTitle] = useState('');
  const [toTitle, setToTitle] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [casePerson, setCasePerson] = useState('');
  const [caseKind, setCaseKind] = useState('KY_LUAT');
  const [minutes, setMinutes] = useState('');
  const [conclusion, setConclusion] = useState('');
  const shown = decisions.filter((row) => {
    const name = String(row.body.employeeName || '').toLowerCase();
    return !filter.trim() || name.includes(filter.trim().toLowerCase()) || String(row.body.code || '').toLowerCase().includes(filter.trim().toLowerCase());
  });
  const year = new Date().getFullYear();
  const seq = useMemo(() => nextDecisionSeq(rows, entity, year), [rows, entity, year]);

  const chosen = people.find((item) => item.id === person);
  const record = employees.find((item) => chosen && item.email && item.email.toLowerCase() === chosen.email.toLowerCase());

  const create = async () => {
    if (!chosen) return onError('Chọn nhân sự có tài khoản.');
    if (!effectiveDate) return onError('Chọn ngày hiệu lực.');
    const pay = type === 'TANG_LUONG' && amount.trim() ? Number(amount) : null;
    const issue = payIssue(pay);
    if (issue) return onError(issue);
    const code = decisionCode(entity, year, seq);
    setBusy(true);
    try {
      const decision = makeHrDoc({
        kind: 'DEC', entity, status: 'D', dept: chosen.departmentCode, owner: chosen.id, by: uid,
        title: `${decisionTypeLabel(type)} ${chosen.fullName}`, note,
        body: {
          code, seq, year, decisionType: type, employeeName: chosen.fullName, employeeEmail: chosen.email,
          employeeRecordId: record?.id || '', fromDept, toDept, fromTitle, toTitle, effectiveDate, hasPay: pay != null
        }
      });
      await onSave(decision, type === 'TANG_LUONG' ? 'Lập quyết định tăng lương, không ghi mức lương vào nhật ký' : `Lập quyết định ${code}`);
      if (pay != null) {
        await onSave(makeHrDoc({
          id: payDocId(decision.id), kind: 'PAY', entity, status: 'D', dept: chosen.departmentCode, by: uid, body: { amount: pay, subject: chosen.id }
        }), 'Ghi mức lương kèm quyết định');
      }
      setNote(''); setAmount('');
    } finally { setBusy(false); }
  };

  const createCase = async () => {
    const who = people.find((item) => item.id === casePerson);
    if (!who) return onError('Chọn người liên quan.');
    if (minutes.trim().length < 2) return onError('Nhập biên bản.');
    setBusy(true);
    try {
      await onSave(makeHrDoc({
        kind: 'CAS', entity, status: 'O', dept: who.departmentCode, owner: who.id, by: uid,
        title: `${caseKind === 'KY_LUAT' ? 'Kỷ luật' : 'Khiếu nại'} ${who.fullName}`,
        note: conclusion.trim(),
        body: { caseKind, employeeName: who.fullName, minutes: minutes.trim(), conclusion: conclusion.trim() }
      }), `Mở hồ sơ ${caseKind === 'KY_LUAT' ? 'kỷ luật' : 'khiếu nại'}`);
      setMinutes(''); setConclusion('');
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900">Sổ quyết định</h4>
          <input className={inputCls} style={{ maxWidth: 240 }} placeholder="Lọc theo tên hoặc số" value={filter} onChange={(event) => setFilter(event.target.value)} />
        </div>
        {manager && (
          <form className="grid gap-2 md:grid-cols-3" onSubmit={(event) => { event.preventDefault(); void create(); }}>
            <p className="md:col-span-3 text-xs text-slate-500">Số dự kiến {decisionCode(entity, year, seq)}. Quyết định đi nháp → tờ trình Mục 19 → ban hành.</p>
            <Field label="Nhân sự">
              <select className={inputCls} value={person} onChange={(event) => {
                const next = people.find((item) => item.id === event.target.value);
                setPerson(event.target.value);
                setFromDept(next?.departmentName || '');
                setFromTitle(next?.title || '');
              }}>
                <option value="">Chọn</option>
                {people.filter((item) => item.status === 'ACTIVE' && item.accountKind !== 'CUSTOMER').map((item) => (
                  <option key={item.id} value={item.id}>{item.fullName} · {item.departmentName}</option>
                ))}
              </select>
            </Field>
            <Field label="Loại quyết định">
              <select className={inputCls} value={type} onChange={(event) => setType(event.target.value)}>
                {DECISION_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </Field>
            <Field label="Hiệu lực"><input className={inputCls} type="date" value={effectiveDate} onChange={(event) => setEffectiveDate(event.target.value)} /></Field>
            <Field label="Từ phòng"><input className={inputCls} value={fromDept} onChange={(event) => setFromDept(event.target.value)} /></Field>
            <Field label="Sang phòng"><input className={inputCls} value={toDept} onChange={(event) => setToDept(event.target.value)} /></Field>
            <Field label="Từ chức danh"><input className={inputCls} value={fromTitle} onChange={(event) => setFromTitle(event.target.value)} /></Field>
            <Field label="Sang chức danh"><input className={inputCls} value={toTitle} onChange={(event) => setToTitle(event.target.value)} /></Field>
            {type === 'TANG_LUONG' && canPay && (
              <Field label="Mức lương mới (không bắt buộc)"><input className={inputCls} inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
            )}
            <Field label="Nội dung"><textarea className={inputCls} rows={2} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
            <div className="self-end"><button className={primaryBtn} disabled={busy} type="submit">Lưu nháp</button></div>
          </form>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 text-[11px] uppercase text-slate-600">
              <tr><th className="p-2">Số</th><th className="p-2">Nhân sự</th><th className="p-2">Loại</th><th className="p-2">Trạng thái</th><th className="p-2"></th></tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const ownIssued = row.owner === uid && row.status === 'I';
                const pay = canPay || ownIssued ? payAmount(rows, row.id) : null;
                return (
                  <tr key={row.id} className="border-t border-slate-100">
                    <td className="p-2 font-mono">{String(row.body.code || '')}</td>
                    <td className="p-2">{String(row.body.employeeName || '')}</td>
                    <td className="p-2">{decisionTypeLabel(String(row.body.decisionType || ''))}{row.body.hasPay ? (pay == null ? ' · có điều chỉnh lương' : ` · ${new Intl.NumberFormat('vi-VN').format(pay)} đồng`) : ''}</td>
                    <td className="p-2"><Pill>{hrStatusLabel('DEC', row.status)}</Pill></td>
                    <td className="p-2 space-x-2">
                      <button type="button" className={ghostBtn} onClick={() => printHtmlDocument(`Quyết định ${row.body.code || ''}`, decisionPrintHtml(row, pay))}>In A4</button>
                      {row.status === 'D' && manager && <button type="button" className={primaryBtn} disabled={busy} onClick={() => { setBusy(true); onSubmit(row).finally(() => setBusy(false)); }}>Gửi duyệt</button>}
                      {row.status === 'I' && manager && decisionUpdatesAssignment(String(row.body.decisionType || '')) && (
                        <button type="button" className={ghostBtn} onClick={() => onApply(row)}>Cập nhật hồ sơ</button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!shown.length && <tr><td className="p-2 text-slate-500" colSpan={5}>Chưa có quyết định.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section className="space-y-3">
        <h4 className="text-sm font-bold text-slate-900">Hồ sơ kỷ luật / khiếu nại</h4>
        {manager && (
          <form className="grid gap-2 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void createCase(); }}>
            <Field label="Người liên quan">
              <select className={inputCls} value={casePerson} onChange={(event) => setCasePerson(event.target.value)}>
                <option value="">Chọn</option>
                {people.filter((item) => item.status === 'ACTIVE' && item.accountKind !== 'CUSTOMER').map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}
              </select>
            </Field>
            <Field label="Loại vụ việc">
              <select className={inputCls} value={caseKind} onChange={(event) => setCaseKind(event.target.value)}>
                <option value="KY_LUAT">Kỷ luật</option>
                <option value="KHIEU_NAI">Khiếu nại</option>
              </select>
            </Field>
            <Field label="Biên bản"><textarea className={inputCls} rows={3} value={minutes} onChange={(event) => setMinutes(event.target.value)} /></Field>
            <Field label="Kết luận"><textarea className={inputCls} rows={3} value={conclusion} onChange={(event) => setConclusion(event.target.value)} /></Field>
            <button className={primaryBtn} disabled={busy} type="submit">Lưu hồ sơ</button>
          </form>
        )}
        <ul className="space-y-2">
          {cases.map((row) => (
            <li key={row.id} className="rounded-lg border border-slate-200 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">{String(row.body.title || row.body.employeeName || '')}</p>
                {manager && row.status === 'O' && (
                  <button type="button" className={ghostBtn} onClick={() => void onSave(touchHrDoc(row, { status: 'C' }), 'Đóng hồ sơ vụ việc')}>Đóng</button>
                )}
              </div>
              <p className="mt-1 whitespace-pre-wrap text-slate-600">Biên bản: {String(row.body.minutes || '')}</p>
              <p className="mt-1 whitespace-pre-wrap">Kết luận: {String(row.body.conclusion || row.body.note || '')}</p>
            </li>
          ))}
          {!cases.length && <li className="text-xs text-slate-500">Chưa có vụ việc.</li>}
        </ul>
      </section>
    </div>
  );
}
