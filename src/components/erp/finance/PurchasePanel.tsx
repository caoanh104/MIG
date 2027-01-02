import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildGeneralLedger, partnerKey } from '../../../accounting/generalLedger';
import { purchaseReceipts, readInputInvoices, type InputInvoiceDraft } from '../../../accounting/inputInvoice';
import { useStockDocs } from '../../../lib/stockApi';
import { subscribeSuppliers } from '../../../lib/supplierQuoteApi';
import type { ERPSupplier } from '../../../types/erp';
import InputInvoiceForm, { type PurchaseOrderRef } from './purchase/InputInvoiceForm';
import InputInvoiceList from './purchase/InputInvoiceList';
import InputVatView from './purchase/InputVatView';
import PayablesView from './purchase/PayablesView';
import PurchaseTodoView from './purchase/PurchaseTodoView';
import { Notice, usePurchasePeriod, type PurchaseProps } from './purchase/shared';

const VIEWS = [
  ['invoices', 'Hóa đơn đầu vào'],
  ['payables', 'Phải trả nhà cung cấp'],
  ['todo', 'Việc còn thiếu'],
  ['vat', 'Thuế GTGT mua vào']
] as const;

/** Mua hàng, phải trả: hóa đơn đầu vào, công nợ TK 331, thuế GTGT được khấu trừ. */
export default function PurchasePanel(props: PurchaseProps) {
  const { entries, entity, todayIso } = props;
  const [view, setView] = useState<(typeof VIEWS)[number][0]>('invoices');
  const [form, setForm] = useState<{ draft: InputInvoiceDraft; editingId?: string; at: number } | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const period = usePurchasePeriod(todayIso);
  const vouchers = useStockDocs(entity, 'VOUCHER', { purpose: 'MUA_HANG' });
  const pos = useStockDocs(entity, 'PO');
  const [suppliers, setSuppliers] = useState<{ rows: ERPSupplier[]; state: 'loading' | 'ready' | 'failed' }>({ rows: [], state: 'loading' });
  useEffect(() => {
    setSuppliers({ rows: [], state: 'loading' });
    return subscribeSuppliers(
      entity,
      (rows) => setSuppliers({ rows, state: 'ready' }),
      () => setSuppliers({ rows: [], state: 'failed' })
    );
  }, [entity]);
  useEffect(() => setForm(null), [entity]);
  useEffect(() => {
    if (form) formRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
  }, [form?.at]);

  const ledger = useMemo(() => buildGeneralLedger(entries, entity), [entries, entity]);
  const invoices = useMemo(() => readInputInvoices(entries, entity), [entries, entity]);
  const receipts = useMemo(() => purchaseReceipts(vouchers.docs), [vouchers.docs]);
  const orders = useMemo<PurchaseOrderRef[]>(
    () =>
      pos.docs
        .filter((d) => d.status !== 'HUY')
        .map((d) => ({ id: d.id, code: String(d.code || ''), supplier: String(d.supplierName || ''), vatRate: typeof d.vatRate === 'number' ? d.vatRate : 10 }))
        .sort((a, b) => b.code.localeCompare(a.code, 'vi')),
    [pos.docs]
  );
  const names = useMemo(() => {
    const found = new Map<string, string>();
    const add = (name: string) => {
      if (name.trim() && !found.has(partnerKey(name))) found.set(partnerKey(name), name.trim());
    };
    for (const r of receipts) add(r.supplier);
    for (const o of orders) add(o.supplier);
    for (const i of invoices) if (i.status !== 'REJECTED') add(i.invoice.supplier);
    for (const s of suppliers.rows) add(s.name || '');
    return [...found.values()].sort((a, b) => a.localeCompare(b, 'vi'));
  }, [receipts, orders, invoices, suppliers.rows]);

  const openForm = (draft: InputInvoiceDraft, editingId?: string) => {
    setView('invoices');
    setForm({ draft, editingId, at: Date.now() });
  };
  const range = period.range;

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Mua hàng, phải trả">
          {VIEWS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={`rounded-lg px-3 py-1.5 font-bold ${view === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {period.controls}
      </div>
      {(vouchers.failed || pos.failed) && view === 'invoices' && (
        <Notice tone="red">Không đọc được kho nên chưa chọn được phiếu nhập, đơn mua. Kiểm tra quyền xem phân hệ Kho rồi tải lại trang.</Notice>
      )}
      {(vouchers.capped || pos.capped) && <Notice tone="red">Kho có nhiều phiếu nhập hoặc đơn mua hơn số phần mềm tải một lần, danh sách dưới đây có thể thiếu. Báo quản trị.</Notice>}
      {!range ? (
        <Notice tone="red">Kỳ không hợp lệ. Kiểm tra lại năm.</Notice>
      ) : (
        <>
          {view === 'invoices' && form && props.mayPrepare && (
            <div ref={formRef}>
              <InputInvoiceForm {...props} key={form.at} start={form.draft} editingId={form.editingId} receipts={receipts} orders={orders} supplierNames={names} onClose={() => setForm(null)} />
            </div>
          )}
          {view === 'invoices' && !form && <InputInvoiceList {...props} invoices={invoices} receipts={receipts} range={range} label={period.label} onOpenForm={openForm} />}
          {view === 'payables' && (
            <PayablesView
              {...props}
              ledger={ledger}
              invoices={invoices}
              range={range}
              label={period.label}
              knownNames={names}
              namesReady={suppliers.state === 'ready' && !vouchers.loading && !vouchers.failed}
            />
          )}
          {view === 'todo' &&
            (vouchers.loading ? (
              <p className="text-slate-500">Đang đọc phiếu nhập kho…</p>
            ) : (
              <PurchaseTodoView {...props} ledger={ledger} invoices={invoices} receipts={receipts} stockFailed={vouchers.failed} range={range} onOpenForm={openForm} onShowInvoices={() => setView('invoices')} />
            ))}
          {view === 'vat' && <InputVatView {...props} ledger={ledger} range={range} mode={period.mode} label={period.label} />}
        </>
      )}
    </div>
  );
}
