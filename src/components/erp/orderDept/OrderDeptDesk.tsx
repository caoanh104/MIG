/**
 * Bàn việc theo đơn của P. Văn phòng (Mục 26) và P. Đầu tư / Ban TGĐ / Tài chính (Mục 19).
 * Chỉ hiện với người có việc; quyền thật ở hàm máy chủ readOrderDept / writeOrderDept.
 */
import React, { lazy, Suspense, useMemo, useState } from 'react';
import { Briefcase, Landmark } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { auth } from '../../../lib/firebase';
import { useOrderDept } from '../../../lib/orderDeptApi';
import { isFinanceStaff, isInvestStaff, isOfficeStaff } from '../../../../functions/src/orderDept';
import { isBoard } from '../../../../functions/src/orderFlow';
import {
  ARCHIVE_STATUS_LABEL,
  INVEST_STATUS_LABEL,
  LEGAL_STATUS_LABEL,
  officeQueue,
  sortInvests,
  vnd,
  vnTime,
  whoOf,
  type DeptDoc
} from '../../../utils/orderOffice';
import { Badge, toneOf, type DeptContract, type Toast } from './common';
import type { DeptTab } from './OrderDeptDialog';

const OrderDeptDialog = lazy(() => import('./OrderDeptDialog'));

type Scope = 'OFFICE' | 'INVEST';

function asEntity(v: unknown): DeptContract['entity'] {
  return v === 'MVN' || v === 'MSG' ? v : 'MIG';
}

