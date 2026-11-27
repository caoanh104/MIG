// Chọn hồ sơ (khách hàng, báo giá, hợp đồng, ...) để gửi dạng thẻ. Chỉ liệt kê bản ghi người dùng đang thấy trong app.
import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import type { ChatRecordRef } from '../../chat/types';
import { RECORD_KINDS, recordRefFrom } from '../../chat/records';
import { foldVi } from '../../chat/roomList';
import { Modal } from '../common/Modal';

export function RecordPicker({ onPick, onClose }: { onPick: (r: ChatRecordRef) => void; onClose: () => void }) {
  const erp = useERP();
  const [kind, setKind] = useState(RECORD_KINDS[0].collection);
  const [search, setSearch] = useState('');

  const items = useMemo(() => {
    const source: Record<string, unknown[]> = {
      erp_customers: erp.customers,
      erp_leads: erp.leads,
      erp_quotes: erp.quotes,
      erp_contracts: erp.contracts,
      erp_tasks: erp.tasks,
    };
    const q = foldVi(search);
    return (source[kind] || [])
      .map((item) => recordRefFrom(kind, item as Record<string, unknown>))
      .filter((r): r is ChatRecordRef => !!r)
      .filter((r) => !q || foldVi(r.label).includes(q))
      .slice(0, 50);
  }, [erp.customers, erp.leads, erp.quotes, erp.contracts, erp.tasks, kind, search]);

  return (
    <Modal open onClose={onClose} closeOnBackdrop className="fixed inset-0 z-[70] bg-slate-950/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
          <h3 className="text-base font-bold text-slate-900">Gửi hồ sơ vào cuộc trò chuyện</h3>
          <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Đóng">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-5 pt-3 flex flex-wrap gap-1.5">
          {RECORD_KINDS.map((k) => (
            <button
              key={k.collection}
              type="button"
              onClick={() => setKind(k.collection)}
              className={`px-3 py-1.5 rounded-full text-sm font-semibold border ${kind === k.collection ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}
            >
              {k.label}
            </button>
          ))}
        </div>
        <label className="mx-5 mt-3 flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2">
          <Search className="w-4 h-4 text-slate-400" aria-hidden />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Gõ mã hoặc tên để tìm"
            className="flex-1 outline-none text-sm"
          />
        </label>
        <ul className="flex-1 overflow-y-auto px-3 py-2">
          {items.length === 0 && <li className="px-2 py-6 text-center text-sm text-slate-500">Không có hồ sơ phù hợp.</li>}
          {items.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onPick(r)}
                className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-blue-50 text-sm text-slate-800"
              >
                {r.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
