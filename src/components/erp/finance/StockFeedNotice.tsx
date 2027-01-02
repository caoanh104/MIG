import React from 'react';
import type { StockFeed } from '../../../lib/stockLedgerFeed';

/** Một dòng báo tình trạng đọc phiếu kho, chung cho các màn báo cáo, kèm nút đọc lại. */
export function StockFeedNotice({ feed }: { feed: StockFeed }) {
  if (feed.status === 'ready' && !feed.changed) return null;
  const text =
    feed.status === 'loading'
      ? 'Đang đọc phiếu kho. Số liệu chưa gồm phần kho, chờ vài giây.'
      : feed.status === 'denied'
      ? 'Tài khoản của bạn không được xem kho của pháp nhân này nên sổ kế toán bên dưới thiếu phần kho.'
      : feed.status === 'failed'
      ? 'Không đọc được phiếu kho nên sổ kế toán bên dưới thiếu phần kho. Kiểm tra mạng rồi đọc lại.'
      : 'Kho vừa có phiếu hoặc giá mới.';
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
      <span>{text}</span>
      {feed.status !== 'loading' && feed.status !== 'denied' && (
        <button type="button" onClick={feed.reload} className="px-2 py-1 rounded-lg border border-amber-300 bg-white font-bold">
          Đọc lại kho
        </button>
      )}
    </div>
  );
}
