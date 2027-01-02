import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { viFromIso } from '../../../../accounting/bankCatalogue';
import { downloadXlsx } from '../../../../accounting/bankLedgerExport';
import { partnerKey, type GeneralLedger } from '../../../../accounting/generalLedger';
import type { StoredInputInvoice } from '../../../../accounting/inputInvoice';
import { buildPayables, dueDatesOf, PAYABLE_BUCKET_LABELS, PAYABLE_BUCKETS, unknownPayees, type SupplierPayable, type UnknownPayee } from '../../../../accounting/payables';
import { buildPayablesXlsx } from '../../../../accounting/purchaseExport';
import type { DateRange } from '../../../../accounting/types';
import { saveErrorText } from '../../../../utils/saveErrorText';
import { btnDark, cls, dash, Notice, Stat, vnd, type PurchaseProps } from './shared';

interface Props extends PurchaseProps {
  ledger: GeneralLedger;
  invoices: readonly StoredInputInvoice[];
  range: DateRange;
  label: string;
  /** Tên trong danh bạ nhà cung cấp, phiếu nhập, đơn mua, hóa đơn đầu vào. */
  knownNames: readonly string[];
  /** Chưa đọc đủ danh bạ hoặc kho thì không kết luận tên nào là lạ. */
  namesReady: boolean;
}

