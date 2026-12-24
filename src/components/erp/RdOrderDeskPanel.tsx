import React, { useMemo, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { contractModelLabel } from '../../utils/contractModel';
import { orderTypeLabel } from '../../utils/salesProcess';
import { orderDeskContracts, orderDeskRole, showOrderDesk } from '../../utils/rdOrder';
import { ContractModelPanel } from './ContractModelPanel';
import { OrderFulfillmentPanel } from './OrderFulfillmentPanel';
import { ContractStartPanel } from './ContractStartPanel';

interface RdOrderDeskPanelProps {
  subsystem: string;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const ROLE_HINT: Record<string, string> = {
  RD: 'Ban Công nghệ: chốt BOM đơn đã duyệt kế hoạch, chốt thiết kế (hợp đồng thiết kế theo đặc tả), ghi nhận xét, bằng chứng và nghiệm thu mốc đề tài.',
  QA: 'QA/KCS: ghi kết quả kiểm mẫu, nghiệm thu hàng loạt và lập lô.',
  SX: 'Sản xuất: báo đã làm xong mẫu, xem tiến độ nghiệm thu.',
  BOARD: 'Ban Tổng Giám đốc: xem và duyệt các bước của đơn hàng.'
};

const PAGE = 24;

/**
 * Phần KD06 (hợp đồng, đơn hàng) mà Ban Công nghệ, QA và Sản xuất cần làm, hiện ngay trong phân hệ của họ
 * thay vì mở cả mục KD06 (nơi có tạo, sửa hợp đồng, kế hoạch, công nợ). Mỗi nút bên trong tự xét quyền;
 * quyền thật vẫn ở firestore.rules và hàm máy chủ.
 */
const RdOrderDeskPanel: React.FC<RdOrderDeskPanelProps> = ({ subsystem, onShowToast }) => {
  const { contracts, executionPlans, currentUser } = useERP();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const role = orderDeskRole(currentUser);
  const visible = showOrderDesk(currentUser, subsystem);

  const rows = useMemo(() => {
    if (!visible) return [];
    const approved = new Set<string>();
    executionPlans.forEach((plan) => {
      if (plan.status === 'APPROVED' && plan.contractId) approved.add(plan.contractId);
    });
    const q = query.trim().toLowerCase();
    return orderDeskContracts(role, contracts, approved).filter(
      (contract) => !q || `${contract.code} ${contract.partnerName || ''}`.toLowerCase().includes(q)
    );
  }, [visible, role, contracts, executionPlans, query]);

  if (!visible || !role) return null;

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <ClipboardCheck className="h-4 w-4 text-indigo-600" /> Đơn hàng cần phối hợp (KD06)
          </h3>
          <p className="text-xs text-slate-500">{ROLE_HINT[role]}</p>
        </div>
        <input
          aria-label="Tìm hợp đồng"
          placeholder="Tìm số hợp đồng, khách hàng"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(PAGE);
          }}
          className="w-full max-w-xs rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
        />
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-slate-500">Chưa có đơn hàng nào cần phối hợp.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.slice(0, limit).map((contract) => (
            <div key={contract.id} className="flex flex-col gap-2 rounded-xl border border-slate-700 bg-slate-900 p-3.5 text-xs text-white">
              <div>
                <div className="font-mono font-bold text-indigo-300">{contract.code}</div>
                <div className="line-clamp-1 font-bold">{contract.partnerName}</div>
                <div className="text-[11px] text-slate-400">
                  {orderTypeLabel(contract.orderType)} · {contractModelLabel(contract.contractModel)}
                </div>
              </div>
              <ContractModelPanel contract={contract} onToast={onShowToast} />
              <ContractStartPanel contract={contract} onToast={onShowToast} />
              <OrderFulfillmentPanel contract={contract} onToast={onShowToast} />
            </div>
          ))}
        </div>
      )}
      {rows.length > limit && (
        <button type="button" onClick={() => setLimit((value) => value + PAGE)} className="text-xs font-bold text-indigo-700 underline">
          Xem thêm ({rows.length - limit} hợp đồng)
        </button>
      )}
    </div>
  );
};

export default RdOrderDeskPanel;
