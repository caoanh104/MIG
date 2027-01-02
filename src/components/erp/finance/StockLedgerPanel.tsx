/**
 * Tab "Kho lên sổ": đối chiếu giá trị tồn kho với số dư sổ cái từng tháng, nêu nguyên nhân chênh, việc cần làm,
 * và danh sách bút toán kho tự lên sổ. Chỉ xem; nút duy nhất là cập nhật giá nhập kho thành phẩm (FinishedCostSection).
 */
import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download } from 'lucide-react';
import { periodBounds } from '../../../accounting/bankLedger';
import { viFromIso } from '../../../accounting/bankCatalogue';
import { buildGeneralLedger, type StoredJournalDoc } from '../../../accounting/generalLedger';
import { monthNames, provisionalMonths, STOCK_PURPOSE, type StockLine } from '../../../accounting/stockLedger';
import { cashStockVouchers, doubleCosts, reconcileStock, revenueWithoutCost } from '../../../accounting/stockReconcile';
import type { CompanyEntity } from '../../../accounting/types';
import type { StockFeed } from '../../../lib/stockLedgerFeed';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import FinishedCostSection from './FinishedCostSection';

interface Props {
  /** Chứng từ đã ghép phần kho. */
  entries: readonly StoredJournalDoc[];
  feed: StockFeed;
  entity: CompanyEntity;
  todayIso: string;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const ACCOUNT_NAMES: Record<string, string> = { '152': 'Nguyên vật liệu', '153': 'Công cụ, dụng cụ', '155': 'Thành phẩm', '156': 'Hàng hóa' };
const vnd = (n: number) => (n ? n.toLocaleString('vi-VN') : '0');
const STEP = 200;

function Note({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-950">
      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

const SKIPPED: Partial<Record<StockLine['posting'], string>> = {
  OPENING: 'Tồn đầu kỳ: lấy theo số dư đầu kỳ trên sổ',
  FINISHED: 'Nhập thành phẩm: lấy theo chứng từ giá thành',
  BAD: 'Thiếu tài khoản, chưa lên sổ'
};

export default function StockLedgerPanel({ entries, feed, entity, todayIso, onShowToast }: Props) {
  const [month, setMonth] = useState(todayIso.slice(0, 7));
  const [limit, setLimit] = useState(STEP);
  const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const range = valid ? periodBounds({ mode: 'month', year: Number(month.slice(0, 4)), month: Number(month.slice(5, 7)), quarter: 1, customFrom: '', customTo: '' }) : null;
  const ledger = useMemo(() => buildGeneralLedger(entries, entity), [entries, entity]);
  const view = useMemo(() => {
    if (!range || feed.status !== 'ready') return null;
    return {
      accounts: reconcileStock({ lines: feed.lines, entries, ledger, to: range.to }),
      postings: ledger.lines.filter((line) => line.purpose === STOCK_PURPOSE && line.date >= range.from && line.date <= range.to),
      skipped: feed.lines.filter((line) => line.posting !== 'POSTED' && line.date >= range.from && line.date <= range.to),
      twice: doubleCosts(ledger, range.to),
      revenue: revenueWithoutCost(ledger, range),
      cash: cashStockVouchers(feed.lines, ledger, range),
      open: provisionalMonths(feed.lines, feed.settings, range.to)
    };
  }, [feed.status, feed.lines, feed.settings, entries, ledger, range?.from, range?.to]);

  const exportXlsx = () => {
    if (!view || !range) return;
    void downloadXlsx(
      `Kho-len-so-${entity}-${month}.xlsx`,
      [
        [`Đối chiếu kho với sổ cái ${entity} đến ${viFromIso(range.to)}`],
        [],
        ['Tài khoản', 'Giá trị tồn trên kho', 'Số dư sổ cái', 'Chênh (sổ cái trừ kho)', 'Nguyên nhân'],
        ...view.accounts.map((row) => [`${row.account} ${ACCOUNT_NAMES[row.account]}`, row.stock, row.ledger, row.diff, row.gaps.map((gap) => `${vnd(gap.amount)}: ${gap.text}`).join(' | ')]),
        [],
        ['Ngày', 'Số phiếu', 'Diễn giải', 'TK Nợ', 'TK Có', 'Số tiền', 'Đối tượng', 'Mã hợp đồng'],
        ...view.postings.map((line) => [line.date, line.voucherNo, line.description, line.debitAccount, line.creditAccount, line.amount, line.partner, line.contractCode])
      ],
      { sheetName: 'Kho len so' }
    )
      .then(() => onShowToast('Đã tải bảng đối chiếu kho.', 'success'))
      .catch((error: unknown) => onShowToast(xlsxFailureMessage(error), 'error'));
  };

  return (
    <div className="space-y-3 text-xs">
      <p className="text-[11px] text-slate-500">
        Phiếu nhập, xuất, kiểm kê ở phân hệ 09 Kho tự lên sổ kế toán: mua hàng Nợ 152, 153, 155, 156 / Có 331; xuất sản xuất Nợ 621, 627; xuất bán Nợ 632; dùng
        cho quản lý, bán hàng Nợ 642, 641. Sửa giá trên kho thì sổ cái tự đổi theo.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 font-semibold text-slate-700">
          Tháng
          <input
            type="month"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value || todayIso.slice(0, 7));
              setLimit(STEP);
            }}
            className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
          />
        </label>
        <button type="button" onClick={feed.reload} disabled={feed.status === 'loading'} className="px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold disabled:opacity-50">
          {feed.status === 'loading' ? 'Đang đọc kho…' : 'Đọc lại kho'}
        </button>
        <button type="button" onClick={exportXlsx} disabled={!view} className="px-3 py-2 rounded-xl bg-slate-900 text-white font-bold flex items-center gap-1.5 disabled:opacity-50">
          <Download className="w-3.5 h-3.5" aria-hidden /> Xuất Excel
        </button>
      </div>
      {!range && <p className="text-red-700">Chọn tháng cần xem.</p>}
      {view && range && (
        <>
          {feed.truncated && <Note>Kho có nhiều phiếu hơn mức phần mềm đọc được, số dưới đây thiếu. Báo quản trị.</Note>}
          {view.open.length > 0 && <Note>Kho tháng {monthNames(view.open)} chưa khóa sổ: giá xuất đang là giá tạm, khóa xong số tự đổi theo.</Note>}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full">
              <thead className="bg-slate-100 text-slate-700 font-semibold">
                <tr>
                  <th className="p-2 text-left">Tài khoản</th>
                  <th className="p-2 text-right">Giá trị tồn trên kho</th>
                  <th className="p-2 text-right">Số dư sổ cái</th>
                  <th className="p-2 text-right">Chênh</th>
                  <th className="p-2 text-left min-w-[260px]">Vì sao</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {view.accounts.map((row) => (
                  <tr key={row.account} className="align-top">
                    <td className="p-2">
                      <b className="font-mono">{row.account}</b> {ACCOUNT_NAMES[row.account]}
                    </td>
                    <td className="p-2 text-right font-mono">{vnd(row.stock)}</td>
                    <td className="p-2 text-right font-mono">{vnd(row.ledger)}</td>
                    <td className={`p-2 text-right font-mono font-bold ${row.diff ? 'text-red-700' : 'text-emerald-700'}`}>{vnd(row.diff)}</td>
                    <td className="p-2">
                      {row.gaps.length === 0 ? (
                        <span className="text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden /> Khớp
                        </span>
                      ) : (
                        <ul className="space-y-1">
                          {row.gaps.map((gap) => (
                            <li key={gap.reason}>
                              <b className="font-mono">{vnd(gap.amount)}</b>: {gap.text}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500">Số liệu đến hết ngày {viFromIso(range.to)}. Chênh = số dư sổ cái trừ giá trị tồn trên kho.</p>

          <FinishedCostSection entity={entity} month={month} entries={entries} feed={feed} onShowToast={onShowToast} />

          {view.cash.length > 0 && (
            <Note>
              Phiếu kho chọn tiền mặt hoặc tiền gửi làm tài khoản đối ứng. Phần hàng đã lên sổ qua 331, còn phần tiền: lập phiếu chi Nợ 331 (phiếu thu Có 331 nếu trả lại
              hàng) đúng tên người bán.
              <ul className="mt-1 list-disc pl-4">
                {view.cash.map((row) => (
                  <li key={row.code}>
                    <b className="font-mono">{row.code}</b> ngày {viFromIso(row.date)}: {vnd(row.amount)} đ, {row.partner || 'chưa ghi tên người bán'}
                  </li>
                ))}
              </ul>
            </Note>
          )}
          {view.twice.length > 0 && (
            <Note>
              Giá vốn ghi hai lần: đơn vừa kết chuyển giá thành thẳng vào 632, vừa có phiếu xuất bán từ kho. Giữ một đường: hàng đi qua kho thì giá thành vào 155. Lập chứng từ
              tổng hợp đảo phần thừa (Nợ 155 / Có 632).
              <ul className="mt-1 list-disc pl-4">
                {view.twice.map((row) => (
                  <li key={row.contractCode}>
                    <b className="font-mono">{row.contractCode}</b>: kết chuyển thẳng {vnd(row.direct)} đ, xuất bán từ kho {vnd(row.stock)} đ
                  </li>
                ))}
              </ul>
            </Note>
          )}
          {view.revenue.rows.length > 0 && (
            <Note>
              Có doanh thu trong tháng mà chưa có giá vốn. Hàng bán từ kho: lập phiếu xuất bán ghi đúng hợp đồng. Hàng giao thẳng: lập giá thành vào 632. Dịch vụ không có giá vốn thì bỏ qua.
              <ul className="mt-1 list-disc pl-4">
                {view.revenue.rows.slice(0, 50).map((row) => (
                  <li key={row.contractCode}>
                    <b className="font-mono">{row.contractCode}</b>
                    {row.partner ? ` ${row.partner}` : ''}: doanh thu {vnd(row.revenue)} đ
                  </li>
                ))}
              </ul>
              {view.revenue.unlinkedCost > 0 && <p className="mt-1">Trong tháng có {vnd(view.revenue.unlinkedCost)} đ giá vốn từ phiếu xuất bán không ghi mã hợp đồng, có thể là của các đơn này.</p>}
            </Note>
          )}

          <h4 className="font-bold text-slate-900">Bút toán kho trong tháng ({view.postings.length.toLocaleString('vi-VN')} dòng)</h4>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full">
              <thead className="bg-slate-100 text-slate-700 font-semibold">
                <tr>
                  <th className="p-2 text-left">Ngày</th>
                  <th className="p-2 text-left">Số phiếu</th>
                  <th className="p-2 text-left min-w-[180px]">Diễn giải</th>
                  <th className="p-2 text-left">Nợ / Có</th>
                  <th className="p-2 text-right">Số tiền</th>
                  <th className="p-2 text-left">Đối tượng, mã đơn</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {view.postings.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-3 text-center text-slate-500">
                      Tháng này kho chưa có phiếu nào lên sổ.
                    </td>
                  </tr>
                )}
                {view.postings.slice(0, limit).map((line) => (
                  <tr key={line.ref}>
                    <td className="p-2 whitespace-nowrap">{viFromIso(line.date)}</td>
                    <td className="p-2 font-mono whitespace-nowrap">{line.voucherNo}</td>
                    <td className="p-2">{line.description}</td>
                    <td className="p-2 font-mono whitespace-nowrap">
                      {line.debitAccount} / {line.creditAccount}
                    </td>
                    <td className="p-2 text-right font-mono">{vnd(line.amount)}</td>
                    <td className="p-2">{[line.partner, line.contractCode].filter(Boolean).join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {view.postings.length > limit && (
            <button type="button" onClick={() => setLimit((n) => n + STEP)} className="px-3 py-2 rounded-xl border border-slate-300 font-bold">
              Hiện thêm (còn {(view.postings.length - limit).toLocaleString('vi-VN')} dòng)
            </button>
          )}
          {view.skipped.length > 0 && (
            <details className="rounded-xl border border-slate-200 p-3">
              <summary className="cursor-pointer font-bold text-slate-900">Dòng kho không tự lên sổ ({view.skipped.length.toLocaleString('vi-VN')} dòng)</summary>
              <ul className="mt-2 space-y-1">
                {view.skipped.slice(0, STEP).map((line) => (
                  <li key={line.moveId}>
                    <b className="font-mono">{line.code}</b> ngày {viFromIso(line.date)}, {line.itemName || line.itemCode}: {vnd(Math.abs(line.value))} đ. {SKIPPED[line.posting]}.
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
