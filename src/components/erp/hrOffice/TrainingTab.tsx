import React, { useRef, useState } from 'react';
import type { ERPUserAccount } from '../../../types/erp';
import { hrStatusLabel, makeHrDoc, ONBOARD_ITEMS, samePerson, touchHrDoc, type HrDoc, type HrEntity } from '../../../utils/hrOffice';
import { Field, ghostBtn, inputCls, primaryBtn } from './ui';

interface Props {
  rows: HrDoc[];
  entity: HrEntity;
  uid: string;
  profileId?: string;
  manager: boolean;
  people: ERPUserAccount[];
  onSave: (doc: HrDoc, summary: string) => Promise<void>;
  onError: (message: string) => void;
}

export function TrainingTab({ rows, entity, uid, profileId = '', manager, people, onSave, onError }: Props) {
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const pendingRef = useRef<Record<string, Record<string, unknown>>>({});
  const patchEnrollment = (row: HrDoc, fields: Record<string, unknown>, summary: string) => {
    const current = rowsRef.current.find((item) => item.id === row.id) || row;
    const pending = { ...(pendingRef.current[row.id] || {}) };
    for (const [key, value] of Object.entries(pending)) {
      if (Object.is(current.body[key], value)) delete pending[key];
    }
    Object.assign(pending, fields);
    pendingRef.current[row.id] = pending;
    return onSave(touchHrDoc(current, { body: { ...current.body, ...pending } }), summary);
  };
  const plans = rows.filter((row) => row.kind === 'PLN');
  const courses = rows.filter((row) => row.kind === 'CRS');
  const enrollments = rows.filter((row) => row.kind === 'ENR');
  const onboardings = rows.filter((row) => row.kind === 'ONB');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [planNote, setPlanNote] = useState('');
  const [planId, setPlanId] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [mode, setMode] = useState('NOI_BO');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [cost, setCost] = useState('');
  const [courseId, setCourseId] = useState('');
  const [learner, setLearner] = useState('');
  const [hire, setHire] = useState('');
  const [busy, setBusy] = useState(false);
  const staff = people.filter((person) => person.status === 'ACTIVE' && person.accountKind !== 'CUSTOMER');

  const addPlan = async () => {
    if (!/^\d{4}$/.test(year)) return onError('Nhập năm kế hoạch.');
    setBusy(true);
    try {
      await onSave(makeHrDoc({
        kind: 'PLN', entity, status: 'Y', dept: 'PHONG_HANH_CHINH_NHAN_SU', owner: uid, by: uid,
        title: `Kế hoạch đào tạo ${year}`, note: planNote, body: { year: Number(year) }
      }), `Lập kế hoạch đào tạo ${year}`);
      setPlanNote('');
    } finally { setBusy(false); }
  };

  const addCourse = async () => {
    if (courseTitle.trim().length < 2) return onError('Nhập tên khóa học.');
    const expected = Number(cost || 0);
    if (!Number.isFinite(expected) || expected < 0) return onError('Chi phí dự kiến không hợp lệ.');
    setBusy(true);
    try {
      await onSave(makeHrDoc({
        kind: 'CRS', entity, status: 'D', dept: 'PHONG_HANH_CHINH_NHAN_SU', by: uid,
        title: courseTitle.trim(), body: { ref: planId, mode, start, end, cost: expected }
      }), `Thêm khóa ${courseTitle.trim()}`);
      setCourseTitle(''); setCost('');
    } finally { setBusy(false); }
  };

  const enroll = async () => {
    const course = courses.find((row) => row.id === courseId);
    const person = staff.find((item) => item.id === learner);
    if (!course || !person) return onError('Chọn khóa học và học viên.');
    setBusy(true);
    try {
      await onSave(makeHrDoc({
        kind: 'ENR', entity: course.entity, status: 'O', dept: person.departmentCode, owner: person.id, by: uid,
        title: String(course.body.title || ''),
        body: { ref: course.id, courseTitle: course.body.title, employeeName: person.fullName, attended: false, score: '', feedback: '' }
      }), `Ghi danh ${person.fullName}`);
      const viewers = Array.from(new Set([...course.viewers, person.id]));
      if (viewers.length <= 30) {
        await onSave(touchHrDoc(course, { viewers }), `Thêm học viên vào ${course.body.title || 'khóa học'}`);
      } else {
        onError('Khóa đã đủ 30 người mở trực tiếp. Học viên vẫn được ghi danh và thấy phiếu của mình.');
      }
    } finally { setBusy(false); }
  };

  const addOnboarding = async () => {
    const person = staff.find((item) => item.id === hire);
    if (!person) return onError('Chọn nhân sự mới.');
    setBusy(true);
    try {
      await onSave(makeHrDoc({
        kind: 'ONB', entity, status: 'O', dept: person.departmentCode, owner: person.id, by: uid,
        title: `Hội nhập ${person.fullName}`,
        body: { employeeName: person.fullName, checks: {} }
      }), `Mở checklist hội nhập cho ${person.fullName}`);
    } finally { setBusy(false); }
  };

  const toggleCheck = async (row: HrDoc, itemId: string) => {
    const checks = { ...(row.body.checks as Record<string, boolean> | undefined) };
    checks[itemId] = !checks[itemId];
    const done = ONBOARD_ITEMS.every((item) => checks[item.id]);
    await onSave(touchHrDoc(row, { status: done ? 'N' : 'O', body: { ...row.body, checks } }), 'Cập nhật checklist hội nhập');
  };

  return (
    <div className="space-y-6">
      {manager && (
        <form className="grid gap-2 md:grid-cols-3" onSubmit={(event) => { event.preventDefault(); void addPlan(); }}>
          <Field label="Năm"><input className={inputCls} value={year} onChange={(event) => setYear(event.target.value)} /></Field>
          <Field label="Định hướng"><input className={inputCls} value={planNote} onChange={(event) => setPlanNote(event.target.value)} /></Field>
          <div className="self-end"><button className={primaryBtn} disabled={busy} type="submit">Lưu kế hoạch năm</button></div>
        </form>
      )}
      <ul className="space-y-2 text-xs">
        {plans.map((plan) => <li key={plan.id} className="rounded-lg border border-slate-200 p-2"><strong>{String(plan.body.title)}</strong> · {String(plan.body.note || '')}</li>)}
        {!plans.length && <li className="text-slate-500">Chưa có kế hoạch năm.</li>}
      </ul>
      {manager && (
        <form className="grid gap-2 md:grid-cols-3" onSubmit={(event) => { event.preventDefault(); void addCourse(); }}>
          <Field label="Thuộc kế hoạch">
            <select className={inputCls} value={planId} onChange={(event) => setPlanId(event.target.value)}>
              <option value="">Không gắn</option>
              {plans.map((plan) => <option key={plan.id} value={plan.id}>{String(plan.body.title)}</option>)}
            </select>
          </Field>
          <Field label="Tên khóa"><input className={inputCls} value={courseTitle} onChange={(event) => setCourseTitle(event.target.value)} /></Field>
          <Field label="Hình thức">
            <select className={inputCls} value={mode} onChange={(event) => setMode(event.target.value)}>
              <option value="NOI_BO">Nội bộ</option>
              <option value="BEN_NGOAI">Bên ngoài</option>
            </select>
          </Field>
          <Field label="Bắt đầu"><input className={inputCls} type="date" value={start} onChange={(event) => setStart(event.target.value)} /></Field>
          <Field label="Kết thúc"><input className={inputCls} type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></Field>
          <Field label="Chi phí dự kiến (đồng)"><input className={inputCls} value={cost} onChange={(event) => setCost(event.target.value)} /></Field>
          <button className={primaryBtn} disabled={busy} type="submit">Thêm khóa học</button>
        </form>
      )}
      {courses.map((course) => (
        <article key={course.id} className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{String(course.body.title)} · {course.body.mode === 'BEN_NGOAI' ? 'Bên ngoài' : 'Nội bộ'}</p>
            <span>{String(course.body.start || '')} – {String(course.body.end || '')} · {Number(course.body.cost || 0).toLocaleString('vi-VN')} đồng</span>
          </div>
          <ul className="space-y-1">
            {enrollments.filter((row) => row.body.ref === course.id).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-32">{String(row.body.employeeName)}</span>
                {manager ? (
                  <>
                    <label className="flex items-center gap-1"><input type="checkbox" checked={Boolean(row.body.attended)} onChange={(event) => void patchEnrollment(row, { attended: event.target.checked }, 'Điểm danh')} /> Có mặt</label>
                    <input className={inputCls} style={{ width: 80 }} placeholder="Điểm" defaultValue={String(row.body.score || '')} onBlur={(event) => void patchEnrollment(row, { score: event.target.value }, 'Điểm sau đào tạo')} />
                    <input className={inputCls} style={{ flex: 1 }} placeholder="Đánh giá sau đào tạo" defaultValue={String(row.body.feedback || '')} onBlur={(event) => void patchEnrollment(row, { feedback: event.target.value }, 'Đánh giá sau đào tạo')} />
                  </>
                ) : (
                  <span>{row.body.attended ? 'Có mặt' : 'Chưa điểm danh'} · {String(row.body.score || '')} · {String(row.body.feedback || '')}</span>
                )}
              </li>
            ))}
          </ul>
        </article>
      ))}
      {enrollments.filter((row) => !courses.some((course) => course.id === row.body.ref)).map((row) => (
        <p key={row.id} className="text-xs text-slate-700">{String(row.body.employeeName)} · {String(row.body.courseTitle || 'Khóa học')} · {row.body.attended ? 'Có mặt' : 'Chưa điểm danh'} · {String(row.body.feedback || '')}</p>
      ))}
      {manager && (
        <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void enroll(); }}>
          <select className={inputCls} style={{ maxWidth: 220 }} value={courseId} onChange={(event) => setCourseId(event.target.value)}>
            <option value="">Khóa học</option>
            {courses.map((course) => <option key={course.id} value={course.id}>{String(course.body.title)}</option>)}
          </select>
          <select className={inputCls} style={{ maxWidth: 220 }} value={learner} onChange={(event) => setLearner(event.target.value)}>
            <option value="">Học viên</option>
            {staff.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
          </select>
          <button className={ghostBtn} disabled={busy} type="submit">Ghi danh</button>
        </form>
      )}
      <section className="space-y-3">
        <h4 className="text-sm font-bold">Đào tạo hội nhập</h4>
        {manager && (
          <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void addOnboarding(); }}>
            <select className={inputCls} style={{ maxWidth: 260 }} value={hire} onChange={(event) => setHire(event.target.value)}>
              <option value="">Nhân sự mới</option>
              {staff.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
            </select>
            <button className={primaryBtn} disabled={busy} type="submit">Mở checklist</button>
          </form>
        )}
        {onboardings.map((row) => {
          const checks = (row.body.checks || {}) as Record<string, boolean>;
          const mine = samePerson(row.owner, uid, profileId) || manager;
          return (
            <div key={row.id} className="rounded-lg border border-slate-200 p-3 text-xs">
              <p className="font-semibold">{String(row.body.employeeName || row.body.title)} · {hrStatusLabel('ONB', row.status)}</p>
              <ul className="mt-2 space-y-1">
                {ONBOARD_ITEMS.map((item) => (
                  <li key={item.id}>
                    <label className="flex items-start gap-2">
                      <input type="checkbox" disabled={!mine} checked={Boolean(checks[item.id])} onChange={() => void toggleCheck(row, item.id)} />
                      <span>{item.label}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>
    </div>
  );
}
