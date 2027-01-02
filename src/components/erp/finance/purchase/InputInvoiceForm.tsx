import React, { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { effectiveChartFor, openAccounts } from '../../../../accounting/chartCatalogue';
import { viFromIso } from '../../../../accounting/bankCatalogue';
import { partnerKey } from '../../../../accounting/generalLedger';
import { TAX_RATES, type TaxRate } from '../../../../accounting/eInvoice';
import {
  computedTax,
  costAccountAllowed,
  differenceAccountAllowed,
  INPUT_KIND_LABELS,
  INPUT_RATE_LABELS,
  inputInvoicePayload,
  isLiveInvoice,
  matchGoods,
  nameUsedForTaxId,
  normalizeTaxId,
  paidByAdvance,
  planInputInvoice,
  readInputInvoices,
  receiptCoverage,
  taxTotals,
  type CostLine,
  type DifferenceChoice,
  type InputInvoiceDraft,
  type InputInvoiceKind,
  type PurchaseReceipt,
  type TaxLine
} from '../../../../accounting/inputInvoice';
import { cashLimitOn, needsBankPayment } from '../../../../accounting/purchaseChecks';
import { regimeOfDay } from '../../../../accounting/regime';
import { saveErrorText } from '../../../../utils/saveErrorText';
import { reducedVatAllowed } from '../../../../../functions/src/vatRate';
import { AccountPicker, btn, btnDark, cls, MoneyInput, Notice, vnd, type PurchaseProps } from './shared';

export interface PurchaseOrderRef {
  id: string;
  code: string;
  supplier: string;
  vatRate: number;
}

interface Props extends PurchaseProps {
  start: InputInvoiceDraft;
  editingId?: string;
  receipts: readonly PurchaseReceipt[];
  orders: readonly PurchaseOrderRef[];
  supplierNames: readonly string[];
  onClose: () => void;
}

const KINDS = Object.keys(INPUT_KIND_LABELS) as InputInvoiceKind[];
const rateOf = (percent: number, invoiceDate: string): TaxRate =>
  percent === 8 ? (reducedVatAllowed(invoiceDate) ? '8%' : '10%') : percent === 5 ? '5%' : percent === 0 ? '0%' : '10%';

function Field({ label, children, wide = false }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`flex flex-col gap-1 font-semibold text-slate-700 ${wide ? 'sm:col-span-2' : ''}`}>
      {label}
      {children}
    </label>
  );
}