export default function PayablesView({ entries, entity, todayIso, mayPrepare, actorName, onSave, onShowToast, ledger, invoices, range, label, knownNames, namesReady }: Props) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const report = useMemo(() => buildPayables(ledger, range, { asOf: todayIso, dueDates: dueDatesOf(invoices) }), [ledger, range.from, range.to, todayIso, invoices]);
  const unknown = useMemo(() => (namesReady ? unknownPayees(ledger, range, knownNames) : []), [ledger, range.from, range.to, knownNames, namesReady]);
  const t = report.totals;

  const exportXlsx = async () => {
    setExporting(true);
    try {
      downloadXlsx(await buildPayablesXlsx(report, entity, label), `Cong-no-phai-tra-${entity}-${range.from}_${range.to}.xlsx`);
    } catch (error) {
      onShowToast(saveErrorText(error, 'Không tạo được file Excel.'), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="Còn phải trả cuối kỳ" value={t.closingPayable} />
        <Stat label="Đã trả trước cho người bán" value={t.closingPrepaid} />
        <Stat label="Phát sinh tăng trong kỳ" value={t.increase} />
        <Stat label="Đã trả, giảm trong kỳ" value={t.decrease} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-2xl text-slate-600">
          Lấy từ sổ cái TK 331. Mỗi nhà cung cấp tính riêng, tiền trả trước của người này không trừ vào nợ của người khác. Tuổi nợ tính đến {viFromIso(report.asOf)}: tiền đã trả trừ vào chứng từ cũ nhất trước, theo hạn trả trên hóa đơn nếu có.
        </p>
        <button type="button" onClick={exportXlsx} disabled={exporting || !report.suppliers.length} title={report.suppliers.length ? undefined : 'Kỳ này chưa có công nợ'} className={`${btnDark} flex items-center gap-1.5`}>
          <Download className="h-3.5 w-3.5" aria-hidden /> {exporting ? 'Đang xuất…' : 'Xuất Excel'}
        </button>
      </div>
      {unknown.length > 0 && (
        <Notice>
          <div className="font-bold">{unknown.length} phiếu chi trả nợ có tên người nhận không khớp nhà cung cấp nào.</div>
          <div>Số tiền này đang hiện là trả trước của một tên khác, còn nợ của nhà cung cấp thật chưa giảm. Chọn đúng nhà cung cấp để sửa; tên in trên phiếu chi giữ nguyên.</div>
          <ul className="mt-2 space-y-2">
            {unknown.slice(0, 30).map((row) => (
              <UnknownRow
                key={row.docId}
                row={row}
                names={knownNames}
                mayFix={mayPrepare}
                onFix={async (name) => {
                  const entry = entries.find((e) => e.id === row.docId);
                  if (!entry) {
                    onShowToast('Không tìm thấy phiếu chi. Tải lại trang rồi thử lại.', 'error');
                    return;
                  }
                  try {
                    await onSave({ ...(entry as Record<string, unknown>), id: row.docId, partner: name, partnerSetBy: actorName });
                    onShowToast(`Đã tính phiếu ${row.voucherNo} vào công nợ của ${name}.`, 'success');
                  } catch (error) {
                    onShowToast(saveErrorText(error, 'Không sửa được nhà cung cấp.'), 'error');
                  }
                }}
              />
            ))}
          </ul>
        </Notice>
      )}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full">
          <thead className="bg-slate-100 font-semibold text-slate-700">
            <tr>
              <th className="p-2 text-left">Nhà cung cấp</th>
              <th className="p-2 text-right">Phải trả đầu kỳ</th>
              <th className="p-2 text-right">Tăng</th>
              <th className="p-2 text-right">Đã trả</th>
              <th className="p-2 text-right">Còn phải trả</th>
              <th className="p-2 text-right">Trả trước</th>
              {PAYABLE_BUCKETS.map((b) => (
                <th key={b} className="p-2 text-right">
                  {PAYABLE_BUCKET_LABELS[b]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {report.suppliers.length === 0 && (
              <tr>
                <td colSpan={11} className="p-3 text-center text-slate-500">
                  {label} chưa có công nợ phải trả nào trên sổ.
                </td>
              </tr>
            )}
            {report.suppliers.map((s) => (
              <React.Fragment key={s.key}>
                <tr>
                  <td className="p-2">
                    <button type="button" aria-expanded={openKey === s.key} onClick={() => setOpenKey(openKey === s.key ? null : s.key)} className="min-w-[160px] text-left font-bold text-blue-800 underline-offset-2 hover:underline">
                      {s.name}
                    </button>
                  </td>
                  <td className="p-2 text-right font-mono">{s.openingPrepaid ? `trả trước ${vnd(s.openingPrepaid)}` : dash(s.openingPayable)}</td>
                  <td className="p-2 text-right font-mono">{dash(s.increase)}</td>
                  <td className="p-2 text-right font-mono">{dash(s.decrease)}</td>
                  <td className="p-2 text-right font-mono font-bold">{dash(s.closingPayable)}</td>
                  <td className="p-2 text-right font-mono">{dash(s.closingPrepaid)}</td>
                  {PAYABLE_BUCKETS.map((b) => (
                    <td key={b} className={`p-2 text-right font-mono ${b === 'D90' && s.buckets[b] ? 'font-bold text-red-700' : ''}`}>
                      {dash(s.buckets[b])}
                    </td>
                  ))}
                </tr>
                {openKey === s.key && (
                  <tr>
                    <td colSpan={11} className="bg-slate-50 p-2">
                      <SupplierDetail supplier={s} />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
            {report.suppliers.length > 0 && (
              <tr className="bg-slate-50 font-bold">
                <td className="p-2">Tổng cộng</td>
                <td className="p-2 text-right font-mono">{dash(t.openingPayable)}</td>
                <td className="p-2 text-right font-mono">{dash(t.increase)}</td>
                <td className="p-2 text-right font-mono">{dash(t.decrease)}</td>
                <td className="p-2 text-right font-mono">{dash(t.closingPayable)}</td>
                <td className="p-2 text-right font-mono">{dash(t.closingPrepaid)}</td>
                {PAYABLE_BUCKETS.map((b) => (
                  <td key={b} className="p-2 text-right font-mono">
                    {dash(t.buckets[b])}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SupplierDetail({ supplier }: { supplier: SupplierPayable }) {
  const opening = supplier.openingPayable - supplier.openingPrepaid;
  const signed = (n: number) => (n < 0 ? `trả trước ${vnd(-n)}` : vnd(n));
  return (
    <div className="space-y-2">
      <table className="w-full bg-white">
        <thead className="text-slate-600">
          <tr>
            <th className="p-1.5 text-left">Ngày</th>
            <th className="p-1.5 text-left">Chứng từ</th>
            <th className="p-1.5 text-left">Diễn giải</th>
            <th className="p-1.5 text-left">TK đối ứng</th>
            <th className="p-1.5 text-right">Tăng</th>
            <th className="p-1.5 text-right">Giảm</th>
            <th className="p-1.5 text-right">Còn phải trả</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          <tr>
            <td className="p-1.5" colSpan={6}>
              Đầu kỳ
            </td>
            <td className="p-1.5 text-right font-mono">{signed(opening)}</td>
          </tr>
          {supplier.lines.map((line, i) => (
            <tr key={`${line.docId}-${i}`}>
              <td className="p-1.5">{viFromIso(line.date)}</td>
              <td className="p-1.5 font-mono">{line.voucherNo}</td>
              <td className="p-1.5">{line.description}</td>
              <td className="p-1.5 font-mono">{line.contraAccount}</td>
              <td className="p-1.5 text-right font-mono">{dash(line.increase)}</td>
              <td className="p-1.5 text-right font-mono">{dash(line.decrease)}</td>
              <td className="p-1.5 text-right font-mono">{signed(line.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {supplier.openItems.length > 0 && (
        <div>
          <div className="font-semibold text-slate-700">Chứng từ còn nợ</div>
          <ul>
            {supplier.openItems.map((item, i) => (
              <li key={i}>
                {viFromIso(item.date)} · <span className="font-mono">{item.voucherNo}</span> · còn {vnd(item.amount)} đ · {item.dueDate ? `hạn trả ${viFromIso(item.dueDate)}` : 'không ghi hạn trả'} · {PAYABLE_BUCKET_LABELS[item.bucket].toLowerCase()}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function UnknownRow({ row, names, mayFix, onFix }: { row: UnknownPayee; names: readonly string[]; mayFix: boolean; onFix: (name: string) => Promise<void> }) {
  const [name, setName] = useState(row.suggestion);
  const [busy, setBusy] = useState(false);
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span>
        <span className="font-mono font-bold">{row.voucherNo}</span> · {viFromIso(row.date)} · {vnd(row.amount)} đ · ghi "{row.name || 'để trống'}"
      </span>
      {mayFix && names.length > 0 && (
        <>
          <select value={name} onChange={(e) => setName(e.target.value)} aria-label={`Nhà cung cấp đúng của phiếu ${row.voucherNo}`} className={`${cls} w-full bg-white sm:w-72`}>
            <option value="">Chọn nhà cung cấp đúng</option>
            {names.map((n) => (
              <option key={partnerKey(n)} value={n}>
                {n}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!name || busy}
            title={name ? undefined : 'Chọn nhà cung cấp trước'}
            onClick={async () => {
              setBusy(true);
              await onFix(name);
              setBusy(false);
            }}
            className="rounded-lg bg-slate-900 px-2 py-1.5 font-bold text-white disabled:opacity-50"
          >
            {busy ? 'Đang lưu…' : 'Sửa'}
          </button>
        </>
      )}
    </li>
  );
}
