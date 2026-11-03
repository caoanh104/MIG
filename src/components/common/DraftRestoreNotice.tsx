import React from 'react';

export function DraftRestoreNotice({
  visible,
  onRestore,
  onDismiss
}: {
  visible: boolean;
  onRestore: () => void;
  onDismiss: () => void;
}) {
  if (!visible) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
      <span>Có bản nháp chưa gửi.</span>
      <span className="flex gap-2">
        <button type="button" onClick={onRestore} className="font-bold text-amber-900 underline">
          Khôi phục bản nháp
        </button>
        <button type="button" onClick={onDismiss} className="text-slate-600">
          Bỏ qua
        </button>
      </span>
    </div>
  );
}
