import React, { useEffect, useState } from 'react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  requireText?: string;
  onConfirm: () => void;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Xóa',
  busy = false,
  requireText,
  onConfirm,
  onClose
}) => {
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (!open) setTyped('');
  }, [open]);
  const confirmed = !requireText || typed.trim().toLowerCase() === requireText.trim().toLowerCase();
  return (
  <Modal
    open={open}
    onClose={onClose}
    className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-4"
  >
    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
      <h3 className="text-sm font-bold text-slate-900">{title}</h3>
      <p className="mt-2 text-xs leading-relaxed text-slate-600">{message}</p>
      {requireText && (
        <label className="mt-3 block text-xs text-slate-700">
          Nhập đúng email <span className="font-mono font-bold">{requireText}</span> để xác nhận
          <input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-mono"
            autoComplete="off"
          />
        </label>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-60"
        >
          Hủy
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy || !confirmed}
          className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
        >
          {busy ? 'Đang xóa...' : confirmLabel}
        </button>
      </div>
    </div>
  </Modal>
  );
};
