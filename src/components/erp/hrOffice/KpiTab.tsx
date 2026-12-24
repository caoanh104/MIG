import React, { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import { weekRate } from '../../../utils/workPlan';
import {
  criteriaOf,
  deptHeadIds,
  gradeFromScore,
  hrStatusLabel,
  KPI_GRADES,
  kpiExportRows,
  makeHrDoc,
  marksOf,
  periodIssue,
  samePerson,
  touchHrDoc,
  weekRatePercent,
  weightIssue,
  weightedScore,
  type HrDoc,
  type HrEntity,
  type KpiCriterion
} from '../../../utils/hrOffice';
import type { ERPUserAccount } from '../../../types/erp';
import { DEPARTMENT_DIRECTORY } from '../../../data/rbacSeedData';
import { Field, ghostBtn, inputCls, primaryBtn } from './ui';

interface Props {
  rows: HrDoc[];
  entity: HrEntity;
  uid: string;
  profileId?: string;
  dept: string;
  manager: boolean;
  head: boolean;
  people: ERPUserAccount[];
  onSave: (doc: HrDoc, summary: string) => Promise<void>;
  onError: (message: string) => void;
  onInfo: (message: string) => void;
}

export function KpiTab({ rows, entity, uid, profileId = '', dept, manager, head, people, onSave, onError, onInfo }: Props) {
  const mineId = (id: string) => samePerson(id, uid, profileId);
  const sets = rows.filter((row) => row.kind === 'SET');
  const reviews = rows.filter((row) => row.kind === 'REV');
  const [targetDept, setTargetDept] = useState(dept);
  const [position, setPosition] = useState('');
  const [lines, setLines] = useState<KpiCriterion[]>([{ id: 'c1', name: '', weight: 100, target: '' }]);
  const [setId, setSetId] = useState('');
  const [period, setPeriod] = useState('MONTH');
  const [periodKey, setPeriodKey] = useState(`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`);
  const [busy, setBusy] = useState(false);

  const addSet = async () => {
    const issue = weightIssue(lines);
    if (issue) return onError(issue);
    if (position.trim().length < 2) return onError('Nhập chức danh áp dụng.');
    setBusy(true);
    try {
      await onSave(makeHrDoc({
        kind: 'SET', entity, status: 'Y', dept: targetDept || dept, owner: uid, by: uid,
        title: `KPI ${position.trim()}`,
        body: { position: position.trim(), criteria: lines.map((line) => ({ ...line, name: line.name.trim(), target: line.target.trim() })) }
      }), `Ban hành bộ KPI ${position.trim()}`);
    } finally { setBusy(false); }
  };

  const mine = reviews.find((row) => mineId(row.owner) && row.body.periodKey === periodKey);
  const chosen = sets.find((row) => row.id === setId);

  const startReview = async () => {
    if (!chosen) return onError('Chọn bộ tiêu chí.');
    const issue = periodIssue(period, periodKey);
    if (issue) return onError(issue);
    if (mine) return onError('Bạn đã có phiếu kỳ này.');
    const heads = deptHeadIds(people, dept).filter((id) => !mineId(id));
    setBusy(true);
    try {
      await onSave(makeHrDoc({
        kind: 'REV', entity, status: 'S', dept, owner: uid, by: uid, viewers: heads,
        title: people.find((person) => mineId(person.id))?.fullName || 'Nhân viên',
        body: {
          employeeName: people.find((person) => mineId(person.id))?.fullName || '',
          deptName: people.find((person) => mineId(person.id))?.departmentName || dept,
          period, periodKey, setId: chosen.id, position: chosen.body.position || '',
          s: [], m: [], g: '', hn: '', weekRate: ''
        }
      }), `Tự đánh giá KPI ${periodKey}`);
    } finally { setBusy(false); }
  };

  const pullWeek = async (review: HrDoc) => {
    const year = String(review.body.periodKey || '').slice(0, 4);
    const snaps = await Promise.all(Array.from({ length: 53 }, async (_, index) => {
      const weekId = `${year}-W${String(index + 1).padStart(2, '0')}`;
      try {
        return await getDoc(doc(db, 'erp_work_plans', `wp-${uid}-${weekId}`));
      } catch {
        return null;
      }
    }));
    const rates = snaps
      .filter((snap): snap is NonNullable<typeof snap> => !!snap && snap.exists())
      .map((snap) => snap.data() as { kind?: string; tasks?: Parameters<typeof weekRate>[0]['tasks'] })
      .filter((row) => row.kind === 'WEEK')
      .map((row) => weekRate({ tasks: row.tasks || [] }));
    const percent = weekRatePercent(rates);
    if (percent == null) return onInfo('Chưa có kế hoạch tuần trong năm của kỳ này.');
    await onSave(touchHrDoc(review, { body: { ...review.body, weekRate: percent } }), 'Gắn tỷ lệ hoàn thành kế hoạch tuần');
    onInfo(`Đã gắn tỷ lệ tuần ${percent}%.`);
  };

  const saveSelf = async (review: HrDoc, marks: Array<{ id: string; score: number }>) => {
    await onSave(touchHrDoc(review, { body: { ...review.body, s: marks, m: review.body.m || [], g: review.body.g || '' } }), 'Lưu tự đánh giá');
  };

  const saveMgr = async (review: HrDoc, marks: Array<{ id: string; score: number }>) => {
    await onSave(touchHrDoc(review, { status: 'M', body: { ...review.body, s: review.body.s || [], m: marks, g: review.body.g || '' } }), 'Quản lý đánh giá KPI');
  };

  const saveHr = async (review: HrDoc, grade: string, note: string) => {
    await onSave(touchHrDoc(review, { status: 'H', body: { ...review.body, g: grade, hn: note } }), 'HC-NS xếp loại KPI');
  };

  const exportSheet = async () => {
    try {
      await downloadXlsx(`KPI-${entity}.xlsx`, kpiExportRows(reviews, sets), { sheetName: 'KPI' });
    } catch (error) {
      onError(xlsxFailureMessage(error));
    }
  };

  return (
    <div className="space-y-6">
      {manager && (
        <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void addSet(); }}>
          <p className="text-xs font-bold">Bộ tiêu chí theo phòng / chức danh</p>
          <Field label="Phòng áp dụng">
            <select className={inputCls} value={targetDept} onChange={(event) => setTargetDept(event.target.value)}>
              {Object.entries(DEPARTMENT_DIRECTORY).map(([code, item]) => <option key={code} value={code}>{item.name}</option>)}
            </select>
          </Field>
          <Field label="Chức danh"><input className={inputCls} value={position} onChange={(event) => setPosition(event.target.value)} /></Field>
          {lines.map((line, index) => (
            <div key={line.id} className="grid gap-2 md:grid-cols-4">
              <input className={inputCls} placeholder="Tiêu chí" value={line.name} onChange={(event) => setLines(lines.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} />
              <input className={inputCls} type="number" placeholder="Trọng số" value={line.weight} onChange={(event) => setLines(lines.map((item, i) => i === index ? { ...item, weight: Number(event.target.value) } : item))} />
              <input className={inputCls} placeholder="Chỉ tiêu" value={line.target} onChange={(event) => setLines(lines.map((item, i) => i === index ? { ...item, target: event.target.value } : item))} />
              <button type="button" className={ghostBtn} onClick={() => setLines(lines.filter((_, i) => i !== index))}>Bỏ</button>
            </div>
          ))}
          <div className="flex gap-2">
            <button type="button" className={ghostBtn} onClick={() => {
              const used = new Set(lines.map((line) => line.id));
              let n = lines.length + 1;
              while (used.has(`c${n}`)) n += 1;
              setLines([...lines, { id: `c${n}`, name: '', weight: 0, target: '' }]);
            }}>Thêm tiêu chí</button>
            <button className={primaryBtn} disabled={busy} type="submit">Lưu bộ tiêu chí</button>
          </div>
        </form>
      )}
      <ul className="space-y-1 text-xs">
        {sets.map((row) => <li key={row.id}>{String(row.body.title)} · {criteriaOf(row).map((item) => `${item.name} ${item.weight}%`).join(', ')}</li>)}
      </ul>
      <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void startReview(); }}>
        <select className={inputCls} style={{ maxWidth: 240 }} value={setId} onChange={(event) => setSetId(event.target.value)}>
          <option value="">Bộ tiêu chí của tôi</option>
          {sets.filter((row) => row.dept === dept).map((row) => <option key={row.id} value={row.id}>{String(row.body.title)}</option>)}
        </select>
        <select className={inputCls} style={{ maxWidth: 120 }} value={period} onChange={(event) => setPeriod(event.target.value)}>
          <option value="MONTH">Tháng</option>
          <option value="QUARTER">Quý</option>
          <option value="YEAR">Năm</option>
        </select>
        <input className={inputCls} style={{ maxWidth: 140 }} value={periodKey} onChange={(event) => setPeriodKey(event.target.value)} placeholder="2026-12" />
        <button className={primaryBtn} disabled={busy} type="submit">Mở phiếu tự đánh giá</button>
      </form>
      {reviews.map((review) => (
        <ReviewCard
          key={review.id}
          review={review}
          set={sets.find((row) => row.id === String(review.body.setId || ''))}
          uid={uid}
          profileId={profileId}
          manager={manager}
          head={head}
          onSelf={(marks) => saveSelf(review, marks)}
          onMgr={(marks) => saveMgr(review, marks)}
          onHr={(grade, note) => saveHr(review, grade, note)}
          onWeek={() => pullWeek(review)}
          onError={onError}
        />
      ))}
      {manager && <button type="button" className={ghostBtn} onClick={() => void exportSheet()}>Xuất Excel</button>}
    </div>
  );
}

