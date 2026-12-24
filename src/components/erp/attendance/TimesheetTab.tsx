import React, { useEffect, useMemo, useState } from 'react';
import { attendanceError, readLock, saveCalendar, saveLock, saveTimesheets } from '../../../lib/attendanceApi';
import {
  DAY_LABEL,
  blankCalendar,
  blankLock,
  blankSheet,
  calendarDocId,
  canEditTimesheet,
  canLockMonth,
  canUnlockMonth,
  countMarks,
  daysInMonth,
  emptyDays,
  linkEmployee,
  parseTimesheetMatrix,
  sheetDocId,
  templateRows,
  workDayEquivalent,
  type AttActor,
  type CalendarDoc,
  type DayCode,
  type EmployeeMatch,
  type EntityCode,
  type ImportRow,
  type LockDoc,
  type SaturdayMode,
  type TimesheetDoc,
  type WorkCalendar
} from '../../../utils/attendance';
import type { AccountMatch } from '../../../utils/attendance';
import { downloadXlsx, readXlsxMatrix, xlsxFailureMessage } from '../../../utils/xlsxExport';
import { Card, btnGhost, btnPrimary, field, monthNow } from './parts';

const CYCLE: DayCode[] = ['.', 'C', 'N', 'P', 'K', 'L', 'T'];
const TONE: Record<DayCode, string> = {
  C: 'bg-emerald-100 text-emerald-900',
  N: 'bg-lime-100 text-lime-900',
  P: 'bg-sky-100 text-sky-900',
  K: 'bg-rose-100 text-rose-900',
  L: 'bg-amber-100 text-amber-900',
  T: 'bg-indigo-100 text-indigo-900',
  '.': 'bg-slate-50 text-slate-400'
};

