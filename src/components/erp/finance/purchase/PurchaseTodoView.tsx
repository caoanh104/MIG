import React, { useMemo } from 'react';
import { viFromIso } from '../../../../accounting/bankCatalogue';
import type { GeneralLedger } from '../../../../accounting/generalLedger';
import { blankDraft, computedTax, invoiceLabel, isLiveInvoice, paidByAdvance, bookedReceiptIds, type InputInvoiceDraft, type PurchaseReceipt, type StoredInputInvoice } from '../../../../accounting/inputInvoice';
import { cashPaidInvoices, invoiceGaps, paidWithoutInvoice, receiptGaps } from '../../../../accounting/purchaseChecks';
import type { DateRange } from '../../../../accounting/types';
import { Notice, vnd, type PurchaseProps } from './shared';

interface Props extends PurchaseProps {
  ledger: GeneralLedger;
  invoices: readonly StoredInputInvoice[];
  receipts: readonly PurchaseReceipt[];
  stockFailed: boolean;
  range: DateRange;
  onOpenForm: (draft: InputInvoiceDraft, editingId?: string) => void;
  onShowInvoices: () => void;
}

function Section({ title, hint, count, children }: { title: string; hint: string; count: number; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3">
      <h5 className="text-sm font-bold text-slate-900">
        {title} ({count})
      </h5>
      <p className="text-slate-600">{hint}</p>
      {count === 0 ? <p className="mt-1 font-semibold text-emerald-700">Không có.</p> : <ul className="mt-2 divide-y divide-slate-100">{children}</ul>}
    </section>
  );
}

const small = 'rounded-lg border border-slate-300 bg-white px-2 py-1 font-bold';

