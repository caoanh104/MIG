import React, { useEffect, useMemo, useState } from 'react';
import { readLock } from '../../../lib/attendanceApi';
import { buildMonthlySummary, payrollExportRows, type EntityCode, type LeaveDoc, type LockDoc, type OtDoc, type TimesheetDoc, type WorkCalendar } from '../../../utils/attendance';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import { Card, btnPrimary, field, monthNow } from './parts';

interface Props {
  entity: EntityCode;
  sheets: TimesheetDoc[];
  leaves: LeaveDoc[];
  ots: OtDoc[];
  locks: LockDoc[];
  calendar: WorkCalendar;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const ReportTab: React.FC<Props> = ({ entity, sheets, leaves, ots, locks, calendar, onShowToast }) => {
  const [month, setMonth] = useState(monthNow());
  const [department, setDepartment] = useState('');
  const departments = useMemo(() => {
    const map = new Map<string, string>();
    [...sheets, ...leaves, ...ots].forEach((item) => {
      if (item.departmentCode) map.set(item.departmentCode, item.departmentName || item.departmentCode);
    });
    return Array.from(map.entries());
  }, [sheets, leaves, ots]);
  const knownLock = locks.find((item) => item.yearMonth === month);
  const [fetchedLock, setFetchedLock] = useState<boolean | null>(null);
  useEffect(() => {
    if (knownLock) {
      setFetchedLock(knownLock.locked);
      return undefined;
    }
    let stop = false;
    readLock(entity, month).then((row) => { if (!stop) setFetchedLock(!!row?.locked); }).catch(() => { if (!stop) setFetchedLock(false); });
    return () => { stop = true; };
  }, [entity, month, knownLock]);
  const locked = knownLock ? knownLock.locked : !!fetchedLock;
  const rows = useMemo(() => buildMonthlySummary({
    entity,
    yearMonth: month,
    sheets,
    leaves,
    ots,
    locked,
    departmentCode: department || undefined
  }, calendar), [entity, month, sheets, leaves, ots, locked, department, calendar]);

  return (
    <Card
      title="Báo cáo tháng cho lương"
      hint="Ngày công lấy từ bảng công (công, nửa ngày, công tác). Phép và làm thêm chỉ tính đơn đã duyệt, không cộng vào ngày công. Phân hệ lương sẽ đọc các cột này sau."
      right={
        <div className="flex flex-wrap gap-2">
          <input type="month" className={field} value={month} onChange={(event) => setMonth(event.target.value)} />
          <select className={field} value={department} onChange={(event) => setDepartment(event.target.value)}>
            <option value="">Mọi phòng</option>
            {departments.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          <button
            type="button"
            className={btnPrimary}
            onClick={() => void downloadXlsx(`cong-phep-ot-${entity}-${month}.xlsx`, payrollExportRows(rows), { sheetName: 'Cong phep OT' })
              .then(() => onShowToast('Đã tải Excel.', 'success'))
              .catch((error: unknown) => onShowToast(xlsxFailureMessage(error), 'error'))}
          >
            Xuất Excel
          </button>
        </div>
      }
    >
      <p className="mb-2 text-[11px] text-slate-500">{locked ? 'Tháng đã chốt công.' : 'Tháng chưa chốt công.'} {rows.length} nhân sự.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="text-slate-500">
              <th className="py-1">Nhân sự</th><th>Phòng</th><th>Ngày công</th><th>Phép năm</th><th>Phép khác</th><th>OT</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.personKey} className="border-t border-slate-100">
                <td className="py-1">{row.employeeName}</td>
                <td>{row.departmentName}</td>
                <td>{row.ngayCong}</td>
                <td>{row.phepNamDuyet}</td>
                <td>{row.phepKhacDuyet}</td>
                <td>{row.otTong}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
};

export default ReportTab;
