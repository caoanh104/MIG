import React, { useEffect, useState } from 'react';
import { Modal } from '../../common/Modal';
import { X } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import type { ERPEmployee } from '../../../types/erp';
import { listEntityScope } from '../../../utils/dutyRoles';
import { canReadEmployeeHrData } from '../../../utils/hrAccess';
import { EmployeeHr, EmployeePrivate, blankHr, blankPrivate, isRecentSelfEdit, salaryListEntity, withPay } from '../../../utils/labourBook';
import { readHr, readPay, readPrivate, sideById, watchLabourSides } from '../../../utils/labourBookStore';
import { ContractExpiryReport } from './ContractExpiryReport';
import { LabourBookEditor, type LabourDraft } from './LabourBookEditor';

/** Phòng Tài chính xem sổ và báo cáo hết hạn. Không sửa, không xuất. */
export const LabourReviewDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { currentUser, employees } = useERP();
  const [tab, setTab] = useState<'list' | 'expiry'>('list');
  const [privates, setPrivates] = useState<Record<string, EmployeePrivate>>({});
  const [hrs, setHrs] = useState<Record<string, EmployeeHr>>({});
  const [draft, setDraft] = useState<LabourDraft | null>(null);
  const [error, setError] = useState('');
  const allowed = canReadEmployeeHrData(currentUser);

  useEffect(() => {
    if (!open || !allowed) return;
    return watchLabourSides(listEntityScope(currentUser), (privRows, hrRows) => {
      setPrivates(sideById(privRows));
      setHrs(sideById(hrRows));
    }, setError, salaryListEntity(currentUser));
  }, [open, allowed, currentUser]);

  const openRow = async (employee: ERPEmployee) => {
    try {
      const [personal, book, pay] = await Promise.all([readPrivate(employee), readHr(employee), readPay(employee)]);
      setDraft({
        employee,
        priv: personal || blankPrivate(employee, ''),
        hr: withPay(book || blankHr(employee, ''), pay)
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không mở được hồ sơ.');
    }
  };

  if (!open) return null;
  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-slate-900 px-5 py-3 text-white">
          <div>
            <h4 className="text-sm font-bold">Sổ lao động</h4>
            <p className="text-[11px] text-slate-300">Chỉ xem để đối chiếu. Không sửa và không xuất file.</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 p-4">
          {!allowed && <p className="text-xs text-slate-600">Tài khoản không có quyền xem sổ lao động.</p>}
          {error && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-800">{error}</p>}
          {allowed && (
            <>
              <div className="flex gap-2">
                <TabButton active={tab === 'list'} onClick={() => setTab('list')}>Danh sách</TabButton>
                <TabButton active={tab === 'expiry'} onClick={() => setTab('expiry')}>Báo cáo hợp đồng</TabButton>
              </div>
              {tab === 'list' && (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-[11px] font-bold uppercase text-slate-700">
                      <tr>
                        <th className="p-3">Họ tên</th>
                        <th className="p-3">Bộ phận</th>
                        <th className="p-3">Pháp nhân</th>
                        <th className="p-3"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {employees.map((employee) => (
                        <tr key={employee.id}>
                          <td className="p-3 font-semibold">
                            {employee.fullName}
                            {isRecentSelfEdit(privates[employee.id] || null) && (
                              <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">Mới cập nhật</span>
                            )}
                          </td>
                          <td className="p-3">{employee.department}</td>
                          <td className="p-3">{employee.entity}</td>
                          <td className="p-3 text-right">
                            <button type="button" className="rounded bg-slate-900 px-2 py-1 text-[11px] font-bold text-white" onClick={() => openRow(employee)}>Xem</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {tab === 'expiry' && (
                <ContractExpiryReport
                  employees={employees}
                  hrById={hrs}
                  canExport={false}
                  onExported={() => undefined}
                  onError={setError}
                />
              )}
            </>
          )}
        </div>
      </div>
      {draft && (
        <LabourBookEditor
          initial={draft}
          isNew={false}
          readOnly
          entityLocked
          saving={false}
          onClose={() => setDraft(null)}
          onSubmit={() => undefined}
        />
      )}
    </Modal>
  );
};

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>
      {children}
    </button>
  );
}
