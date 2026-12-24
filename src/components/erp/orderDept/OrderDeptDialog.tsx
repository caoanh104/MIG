/**
 * Lưu đồ đơn hàng MIG: việc của P. Văn phòng và P. Đầu tư trên một đơn (hợp đồng).
 * Mở từ thẻ hợp đồng (KD06, bàn phối hợp) hoặc từ bàn việc Văn phòng / Đầu tư.
 */
import React, { useState } from 'react';
import { useERP } from '../../../context/ERPContext';
import { auth } from '../../../lib/firebase';
import { useOrderDept, writeOrderDept, type DeptWriteInput } from '../../../lib/orderDeptApi';
import { Modal } from '../../common/Modal';
import { contractOrderQuantity } from '../../../utils/productionPlan';
import { planAlerts, whoOf } from '../../../utils/orderOffice';
import { OfficeSection } from './OfficeSection';
import { InvestSection } from './InvestSection';
import type { DeptContract, Toast } from './common';

export type DeptTab = 'OFFICE' | 'INVEST';

export default function OrderDeptDialog({
  contract,
  initialTab = 'OFFICE',
  onClose,
  onToast
}: {
  contract: DeptContract;
  initialTab?: DeptTab;
  onClose: () => void;
  onToast: Toast;
}) {
  const { currentUser, executionPlans, contracts } = useERP();
  const [tab, setTab] = useState<DeptTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const dept = useOrderDept({ contractId: contract.id });
  const uid = auth.currentUser?.uid || currentUser?.id || '';
  const who = whoOf(currentUser as unknown as Record<string, unknown>, uid);
  const full = contracts.find((c) => c.id === contract.id);
  const status = contract.status || full?.status || '';
  const plan = executionPlans.find((p) => p.contractId === contract.id && p.status === 'APPROVED') || null;
  const alerts = planAlerts(plan, contractOrderQuantity(full?.items));
  const shownContract = { ...contract, status };

  const run = async (input: DeptWriteInput, ok: string): Promise<boolean> => {
    setBusy(true);
    try {
      await writeOrderDept(input);
      onToast(ok, 'success');
      dept.reload();
      return true;
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Không lưu được.', 'error');
      dept.reload();
      return false;
    } finally {
      setBusy(false);
    }
  };

  const shared = { contract: shownContract, who, busy, run, onToast };
  const tabClass = (on: boolean) =>
    `rounded-lg px-3 py-1.5 text-xs font-bold ${on ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}`;

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="max-h-[88vh] w-full max-w-3xl space-y-3 overflow-auto rounded-2xl bg-white p-5 text-xs text-slate-800">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Văn phòng, Đầu tư — {contract.code}</h4>
            <p className="text-slate-500">
              {contract.entity}
              {contract.partnerName || full?.partnerName ? ` · ${contract.partnerName || full?.partnerName}` : ''} · Làn P. Văn phòng và P. Đầu tư
              của lưu đồ đơn hàng.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg bg-slate-100 px-3 py-1.5">
            Đóng
          </button>
        </div>
        <div className="flex gap-2" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'OFFICE'} className={tabClass(tab === 'OFFICE')} onClick={() => setTab('OFFICE')}>
            P. Văn phòng
          </button>
          <button type="button" role="tab" aria-selected={tab === 'INVEST'} className={tabClass(tab === 'INVEST')} onClick={() => setTab('INVEST')}>
            P. Đầu tư{dept.invests.length ? ` (${dept.invests.length})` : ''}
          </button>
        </div>
        {!dept.loaded && <p className="text-slate-500">Đang tải...</p>}
        {dept.error && <p className="rounded-lg bg-amber-50 p-2 text-amber-800">{dept.error}</p>}
        {tab === 'OFFICE' && (
          <OfficeSection {...shared} legal={dept.legal} archive={dept.archive} headcountAlert={alerts.headcount} />
        )}
        {tab === 'INVEST' && <InvestSection {...shared} invests={dept.invests} alerts={alerts} planId={plan?.id || ''} />}
      </div>
    </Modal>
  );
}
