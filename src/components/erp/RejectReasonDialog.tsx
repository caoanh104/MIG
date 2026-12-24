import React, { useState } from 'react';
import { Modal } from '../common/Modal';

interface RejectReasonDialogProps {
  open: boolean;
  title: string;
  message: string;
  busy?: boolean;
  fieldLabel?: string;
  confirmLabel?: string;
  /** Độ dài lý do theo máy chủ của từng nghiệp vụ. */
  minLength?: number;
  maxLength?: number;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

export const RejectReasonDialog: React.FC<RejectReasonDialogProps> = ({
  open,
  title,
  message,
  busy = false,
  fieldLabel = 'Lý do từ chối',
  confirmLabel = 'Từ chối',
  minLength = 1,
  maxLength = 2000,
  onClose,
  onConfirm
}) => {
  const [reason, setReason] = useState('');
  return (
    <Modal
      open={open}
      onClose={onClose}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-4"
    >
      <form
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
        onSubmit={(event) => {
          event.preventDefault();
          const text = reason.trim();
          if (text.length < minLength) return;
          onConfirm(text);
          setReason('');
        }}
      >
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">{message}</p>
        <label className="mt-3 block text-[11px] font-bold text-slate-700">
          {fieldLabel}
          <textarea
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            maxLength={maxLength}
            className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 p-2 text-xs"
            placeholder="Ghi rõ lý do để người lập phiếu chỉnh lại"
          />
        </label>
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
            type="submit"
            disabled={busy || reason.trim().length < minLength}
            className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
          >
            {busy ? 'Đang lưu...' : confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
};
