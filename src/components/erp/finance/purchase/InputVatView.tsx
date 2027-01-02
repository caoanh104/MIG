import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { viFromIso } from '../../../../accounting/bankCatalogue';
import { downloadXlsx } from '../../../../accounting/bankLedgerExport';
import { parseJournalLines, type GeneralLedger, type StoredJournalDoc } from '../../../../accounting/generalLedger';
import { INPUT_RATE_LABELS } from '../../../../accounting/inputInvoice';
import { buildInputVat, buildVatOffset, vatOffsetBlocked, vatOffsetDocs, vatOffsetPayload } from '../../../../accounting/inputVat';
import { purchaseApprovalBlock } from '../../../../accounting/journalDecision';
import { buildInputVatXlsx } from '../../../../accounting/purchaseExport';
import type { DateRange, PeriodMode } from '../../../../accounting/types';
import { saveErrorText } from '../../../../utils/saveErrorText';
import { btnDark, btnGreen, dash, Notice, ReasonButton, Stat, vnd, type PurchaseProps } from './shared';

interface Props extends PurchaseProps {
  ledger: GeneralLedger;
  range: DateRange;
  mode: PeriodMode;
  label: string;
}

export default function InputVatView({ entries, entity, mayPrepare, mayApprove, actorName, onSave, onShowToast, ledger, range, mode, label }: Props) {
  const [busy, setBusy] = useState(false);
  const vat = useMemo(() => buildInputVat(entries, ledger, range), [entries, ledger, range.from, range.to]);
  const offset = useMemo(() => buildVatOffset(ledger, range), [ledger, range.from, range.to]);
  const docs = useMemo(() => vatOffsetDocs(entries, entity, range), [entries, entity, range.from, range.to]);
  const blocked = mode === 'year' ? 'Chọn kỳ tháng hoặc quý theo kỳ kê khai thuế để lập bút toán khấu trừ.' : vatOffsetBlocked(entries, entity, offset);

  const run = async (work: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await work();
      if (ok) onShowToast(ok, 'success');
    } catch (error) {
      onShowToast(saveErrorText(error, 'Không lưu được.'), 'error');
    } finally {
      setBusy(false);
    }
  };
  const create = () => {
    if (blocked) {
      onShowToast(blocked, 'info');
      return;
    }
    void run(() => onSave(vatOffsetPayload(entries, entity, offset, label, actorName)), 'Đã lập bút toán khấu trừ thuế, chờ Kế toán trưởng duyệt.');
  };
  const decide = (doc: StoredJournalDoc, status: 'APPROVED' | 'REJECTED', reason = '') => {
    const reasonBlocked = status === 'APPROVED' ? purchaseApprovalBlock(entries, doc, () => ledger) : '';
    if (reasonBlocked) {
      onShowToast(reasonBlocked, 'error');
      return;
    }
    void run(
      () => onSave({ ...(doc as Record<string, unknown>), id: doc.id || '', status, approvedBy: status === 'APPROVED' ? actorName : '', ...(status === 'REJECTED' ? { rejectReason: reason } : {}) }),
      status === 'APPROVED' ? 'Đã duyệt, bút toán khấu trừ đã vào sổ.' : 'Đã từ chối bút toán khấu trừ.'
    );
  };

  return (
    <div className="space-y-3">
      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
        <h5 className="text-sm font-bold text-slate-900">Khấu trừ thuế GTGT {label}</h5>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Stat label="Thuế đầu ra của kỳ còn phải nộp" value={offset.output} />
          <Stat label="Thuế đầu vào còn được khấu trừ" value={offset.input} />
          <Stat label="Số khấu trừ kỳ này" value={offset.amount} tone="bg-slate-50" />
        </div>
        {offset.alreadyOffset > 0 && <p className="text-slate-600">Kỳ này đã khấu trừ {vnd(offset.alreadyOffset)} đ.</p>}
        {vat.pending.length > 0 && <Notice>{vat.pending.length} hóa đơn đầu vào của kỳ chưa duyệt, chưa tính vào thuế được khấu trừ. Duyệt hết rồi hãy lập bút toán.</Notice>}
        {offset.priorOpen && <Notice>Kỳ trước còn cả thuế đầu vào lẫn đầu ra chưa khấu trừ với nhau. Lập và duyệt bút toán khấu trừ của kỳ trước trước.</Notice>}
        {blocked && <p className="text-slate-600">{blocked}</p>}
        {!blocked && (
          <div className="font-mono text-slate-700">
            {offset.lines.map((l, i) => (
              <div key={i}>
                Nợ {l.debitAccount} / Có {l.creditAccount}: {vnd(Number(l.amount) || 0)}
              </div>
            ))}
          </div>
        )}
        {mayPrepare && (
          <button type="button" onClick={create} disabled={busy} className={btnGreen}>
            Lập bút toán khấu trừ thuế
          </button>
        )}
        {docs.map((doc) => (
          <div key={doc.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5">
            <span>
              <span className="font-mono font-bold">{doc.code}</span> · {doc.entryDate ? viFromIso(doc.entryDate) : ''} · {vnd(parseJournalLines(doc.lines).reduce((s, l) => s + (Number(l.amount) || 0), 0))} đ ·{' '}
              {doc.status === 'APPROVED' ? 'đã vào sổ' : doc.status === 'REJECTED' ? 'đã từ chối' : 'chờ duyệt'}
            </span>
            {mayApprove && doc.status !== 'APPROVED' && doc.status !== 'REJECTED' && (
              <>
                <button type="button" disabled={busy} onClick={() => decide(doc, 'APPROVED')} className="rounded-lg bg-emerald-600 px-2 py-1 font-bold text-white disabled:opacity-50">
                  Duyệt
                </button>
                <ReasonButton label="Từ chối" busy={busy} onConfirm={(reason) => decide(doc, 'REJECTED', reason)} />
              </>
            )}
            {mayApprove && doc.status === 'APPROVED' && <ReasonButton label="Hủy ghi sổ" hint="Dùng khi hóa đơn của kỳ đã đổi sau lúc khấu trừ. Hủy xong thì lập lại." busy={busy} onConfirm={(reason) => decide(doc, 'REJECTED', reason)} />}
          </div>
        ))}
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h5 className="text-sm font-bold text-slate-900">Bảng kê hóa đơn mua vào {label}</h5>
          <button
            type="button"
            disabled={busy || !vat.rows.length}
            title={vat.rows.length ? undefined : 'Kỳ này chưa có hóa đơn đã duyệt'}
            onClick={() => void run(async () => downloadXlsx(await buildInputVatXlsx(vat, entity, label), `Bang-ke-mua-vao-${entity}-${range.from}_${range.to}.xlsx`), '')}
            className={`${btnDark} flex items-center gap-1.5`}
          >
            <Download className="h-3.5 w-3.5" aria-hidden /> Xuất Excel
          </button>
        </div>
        <p className="text-slate-600">Hóa đơn đã duyệt, xếp vào kỳ theo ngày hạch toán.</p>
        {vat.difference !== 0 ? (
          <Notice tone="red">
            Thuế được khấu trừ trên bảng kê {vnd(vat.deductibleTax)} đ, cộng phần ghi thẳng {vnd(vat.othersTotal)} đ, lệch {vnd(vat.difference)} đ so với phát sinh Nợ 133 trên sổ cái ({vnd(vat.ledgerDebit)} đ).
          </Notice>
        ) : vat.othersTotal > 0 ? (
          <Notice>
            Sổ cái ghi Nợ 133 {vnd(vat.ledgerDebit)} đ, bảng kê {vnd(vat.deductibleTax)} đ. {vnd(vat.othersTotal)} đ còn lại ghi thẳng, chưa có số hóa đơn:
            <ul>
              {vat.others.slice(0, 20).map((l, i) => (
                <li key={i}>
                  {viFromIso(l.date)} · <span className="font-mono">{l.voucherNo}</span> · {vnd(l.amount)} đ · {l.description}
                </li>
              ))}
            </ul>
          </Notice>
        ) : (
          vat.rows.length > 0 && <Notice tone="green">Khớp phát sinh Nợ 133 trên sổ cái: {vnd(vat.ledgerDebit)} đ.</Notice>
        )}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full">
            <thead className="bg-slate-100 font-semibold text-slate-700">
              <tr>
                <th className="p-2 text-left">Hóa đơn</th>
                <th className="p-2 text-left">Ngày</th>
                <th className="p-2 text-left">Người bán</th>
                <th className="p-2 text-left">MST</th>
                <th className="p-2 text-right">Tiền hàng</th>
                <th className="p-2 text-right">Thuế GTGT</th>
                <th className="p-2 text-right">Được khấu trừ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vat.rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-3 text-center text-slate-500">
                    Kỳ này chưa có hóa đơn đầu vào đã duyệt.
                  </td>
                </tr>
              )}
              {vat.byRate.map((group) => (
                <React.Fragment key={group.rate}>
                  {vat.rows
                    .filter((r) => r.rate === group.rate)
                    .map((row, i) => (
                      <tr key={`${row.item.id}-${i}`}>
                        <td className="p-2 font-mono">{row.item.invoice.kind === 'IMPORT' ? `TK HQ ${row.item.invoice.number}` : `${row.item.invoice.series} ${row.item.invoice.number}`}</td>
                        <td className="p-2">{row.item.invoice.invoiceDate ? viFromIso(row.item.invoice.invoiceDate) : ''}</td>
                        <td className="min-w-[160px] p-2">{row.item.invoice.sellerName || row.item.invoice.supplier}</td>
                        <td className="p-2 font-mono">{row.item.invoice.taxId}</td>
                        <td className="p-2 text-right font-mono">{vnd(row.net)}</td>
                        <td className="p-2 text-right font-mono">{dash(row.tax)}</td>
                        <td className="p-2 text-right font-mono">{dash(row.deductibleTax)}</td>
                      </tr>
                    ))}
                  <tr className="bg-slate-50 font-bold">
                    <td className="p-2" colSpan={4}>
                      Cộng thuế suất {INPUT_RATE_LABELS[group.rate]}
                    </td>
                    <td className="p-2 text-right font-mono">{vnd(group.net)}</td>
                    <td className="p-2 text-right font-mono">{dash(group.tax)}</td>
                    <td className="p-2 text-right font-mono">{dash(group.deductibleTax)}</td>
                  </tr>
                </React.Fragment>
              ))}
              {vat.rows.length > 0 && (
                <tr className="bg-slate-100 font-bold">
                  <td className="p-2" colSpan={4}>
                    Tổng cộng
                  </td>
                  <td className="p-2 text-right font-mono">{vnd(vat.net)}</td>
                  <td className="p-2 text-right font-mono">{dash(vat.tax)}</td>
                  <td className="p-2 text-right font-mono">{dash(vat.deductibleTax)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