interface Props {
  actor: AttActor;
  entity: EntityCode;
  sheets: TimesheetDoc[];
  locks: LockDoc[];
  employees: EmployeeMatch[];
  accounts: AccountMatch[];
  hr: boolean;
  calendar: WorkCalendar;
  calendarDoc: CalendarDoc | null;
  onCalendar: (next: WorkCalendar) => void;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const TimesheetTab: React.FC<Props> = ({ actor, entity, sheets, locks, employees, accounts, hr, calendar, calendarDoc, onCalendar, onShowToast }) => {
  const [month, setMonth] = useState(monthNow());
  const [personKey, setPersonKey] = useState(actor.profileId || actor.uid);
  const [draft, setDraft] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<ImportRow[] | null>(null);
  const [overwriteOk, setOverwriteOk] = useState(false);
  const savedHolidays = calendar.holidays.join('\n');
  const [holidayText, setHolidayText] = useState(savedHolidays);
  const [holidayBase, setHolidayBase] = useState(savedHolidays);
  if (savedHolidays !== holidayBase) {
    setHolidayBase(savedHolidays);
    if (holidayText === holidayBase) setHolidayText(savedHolidays);
  }
  const [busy, setBusy] = useState(false);
  const people = useMemo(
    () => employees.filter((item) => item.entity === entity).map((item) => linkEmployee(item, accounts)),
    [employees, accounts, entity]
  );
  const selected = people.find((item) => item.personKey === personKey) || null;
  const selfSheet = sheets.find((item) => item.yearMonth === month && (item.ownerUid === actor.uid || item.personKey === actor.profileId));
  const activeLink = hr ? selected : null;
  const stored = hr
    ? sheets.find((item) => item.yearMonth === month && item.personKey === personKey)
    : selfSheet;
  const days = draft ?? stored?.days ?? emptyDays();
  const knownLock = locks.find((item) => item.yearMonth === month);
  const [remoteLocked, setRemoteLocked] = useState<boolean | null>(null);
  React.useEffect(() => {
    if (knownLock) {
      setRemoteLocked(knownLock.locked);
      return undefined;
    }
    let stop = false;
    readLock(entity, month).then((row) => { if (!stop) setRemoteLocked(!!row?.locked); }).catch(() => { if (!stop) setRemoteLocked(false); });
    return () => { stop = true; };
  }, [entity, month, knownLock]);
  const locked = knownLock ? knownLock.locked : !!remoteLocked;
  const ownRow = !!activeLink && (activeLink.ownerUid === actor.uid || activeLink.profileId === actor.uid || activeLink.personKey === actor.uid || activeLink.profileId === actor.profileId || activeLink.ownerUid === actor.profileId);
  const editable = hr && canEditTimesheet(actor, locked) && !!activeLink && !ownRow;
  const counts = countMarks(days, month);
  const total = daysInMonth(month);

  const choose = (key: string) => {
    setPersonKey(key);
    const found = sheets.find((item) => item.yearMonth === month && item.personKey === key);
    setDraft(found?.days ?? emptyDays());
    setNote(found?.note || '');
  };

  const cycle = (index: number) => {
    if (!editable || index >= total) return;
    const next = days.split('');
    const at = CYCLE.indexOf((next[index] as DayCode) || '.');
    next[index] = CYCLE[(at + 1) % CYCLE.length];
    setDraft(next.join(''));
  };

  const save = async () => {
    if (!activeLink) return;
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const sheet: TimesheetDoc = {
        ...(stored || blankSheet(activeLink, month, now)),
        ...activeLink,
        id: sheetDocId(entity, activeLink.personKey, month),
        kind: 'SHEET',
        yearMonth: month,
        days: (draft ?? stored?.days ?? emptyDays()).padEnd(31, '.').slice(0, 31),
        note: note.slice(0, 500),
        updatedBy: actor.name,
        updatedAt: now
      };
      await saveTimesheets([sheet], actor);
      setDraft(null);
      onShowToast('Đã lưu bảng công.', 'success');
    } catch (error) {
      onShowToast(attendanceError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (file: File) => {
    try {
      const matrix = await readXlsxMatrix(await file.arrayBuffer());
      const parsed = parseTimesheetMatrix(matrix, employees, accounts, { entity, yearMonth: month });
      if (parsed.error) {
        onShowToast(parsed.error, 'error');
        return;
      }
      setOverwriteOk(false);
      setPreview(parsed.rows);
    } catch (error) {
      onShowToast(xlsxFailureMessage(error), 'error');
    }
  };

  const savePreview = async () => {
    const valid = (preview || []).filter((row) => row.errors.length === 0 && row.link);
    if (!valid.length) return;
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const batch = valid.map((row) => {
        const link = row.link!;
        const existing = sheets.find((item) => item.personKey === link.personKey && item.yearMonth === row.yearMonth);
        return {
          ...(existing || blankSheet(link, row.yearMonth, now)),
          ...link,
          id: sheetDocId(link.entity, link.personKey, row.yearMonth),
          kind: 'SHEET' as const,
          yearMonth: row.yearMonth,
          days: row.days,
          note: row.note,
          updatedBy: actor.name,
          updatedAt: now
        };
      });
      const blocked = locks.filter((item) => item.locked).map((item) => `${item.entity}-${item.yearMonth}`);
      const ownKeys = new Set([actor.uid, actor.profileId].filter(Boolean));
      const isOwn = (item: TimesheetDoc) => ownKeys.has(item.ownerUid) || ownKeys.has(item.profileId) || ownKeys.has(item.personKey);
      const open = batch.filter((item) => !blocked.includes(`${item.entity}-${item.yearMonth}`) && !isOwn(item));
      const skippedOwn = batch.filter(isOwn).length;
      if (skippedOwn) onShowToast(`Bỏ ${skippedOwn} dòng là bảng công của chính bạn.`, 'info');
      if (!open.length) {
        throw new Error(skippedOwn === batch.length
          ? 'Không lưu được: các dòng hợp lệ là bảng công của chính bạn.'
          : skippedOwn
            ? 'Không còn dòng để lưu: bảng của bạn bị bỏ, các dòng khác thuộc tháng đã chốt.'
            : 'Các tháng trong file đã chốt công.');
      }
      const replaced = open.filter((item) => sheets.some((sheet) => sheet.personKey === item.personKey && sheet.yearMonth === item.yearMonth));
      if (replaced.length && !overwriteOk) {
        setOverwriteOk(true);
        onShowToast(`Có ${replaced.length} dòng ghi đè bảng đang có. Bấm xác nhận để lưu.`, 'info');
        return;
      }
      const result = await saveTimesheets(open, actor);
      setPreview(null);
      setOverwriteOk(false);
      onShowToast(`Đã lưu ${result.saved} bảng công (${result.batches} đợt${replaced.length ? `, ghi đè ${replaced.length}` : ''}).`, 'success');
    } catch (error) {
      onShowToast(attendanceError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleLock = async (lock: boolean) => {
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const current = locks.find((item) => item.yearMonth === month) || blankLock(entity, month, now);
      const next: LockDoc = lock
        ? { ...current, id: current.id, locked: true, lockedBy: actor.name, lockedAt: now, updatedAt: now }
        : { ...current, locked: false, unlockedBy: actor.name, unlockedAt: now, updatedAt: now };
      await saveLock(next, actor);
      onShowToast(lock ? 'Đã chốt công tháng này.' : 'Đã mở chốt công.', 'success');
    } catch (error) {
      onShowToast(attendanceError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const firstWeekday = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).getDay();
  const offset = (firstWeekday + 6) % 7;

  return (
    <div className="space-y-4">
      <Card
        title="Bảng công tháng"
        hint="Bấm một ngày để đổi ký hiệu. C công, N nửa ngày, P phép, K không phép, L lễ, T công tác."
        right={
          <div className="flex flex-wrap gap-2">
            <input type="month" className={field} value={month} onChange={(event) => {
              const next = event.target.value;
              const found = sheets.find((item) => item.yearMonth === next && item.personKey === (hr ? personKey : (selfSheet?.personKey || personKey)));
              setMonth(next);
              setDraft(null);
              setNote(found?.note || '');
            }} />
            {hr && (
              <select className={field} value={personKey} onChange={(event) => choose(event.target.value)}>
                <option value="">Chọn nhân sự</option>
                {people.map((item) => <option key={item.personKey} value={item.personKey}>{item.employeeCode ? `${item.employeeCode} — ` : ''}{item.employeeName}</option>)}
              </select>
            )}
          </div>
        }
      >
        {ownRow && <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">Không sửa bảng công của chính mình.</p>}
        {locked && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Tháng {month} đã chốt công. Chỉ Ban Giám đốc mở lại được.</p>}
        {!hr && !stored && <p className="text-xs text-slate-500">Chưa có bảng công tháng {month}. Hành chính – Nhân sự nhập hoặc nhập từ Excel.</p>}
        <div className="grid grid-cols-7 gap-1 text-center text-[11px]">
          {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((label) => <div key={label} className="font-semibold text-slate-400">{label}</div>)}
          {Array.from({ length: offset }, (_, i) => <div key={`e-${i}`} />)}
          {Array.from({ length: total }, (_, index) => {
            const code = (days[index] as DayCode) || '.';
            return (
              <button key={index} type="button" disabled={!editable} onClick={() => cycle(index)} className={`rounded-lg px-1 py-2 ${TONE[code]} disabled:cursor-default`}>
                <div className="font-mono text-[10px]">{index + 1}</div>
                <div className="font-bold">{code === '.' ? '·' : code}</div>
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
          {(Object.keys(DAY_LABEL) as DayCode[]).filter((code) => code !== '.').map((code) => (
            <span key={code} className={`rounded px-2 py-0.5 ${TONE[code]}`}>{code} {DAY_LABEL[code]}: {counts[code]}</span>
          ))}
          <span className="rounded bg-slate-800 px-2 py-0.5 font-semibold text-white">Ngày công {workDayEquivalent(counts)}</span>
        </div>
        {editable && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input className={`${field} max-w-md`} placeholder="Ghi chú" value={note} onChange={(event) => setNote(event.target.value)} />
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => void save()}>Lưu bảng công</button>
          </div>
        )}
      </Card>
      {hr && (
        <Card title="Nhập Excel và chốt công" hint="Xem trước từng dòng trước khi lưu. File máy chấm hoặc mẫu: cột mã/họ tên/email và cột ngày 1–31.">
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnGhost} onClick={() => void downloadXlsx(`mau-cham-cong-${month}.xlsx`, templateRows(), { sheetName: 'Cham cong' }).catch((error: unknown) => onShowToast(xlsxFailureMessage(error), 'error'))}>Tải mẫu Excel</button>
            <label className={btnGhost}>
              Chọn file Excel
              <input type="file" accept=".xlsx" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void onFile(file); event.target.value = ''; }} />
            </label>
            {canLockMonth(actor) && !locked && <button type="button" className={btnPrimary} disabled={busy} onClick={() => void toggleLock(true)}>Chốt công tháng</button>}
            {canUnlockMonth(actor) && locked && <button type="button" className={btnGhost} disabled={busy} onClick={() => void toggleLock(false)}>Mở chốt công</button>}
          </div>
          {preview && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead><tr className="text-slate-500"><th className="py-1">Dòng</th><th>Nhân sự</th><th>Tháng</th><th>Ngày công</th><th>Lỗi</th></tr></thead>
                <tbody>
                  {preview.map((row) => (
                    <tr key={row.line} className="border-t border-slate-100">
                      <td className="py-1">{row.line}</td>
                      <td>{row.link?.employeeName || '—'}</td>
                      <td>{row.yearMonth}</td>
                      <td>{workDayEquivalent(countMarks(row.days, row.yearMonth))}</td>
                      <td className="text-rose-700">{row.errors.join(' ')}{row.link && sheets.some((sheet) => sheet.personKey === row.link?.personKey && sheet.yearMonth === row.yearMonth) ? ' Sẽ ghi đè bảng đang có.' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 flex gap-2">
                <button type="button" className={btnPrimary} disabled={busy} onClick={() => void savePreview()}>{overwriteOk ? 'Xác nhận ghi đè và lưu' : 'Lưu các dòng hợp lệ'}</button>
                <button type="button" className={btnGhost} onClick={() => setPreview(null)}>Đóng xem trước</button>
              </div>
            </div>
          )}
        </Card>
      )}
      {hr && (
        <Card title="Lịch làm việc" hint="Mặc định thứ bảy nghỉ. Ngày lễ không tính vào đơn nghỉ. Hành chính – Nhân sự của pháp nhân được sửa.">
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-[11px] text-slate-500">Thứ bảy
              <select className={field} value={calendar.saturday} onChange={(event) => onCalendar({ ...calendar, saturday: event.target.value as SaturdayMode })}>
                <option value="OFF">Nghỉ</option>
                <option value="HALF">Nửa ngày</option>
                <option value="WORK">Làm việc</option>
              </select>
            </label>
            <label className="text-[11px] text-slate-500">Ngày lễ (mỗi dòng YYYY-MM-DD)
              <textarea className={field} rows={3} value={holidayText} onChange={(event) => setHolidayText(event.target.value)} />
            </label>
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => {
              const holidays = holidayText.split(/\s+/).map((item) => item.trim()).filter((item) => /^\d{4}-\d{2}-\d{2}$/.test(item)).slice(0, 40);
              const next = calendarDoc || blankCalendar(entity, new Date().toISOString());
              setBusy(true);
              void saveCalendar({ ...next, id: calendarDocId(entity), entity, saturday: calendar.saturday, holidays, updatedBy: actor.name, updatedAt: new Date().toISOString() }, actor)
                .then(() => { onCalendar({ saturday: calendar.saturday, holidays }); onShowToast('Đã lưu lịch làm việc.', 'success'); })
                .catch((error: unknown) => onShowToast(attendanceError(error), 'error'))
                .finally(() => setBusy(false));
            }}>Lưu lịch</button>
          </div>
        </Card>
      )}
    </div>
  );
};

export default TimesheetTab;