export default function PurchaseTodoView({ entries, entity, todayIso, mayPrepare, ledger, invoices, receipts, stockFailed, range, onOpenForm, onShowInvoices }: Props) {
  // Tính từ ngày số dư đầu kỳ đến cuối kỳ đang xem: việc còn thiếu của tháng trước vẫn phải hiện.
  const from = ledger.opening?.date || '2000-01-01';
  const gaps = useMemo(() => receiptGaps(receipts, invoices, { from, to: range.to }), [receipts, invoices, from, range.to]);
  const open = useMemo(() => invoiceGaps(entries, invoices, range.to), [entries, invoices, range.to]);
  const paid = useMemo(() => paidWithoutInvoice(ledger, invoices, range.to), [ledger, invoices, range.to]);
  const cash = useMemo(() => cashPaidInvoices(ledger, invoices, range.to), [ledger, invoices, range.to]);
  const waiting = invoices.filter((i) => isLiveInvoice(i) && i.invoice.waiting);
  const unbooked = useMemo(() => {
    const booked = bookedReceiptIds(entries);
    return receipts.filter((r) => r.date >= from && r.date <= range.to && r.total > 0 && !booked.has(r.id));
  }, [entries, receipts, from, range.to]);

  const start = (receipt: PurchaseReceipt, remaining: number) => {
    const base = blankDraft(todayIso);
    const rate = base.taxes[0].rate;
    onOpenForm({ ...base, supplier: receipt.supplier, poId: receipt.poId, poCode: receipt.poCode, receiptIds: [receipt.id], taxes: [{ rate, net: remaining, tax: computedTax(remaining, rate) }] });
  };

  return (
    <div className="space-y-3">
      <p className="text-slate-600">Tính đến {viFromIso(range.to)}, pháp nhân {entity}.</p>
      {stockFailed && <Notice tone="red">Không đọc được kho nên thiếu phần phiếu nhập. Kiểm tra quyền xem phân hệ Kho rồi tải lại trang.</Notice>}
      {unbooked.length > 0 && (
        <Notice>
          {unbooked.length} phiếu nhập mua ({vnd(unbooked.reduce((s, r) => s + r.total, 0))} đ) chưa có bút toán trên sổ cái, nên công nợ 331 đang thiếu tiền hàng: {unbooked.slice(0, 5).map((r) => r.code).join(', ')}
          {unbooked.length > 5 ? '…' : ''}.
        </Notice>
      )}
      {waiting.length > 0 && (
        <Section title="Hóa đơn chờ sửa phiếu nhập" hint="Tiền hàng trên hóa đơn lệch phiếu nhập, chưa ghi sổ." count={waiting.length}>
          {waiting.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span>
                {invoiceLabel(item.invoice)} · {item.invoice.supplier} · tiền hàng {vnd(item.invoice.net)} đ · phiếu nhập {item.invoice.receipts.map((r) => r.code).join(', ')}
              </span>
              <button type="button" onClick={onShowInvoices} className={small}>
                Mở danh sách hóa đơn
              </button>
            </li>
          ))}
        </Section>
      )}
      <Section title="Phiếu nhập mua chưa có hóa đơn" hint="Hàng đã vào kho. Xin hóa đơn của người bán rồi nhập vào đây." count={gaps.length}>
        {gaps.map((gap) => (
          <li key={gap.receipt.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
            <span>
              <span className="font-mono font-bold">{gap.receipt.code}</span> · {viFromIso(gap.receipt.date)} · {gap.receipt.supplier || 'chưa ghi nhà cung cấp'} ·{' '}
              {gap.remaining > 0 ? `${vnd(gap.remaining)} đ${gap.covered ? ` (đã có hóa đơn ${vnd(gap.covered)} đ)` : ''}` : `hóa đơn đã gắn nhiều hơn phiếu nhập ${vnd(-gap.remaining)} đ`}
              {gap.waitingInvoice ? ` · hóa đơn ${gap.waitingInvoice} đang chờ sửa phiếu nhập` : ''}
              {paidByAdvance(gap.receipt) ? ' · mua bằng tiền tạm ứng, ghi thuế khi quyết toán tạm ứng' : ''}
            </span>
            {mayPrepare && gap.remaining > 0 && !gap.waitingInvoice && !paidByAdvance(gap.receipt) && (
              <button type="button" onClick={() => start(gap.receipt, gap.remaining)} className={small}>
                Nhập hóa đơn
              </button>
            )}
          </li>
        ))}
      </Section>
      <Section title="Hóa đơn chưa có phiếu nhập" hint="Hóa đơn hàng nhập kho đã nhập nhưng hàng chưa về, hoặc chưa gắn phiếu nhập." count={open.length}>
        {open.map(({ item, remaining }) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
            <span>
              {invoiceLabel(item.invoice)} · {viFromIso(item.invoice.invoiceDate)} · {item.invoice.supplier} · {remaining > 0 ? `${vnd(remaining)} đ tiền hàng` : `phiếu nhập gắn vượt hóa đơn ${vnd(-remaining)} đ`}
            </span>
            <button type="button" onClick={onShowInvoices} className={small}>
              {mayPrepare ? 'Gắn phiếu nhập' : 'Xem hóa đơn'}
            </button>
          </li>
        ))}
      </Section>
      <Section title="Đã trả tiền mà chưa có hóa đơn" hint="Tổng phiếu chi Nợ 331 cao hơn tổng hóa đơn đã nhập của nhà cung cấp. Nợ đầu kỳ coi như đã có hóa đơn." count={paid.length}>
        {paid.map((row) => (
          <li key={row.key} className="py-1.5">
            <span className="font-bold">{row.name}</span>: đã trả {vnd(row.paid)} đ, hóa đơn {vnd(row.invoiced)} đ, còn thiếu hóa đơn <b>{vnd(row.missing)} đ</b>
            {row.manual ? `. Có ${vnd(row.manual)} đ ghi nợ bằng chứng từ tổng hợp, chưa có số hóa đơn` : ''}
            <div className="text-slate-600">
              {row.vouchers.slice(0, 6).join(', ')}
              {row.vouchers.length > 6 ? '…' : ''}
            </div>
          </li>
        ))}
      </Section>
      <Section title="Hóa đơn lớn trả bằng tiền mặt" hint="Hóa đơn từ 5 triệu đồng (gồm thuế) phải chuyển khoản mới được khấu trừ thuế; trước 01/07/2025 là từ 20 triệu đồng." count={cash.length}>
        {cash.map((row) => (
          <li key={row.item.id} className="py-1.5">
            {invoiceLabel(row.item.invoice)} · {row.item.invoice.supplier} · tổng {vnd(row.item.invoice.total)} đ, trả tiền mặt <b>{vnd(row.amount)} đ</b> ({row.vouchers.join(', ')})
          </li>
        ))}
      </Section>
    </div>
  );
}
