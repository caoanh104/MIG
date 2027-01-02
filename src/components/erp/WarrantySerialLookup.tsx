import { Modal } from '../common/Modal';
import React, { useMemo, useState } from 'react';
import { QrCode, Search, X } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { findSerialOwner, serialInSpec } from '../../utils/serialOwner';

interface WarrantySerialLookupProps {
  open: boolean;
  onClose: () => void;
}

/** Tra cứu bảo hành từ hợp đồng, tài sản và phiếu thật — không dùng dữ liệu mẫu. */
export const WarrantySerialLookup: React.FC<WarrantySerialLookupProps> = ({ open, onClose }) => {
  const { contracts, assets, customers, warrantyTickets } = useERP();
  const [serial, setSerial] = useState('');
  const [query, setQuery] = useState('');

  const result = useMemo(() => {
    const term = query.trim();
    if (!term) return null;
    const owner = findSerialOwner(term, { contracts, assets, customers });
    const tickets = warrantyTickets.filter((ticket) => serialInSpec(term, ticket.serialNumber || ''));
    return { owner, tickets };
  }, [query, contracts, assets, customers, warrantyTickets]);

  if (!open) return null;

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-slate-900 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-blue-300" />
            <h4 className="text-sm font-bold">Tra cứu bảo hành theo serial</h4>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white" aria-label="Đóng">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form
          className="space-y-4 p-5 text-xs"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(serial.trim());
          }}
        >
          <p className="text-slate-600">
            Kết quả lấy từ hợp đồng đã nghiệm thu, tài sản và phiếu bảo hành đang có trên hệ thống.
          </p>
          <div className="flex gap-2">
            <input
              value={serial}
              onChange={(event) => setSerial(event.target.value)}
              placeholder="Nhập số serial, ví dụ DX1-2611-0212"
              required
              className="flex-1 rounded-lg border border-slate-300 bg-slate-50 p-2.5 font-mono"
              autoFocus
            />
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700"
            >
              <Search className="h-3.5 w-3.5" /> Tra cứu
            </button>
          </div>

          {result && !result.owner && result.tickets.length === 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
              Không có serial "{query}" trong hợp đồng, tài sản hoặc phiếu bảo hành.
            </div>
          )}

          {result?.owner && (
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="font-mono font-bold text-blue-700">{result.owner.serialNumber}</div>
              <div>
                Khách hàng: <strong>{result.owner.customerName}</strong>
              </div>
              <div>
                Hợp đồng: <span className="font-mono">{result.owner.contractCode || '—'}</span>
              </div>
              <div>Sản phẩm: {result.owner.productName}</div>
              <div>Ngày bàn giao / bắt đầu bảo hành: {result.owner.handoverDate || 'Chưa có ngày'}</div>
              <div>
                Hạn bảo hành: {result.owner.warrantyExpireDate || 'Chưa có ngày'}
                {result.owner.warrantyMonthsAssumed ? ' (chưa ghi số tháng, đã tạm tính 12 tháng)' : ''}
              </div>
              <div>
                {result.owner.warrantyKnown
                  ? result.owner.warrantyActive
                    ? 'Còn hạn bảo hành'
                    : 'Hết hạn bảo hành'
                  : 'Chưa có ngày'}
              </div>
              {result.owner.installationSite && <div>Địa điểm: {result.owner.installationSite}</div>}
            </div>
          )}

          {result && result.tickets.length > 0 && (
            <div className="space-y-2">
              <h5 className="font-bold text-slate-800">Phiếu bảo hành của serial này</h5>
              {result.tickets.map((ticket) => (
                <div key={ticket.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="font-mono font-bold text-purple-700">{ticket.code}</div>
                  <div>{ticket.customerName}</div>
                  <div className="text-slate-600">{ticket.issueDescription}</div>
                </div>
              ))}
            </div>
          )}
        </form>
      </div>
    </Modal>
  );
};
