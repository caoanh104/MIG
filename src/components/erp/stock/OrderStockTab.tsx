/**
 * Kho theo đơn: giữ chỗ vật tư theo BOM đã chốt, xem đã xuất / đang giữ / còn thiếu cho từng hợp đồng.
 * Ghi qua hàm máy chủ writeStock (stockOrders.ts).
 */
import React, { useMemo, useState } from 'react';
import { useERP } from '../../../context/ERPContext';
import { useStockDocs } from '../../../lib/stockApi';
import { orderEntities } from '../../../../functions/src/stockOrders';
import { reserveRows } from '../../../utils/stockView';

type D = Record<string, unknown>;
const s = (v: unknown) => (typeof v === 'string' ? v : '');
const q = (v: number) => v.toLocaleString('vi-VN', { maximumFractionDigits: 3 });
const input = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';
const btn = 'px-3 py-1.5 rounded-lg text-xs font-bold';

interface Props {
  entity: string;
  canKeep: boolean;
  busy: boolean;
  run: (label: string, data: Record<string, unknown>, after?: () => void) => Promise<void>;
}

const OrderStockTab: React.FC<Props> = ({ entity, canKeep, busy, run }) => {
  const { contracts } = useERP();
  const rsvQ = useStockDocs(entity, 'RESERVATION');
  const [contractId, setContractId] = useState('');
  const options = useMemo(
    () => contracts.filter((c) => orderEntities(c as unknown as D).includes(entity as 'MIG')).sort((a, b) => (b.signDate || '').localeCompare(a.signDate || '')),
    [contracts, entity]
  );
  const list = [...rsvQ.docs].sort((a, b) => s(b.updatedAt).localeCompare(s(a.updatedAt)));

  return (
    <div className="space-y-4 text-xs">
      <p className="text-slate-600">
        Giữ chỗ theo BOM đã chốt: mỗi vật tư giữ tới số trong BOM trừ số đã xuất cho đơn, trong giới hạn tồn khả dụng.
        Phần đã giữ không bị phiếu xuất khác lấy. Xuất sản xuất theo đơn (TK 621) dùng phần giữ trước. Còn thiếu thì lập đề nghị mua.
      </p>
      {canKeep && (
        <div className="flex flex-wrap gap-2 items-center">
          <select className={input + ' max-w-md'} value={contractId} onChange={(e) => setContractId(e.target.value)}>
            <option value="">Chọn hợp đồng</option>
            {options.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.partnerName}</option>)}
          </select>
          <button
            type="button"
            disabled={busy || !contractId}
            className={`${btn} bg-blue-600 text-white disabled:opacity-50`}
            onClick={() => void run('Đã giữ chỗ vật tư theo BOM.', { action: 'reserveFromBom', contractId })}
          >
            Giữ chỗ theo BOM đã chốt
          </button>
        </div>
      )}
      {list.length === 0 && !rsvQ.loading && <p className="text-slate-500">Chưa có đơn nào giữ chỗ vật tư.</p>}
      {list.map((r) => {
        const rows = reserveRows(r);
        const missing = Array.isArray(r.notInCatalog) ? (r.notInCatalog as string[]) : [];
        return (
          <div key={r.id} className="p-3 rounded-xl border border-slate-200 space-y-2">
            <div className="flex flex-wrap justify-between gap-2">
              <div className="font-bold text-sm">
                HĐ {s(r.contractCode)} <span className="font-normal text-slate-500">· BOM phiên bản {String(r.bomVersion ?? '')}</span>
              </div>
              {canKeep && (
                <div className="flex gap-2">
                  <button type="button" disabled={busy} className={`${btn} bg-slate-100`} onClick={() => void run('Đã giữ lại theo BOM.', { action: 'reserveFromBom', contractId: s(r.contractId) })}>
                    Giữ lại theo BOM
                  </button>
                  <button type="button" disabled={busy} className={`${btn} bg-red-50 text-red-700`} onClick={() => void run('Đã nhả giữ chỗ cả đơn.', { action: 'reserveRelease', contractId: s(r.contractId) })}>
                    Nhả cả đơn
                  </button>
                </div>
              )}
            </div>
            {missing.length > 0 && (
              <div className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-900">
                Mã trong BOM chưa có trong danh mục vật tư của {entity}: {missing.join(', ')}. Thêm vào danh mục rồi giữ lại.
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="p-1.5">Mã</th><th className="p-1.5">Tên</th>
                    <th className="p-1.5 text-right">Theo BOM</th><th className="p-1.5 text-right">Đã xuất</th>
                    <th className="p-1.5 text-right">Đang giữ</th><th className="p-1.5 text-right">Còn thiếu</th><th className="p-1.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((l) => (
                    <tr key={l.key} className={l.short > 0 ? 'bg-amber-50' : ''}>
                      <td className="p-1.5 font-mono">{l.itemCode}</td>
                      <td className="p-1.5">{l.name}</td>
                      <td className="p-1.5 text-right">{q(l.need)}</td>
                      <td className="p-1.5 text-right">{q(l.issued)}</td>
                      <td className="p-1.5 text-right">{q(l.reserved)}</td>
                      <td className="p-1.5 text-right font-bold">{l.short > 0 ? `${q(l.short)} ${l.unit}` : ''}</td>
                      <td className="p-1.5 text-right">
                        {canKeep && l.reserved > 0 && (
                          <button type="button" disabled={busy} className="text-red-700" onClick={() => void run(`Đã nhả ${l.itemCode}.`, { action: 'reserveRelease', contractId: s(r.contractId), itemCode: l.itemCode })}>
                            Nhả
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default OrderStockTab;
