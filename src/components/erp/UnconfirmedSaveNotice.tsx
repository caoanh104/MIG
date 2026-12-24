import React from 'react';

/**
 * Lần lưu báo lỗi mà chưa chắc máy chủ đã ghi hay chưa. Form giữ nguyên nội dung và mã, chỉ còn hai lựa chọn.
 */
export function UnconfirmedSaveNotice({ message, busy, onRetry, onCheck }: {
  message: string;
  busy: boolean;
  onRetry: () => void;
  onCheck: () => void;
}) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 p-3 text-xs font-semibold text-red-800">
      <span className="min-w-0 flex-1">
        {message} Nội dung đang được giữ nguyên. Bấm Thử lại để gửi đúng nội dung này, hoặc Kiểm tra lại để xem máy chủ đã lưu chưa.
      </span>
      <span className="flex gap-2">
        <button type="button" onClick={onRetry} disabled={busy} className="rounded-lg bg-red-700 px-3 py-1.5 font-bold text-white hover:bg-red-800 disabled:opacity-60">Thử lại</button>
        <button type="button" onClick={onCheck} disabled={busy} className="rounded-lg border border-red-300 bg-white px-3 py-1.5 font-bold text-red-800 hover:bg-red-100 disabled:opacity-60">Kiểm tra lại</button>
      </span>
    </div>
  );
}
