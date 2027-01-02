/**
 * Cập nhật giá nhập kho thành phẩm theo giá thành đã duyệt của một tháng. Dùng ở tab Giá thành và tab Kho lên sổ.
 * Số tính ở đây chỉ để xem trước; máy chủ tự đọc chứng từ đã duyệt và tính lại (functions/src/stockFinishedCost.ts).
 */
import React, { useMemo, useState } from 'react';
import { useERP } from '../../../context/ERPContext';
import { splitFinishedCost } from '../../../../functions/src/stockFinishedCost';
import type { StoredJournalDoc } from '../../../accounting/generalLedger';
import type { CompanyEntity } from '../../../accounting/types';
import { writeStock } from '../../../lib/stockApi';
import type { StockFeed } from '../../../lib/stockLedgerFeed';
import { saveErrorText } from '../../../utils/saveErrorText';
import { stockAbilities } from '../../../utils/stockView';

interface Props {
  entity: CompanyEntity;
  /** YYYY-MM */
  month: string;
  entries: readonly StoredJournalDoc[];
  feed: StockFeed;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} đ`;
const mmyyyy = (month: string) => month.split('-').reverse().join('/');

export default function FinishedCostSection({ entity, month, entries, feed, onShowToast }: Props) {
  const { currentUser } = useERP();
  const [busy, setBusy] = useState(false);
  const split = useMemo(
    () => splitFinishedCost(entries as unknown as Record<string, unknown>[], feed.vouchers, entity, month),
    [entries, feed.vouchers, entity, month]
  );
  if (feed.status !== 'ready' || (!split.orders.length && !split.skipped.length && !split.uncosted.length)) return null;
  const changed = split.orders.filter((order) => order.cost !== order.current);
  const tooOld = Boolean(feed.settings.lastClosed) && month < feed.settings.lastClosed;
  const mayApply = stockAbilities(currentUser, entity).close;

  const apply = async () => {
    setBusy(true);
    try {
      const result = await writeStock({ action: 'finishedCostApply', entity, period: month });
      onShowToast(result.info || 'Đã cập nhật giá nhập kho thành phẩm.', 'success');
      feed.reload();
    } catch (error) {
      onShowToast(saveErrorText(error, 'Không cập nhật được giá nhập kho.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-bold text-slate-900">Giá nhập kho thành phẩm tháng {mmyyyy(month)}</h4>
        {mayApply && changed.length > 0 && !tooOld && (
          <button type="button" disabled={busy} onClick={apply} className="px-3 py-2 rounded-xl bg-emerald-600 text-white font-bold disabled:opacity-50">
            {busy ? 'Đang cập nhật…' : 'Cập nhật giá nhập kho thành phẩm'}
          </button>
        )}
      </div>
      <p className="text-[11px] text-slate-600">
        Phiếu nhập thành phẩm ghi đơn giá gõ tay. Khi chứng từ giá thành đã duyệt, giá thành của đơn được chia theo số lượng các phiếu nhập thành phẩm trong
        tháng rồi tính lại giá xuất của đúng các mã đó. Bấm lại không cộng thêm.
      </p>
      {changed.length > 0 && tooOld && (
        <p className="text-amber-900">
          Kho đã khóa đến tháng {mmyyyy(feed.settings.lastClosed)}, không sửa giá tháng {mmyyyy(month)} được nữa. Mở lại sổ kho hoặc ghi chênh lệch bằng chứng từ tổng hợp.
        </p>
      )}
      {changed.length > 0 && !tooOld && !mayApply && <p className="text-amber-900">Kế toán hoặc Ban TGĐ bấm cập nhật.</p>}
      {split.orders.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-100 text-slate-700 font-semibold">
              <tr>
                <th className="p-2 text-left">Mã đơn</th>
                <th className="p-2 text-right">Số lượng nhập</th>
                <th className="p-2 text-right">Giá thành đã duyệt</th>
                <th className="p-2 text-right">Giá đang ghi trên kho</th>
                <th className="p-2 text-left">Tình trạng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {split.orders.map((order) => (
                <tr key={order.contractCode}>
                  <td className="p-2 font-mono font-bold">
                    {order.contractCode}
                    <div className="font-normal text-[11px] text-slate-500">{order.vouchers.join(', ')}</div>
                  </td>
                  <td className="p-2 text-right font-mono">{order.qty.toLocaleString('vi-VN')}</td>
                  <td className="p-2 text-right font-mono">{vnd(order.cost)}</td>
                  <td className="p-2 text-right font-mono">{vnd(order.current)}</td>
                  <td className={`p-2 ${order.cost === order.current ? 'text-emerald-700' : 'text-amber-800 font-semibold'}`}>
                    {order.cost === order.current ? 'Đã khớp' : `Chưa cập nhật, lệch ${vnd(Math.abs(order.cost - order.current))}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {split.skipped.map((row) => (
        <p key={row.contractCode} className="text-amber-900">
          Đơn <b className="font-mono">{row.contractCode}</b> (giá thành {vnd(row.cost)}): {row.reason}.
        </p>
      ))}
      {split.uncosted.map((row) => (
        <p key={row.contractCode || 'khong-ma'} className="text-slate-700">
          {row.contractCode ? (
            <>
              Đơn <b className="font-mono">{row.contractCode}</b> đã nhập kho thành phẩm {vnd(row.current)} ({row.vouchers.join(', ')}) nhưng chưa có giá thành được duyệt trong tháng.
            </>
          ) : (
            <>Phiếu nhập thành phẩm không ghi mã hợp đồng nên không lấy được giá thành: {row.vouchers.join(', ')} ({vnd(row.current)}).</>
          )}
        </p>
      ))}
    </section>
  );
}
