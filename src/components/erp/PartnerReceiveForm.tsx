import React, { useState } from 'react';
import { confirmPartnerGoods } from '../../lib/partnerGoodsApi';
import { buildPartnerReceiptInput } from '../../utils/contractModel';

type Toast = (message: string, type?: 'success' | 'info' | 'error') => void;

const inputClass = 'w-full rounded-lg border border-slate-300 px-2 py-1';

/**
 * Xác nhận đã nhận một phần hàng đối tác cấp: số lượng, đơn vị, số phiếu nhập kho (nếu có), ghi chú.
 * Ghi qua hàm máy chủ confirmPartnerGoods (lưu người, giờ nhận). Dùng ở phân hệ Mua hàng và hộp loại hình hợp đồng.
 */
export function PartnerReceiveForm({
  contractId,
  contractCode,
  itemId,
  scope,
  onDone,
  onToast
}: {
  contractId: string;
  contractCode: string;
  itemId: string;
  scope: string;
  onDone: () => void;
  onToast: Toast;
}) {
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('');
  const [voucher, setVoucher] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const checked = buildPartnerReceiptInput({ qty: Number(qty), unit, note, stockVoucherCode: voucher });
    if (!checked.ok) {
      onToast(checked.message, 'error');
      return;
    }
    setBusy(true);
    try {
      await confirmPartnerGoods({ contractId, itemId, ...checked.value });
      onToast(`Đã xác nhận nhận hàng đối tác (${scope}) cho hợp đồng ${contractCode}.`, 'success');
      setOpen(false);
      onDone();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Không lưu được. Thử lại sau.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-700"
      >
        Đã nhận hàng
      </button>
    );
  }
  return (
    <div className="mt-1 grid w-full gap-2 rounded-lg border border-emerald-200 bg-white p-2 sm:grid-cols-4">
      <label className="space-y-0.5">
        <span className="block text-slate-600">Số lượng nhận</span>
        <input type="number" min={0} step="any" value={qty} onChange={(event) => setQty(event.target.value)} className={inputClass} />
      </label>
      <label className="space-y-0.5">
        <span className="block text-slate-600">Đơn vị</span>
        <input value={unit} placeholder="cái, bộ, kg" onChange={(event) => setUnit(event.target.value)} className={inputClass} />
      </label>
      <label className="space-y-0.5">
        <span className="block text-slate-600">Số phiếu nhập kho (nếu có)</span>
        <input value={voucher} placeholder="PN-2026-0001" onChange={(event) => setVoucher(event.target.value)} className={inputClass} />
      </label>
      <label className="space-y-0.5">
        <span className="block text-slate-600">Ghi chú kiểm tra</span>
        <input value={note} onChange={(event) => setNote(event.target.value)} className={inputClass} />
      </label>
      <div className="flex gap-2 sm:col-span-4">
        <button
          type="button"
          disabled={busy}
          onClick={() => void submit()}
          className="rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          Xác nhận đã nhận
        </button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)} className="rounded-lg bg-slate-100 px-3 py-1">
          Hủy
        </button>
      </div>
    </div>
  );
}
