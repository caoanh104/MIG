import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download, FileCode2, Plus, Trash2 } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { getCompanyProfile } from '../../../config/company';
import { periodBounds, periodLabel } from '../../../accounting/bankLedger';
import { downloadXlsx } from '../../../accounting/bankLedgerExport';
import { viFromIso } from '../../../accounting/bankCatalogue';
import {
  blankInvoice,
  duplicateNumbers,
  hasExpiredRate,
  invoiceFileName,
  invoiceFromContract,
  invoicePayload,
  invoiceTotals,
  invoiceXml,
  lateInvoiceNotice,
  mayUseReducedRate,
  nextInvoiceNumber,
  outputVatLedger,
  overInvoicedNotice,
  raisedRateNotice,
  readInvoices,
  readSettings,
  REVENUE_PURPOSE,
  revenueLines,
  revenuePosted,
  seriesValid,
  settingsPayload,
  STATE_LABELS,
  TAX_RATE_LABELS,
  TAX_RATES,
  validateInvoice,
  withCurrentRates,
  withIssueDate,
  withLines,
  type EInvoice,
  type InvoiceLine,
  type InvoiceSettings,
  type TaxRate
} from '../../../accounting/eInvoice';
import { buildOutputVatXlsx } from '../../../accounting/eInvoiceExport';
import { KNOWN_PROVIDERS, providerFor } from '../../../accounting/eInvoiceProvider';
import { journalPayload } from '../../../accounting/journalDocs';
import { referencedIssueIds } from '../../../accounting/materialIssues';
import type { StoredJournalDoc } from '../../../accounting/generalLedger';
import type { CompanyEntity, PeriodMode } from '../../../accounting/types';
import { saveErrorText } from '../../../utils/saveErrorText';
import { REDUCED_VAT_ENDED } from '../../../../functions/src/vatRate';

