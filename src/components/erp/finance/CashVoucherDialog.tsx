import React, { useState } from 'react';
import { FileSpreadsheet, Printer, X } from 'lucide-react';
import { formatExchangeRate, formatVoucherAmount, VOUCHER_FORM_CITATION, type CashVoucher } from '../../../accounting/cashVoucher';
import { buildCashVoucherHtml } from '../../../accounting/cashVoucherPrint';
import { printHtmlDocument } from '../../../utils/printUtils';
import { xlsxFailureMessage } from '../../../utils/xlsxExport';
import { Modal } from '../../common/Modal';

interface CashVoucherDialogProps {
  voucher: CashVoucher;
  /** Sổ erp_finance_entries đã về chưa. Chưa tải thì chưa in, kẻo thiếu định khoản và tài khoản ngân hàng. */
  ledger: 'loading' | 'ready' | 'failed';
  onClose: () => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function accountText(code: string, name: string): string {
  if (!code) return 'Chưa định khoản';
  return name ? `${code} — ${name}` : code;
}

export const CashVoucherDialog: React.FC<CashVoucherDialogProps> = ({ voucher, ledger, onClose, onShowToast }) => {
  const [exporting, setExporting] = useState(false);
  const partyTitle = voucher.kind === 'PHIEU_THU' ? 'phiếu thu' : 'phiếu chi';
  const ledgerReady = ledger === 'ready';
  const ledgerHint =
    ledger === 'failed'
      ? 'Không tải được sổ kế toán. Định khoản và tài khoản ngân hàng có thể thiếu. Tải lại trang rồi in hoặc xuất.'
      : 'Đang tải sổ kế toán. Định khoản và tài khoản ngân hàng chưa đủ để in. Hãy đợi sổ tải xong.';

  const printVoucher = () => {
    printHtmlDocument(`${voucher.title} ${voucher.voucherNo}`, buildCashVoucherHtml(voucher));
  };

  const exportVoucher = async () => {
    setExporting(true);
    try {
      const { downloadCashVoucherXlsx } = await import('../../../accounting/cashVoucherExport');
      await downloadCashVoucherXlsx(voucher);
    } catch (error) {
      onShowToast(xlsxFailureMessage(error), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
      <div className="bg-slate-100 rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] min-w-0 overflow-y-auto overflow-x-hidden">
        <div className="sticky top-0 z-10 bg-slate-900 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold">
              {voucher.title} {voucher.voucherNo}
            </h4>
            <p className="text-[11px] text-slate-300">Xem {partyTitle}, in khổ A4 hoặc xuất một file Excel.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={printVoucher}
              disabled={!ledgerReady}
              title={ledgerReady ? '' : ledgerHint}
              className="px-3 py-1.5 bg-white text-slate-900 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" /> In A4
            </button>
            <button
              type="button"
              onClick={() => void exportVoucher()}
              disabled={exporting || !ledgerReady}
              title={ledgerReady ? '' : ledgerHint}
              className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> {exporting ? 'Đang xuất...' : 'Xuất Excel'}
            </button>
            <button type="button" onClick={onClose} className="text-slate-300 hover:text-white p-1" aria-label="Đóng phiếu">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6">
          {!ledgerReady && (
            <p className="mb-3 text-xs font-semibold text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {ledgerHint}
            </p>
          )}
          {ledgerReady && !voucher.postingReady && (
            <p className="mb-3 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Phiếu chưa định khoản Nợ/Có. Vẫn in và xuất được; dòng tài khoản ghi &quot;Chưa định khoản&quot;.
            </p>
          )}
          <article className="bg-white text-black border border-slate-300 shadow-sm mx-auto w-full max-w-[210mm] min-w-0 overflow-hidden px-3 py-5 sm:px-10 sm:py-7 font-serif">
            <div className="flex flex-wrap justify-between gap-4 text-[13px] leading-snug">
              <div>
                <div className="font-bold">{voucher.companyName}</div>
                <div>Địa chỉ: {voucher.companyAddress}</div>
                <div>
                  Mã số thuế: {voucher.taxId} · Pháp nhân: {voucher.entity}
                </div>
              </div>
              <div className="text-right max-w-[240px]">
                <div className="font-bold">Mẫu số: {voucher.formCode}</div>
                <div className="italic text-[12px]">{VOUCHER_FORM_CITATION}</div>
              </div>
            </div>
            <h2 className="text-center text-2xl font-bold tracking-wide mt-5">{voucher.title}</h2>
            <p className="text-center italic text-sm">{voucher.dateText}</p>
            <p className="text-center font-bold text-sm mb-4">Số: {voucher.voucherNo}</p>
            <dl className="text-sm space-y-1.5">
              {voucher.lines.map((line) => (
                <div key={line.label} className="grid grid-cols-1 sm:grid-cols-[11rem_1fr] gap-x-3">
                  <dt className="font-bold">{line.label}</dt>
                  <dd className="min-w-0 break-words">: {line.value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 max-w-full min-w-0 overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-700 px-2 py-1 whitespace-nowrap">TK Nợ</th>
                    <th className="border border-slate-700 px-2 py-1 whitespace-nowrap">TK Có</th>
                    <th className="border border-slate-700 px-2 py-1 whitespace-nowrap">Số tiền</th>
                    <th className="border border-slate-700 px-2 py-1 whitespace-nowrap">Loại tiền</th>
                    <th className="border border-slate-700 px-2 py-1 whitespace-nowrap">Tỷ giá</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-slate-700 px-2 py-1 text-center whitespace-nowrap">
                      {accountText(voucher.posting.debitAccount, voucher.posting.debitName)}
                    </td>
                    <td className="border border-slate-700 px-2 py-1 text-center whitespace-nowrap">
                      {accountText(voucher.posting.creditAccount, voucher.posting.creditName)}
                    </td>
                    <td className="border border-slate-700 px-2 py-1 text-right font-mono whitespace-nowrap">
                      {formatVoucherAmount(voucher.posting.amount, voucher.posting.currency)}
                    </td>
                    <td className="border border-slate-700 px-2 py-1 text-center whitespace-nowrap">{voucher.posting.currency}</td>
                    <td className="border border-slate-700 px-2 py-1 text-center whitespace-nowrap">
                      {formatExchangeRate(voucher.posting.exchangeRate)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="sm:hidden mt-1 text-[11px] text-slate-500">Vuốt ngang để xem đủ cột định khoản.</p>
            <p className="text-sm mt-4">{voucher.receivedLine}</p>
            <p className="text-right italic text-sm mt-2">{voucher.dateText}</p>
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-center text-sm">
              {voucher.signatures.map((sign) => (
                <div key={sign.title}>
                  <div className="font-bold">{sign.title}</div>
                  <div className="italic text-[12px]">(Ký, họ tên)</div>
                  <div className="h-8 sm:h-16" />
                  <div className="font-bold">{sign.name}</div>
                </div>
              ))}
            </div>
          </article>
        </div>
      </div>
    </Modal>
  );
};
