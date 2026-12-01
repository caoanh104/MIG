import React, { useEffect, useState } from 'react';
import { Modal } from '../common/Modal';
import { X } from 'lucide-react';
import { ERPEmployee, ERPApprovalRequest } from '../../types/erp';
import { fetchErpDocumentById } from '../../lib/firebase';
import { employeeProfileRows, hrEmployeeIdFromApproval } from '../../utils/hrEmployeeProfile';

type ApprovalRef = Pick<ERPApprovalRequest, 'id' | 'title' | 'sourceId' | 'sourceType' | 'moduleCode'>;

interface HrEmployeeProfileDialogProps {
  approvalId: string | null;
  approvals: ApprovalRef[];
  employees: ERPEmployee[];
  onClose: () => void;
}

/** Đọc hồ sơ nhân sự đã có trên máy hoặc bằng quyền đọc hiện tại. Không ghi dữ liệu. */
export const HrEmployeeProfileDialog: React.FC<HrEmployeeProfileDialogProps> = ({
  approvalId,
  approvals,
  employees,
  onClose
}) => {
  const approval = approvals.find((item) => item.id === approvalId) || null;
  const employeeId = approval ? hrEmployeeIdFromApproval(approval) : '';
  const cached = employeeId ? employees.find((item) => item.id === employeeId) || null : null;
  const [remote, setRemote] = useState<ERPEmployee | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!approvalId || !employeeId || cached) {
      setRemote(null);
      setFailed(false);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    setRemote(null);
    fetchErpDocumentById<ERPEmployee>('erp_employees', employeeId)
      .then((doc) => {
        if (cancelled) return;
        if (!doc) {
          setFailed(true);
          return;
        }
        setRemote({ ...doc, id: employeeId });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [approvalId, employeeId, cached]);

  const profile = cached || (remote && (remote.id || employeeId) === employeeId ? remote : null);
  const waiting = Boolean(approvalId && employeeId && !cached && !profile && !failed);
  const rows = profile ? employeeProfileRows(profile) : [];

  return (
    <Modal
      open={Boolean(approvalId)}
      onClose={onClose}
      closeOnBackdrop
      className="fixed inset-0 z-[60] bg-slate-950/70 flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[85vh] overflow-hidden flex flex-col">
        <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
          <h4 className="text-sm font-bold">Hồ sơ nhân sự</h4>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white" aria-label="Đóng">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 text-xs space-y-3 overflow-y-auto">
          {approval?.title && <p className="font-bold text-slate-900 text-sm">{approval.title}</p>}
          {(loading || waiting) && <p className="text-slate-500">Đang mở hồ sơ...</p>}
          {!loading && !waiting && !profile && <p className="font-semibold text-rose-700">Không mở được hồ sơ.</p>}
          {!loading && !waiting && profile && rows.length === 0 && (
            <p className="text-slate-600">Hồ sơ chưa có nội dung.</p>
          )}
          {!loading && !waiting && rows.length > 0 && (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {rows.map((row) => (
                <div key={row.label} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                  <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{row.label}</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900 whitespace-pre-wrap break-words">{row.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        <div className="px-5 pb-5 flex justify-end">
          <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg font-semibold">
            Đóng
          </button>
        </div>
      </div>
    </Modal>
  );
};