interface InvoicePanelProps {
  entries: readonly StoredJournalDoc[];
  entity: CompanyEntity;
  todayIso: string;
  mayPrepare: boolean;
  mayApprove: boolean;
  actorName: string;
  onSave: (entry: { id: string } & Record<string, unknown>) => Promise<void>;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const cls = 'p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs';
const vnd = (n: number) => n.toLocaleString('vi-VN');

function sellerOf(entity: CompanyEntity) {
  const p = getCompanyProfile(entity);
  return { name: p.name, taxId: p.taxId, address: p.address, phone: p.phone, email: p.email, bankAccount: p.bankAccount, bankName: p.bankName };
}

function downloadText(text: string, filename: string) {
  const blob = new Blob([text], { type: 'application/xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export default function InvoicePanel({ entries, entity, todayIso, mayPrepare, mayApprove, actorName, onSave, onShowToast }: InvoicePanelProps) {
  const { contracts } = useERP();
  const year = Number(todayIso.slice(0, 4));
  const settings = useMemo(() => readSettings(entries, entity, year), [entries, entity, year]);
  const invoices = useMemo(
    () => readInvoices(entries as unknown as Record<string, unknown>[]).filter((i) => i.entity === entity),
    [entries, entity]
  );
  const usedRefs = useMemo(() => referencedIssueIds(entries), [entries]);
  const dups = duplicateNumbers(invoices);
  const [view, setView] = useState<'list' | 'vat' | 'settings'>('list');
  const [editing, setEditing] = useState<EInvoice | null>(null);
  const [issuing, setIssuing] = useState<{ invoice: EInvoice; number: string; code: string; lookup: string } | null>(null);
  const [source, setSource] = useState({ contractId: '', requestId: '' });
  const [busy, setBusy] = useState(false);
  const provider = providerFor(settings);
  const entityContracts = contracts.filter((c) => c.entity === entity);
  const contract = entityContracts.find((c) => c.id === source.contractId);
  const editingContract = editing ? contracts.find((c) => c.id === editing.contractId) : undefined;
  const contractNotice = editing ? overInvoicedNotice(editing, invoices, editingContract) : '';
  // Số đề nghị thanh toán đã gồm thuế của đợt đang lập hóa đơn, để tổng khớp từng đồng khi sửa thuế suất.
  const requested = Number(editingContract?.paymentRequests?.find((r) => r.id === editing?.paymentRequestId)?.requestedAmount) || 0;

  const run = async (work: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await work();
      onShowToast(ok, 'success');
    } catch (error) {
      onShowToast(saveErrorText(error, 'Không lưu được.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const startNew = () => {
    const base = blankInvoice(entity, settings, sellerOf(entity), todayIso);
    const next = contract ? invoiceFromContract(contract, base, source.requestId || undefined) : base;
    setEditing({ ...next, entity, seller: sellerOf(entity), lines: next.lines.length ? next.lines : [emptyLine()] });
    const notice = contract ? raisedRateNotice(contract, todayIso, source.requestId) : '';
    if (notice) onShowToast(notice, 'info');
  };

  const saveDraft = (invoice: EInvoice) =>
    run(async () => {
      // Sửa sau khi đã xuất file thì phải xuất lại.
      await onSave(invoicePayload({ ...invoice, state: 'DRAFT' }, { preparedBy: actorName }));
      setEditing(null);
    }, 'Đã lưu hóa đơn nháp.');

  const exportXml = (invoice: EInvoice) => {
    const numbered = invoice.number ? invoice : { ...invoice, number: nextInvoiceNumber(invoices, entity, invoice.series) };
    const error = validateInvoice(numbered);
    if (error) {
      onShowToast(error, 'error');
      return;
    }
    const next: EInvoice = { ...numbered, state: 'EXPORTED', exportedAt: new Date().toISOString() };
    return run(async () => {
      await onSave(invoicePayload(next));
      downloadText(invoiceXml(next, settings), invoiceFileName(next));
    }, `Đã xuất file XML, số dự kiến ${next.number}. Nạp file vào phần mềm hóa đơn rồi ghi lại số đã phát hành.`);
  };

  const markIssued = () => {
    if (!issuing) return;
    const number = Number(issuing.number);
    if (!Number.isInteger(number) || number < 1 || number > 99_999_999) {
      onShowToast('Nhập số hóa đơn đã phát hành (số nguyên, tối đa 8 chữ số).', 'error');
      return;
    }
    const clash = invoices.find((i) => i.id !== issuing.invoice.id && i.series === issuing.invoice.series && i.number === number && i.state === 'ISSUED');
    if (clash) {
      onShowToast(`Số ${number} ký hiệu ${clash.series} đã dùng cho hóa đơn khác.`, 'error');
      return;
    }
    const next: EInvoice = {
      ...issuing.invoice,
      state: 'ISSUED',
      number,
      taxAuthorityCode: issuing.code.trim(),
      lookupCode: issuing.lookup.trim(),
      issuedAt: new Date().toISOString()
    };
    return run(async () => {
      await onSave({ ...invoicePayload(next), approvedBy: actorName });
      setIssuing(null);
    }, 'Đã ghi nhận hóa đơn đã phát hành.');
  };

  const postRevenue = (invoice: EInvoice) => {
    const lines = revenueLines(invoice);
    return run(async () => {
      const journal = journalPayload({
        entity,
        date: invoice.issueDate,
        note: `Ghi nhận doanh thu theo hóa đơn ${invoice.series} số ${invoice.number}`,
        lines,
        purpose: REVENUE_PURPOSE,
        sourceRef: invoice.id,
        preparedBy: actorName
      });
      await onSave(journal);
      await onSave({ ...invoicePayload(invoice), revenueJournalId: journal.id });
    }, 'Đã lập bút toán doanh thu, chờ Kế toán trưởng duyệt.');
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950 flex gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
        <span>
          Chưa kết nối nhà cung cấp hóa đơn điện tử: hệ thống <b>không gửi</b> hóa đơn lên cơ quan thuế. Lập hóa đơn, xuất file XML để nạp vào phần mềm
          hóa đơn, rồi ghi lại số đã phát hành.
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center bg-slate-100 p-1 rounded-xl" role="tablist">
          {(
            [
              ['list', 'Hóa đơn'],
              ['vat', 'Sổ thuế GTGT đầu ra'],
              ['settings', 'Ký hiệu, nhà cung cấp']
            ] as const
          ).map(([id, text]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)} className={`px-3 py-1.5 rounded-lg font-bold ${view === id ? 'bg-white shadow-xs' : 'text-slate-600'}`}>
              {text}
            </button>
          ))}
        </div>
        <span className="text-slate-500">
          Mẫu số {settings.templateCode} · ký hiệu <b className="font-mono">{settings.series}</b>
        </span>
      </div>
      {dups.length > 0 && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-900">Trùng số hóa đơn: {dups.join(', ')}. Kiểm tra lại trước khi nạp.</div>}

      {view === 'list' && !editing && (
        <>
          {mayPrepare && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 font-semibold">
                Hợp đồng
                <select value={source.contractId} onChange={(e) => setSource({ contractId: e.target.value, requestId: '' })} className={cls}>
                  <option value="">Không gắn hợp đồng</option>
                  {entityContracts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.partnerName}
                    </option>
                  ))}
                </select>
              </label>
              {contract && (
                <label className="flex flex-col gap-1 font-semibold">
                  Đề nghị thanh toán
                  <select value={source.requestId} onChange={(e) => setSource({ ...source, requestId: e.target.value })} className={cls}>
                    <option value="">Toàn bộ hợp đồng</option>
                    {(contract.paymentRequests || []).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} · đợt {r.batchNumber} · {vnd(r.requestedAmount || 0)} đ
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button type="button" onClick={startNew} className="px-3 py-2 rounded-xl bg-emerald-600 text-white font-bold flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5" aria-hidden /> Lập hóa đơn GTGT
              </button>
            </div>
          )}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full">
              <thead className="bg-slate-100 text-slate-700 font-semibold">
                <tr>
                  <th className="p-2 text-left">Ký hiệu / số</th>
                  <th className="p-2 text-left">Ngày lập</th>
                  <th className="p-2 text-left">Người mua</th>
                  <th className="p-2 text-right">Tổng thanh toán</th>
                  <th className="p-2 text-left">Trạng thái</th>
                  <th className="p-2 text-left">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-3 text-center text-slate-500">
                      Chưa có hóa đơn.
                    </td>
                  </tr>
                )}
                {invoices.map((inv) => {
                  const total = invoiceTotals(inv.lines, inv.taxRounding).total;
                  const posted = revenuePosted(inv, entries, usedRefs);
                  return (
                    <tr key={inv.id} className="align-top">
                      <td className="p-2 font-mono">
                        {inv.series} · {inv.number || 'chưa đánh số'}
                        {inv.taxAuthorityCode && <div className="text-slate-500">Mã CQT {inv.taxAuthorityCode}</div>}
                      </td>
                      <td className="p-2">{viFromIso(inv.issueDate)}</td>
                      <td className="p-2">
                        {inv.buyer.name || inv.buyer.buyerName}
                        <div className="text-slate-500">{inv.contractCode}</div>
                      </td>
                      <td className="p-2 text-right font-mono">{vnd(total)}</td>
                      <td className="p-2">{STATE_LABELS[inv.state]}</td>
                      <td className="p-2">
                        <div className="flex flex-wrap gap-1">
                          {mayPrepare && (inv.state === 'DRAFT' || inv.state === 'EXPORTED') && (
                            <>
                              <button type="button" onClick={() => setEditing(inv)} className="px-2 py-1 rounded-lg border border-slate-300">
                                Sửa
                              </button>
                              <button type="button" disabled={busy} onClick={() => exportXml(inv)} className="px-2 py-1 rounded-lg bg-slate-900 text-white font-bold flex items-center gap-1">
                                <FileCode2 className="w-3 h-3" aria-hidden /> Xuất XML
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => run(() => onSave(invoicePayload({ ...inv, state: 'CANCELLED' })), 'Đã hủy bản nháp.')}
                                className="px-2 py-1 rounded-lg border border-slate-300"
                              >
                                Hủy nháp
                              </button>
                            </>
                          )}
                          {mayApprove && inv.state === 'EXPORTED' && (
                            <button
                              type="button"
                              onClick={() => setIssuing({ invoice: inv, number: String(inv.number || ''), code: '', lookup: '' })}
                              className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                            >
                              Ghi số đã phát hành
                            </button>
                          )}
                          {mayPrepare && inv.state === 'ISSUED' && !posted && (
                            <button type="button" disabled={busy} onClick={() => postRevenue(inv)} className="px-2 py-1 rounded-lg border border-emerald-600 text-emerald-700 font-bold">
                              Lập bút toán doanh thu
                            </button>
                          )}
                          {inv.state === 'ISSUED' && posted && <span className="text-slate-500">Đã lập bút toán</span>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {provider === null && <p className="text-[11px] text-slate-500">Phát hành trực tiếp qua nhà cung cấp sẽ mở khi công ty ký hợp đồng và kết nối với nhà cung cấp hóa đơn điện tử.</p>}
        </>
      )}

      {issuing && (
        <div className="border border-emerald-200 bg-emerald-50 rounded-xl p-3 space-y-2">
          <div className="font-bold">
            Ghi nhận hóa đơn {issuing.invoice.series} đã phát hành trên phần mềm nhà cung cấp
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="flex flex-col gap-1">
              Số hóa đơn
              <input value={issuing.number} onChange={(e) => setIssuing({ ...issuing, number: e.target.value })} className={`${cls} w-32`} inputMode="numeric" />
            </label>
            <label className="flex flex-col gap-1">
              Mã của cơ quan thuế
              <input value={issuing.code} onChange={(e) => setIssuing({ ...issuing, code: e.target.value })} className={`${cls} w-56 font-mono`} />
            </label>
            <label className="flex flex-col gap-1">
              Mã tra cứu
              <input value={issuing.lookup} onChange={(e) => setIssuing({ ...issuing, lookup: e.target.value })} className={`${cls} w-40 font-mono`} />
            </label>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setIssuing(null)} className="px-3 py-2 rounded-xl border border-slate-300 bg-white">
              Hủy
            </button>
            <button type="button" disabled={busy} onClick={markIssued} className="px-3 py-2 rounded-xl bg-emerald-700 text-white font-bold">
              Lưu đã phát hành
            </button>
          </div>
        </div>
      )}

      {view === 'list' && editing && contractNotice && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">{contractNotice}</div>
      )}
      {view === 'list' && editing && <InvoiceEditor invoice={editing} requested={requested} onChange={setEditing} onCancel={() => setEditing(null)} onSave={saveDraft} busy={busy} />}
      {view === 'vat' && <VatLedgerView invoices={invoices} entity={entity} todayIso={todayIso} onShowToast={onShowToast} />}
      {view === 'settings' && <SettingsView settings={settings} entity={entity} mayEdit={mayApprove} onSave={(next) => run(() => onSave(settingsPayload(entity, next)), 'Đã lưu cấu hình hóa đơn.')} />}
    </div>
  );
}

function emptyLine(rate: TaxRate = '10%'): InvoiceLine {
  return { nature: 1, code: '', name: '', unit: '', quantity: 1, unitPrice: 0, discount: 0, taxRate: rate };
}

function InvoiceEditor({ invoice, requested, onChange, onCancel, onSave, busy }: { invoice: EInvoice; requested: number; onChange: (next: EInvoice) => void; onCancel: () => void; onSave: (inv: EInvoice) => void; busy: boolean }) {
  const totals = invoiceTotals(invoice.lines, invoice.taxRounding);
  const lateNotice = lateInvoiceNotice(invoice);
  const setBuyer = (patch: Partial<EInvoice['buyer']>) => onChange({ ...invoice, buyer: { ...invoice.buyer, ...patch } });
  const setLine = (index: number, patch: Partial<InvoiceLine>) => onChange(withLines(invoice, invoice.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)), requested));
  const field = (label: string, value: string, onValue: (v: string) => void, width = 'w-56') => (
    <label className="flex flex-col gap-1 font-semibold">
      {label}
      <input value={value} onChange={(e) => onValue(e.target.value)} className={`${cls} ${width}`} />
    </label>
  );
  return (
    <div className="border border-slate-200 rounded-xl p-3 space-y-3 bg-white">
      <div className="flex flex-wrap gap-2">
        <label className="flex flex-col gap-1 font-semibold">
          Ngày lập
          <input type="date" value={invoice.issueDate} onChange={(e) => onChange(withIssueDate(invoice, e.target.value))} className={cls} />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Ngày giao hàng / hoàn thành (trống = ngày lập)
          <input type="date" value={invoice.deliveryDate || ''} onChange={(e) => onChange({ ...invoice, deliveryDate: e.target.value })} className={cls} />
        </label>
        {field('Hình thức thanh toán', invoice.paymentMethod, (v) => onChange({ ...invoice, paymentMethod: v }), 'w-32')}
        <div className="text-slate-500 self-end pb-2">
          Ký hiệu {invoice.series} · Người bán: {invoice.seller.name} · MST {invoice.seller.taxId}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {field('Tên đơn vị mua', invoice.buyer.name, (v) => setBuyer({ name: v }), 'w-72')}
        {field('Họ tên người mua', invoice.buyer.buyerName || '', (v) => setBuyer({ buyerName: v }))}
        {field('Mã số thuế', invoice.buyer.taxId, (v) => setBuyer({ taxId: v }), 'w-40')}
        {field('CCCD (người mua cá nhân)', invoice.buyer.idNumber || '', (v) => setBuyer({ idNumber: v }), 'w-40')}
        {field('Địa chỉ', invoice.buyer.address, (v) => setBuyer({ address: v }), 'w-96')}
        {field('Email nhận hóa đơn', invoice.buyer.email || '', (v) => setBuyer({ email: v }))}
        {field('Điều chỉnh, thay thế cho hóa đơn cũ (ký hiệu, số, ngày)', invoice.originalInvoice || '', (v) => onChange({ ...invoice, originalInvoice: v }), 'w-96')}
      </div>
      {lateNotice && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">{lateNotice}</div>
      )}
      {hasExpiredRate(invoice) && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">
          <span>{REDUCED_VAT_ENDED} Muốn giữ 8%: ghi ngày giao hàng nếu đã giao hoặc hoàn thành trong năm 2026, hoặc ghi hóa đơn cũ nếu đây là hóa đơn điều chỉnh, thay thế. Đổi sang 10% thì tổng tiền tăng, báo lại khách trước khi phát hành.</span>
          <button type="button" onClick={() => onChange(withCurrentRates(invoice, requested))} className="rounded-lg bg-amber-700 px-2 py-1 font-bold text-white">
            Đổi các dòng 8% sang 10%
          </button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="text-slate-600">
            <tr>
              <th className="p-1 text-left">Tính chất</th>
              <th className="p-1 text-left">Mã</th>
              <th className="p-1 text-left">Tên hàng hóa, dịch vụ</th>
              <th className="p-1 text-left">ĐVT</th>
              <th className="p-1 text-right">Số lượng</th>
              <th className="p-1 text-right">Đơn giá</th>
              <th className="p-1 text-right">Chiết khấu</th>
              <th className="p-1 text-left">Thuế suất</th>
              <th className="p-1" />
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((line, index) => (
              <tr key={index}>
                <td className="p-1">
                  <select aria-label={`Tính chất dòng ${index + 1}`} value={line.nature} onChange={(e) => setLine(index, { nature: Number(e.target.value) as InvoiceLine['nature'] })} className={cls}>
                    <option value={1}>Hàng hóa, dịch vụ</option>
                    <option value={2}>Khuyến mại</option>
                    <option value={3}>Chiết khấu thương mại</option>
                    <option value={4}>Ghi chú</option>
                  </select>
                </td>
                <td className="p-1">
                  <input aria-label={`Mã dòng ${index + 1}`} value={line.code} onChange={(e) => setLine(index, { code: e.target.value })} className={`${cls} w-24`} />
                </td>
                <td className="p-1">
                  <input aria-label={`Tên dòng ${index + 1}`} value={line.name} onChange={(e) => setLine(index, { name: e.target.value })} className={`${cls} w-72`} />
                </td>
                <td className="p-1">
                  <input aria-label={`Đơn vị tính dòng ${index + 1}`} value={line.unit} onChange={(e) => setLine(index, { unit: e.target.value })} className={`${cls} w-16`} />
                </td>
                <td className="p-1">
                  <input type="number" min={0} aria-label={`Số lượng dòng ${index + 1}`} value={line.quantity || ''} onChange={(e) => setLine(index, { quantity: Number(e.target.value) })} className={`${cls} w-20 text-right`} />
                </td>
                <td className="p-1">
                  <input type="number" min={0} aria-label={`Đơn giá dòng ${index + 1}`} value={line.unitPrice || ''} onChange={(e) => setLine(index, { unitPrice: Number(e.target.value) })} className={`${cls} w-32 text-right`} />
                </td>
                <td className="p-1">
                  <input type="number" min={0} aria-label={`Chiết khấu dòng ${index + 1}`} value={line.discount || ''} onChange={(e) => setLine(index, { discount: Number(e.target.value) })} className={`${cls} w-28 text-right`} />
                </td>
                <td className="p-1">
                  <select aria-label={`Thuế suất dòng ${index + 1}`} value={line.taxRate} onChange={(e) => setLine(index, { taxRate: e.target.value as TaxRate })} className={cls}>
                    {TAX_RATES.filter((r) => r !== '8%' || line.taxRate === r || mayUseReducedRate(invoice)).map((r) => (
                      <option key={r} value={r}>
                        {TAX_RATE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-1">
                  <button type="button" aria-label={`Xóa dòng ${index + 1}`} onClick={() => onChange(withLines(invoice, invoice.lines.filter((_, i) => i !== index), requested))} className="p-1.5 text-slate-500 hover:text-red-600">
                    <Trash2 className="w-3.5 h-3.5" aria-hidden />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={() => onChange(withLines(invoice, [...invoice.lines, emptyLine(invoice.lines[0]?.taxRate)], requested))} className="font-bold text-blue-700">
        + Thêm dòng
      </button>
      <div className="grid sm:grid-cols-2 gap-2">
        <div className="space-y-0.5">
          {totals.byRate.map((r) => (
            <div key={r.rate}>
              Thuế suất {r.rate}: tiền hàng {vnd(r.net)} đ, thuế {vnd(r.tax)} đ
            </div>
          ))}
        </div>
        <div className="text-right space-y-0.5">
          <div>Cộng tiền hàng: {vnd(totals.net)} đ</div>
          <div>Tiền thuế GTGT: {vnd(totals.tax)} đ</div>
          <div className="font-bold">Tổng thanh toán: {vnd(totals.total)} đ</div>
          <div className="italic text-slate-600">{totals.totalInWords}</div>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-3 py-2 rounded-xl border border-slate-300">
          Hủy
        </button>
        <button type="button" disabled={busy} onClick={() => onSave(invoice)} className="px-3 py-2 rounded-xl bg-slate-900 text-white font-bold">
          Lưu hóa đơn nháp
        </button>
      </div>
    </div>
  );
}

function VatLedgerView({ invoices, entity, todayIso, onShowToast }: { invoices: EInvoice[]; entity: CompanyEntity; todayIso: string; onShowToast: InvoicePanelProps['onShowToast'] }) {
  const [mode, setMode] = useState<PeriodMode>('month');
  const [year, setYear] = useState(Number(todayIso.slice(0, 4)));
  const [month, setMonth] = useState(Number(todayIso.slice(5, 7)));
  const [quarter, setQuarter] = useState(Math.floor((Number(todayIso.slice(5, 7)) - 1) / 3) + 1);
  const range = periodBounds({ mode, year, month, quarter, customFrom: '', customTo: '' });
  const label = range ? periodLabel(mode, range, month, quarter) : '';
  const ledger = range ? outputVatLedger(invoices, entity, range) : null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <select value={mode} onChange={(e) => setMode(e.target.value as PeriodMode)} className={cls} aria-label="Loại kỳ">
          <option value="month">Tháng</option>
          <option value="quarter">Quý</option>
        </select>
        {mode === 'month' ? (
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={cls} aria-label="Tháng">
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                Tháng {i + 1}
              </option>
            ))}
          </select>
        ) : (
          <select value={quarter} onChange={(e) => setQuarter(Number(e.target.value))} className={cls} aria-label="Quý">
            {[1, 2, 3, 4].map((q) => (
              <option key={q} value={q}>
                Quý {q}
              </option>
            ))}
          </select>
        )}
        <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className={`${cls} w-24`} aria-label="Năm" />
        <button
          type="button"
          disabled={!ledger}
          onClick={async () => {
            if (!ledger) return;
            try {
              downloadXlsx(await buildOutputVatXlsx(ledger, entity, label), `Thue-GTGT-dau-ra-${entity}-${ledger.period.from}_${ledger.period.to}.xlsx`);
            } catch (error) {
              onShowToast(error instanceof Error ? error.message : 'Không tạo được file Excel.', 'error');
            }
          }}
          className="px-3 py-2 rounded-xl bg-slate-900 text-white font-bold flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" aria-hidden /> Xuất Excel
        </button>
      </div>
      {ledger && (
        <>
          {ledger.notIssued.length > 0 && <p className="text-amber-800">{ledger.notIssued.length} hóa đơn trong kỳ chưa phát hành, chưa vào sổ.</p>}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full">
              <thead className="bg-slate-100 font-semibold">
                <tr>
                  <th className="p-2 text-left">Ký hiệu</th>
                  <th className="p-2 text-left">Số</th>
                  <th className="p-2 text-left">Ngày</th>
                  <th className="p-2 text-left">Người mua</th>
                  <th className="p-2 text-left">MST</th>
                  <th className="p-2 text-right">Doanh thu chưa thuế</th>
                  <th className="p-2 text-left">Thuế suất</th>
                  <th className="p-2 text-right">Thuế GTGT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledger.rows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="p-3 text-center text-slate-500">
                      Kỳ này chưa có hóa đơn đã phát hành.
                    </td>
                  </tr>
                )}
                {ledger.rows.map((row, i) => (
                  <tr key={`${row.invoice.id}-${row.rate}-${i}`}>
                    <td className="p-2 font-mono">{row.invoice.series}</td>
                    <td className="p-2 font-mono">{row.invoice.number}</td>
                    <td className="p-2">{viFromIso(row.invoice.issueDate)}</td>
                    <td className="p-2">{row.invoice.buyer.name || row.invoice.buyer.buyerName}</td>
                    <td className="p-2 font-mono">{row.invoice.buyer.taxId}</td>
                    <td className="p-2 text-right font-mono">{vnd(row.net)}</td>
                    <td className="p-2">{row.rate}</td>
                    <td className="p-2 text-right font-mono">{vnd(row.tax)}</td>
                  </tr>
                ))}
                {ledger.byRate.map((g) => (
                  <tr key={g.rate} className="font-bold bg-slate-50">
                    <td className="p-2" colSpan={5}>
                      Cộng {TAX_RATE_LABELS[g.rate]}
                    </td>
                    <td className="p-2 text-right font-mono">{vnd(g.net)}</td>
                    <td className="p-2" />
                    <td className="p-2 text-right font-mono">{vnd(g.tax)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function SettingsView({ settings, entity, mayEdit, onSave }: { settings: InvoiceSettings; entity: CompanyEntity; mayEdit: boolean; onSave: (next: InvoiceSettings) => void }) {
  const [draft, setDraft] = useState(settings);
  return (
    <div className="space-y-2">
      <p className="text-slate-500">
        Ký hiệu hóa đơn 6 ký tự (Thông tư 78/2021/TT-BTC, nay Thông tư 32/2025/TT-BTC): C = có mã của cơ quan thuế, K = không mã; 2 số năm lập; T =
        doanh nghiệp đăng ký với cơ quan thuế; 2 chữ cuối tự đặt. Năm trong ký hiệu tự đổi theo năm lập. Pháp nhân {entity}.
      </p>
      <div className="flex flex-wrap gap-2">
        <label className="flex flex-col gap-1 font-semibold">
          Ký hiệu
          <input value={draft.series} disabled={!mayEdit} onChange={(e) => setDraft({ ...draft, series: e.target.value.toUpperCase() })} className={`${cls} w-28 font-mono`} maxLength={6} />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Phiên bản định dạng XML
          <input value={draft.formatVersion} disabled={!mayEdit} onChange={(e) => setDraft({ ...draft, formatVersion: e.target.value })} className={`${cls} w-24 font-mono`} />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Nhà cung cấp hóa đơn
          <select value={draft.providerId} disabled={!mayEdit} onChange={(e) => setDraft({ ...draft, providerId: e.target.value })} className={cls}>
            <option value="">Chưa có hợp đồng</option>
            {KNOWN_PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (chưa kết nối)
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          MST nhà cung cấp giải pháp
          <input value={draft.providerTaxId} disabled={!mayEdit} onChange={(e) => setDraft({ ...draft, providerTaxId: e.target.value })} className={`${cls} w-36 font-mono`} />
        </label>
      </div>
      {mayEdit ? (
        <button
          type="button"
          disabled={!seriesValid(draft.series)}
          onClick={() => onSave(draft)}
          className="px-3 py-2 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-50"
        >
          Lưu cấu hình
        </button>
      ) : (
        <p className="text-slate-500">Chỉ Kế toán trưởng hoặc Ban TGĐ đổi cấu hình.</p>
      )}
      {!seriesValid(draft.series) && <p className="text-red-700">Ký hiệu chưa đúng dạng, ví dụ C26TMG.</p>}
    </div>
  );
}