export default function OrderDeptDesk({ scope, onShowToast }: { scope: Scope; onShowToast: Toast }) {
  const { currentUser, contracts } = useERP();
  const uid = auth.currentUser?.uid || currentUser?.id || '';
  const who = whoOf(currentUser as unknown as Record<string, unknown>, uid);
  const nowMs = Date.now();
  const allowed = scope === 'OFFICE' ? isOfficeStaff(who, nowMs) || isBoard(who) : isInvestStaff(who) || isFinanceStaff(who, nowMs);
  const desk = useOrderDept(allowed ? { scope } : null);
  const [open, setOpen] = useState<{ contract: DeptContract; tab: DeptTab } | null>(null);
  const [showDone, setShowDone] = useState(false);

  const office = useMemo(
    () =>
      officeQueue(
        desk.docs,
        contracts.map((c) => ({ id: c.id, code: c.code, status: c.status, entity: c.entity }))
      ),
    [desk.docs, contracts]
  );
  const invests = useMemo(() => sortInvests(desk.docs.filter((d) => d.kind === 'INVEST')), [desk.docs]);

  if (!allowed) return null;

  const openDoc = (d: DeptDoc | { contractId: string; contractCode: string; entity: string }, tab: DeptTab) => {
    const full = contracts.find((c) => c.id === d.contractId);
    setOpen({
      tab,
      contract: { id: d.contractId, code: d.contractCode || full?.code || d.contractId, entity: asEntity(d.entity), status: full?.status, partnerName: full?.partnerName }
    });
  };

  const row = (d: DeptDoc, label: string, tab: DeptTab, extra?: React.ReactNode) => (
    <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 py-1.5">
      <div>
        <span className="font-mono font-bold text-indigo-700">{d.contractCode}</span> · {extra}
        <div className="text-[11px] text-slate-500">Cập nhật {vnTime(d.updatedAt)}</div>
      </div>
      <div className="flex items-center gap-2">
        <Badge text={label} tone={toneOf(d.status)} />
        <button type="button" className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-semibold" onClick={() => openDoc(d, tab)}>
          Mở
        </button>
      </div>
    </li>
  );

  const doneInvest = invests.filter((d) => ['DONE', 'CANCELLED', 'REJECTED'].includes(d.status));
  const liveInvest = invests.filter((d) => !['DONE', 'CANCELLED', 'REJECTED'].includes(d.status));

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 text-xs shadow-sm">
      {scope === 'OFFICE' ? (
        <>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Briefcase className="h-4 w-4 text-indigo-600" /> Việc theo đơn hàng của P. Văn phòng
          </h3>
          <p className="text-slate-500">Rà soát pháp lý hợp đồng, nhận lưu hồ sơ đơn đã xong. Đóng dấu và văn bản của đơn xem ở các tab sổ bên dưới.</p>
          {desk.error && <p className="rounded-lg bg-amber-50 p-2 text-amber-800">{desk.error}</p>}
          {!desk.loaded && <p className="text-slate-500">Đang tải...</p>}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <div>
              <p className="font-bold">Chờ rà soát hợp đồng ({office.legal.length})</p>
              <ul>{office.legal.map((d) => row(d, LEGAL_STATUS_LABEL[d.status] || d.status, 'OFFICE', String(d.requestedBy || '')))}</ul>
            </div>
            <div>
              <p className="font-bold">Chờ nhận lưu hồ sơ ({office.archive.length})</p>
              <ul>{office.archive.map((d) => row(d, ARCHIVE_STATUS_LABEL[d.status] || d.status, 'OFFICE', String(d.handedBy || '')))}</ul>
            </div>
            <div>
              <p className="font-bold">Đơn đã xong, Kinh doanh chưa bàn giao ({office.notHanded.length})</p>
              <ul>
                {office.notHanded.slice(0, 30).map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 border-t border-slate-100 py-1.5">
                    <span className="font-mono font-bold text-indigo-700">{c.code}</span>
                    <button
                      type="button"
                      className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-semibold"
                      onClick={() => openDoc({ contractId: c.id, contractCode: c.code, entity: c.entity }, 'OFFICE')}
                    >
                      Mở
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      ) : (
        <>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Landmark className="h-4 w-4 text-indigo-600" /> Đề xuất đầu tư theo đơn hàng
          </h3>
          <p className="text-slate-500">
            P. Đầu tư lập phương án và trình; Tài chính – Kế toán cho ý kiến nguồn vốn; Ban TGĐ duyệt (người lập không tự duyệt); P. Đầu tư theo dõi triển khai.
          </p>
          {desk.error && <p className="rounded-lg bg-amber-50 p-2 text-amber-800">{desk.error}</p>}
          {!desk.loaded && <p className="text-slate-500">Đang tải...</p>}
          {desk.loaded && liveInvest.length === 0 && <p className="text-slate-500">Không có đề xuất đầu tư nào đang mở.</p>}
          <ul>
            {liveInvest.map((d) =>
              row(d, INVEST_STATUS_LABEL[d.status] || d.status, 'INVEST', (
                <>
                  {String(d.title || '')} · {vnd(d.amount)}
                  {typeof d.paybackMonths === 'number' ? ` · hoàn vốn ${d.paybackMonths} tháng` : ''}
                  {d.status === 'SUBMITTED' && !d.finance ? ' · chờ ý kiến TC-KT' : ''}
                </>
              ))
            )}
          </ul>
          {doneInvest.length > 0 && (
            <button type="button" className="text-[11px] font-bold text-indigo-700 underline" onClick={() => setShowDone(!showDone)}>
              {showDone ? 'Ẩn' : 'Xem'} đề xuất đã xong, dừng hoặc không duyệt ({doneInvest.length})
            </button>
          )}
          {showDone && <ul>{doneInvest.map((d) => row(d, INVEST_STATUS_LABEL[d.status] || d.status, 'INVEST', String(d.title || '')))}</ul>}
        </>
      )}
      {open && (
        <Suspense fallback={null}>
          <OrderDeptDialog
            contract={open.contract}
            initialTab={open.tab}
            onClose={() => {
              setOpen(null);
              desk.reload();
            }}
            onToast={onShowToast}
          />
        </Suspense>
      )}
    </div>
  );
}
