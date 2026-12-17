import React, { useState } from 'react';
import { PackageCheck } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { partnerItemReceived } from '../../utils/contractModel';
import { canReceivePartnerGoods, contractOwnerOf, partnerGoodsQueue } from '../../utils/contractOwnership';
import { PartnerReceiveForm } from './PartnerReceiveForm';

interface PartnerGoodsPanelProps {
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

/**
 * Hàng đối tác cấp cho hợp đồng hợp tác làm sản phẩm, hiện ở phân hệ Mua hàng.
 * Mua hàng – Kho hoặc QA xác nhận đã nhận (số lượng, phiếu nhập kho nếu có) qua hàm máy chủ;
 * hàng chưa về đủ thì hợp đồng chưa sản xuất loạt được.
 */
const PartnerGoodsPanel: React.FC<PartnerGoodsPanelProps> = ({ onShowToast }) => {
  const { contracts, currentUser } = useERP();
  // Phần vừa xác nhận, để ẩn ngay trong lúc danh sách hợp đồng chưa đồng bộ lại.
  const [received, setReceived] = useState<Set<string>>(new Set());
  const rows = partnerGoodsQueue(contracts).filter((contract) =>
    (contract.collaboration?.items || []).some(
      (item) => item.owner === 'DOI_TAC' && !partnerItemReceived(item, contract.partnerReceipts) && !received.has(item.id)
    )
  );

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div>
        <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <PackageCheck className="h-4 w-4 text-emerald-600" /> Hàng đối tác cấp chờ nhận
        </h3>
        <p className="text-xs text-slate-500">
          Hợp đồng hợp tác làm sản phẩm: đối tác cấp một phần (nhựa, điện…), công ty làm phần điện tử. Mua hàng – Kho
          hoặc QA kiểm tra đầu vào rồi bấm Đã nhận hàng, ghi số lượng. Hàng chưa về đủ thì hợp đồng chưa sản xuất loạt được.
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
                  .filter((item) => item.owner === 'DOI_TAC' && !partnerItemReceived(item, contract.partnerReceipts) && !received.has(item.id))
                  .map((item) => (
                    <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5">
                      <span>Đối tác cấp: {item.scope} · chờ giao</span>
                      {allowed && (
                        <PartnerReceiveForm
                          contractId={contract.id}
                          contractCode={contract.code}
                          itemId={item.id}
                          scope={item.scope}
                          onDone={() => setReceived((prev) => new Set(prev).add(item.id))}
                          onToast={onShowToast}
                        />
                      )}
                    </div>
                  ))}
                {!allowed && <p className="text-slate-500">Chỉ Phòng Mua hàng – Kho, QA của đơn vị ký hoặc Ban Tổng Giám đốc xác nhận.</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default PartnerGoodsPanel;