export default function InputInvoiceForm(props: Props) {
  const { entries, entity, todayIso, actorName, onSave, onShowToast, receipts, orders, supplierNames, editingId, onClose } = props;
  const [draft, setDraft] = useState<InputInvoiceDraft>(props.start);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const patch = (next: Partial<InputInvoiceDraft>) => setDraft((d) => ({ ...d, ...next }));
  const regime = regimeOfDay(draft.entryDate || todayIso);
  const accounts = useMemo(() => openAccounts(effectiveChartFor(entries, entity, regime)), [entries, entity, regime]);
  const known = useMemo(() => new Set(accounts.map((a) => a.code)), [accounts]);
  const invoices = useMemo(() => readInputInvoices(entries, entity).filter(isLiveInvoice), [entries, entity]);
  const coverage = useMemo(() => receiptCoverage(invoices, editingId), [invoices, editingId]);
  const remaining = (r: PurchaseReceipt) => r.total - (coverage.get(r.id) || 0);
  const stocked = draft.kind === 'GOODS' || draft.kind === 'IMPORT';
  const chosen = receipts.filter((r) => draft.receiptIds.includes(r.id));
  const open = receipts.filter((r) => !paidByAdvance(r) && (remaining(r) > 0 || draft.receiptIds.includes(r.id)));
  const lockedName = stocked ? chosen.find((r) => r.supplier)?.supplier || '' : '';
  const nameKey = partnerKey(draft.supplier);
  // Đã có tên thì chỉ hiện phiếu nhập của người đó, để chọn nhanh.
  const shown = open.filter((r) => draft.receiptIds.includes(r.id) || (draft.poId ? r.poId === draft.poId : !nameKey || !supplierNames.some((n) => partnerKey(n) === nameKey) || partnerKey(r.supplier) === nameKey || !r.supplier));
  const totals = taxTotals(draft.taxes);
  const match = matchGoods(totals.net, chosen, coverage);
  const plan = useMemo(
    () => planInputInvoice(draft, { entries, entity, todayIso, receipts, knownAccount: (code) => known.has(code), editingId }),
    [draft, entries, entity, todayIso, receipts, known, editingId]
  );
  const otherName = draft.kind === 'IMPORT' ? '' : nameUsedForTaxId(invoices, draft.taxId, draft.supplier);
  const bankOnly = totals.total > 0 && needsBankPayment(
    { kind: draft.kind, taxId: normalizeTaxId(draft.taxId), supplier: draft.supplier, invoiceDate: draft.invoiceDate, total: totals.total },
    invoices.filter((i) => i.id !== editingId)
  );

  const setSupplier = (supplier: string) => {
    const before = invoices.find((i) => i.invoice.taxId && partnerKey(i.invoice.supplier) === partnerKey(supplier));
    patch({ supplier, ...(before && !draft.taxId.trim() ? { taxId: before.invoice.taxId } : {}) });
  };

  /** Chọn phiếu nhập: điền tên và tiền hàng theo phiếu, trừ khi kế toán đã gõ số khác. */
  const pickReceipts = (ids: string[], more: Partial<InputInvoiceDraft> = {}) => {
    setDraft((d) => {
      const rows = receipts.filter((r) => ids.includes(r.id));
      const sum = rows.reduce((s, r) => s + remaining(r), 0);
      const first = d.taxes[0];
      const auto = d.kind === 'GOODS' && d.taxes.length === 1 && (!first.net || first.net === match.receiptTotal);
      const rate = more.taxes?.[0]?.rate || first?.rate || '10%';
      const supplier = rows.find((r) => r.supplier)?.supplier || more.supplier || d.supplier;
      const before = invoices.find((i) => i.invoice.taxId && partnerKey(i.invoice.supplier) === partnerKey(supplier));
      return {
        ...d,
        ...more,
        supplier,
        taxId: d.taxId.trim() || d.kind === 'IMPORT' ? d.taxId : before?.invoice.taxId || '',
        receiptIds: ids,
        difference: '',
        taxes: auto ? [{ rate, net: sum, tax: computedTax(sum, rate) }] : d.taxes
      };
    });
  };

  const pickOrder = (id: string) => {
    const order = orders.find((o) => o.id === id);
    if (!order) {
      patch({ poId: '', poCode: '' });
      return;
    }
    pickReceipts(
      open.filter((r) => r.poId === id && remaining(r) > 0).map((r) => r.id),
      { poId: order.id, poCode: order.code, supplier: order.supplier, taxes: [{ rate: rateOf(order.vatRate, draft.invoiceDate), net: 0, tax: 0 }] }
    );
  };

  const setTax = (index: number, next: Partial<TaxLine>) =>
    setDraft((d) => {
      const oldNet = taxTotals(d.taxes).net;
      const taxes = d.taxes.map((t, i) => {
        if (i !== index) return t;
        const line = { ...t, ...next };
        return next.tax === undefined ? { ...line, tax: computedTax(line.net, line.rate) } : line;
      });
      // Một dòng chi phí thì luôn bằng tiền hàng, khỏi gõ hai lần.
      const costs = d.costs.length === 1 && (!d.costs[0].amount || d.costs[0].amount === oldNet) ? [{ ...d.costs[0], amount: taxTotals(taxes).net }] : d.costs;
      return { ...d, taxes, costs, difference: '' };
    });
  const setCost = (index: number, next: Partial<CostLine>) => setDraft((d) => ({ ...d, costs: d.costs.map((c, i) => (i === index ? { ...c, ...next } : c)) }));

  const save = async () => {
    setTried(true);
    if (!plan.ok) {
      onShowToast(plan.error, 'error');
      return;
    }
    setBusy(true);
    try {
      await onSave(inputInvoicePayload({ entries, entity, entryDate: draft.entryDate, note: draft.note, invoice: plan.invoice, lines: plan.lines, preparedBy: actorName, editingId }));
      onShowToast(
        plan.invoice.waiting ? 'Đã lưu hóa đơn, chưa ghi sổ. Sửa phiếu nhập xong thì bấm Nhập tiếp.' : 'Đã lưu hóa đơn, chờ Kế toán trưởng duyệt.',
        'success'
      );
      onClose();
    } catch (error) {
      onShowToast(saveErrorText(error, 'Không lưu được hóa đơn.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const rates = TAX_RATES.filter((r) => r !== '8%' || reducedVatAllowed(draft.invoiceDate) || reducedVatAllowed(draft.deliveryDate) || draft.taxes.some((t) => t.rate === '8%'));
  const lateReduced = !reducedVatAllowed(draft.invoiceDate) && /^\d{4}/.test(draft.invoiceDate);
  const choices: Array<[DifferenceChoice, string]> = [
    ['WAIT', 'Chưa ghi sổ, chờ sửa phiếu nhập cho khớp'],
    ['POST', `Ghi chênh lệch ${vnd(Math.abs(match.difference))} đ vào tài khoản`],
    ['PARTIAL', match.difference > 0 ? 'Phần còn lại của hóa đơn sẽ có phiếu nhập sau' : 'Phần còn lại của phiếu nhập sẽ có hóa đơn khác']
  ];

  return (
    <div className="space-y-3 rounded-xl border border-slate-300 bg-white p-3">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Loại hóa đơn">
        {KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={draft.kind === kind}
            onClick={() => patch({ kind, difference: '', ...(kind === 'GOODS' || kind === 'IMPORT' ? {} : { receiptIds: [], poId: '', poCode: '' }), ...(kind === 'ASSET' || draft.kind === 'ASSET' ? { costs: draft.costs.map((c) => ({ ...c, account: '' })) } : {}) })}
            className={`rounded-lg border px-3 py-2 font-bold ${draft.kind === kind ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
          >
            {INPUT_KIND_LABELS[kind]}
          </button>
        ))}
      </div>
      <p className="text-slate-600">
        {draft.kind === 'GOODS' && 'Tiền hàng lên sổ từ phiếu nhập kho. Hóa đơn này chỉ ghi thuế GTGT và phần chênh lệch nếu có.'}
        {draft.kind === 'SERVICE' && 'Ghi chi phí và thuế GTGT vào công nợ nhà cung cấp. Trả tiền thì lập phiếu chi ghi Nợ 331.'}
        {draft.kind === 'ASSET' && 'Ghi nguyên giá và thuế GTGT. Thẻ tài sản và khấu hao lập ở phần tài sản.'}
        {draft.kind === 'IMPORT' && 'Ghi thuế GTGT theo tờ khai hải quan, Có 33312. Tiền hàng đã lên sổ từ phiếu nhập; nộp thuế bằng phiếu chi Nợ 33312.'}
      </p>

      {stocked && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
          <Field label="Đơn mua hàng (không bắt buộc)">
            <select value={draft.poId} onChange={(e) => pickOrder(e.target.value)} className={`${cls} bg-white w-full sm:w-96`}>
              <option value="">Không chọn đơn mua</option>
              {draft.poId && !orders.some((o) => o.id === draft.poId) && <option value={draft.poId}>{draft.poCode || 'Đơn mua đã chọn'}</option>}
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.code} · {o.supplier}
                </option>
              ))}
            </select>
          </Field>
          <div className="font-semibold text-slate-700">Phiếu nhập kho của hóa đơn này</div>
          {shown.length === 0 ? (
            <p className="text-slate-600">Không có phiếu nhập mua nào còn thiếu hóa đơn{nameKey ? ' của nhà cung cấp này' : ''}. Hàng chưa về thì cứ lưu, gắn phiếu nhập sau.</p>
          ) : (
            <ul className="max-h-48 space-y-1 overflow-y-auto">
              {shown.map((r) => (
                <li key={r.id}>
                  <label className="flex items-start gap-2 rounded-lg bg-white px-2 py-1.5">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={draft.receiptIds.includes(r.id)}
                      onChange={(e) => pickReceipts(e.target.checked ? [...draft.receiptIds, r.id] : draft.receiptIds.filter((id) => id !== r.id))}
                    />
                    <span className="min-w-0">
                      <span className="font-mono font-bold">{r.code}</span> · {viFromIso(r.date)} · {r.supplier || 'chưa ghi nhà cung cấp'}
                      <span className="block text-slate-600">
                        Tiền hàng {vnd(r.total)} đ{remaining(r) !== r.total ? `, còn ${vnd(remaining(r))} đ chưa có hóa đơn` : ''}
                        {r.poCode ? ` · ${r.poCode}` : ''}
                        {r.refNo ? ` · chứng từ ${r.refNo}` : ''}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {draft.kind !== 'IMPORT' && (
          <Field label="Ký hiệu hóa đơn">
            <input value={draft.series} onChange={(e) => patch({ series: e.target.value.toUpperCase() })} placeholder="C26TAA" className={`${cls} font-mono`} maxLength={20} />
          </Field>
        )}
        <Field label={draft.kind === 'IMPORT' ? 'Số tờ khai hải quan' : 'Số hóa đơn'}>
          <input value={draft.number} onChange={(e) => patch({ number: e.target.value })} inputMode="numeric" className={`${cls} font-mono`} maxLength={20} />
        </Field>
        <Field label={draft.kind === 'IMPORT' ? 'Ngày tờ khai' : 'Ngày hóa đơn'}>
          <input type="date" value={draft.invoiceDate} max={todayIso} onChange={(e) => patch({ invoiceDate: e.target.value, ...(draft.entryDate < e.target.value ? { entryDate: e.target.value } : {}) })} className={cls} />
        </Field>
        <Field label="Ngày hạch toán">
          <input type="date" value={draft.entryDate} onChange={(e) => patch({ entryDate: e.target.value })} className={cls} />
        </Field>
        {draft.kind !== 'IMPORT' && (
          <Field label="Mã số thuế người bán">
            <input value={draft.taxId} onChange={(e) => patch({ taxId: e.target.value })} className={`${cls} font-mono`} maxLength={20} />
          </Field>
        )}
        <Field label="Nhà cung cấp" wide>
          <input value={draft.supplier} onChange={(e) => setSupplier(e.target.value)} readOnly={Boolean(lockedName)} list="input-invoice-suppliers" className={`${cls} w-full ${lockedName ? 'text-slate-500' : ''}`} maxLength={300} />
          <datalist id="input-invoice-suppliers">
            {supplierNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          {lockedName && <span className="font-normal text-slate-500">Theo tên trên phiếu nhập, để công nợ không tách đôi.</span>}
        </Field>
        {lockedName && (
          <Field label="Tên in trên hóa đơn (nếu khác)">
            <input value={draft.sellerName} onChange={(e) => patch({ sellerName: e.target.value })} className={cls} maxLength={300} />
          </Field>
        )}
        {draft.kind !== 'IMPORT' && (
          <Field label="Hạn trả tiền (không bắt buộc)">
            <input type="date" value={draft.dueDate} onChange={(e) => patch({ dueDate: e.target.value })} className={cls} />
          </Field>
        )}
        {lateReduced && (
          <Field label="Ngày giao hàng, hoàn thành (nếu trong năm 2026)">
            <input type="date" value={draft.deliveryDate} onChange={(e) => patch({ deliveryDate: e.target.value })} className={cls} />
          </Field>
        )}
      </div>
      {otherName && (
        <Notice>
          Mã số thuế này đã nhập với tên "{otherName}". Dùng cùng một tên để công nợ không tách đôi.{' '}
          {!lockedName && (
            <button type="button" onClick={() => patch({ supplier: otherName })} className="font-bold underline">
              Dùng tên này
            </button>
          )}
        </Notice>
      )}

      <div className="space-y-2">
        {draft.taxes.map((line, index) => (
          <div key={index} className="flex flex-wrap items-end gap-2">
            <Field label={draft.kind === 'IMPORT' ? 'Giá tính thuế GTGT (đ)' : 'Tiền hàng chưa thuế (đ)'}>
              <MoneyInput value={line.net} onValue={(net) => setTax(index, { net })} label={`Tiền hàng chưa thuế dòng ${index + 1}`} className="w-40" />
            </Field>
            <Field label="Thuế suất">
              <select value={line.rate} onChange={(e) => setTax(index, { rate: e.target.value as TaxRate })} className={`${cls} max-w-[220px]`}>
                {rates.map((r) => (
                  <option key={r} value={r}>
                    {INPUT_RATE_LABELS[r]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Tiền thuế (đ)">
              <MoneyInput value={line.tax} onValue={(tax) => setTax(index, { tax })} label={`Tiền thuế dòng ${index + 1}`} className="w-36" />
            </Field>
            {draft.taxes.length > 1 && (
              <button type="button" aria-label={`Xóa mức thuế dòng ${index + 1}`} onClick={() => patch({ taxes: draft.taxes.filter((_, i) => i !== index), difference: '' })} className="p-2 text-slate-500 hover:text-red-600">
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          {draft.taxes.length < TAX_RATES.length && (
            <button
              type="button"
              onClick={() => patch({ taxes: [...draft.taxes, { rate: rates.find((r) => !draft.taxes.some((t) => t.rate === r)) || '10%', net: 0, tax: 0 }], difference: '' })}
              className="font-bold text-blue-700"
            >
              + Thêm mức thuế suất
            </button>
          )}
          <span className="font-bold">Tổng thanh toán: {vnd(totals.total)} đ</span>
        </div>
        {totals.tax > 0 && (
          <label className="flex items-center gap-2 font-semibold text-slate-700">
            <input type="checkbox" checked={draft.deductible} onChange={(e) => patch({ deductible: e.target.checked })} />
            Thuế GTGT được khấu trừ
          </label>
        )}
        {!draft.deductible && stocked && totals.tax > 0 && (
          <Field label="Thuế không được khấu trừ ghi vào tài khoản">
            <AccountPicker value={draft.taxCostAccount} onValue={(taxCostAccount) => patch({ taxCostAccount })} accounts={accounts} allow={differenceAccountAllowed} label="Tài khoản nhận thuế không được khấu trừ" className="w-full sm:w-96" />
            <span className="font-normal text-slate-500">Ghi vào tài khoản kho (152, 156) thì giá trị trên thẻ kho sẽ thấp hơn sổ cái phần này.</span>
          </Field>
        )}
      </div>

      {(draft.kind === 'SERVICE' || draft.kind === 'ASSET') && (
        <div className="space-y-2 rounded-lg border border-slate-200 p-2">
          <div className="font-semibold text-slate-700">{draft.kind === 'ASSET' ? 'Ghi nguyên giá vào' : 'Ghi chi phí vào'}</div>
          {draft.costs.map((line, index) => (
            <div key={index} className="flex flex-wrap items-center gap-2">
              <AccountPicker value={line.account} onValue={(account) => setCost(index, { account })} accounts={accounts} allow={(code) => costAccountAllowed(draft.kind, code)} label={`Tài khoản dòng ${index + 1}`} className="w-full sm:w-64" />
              <MoneyInput value={line.amount} onValue={(amount) => setCost(index, { amount })} label={`Số tiền dòng ${index + 1}`} className="w-36" />
              <input aria-label={`Mã đơn dòng ${index + 1}`} placeholder="Mã đơn, hợp đồng" value={line.contractCode} onChange={(e) => setCost(index, { contractCode: e.target.value })} className={`${cls} w-36`} maxLength={64} />
              <input aria-label={`Nội dung dòng ${index + 1}`} placeholder="Nội dung" value={line.note} onChange={(e) => setCost(index, { note: e.target.value })} className={`${cls} w-full sm:w-56`} maxLength={500} />
              {draft.costs.length > 1 && (
                <button type="button" aria-label={`Xóa dòng ${index + 1}`} onClick={() => patch({ costs: draft.costs.filter((_, i) => i !== index) })} className="p-2 text-slate-500 hover:text-red-600">
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={() => patch({ costs: [...draft.costs, { account: '', amount: Math.max(0, totals.net - draft.costs.reduce((s, c) => s + c.amount, 0)), contractCode: '', note: '' }] })}
            className="font-bold text-blue-700"
          >
            + Chia thêm dòng
          </button>
        </div>
      )}

      {draft.kind === 'GOODS' && chosen.length > 0 && totals.net > 0 && match.receiptTotal > 0 && match.difference !== 0 && (
        <Notice>
          <div className="font-bold">
            Tiền hàng trên hóa đơn {match.difference > 0 ? 'cao hơn' : 'thấp hơn'} phiếu nhập {vnd(Math.abs(match.difference))} đ (hóa đơn {vnd(totals.net)} đ, phiếu nhập {vnd(match.receiptTotal)} đ).
          </div>
          <div className="mt-1 space-y-1">
            {choices.map(([value, text]) => (
              <label key={value} className="flex items-center gap-2">
                <input type="radio" name="input-invoice-difference" checked={draft.difference === value} onChange={() => patch({ difference: value })} /> {text}
              </label>
            ))}
            {draft.difference === 'POST' && (
              <AccountPicker value={draft.differenceAccount} onValue={(differenceAccount) => patch({ differenceAccount })} accounts={accounts} allow={differenceAccountAllowed} label="Tài khoản ghi chênh lệch" className="w-full bg-white sm:w-96" />
            )}
          </div>
        </Notice>
      )}

      <Field label="Diễn giải (trống thì phần mềm tự ghi)">
        <input value={draft.note} onChange={(e) => patch({ note: e.target.value })} className={`${cls} w-full`} maxLength={500} />
      </Field>
      {bankOnly && (
        <Notice>
          Hóa đơn từ {vnd(cashLimitOn(draft.invoiceDate))} đ trở lên (tính cả hóa đơn khác của người bán này trong cùng ngày): phải chuyển khoản mới được khấu trừ thuế. Không trả bằng tiền mặt.
        </Notice>
      )}
      {plan.ok && plan.notices.map((text) => <Notice key={text}>{text}</Notice>)}
      {plan.ok ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="font-semibold text-slate-700">Sẽ ghi sổ sau khi Kế toán trưởng duyệt</div>
          {plan.lines.length === 0 && <div>{plan.invoice.waiting ? 'Chưa ghi gì, chờ sửa phiếu nhập.' : 'Không có bút toán: tiền hàng đã có từ phiếu nhập và hóa đơn không có thuế.'}</div>}
          {plan.lines.map((line, i) => (
            <div key={i} className="font-mono">
              Nợ {line.debitAccount} / Có {line.creditAccount}: {vnd(Number(line.amount) || 0)}
            </div>
          ))}
        </div>
      ) : (
        tried && <Notice tone="red">{plan.error}</Notice>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className={btn}>
          Hủy
        </button>
        <button type="button" onClick={save} disabled={busy} className={btnDark}>
          {busy ? 'Đang lưu…' : draft.difference === 'WAIT' ? 'Lưu, chờ sửa phiếu nhập' : 'Lưu hóa đơn'}
        </button>
      </div>
    </div>
  );
}
