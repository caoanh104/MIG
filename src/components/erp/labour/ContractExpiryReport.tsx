import React, { useMemo, useState } from 'react';
import type { ERPEmployee } from '../../../types/erp';
import {
  EmployeeHr,
  ExpiryStatusFilter,
  LABOUR_BOOK_DEFAULTS,
  assessContract,
  isIndefiniteContract,
  labourDepartments,
  sameLabourDepartment,
  formatVnDate,
  inCalendarMonth,
  matchesExpiryStatus,
  sortByNearestExpiry,
  summarizeAssessments,
  vietnamToday,
  vietnamYearMonth
} from '../../../utils/labourBook';
import { buildExpiryWorkbook, downloadWorkbook } from '../../../utils/labourBookExport';
const STATUS_OPTIONS: Array<{ id: ExpiryStatusFilter; label: string }> = [
  { id: 'ALL', label: 'Tất cả tình trạng' },
  { id: 'EXPIRED', label: 'Đã hết hạn' },
  { id: 'WITHIN_30', label: 'Trong 30 ngày' },
  { id: 'WITHIN_60', label: 'Trong 60 ngày' },
  { id: 'MISSING_DATE', label: 'Thiếu ngày hết hạn' }
];

export const ContractExpiryReport: React.FC<{
  employees: ERPEmployee[];
  hrById: Record<string, EmployeeHr | undefined>;
  canExport: boolean;
  onExported: (summary: string, count: number) => void;
  onError: (message: string) => void;
}> = ({ employees, hrById, canExport, onExported, onError }) => {
  const today = vietnamToday();
  const [entity, setEntity] = useState('ALL');
  const [department, setDepartment] = useState('ALL');
  const [kind, setKind] = useState('ALL');
  const [status, setStatus] = useState<ExpiryStatusFilter>('ALL');
  const [month, setMonth] = useState(vietnamYearMonth());
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);

  const assessed = useMemo(
    () => employees.map((employee) => assessContract(employee, hrById[employee.id] || null, today)).filter((row) => row.state !== 'TERMINATED' && row.state !== 'NONE'),
    [employees, hrById, today]
  );
  const departments = Array.from(new Set([
    ...labourDepartments(entity === 'MIG' || entity === 'MVN' || entity === 'MSG' ? entity : 'ALL'),
    ...assessed.map((row) => row.department).filter(Boolean)
  ])).sort((a, b) => a.localeCompare(b, 'vi'));
  const scoped = assessed.filter((row) => {
    if (entity !== 'ALL' && row.entity !== entity) return false;
    if (department !== 'ALL' && !sameLabourDepartment(row.department, department)) return false;
    if (kind === 'PROBATION' && row.contractKind !== 'Thử việc') return false;
    if (kind === 'SERVICE' && row.contractKind !== 'Hợp đồng dịch vụ') return false;
    if (kind === 'FIXED' && !row.contractKind.startsWith('Hợp đồng xác định thời hạn') && row.contractKind !== 'Xác định thời hạn') return false;
    if (kind === 'INDEFINITE' && row.state !== 'INDEFINITE' && !isIndefiniteContract(row.contractKind)) return false;
    if (search.trim()) {
      const needle = search.trim().toLocaleLowerCase('vi');
      if (!row.fullName.toLocaleLowerCase('vi').includes(needle)) return false;
    }
    return true;
  });
  const summary = summarizeAssessments(scoped);
  const visible = useMemo(() => {
    return sortByNearestExpiry(
      scoped.filter((row) => {
        if (!matchesExpiryStatus(row, status)) return false;
        if (status === 'MISSING_DATE' || !month) return true;
        return !!row.expiryDate && inCalendarMonth(row.expiryDate, month);
      })
    );
  }, [scoped, status, month]);

  const exportFile = async () => {
    if (!canExport) return;
    setExporting(true);
    try {
      const filterText = `Công ty: ${entity} · Đơn vị: ${department} · Tình trạng: ${status} · Tháng: ${month || 'mọi tháng'}`;
      const book = await buildExpiryWorkbook(visible, summary, filterText, today);
      await downloadWorkbook(book, 'Bao-cao-hop-dong-het-han.xlsx');
      onExported('Báo cáo hợp đồng hết hạn', visible.length);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Không xuất được báo cáo.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <SummaryCard label="Đã hết hạn" value={summary.expired} tone="text-red-700" />
        <SummaryCard label="Hết hạn trong 30 ngày" value={summary.within30} tone="text-amber-700" />
        <SummaryCard label="Hết hạn trong 60 ngày" value={summary.within60} tone="text-orange-700" />
        <SummaryCard label="Tổng số hợp đồng" value={summary.active} tone="text-emerald-700" />
      </div>
      <p className="text-[11px] text-slate-500">
        Mốc 60 ngày {LABOUR_BOOK_DEFAULTS.bucket60Includes30 ? 'tính gộp cả nhóm 30 ngày' : 'chỉ tính từ ngày 31 đến 60'}. Bốn ô tổng không bị thu hẹp bởi lọc tháng.
      </p>
      <div className="flex flex-wrap gap-2">
        <select className="rounded-lg border border-slate-300 p-2 text-xs" value={entity} onChange={(e) => setEntity(e.target.value)}>
          <option value="ALL">Mọi công ty</option>
          <option value="MIG">MIG</option>
          <option value="MVN">MVN</option>
          <option value="MSG">MSG</option>
        </select>
        <select className="rounded-lg border border-slate-300 p-2 text-xs" value={department} onChange={(e) => setDepartment(e.target.value)}>
          <option value="ALL">Mọi đơn vị</option>
          {departments.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <select className="rounded-lg border border-slate-300 p-2 text-xs" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="ALL">Mọi loại hợp đồng</option>
          <option value="SERVICE">Hợp đồng dịch vụ</option>
          <option value="PROBATION">Thử việc</option>
          <option value="FIXED">Xác định thời hạn</option>
          <option value="INDEFINITE">Không xác định thời hạn</option>
        </select>
        <select className="rounded-lg border border-slate-300 p-2 text-xs" value={status} onChange={(e) => setStatus(e.target.value as ExpiryStatusFilter)}>
          {STATUS_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
          Hết hạn trong tháng
          <input type="month" className="rounded-lg border border-slate-300 p-2 text-xs" value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
        <button type="button" className="rounded-lg bg-slate-100 px-2 text-[11px] font-bold text-slate-700" onClick={() => setMonth('')}>Mọi tháng</button>
        <input className="rounded-lg border border-slate-300 p-2 text-xs" placeholder="Tìm theo tên" value={search} onChange={(e) => setSearch(e.target.value)} />
        {canExport && (
          <button type="button" disabled={exporting} onClick={exportFile} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">
            {exporting ? 'Đang xuất...' : 'Xuất Excel'}
          </button>
        )}
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100 text-[11px] font-bold uppercase text-slate-700">
            <tr>
              {['Nhân viên', 'Công ty', 'Đơn vị', 'Chức danh', 'Số hợp đồng', 'Loại hợp đồng', 'Ngày hết hạn', 'Tình trạng'].map((title) => (
                <th key={title} className="p-3">{title}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {visible.length === 0 && (
              <tr><td colSpan={8} className="p-4 text-center text-slate-500">Không có hợp đồng khớp bộ lọc.</td></tr>
            )}
            {visible.map((row) => (
              <tr key={row.employeeId} className="hover:bg-slate-50">
                <td className="p-3 font-semibold">{row.fullName}</td>
                <td className="p-3">{row.entity}</td>
                <td className="p-3">{row.department}</td>
                <td className="p-3">{row.position}</td>
                <td className="p-3 font-mono">{row.contractNo}</td>
                <td className="p-3">{row.contractKind}</td>
                <td className="p-3">{row.expiryDate ? formatVnDate(row.expiryDate) : ''}</td>
                <td className="p-3">{row.statusLabel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

function SummaryCard({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
      <div className={`text-2xl font-black ${tone}`}>{value}</div>
    </div>
  );
}

