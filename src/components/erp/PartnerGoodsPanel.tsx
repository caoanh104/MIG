import React, { useState } from 'react';
import { PackageCheck } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { updateErpDocumentFields } from '../../lib/firebase';
import type { ERPContract } from '../../types/erp';
import { emptyCollaboration, markCollabReceived } from '../../utils/contractModel';
import { canReceivePartnerGoods, contractOwnerOf, partnerGoodsQueue } from '../../utils/contractOwnership';

interface PartnerGoodsPanelProps {
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

/**
 * Hàng đối tác cấp cho hợp đồng hợp tác làm sản phẩm, hiện ở phân hệ Mua hàng.
 * Mua hàng xác nhận đã nhận; hàng chưa về đủ thì hợp đồng chưa sản xuất loạt được.
 */
const PartnerGoodsPanel: React.FC<PartnerGoodsPanelProps> = ({ onShowToast }) => {
  const { contracts, currentUser } = useERP();
  const [busyId, setBusyId] = useState('');
  // Bản vừa lưu, dùng cho tới khi danh sách hợp đồng đồng bộ lại.
  const [saved, setSaved] = useState<Record<string, ERPContract['collaboration']>>({});
  const rows = partnerGoodsQueue(
    contracts.map((contract) => (saved[contract.id] ? { ...contract, collaboration: saved[contract.id] } : contract))
  );

  const receive = async (contract: ERPContract, itemId: string) => {
    if (!currentUser) return;
    const current = contract.collaboration || emptyCollaboration();
    const result = markCollabReceived(current.items, itemId, currentUser.id, new Date().toISOString());
    if (!result.ok) {
      onShowToast(result.message, 'error');
      return;
    }
    const collaboration = { ...current, items: result.value };
    setBusyId(itemId);
    try {
      await updateErpDocumentFields('erp_contracts', contract.id, { collaboration });
      setSaved((prev) => ({ ...prev, [contract.id]: collaboration }));
      onShowToast(`Đã xác nhận nhận hàng đối tác cho hợp đồng ${contract.code}.`, 'success');
    } catch {
      onShowToast('Không lưu được. Kiểm tra quyền của tài khoản.', 'error');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div>
        <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <PackageCheck className="h-4 w-4 text-emerald-600" /> Hàng đối tác cấp chờ nhận
        </h3>
        <p className="text-xs text-slate-500">
          Hợp đồng hợp tác làm sản phẩm: đối tác cấp một phần (nhựa, điện…), công ty làm phần điện tử. Mua hàng kiểm tra
          đầu vào rồi bấm Đã nhận hàng. Hàng chưa về đủ thì hợp đồng chưa sản xuất loạt được.
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-slate-500">Không có hàng đối tác nào đang chờ nhận.</p>
      ) : (
        <ul className="space-y-2 text-xs">
          {rows.map((contract) => {
            const allowed = canReceivePartnerGoods(currentUser, contract.entity);
            return (
              <li key={contract.id} className="space-y-1 rounded-xl border border-slate-200 p-3">
                <div className="font-bold text-slate-900">
                  {contract.code} · {contract.partnerName}
                  <span className="ml-2 font-normal text-slate-500">
                    Phòng phụ trách: {contractOwnerOf(contract)?.name || contract.entity}
                  </span>
                </div>
                {(contract.collaboration?.items || [])
                  .filter((item) => item.owner === 'DOI_TAC' && item.status !== 'DA_NHAN')
                  .map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5">
                      <span>Đối tác cấp: {item.scope} · chờ giao</span>
                      {allowed && (
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void receive(contract, item.id)}
                          className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          Đã nhận hàng
                        </button>
                      )}
                    </div>
                  ))}
                {!allowed && <p className="text-slate-500">Chỉ Phòng Mua hàng của đơn vị ký hoặc Ban Tổng Giám đốc xác nhận.</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default PartnerGoodsPanel;