function collectMarks(
  criteria: KpiCriterion[],
  rows: Array<{ id: string; score: number }>,
  read: (rows: Array<{ id: string; score: number }>, id: string) => number | ''
): Array<{ id: string; score: number }> | null {
  const marks: Array<{ id: string; score: number }> = [];
  for (const item of criteria) {
    const score = read(rows, item.id);
    if (score === '' || !Number.isFinite(score) || score < 0 || score > 100) return null;
    marks.push({ id: item.id, score });
  }
  return marks;
}

function ReviewCard({
  review, set, uid, profileId = '', manager, head, onSelf, onMgr, onHr, onWeek, onError
}: {
  review: HrDoc;
  set?: HrDoc;
  uid: string;
  profileId?: string;
  manager: boolean;
  head: boolean;
  onSelf: (marks: Array<{ id: string; score: number }>) => Promise<void>;
  onMgr: (marks: Array<{ id: string; score: number }>) => Promise<void>;
  onHr: (grade: string, note: string) => Promise<void>;
  onWeek: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const criteria = criteriaOf(set);
  const [self, setSelf] = useState(marksOf(review.body.s));
  const [mgr, setMgr] = useState(marksOf(review.body.m));
  const [grade, setGrade] = useState(String(review.body.g || ''));
  const [note, setNote] = useState(String(review.body.hn || ''));
  useEffect(() => {
    setSelf(marksOf(review.body.s));
    setMgr(marksOf(review.body.m));
    setGrade(String(review.body.g || ''));
    setNote(String(review.body.hn || ''));
  }, [review.id, review.up, review.status]);
  const selfScore = weightedScore(criteria, self.length ? self : marksOf(review.body.s));
  const mgrScore = weightedScore(criteria, mgr.length ? mgr : marksOf(review.body.m));
  const mine = samePerson(review.owner, uid, profileId);
  const markValue = (rows: Array<{ id: string; score: number }>, id: string) => rows.find((row) => row.id === id)?.score ?? '';
  const write = (rows: Array<{ id: string; score: number }>, id: string, score: number) => {
    const next = rows.filter((row) => row.id !== id);
    next.push({ id, score });
    return next;
  };

  return (
    <article className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{String(review.body.employeeName || review.body.title)} · {String(review.body.periodKey)} · {hrStatusLabel('REV', review.status)}</p>
        <span>Tự đánh giá {selfScore ?? '—'} · Quản lý {mgrScore ?? '—'} · Tuần {String(review.body.weekRate || '—')}</span>
      </div>
      {criteria.map((item) => (
        <div key={item.id} className="grid items-center gap-2 md:grid-cols-[1fr_80px_80px]">
          <span>{item.name} ({item.weight}%) · chỉ tiêu {item.target}</span>
          <input className={inputCls} type="number" min={0} max={100} disabled={!mine || review.status !== 'S'} value={markValue(self, item.id)} onChange={(event) => setSelf(event.target.value === '' ? self.filter((row) => row.id !== item.id) : write(self, item.id, Number(event.target.value)))} />
          <input className={inputCls} type="number" min={0} max={100} disabled={!(head || manager) || mine} value={markValue(mgr, item.id)} onChange={(event) => setMgr(event.target.value === '' ? mgr.filter((row) => row.id !== item.id) : write(mgr, item.id, Number(event.target.value)))} />
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {mine && review.status === 'S' && (
          <>
            <button type="button" className={ghostBtn} onClick={() => onWeek().catch((error) => onError(error instanceof Error ? error.message : 'Không lấy được kế hoạch tuần.'))}>Lấy tỷ lệ kế hoạch tuần</button>
            <button type="button" className={primaryBtn} onClick={() => { const marks = collectMarks(criteria, self, markValue); if (!marks) return onError('Chấm đủ các tiêu chí. Ô trống không tính là 0.'); void onSelf(marks); }}>Lưu tự đánh giá</button>
          </>
        )}
        {(head || manager) && !mine && (review.status === 'S' || review.status === 'M') && (
          <button type="button" className={primaryBtn} onClick={() => { const marks = collectMarks(criteria, mgr, markValue); if (!marks) return onError('Chấm đủ các tiêu chí. Ô trống không tính là 0.'); void onMgr(marks); }}>Lưu đánh giá quản lý</button>
        )}
        {mgrScore != null && <span>Gợi ý xếp loại: {gradeFromScore(mgrScore)}</span>}
      </div>
      {manager && !mine && (
        <div className="flex flex-wrap gap-2">
          <select className={inputCls} style={{ maxWidth: 180 }} value={grade} onChange={(event) => setGrade(event.target.value)}>
            <option value="">Xếp loại HC-NS</option>
            {KPI_GRADES.map((item) => <option key={item}>{item}</option>)}
          </select>
          <input className={inputCls} style={{ flex: 1 }} placeholder="Nhận xét" value={note} onChange={(event) => setNote(event.target.value)} />
          <button type="button" className={ghostBtn} onClick={() => { if (!grade) return onError('Chọn xếp loại.'); void onHr(grade, note); }}>Lưu xếp loại</button>
        </div>
      )}
    </article>
  );
}
