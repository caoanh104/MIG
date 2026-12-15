import React, { useState } from 'react';
import { Modal } from '../../common/Modal';
import { previewLabourBookFile, type LabourImportSheet } from '../../../utils/labourBookImport';

export const LabourBookImportPreview: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState<LabourImportSheet[] | null>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    setError('');
    setFileName(file.name);
    try {
      setSheets(await previewLabourBookFile(await file.arrayBuffer()));
    } catch (err) {
      setSheets(null);
      setError(err instanceof Error ? err.message : 'Không đọc được file Excel.');
    } finally {
      setReading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-slate-900 px-5 py-3 text-white">
          <div>
            <h4 className="text-sm font-bold">Nhập từ Excel</h4>
            <p className="text-[11px] text-slate-300">Chỉ xem trước những gì sẽ được đọc. Không ghi vào sổ.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-xs font-bold text-slate-200 hover:bg-white/10">Đóng</button>
        </div>
        <div className="space-y-4 overflow-y-auto p-5">
          <label className="block text-xs font-semibold text-slate-600">
            File sổ quản lý lao động (.xlsx)
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="mt-1 block w-full text-xs"
              onChange={(event) => readFile(event.target.files?.[0])}
            />
          </label>
          {reading && <p className="text-xs text-slate-500">Đang đọc {fileName}…</p>}
          {error && <p className="text-xs font-semibold text-rose-700">{error}</p>}
          {sheets?.map((sheet) => (
            <section key={sheet.sheetName || 'sheet'} className="space-y-2">
              <h5 className="text-xs font-bold text-slate-800">{sheet.sheetName || 'Sheet'} · {sheet.rows.length} dòng</h5>
              {!sheet.headerFound && <p className="text-xs text-rose-700">Không thấy hàng tiêu đề "Họ và Tên". File không đúng mẫu sổ.</p>}
              {sheet.missingColumns.length > 0 && (
                <p className="text-xs text-amber-800">Thiếu cột: {sheet.missingColumns.join(', ')}.</p>
              )}
              {sheet.rows.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full text-left text-[11px]">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-2 py-2">Dòng</th>
                        <th className="px-2 py-2">Họ và Tên</th>
                        <th className="px-2 py-2">Giới tính</th>
                        <th className="px-2 py-2">Bộ phận</th>
                        <th className="px-2 py-2">HĐLĐ lần 1</th>
                        <th className="px-2 py-2">Lần 2</th>
                        <th className="px-2 py-2">Lần 3</th>
                        <th className="px-2 py-2">Ghi chú</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sheet.rows.map((row) => (
                        <tr key={`${sheet.sheetName}-${row.sheetRow}`} className="border-t border-slate-100">
                          <td className="px-2 py-1.5">{row.sheetRow}</td>
                          <td className="px-2 py-1.5 font-semibold">{row.fullName}</td>
                          <td className="px-2 py-1.5">{row.gender}</td>
                          <td className="px-2 py-1.5">{row.department}{row.departmentMatch && row.departmentMatch !== row.department ? ` → ${row.departmentMatch}` : ''}</td>
                          <td className="px-2 py-1.5">{row.mappedContract1 || row.contract1Type}</td>
                          <td className="px-2 py-1.5">{row.mappedContract2}</td>
                          <td className="px-2 py-1.5">{row.mappedContract3}</td>
                          <td className="px-2 py-1.5 text-amber-800">{row.warnings.join(' ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      </div>
    </Modal>
  );
};
