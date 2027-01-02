import React, { useEffect, useMemo, useState } from 'react';
import { useERP } from '../../../context/ERPContext';
import { auth, saveErpDocument, subscribeErpCollection } from '../../../lib/firebase';
import { getCompanyProfile } from '../../../config/company';
import { printHtmlDocument } from '../../../utils/printUtils';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import { listEntityScope } from '../../../utils/dutyRoles';
import { approvedCredits } from '../../../utils/afterSale';
import {
  AGING_BUCKETS,
  AGING_LABELS,
  AR_RECON_KIND,
  RECON_RESULT_LABELS,
  agingDetailXlsxRows,
  agingReport,
  agingXlsxRows,
  buildReconciliationHtml,
  buildReconciliationStatement,
  isoToVi,
  newReconciliationRecord,
  openReceivableLines,
  reconciliationXlsxRows,
  recordReconciliationResult,
  vietnamTodayIso,
  type ContractAging,
  type CustomerAging,
  type ReconciliationRecord
} from '../../../utils/receivables';
import { ReceivableReminderBanner } from './ReceivableReminderBanner';
import { saveErrorText } from '../../../utils/saveErrorText';

/**
 * Công nợ phải thu: tuổi nợ theo hợp đồng / khách, nhắc nợ, biên bản đối chiếu công nợ có ghi nhận xác nhận của khách.
 * Lưu đồ V10.03 giai đoạn IX (đơn MIG) / X (đơn R&D): "Trao đổi với khách hàng, thống nhất hoá đơn KH, báo cáo giao hàng
 * và công nợ hai bên". Chỉ tính và hiển thị; bản ghi xác nhận đối chiếu lưu ở erp_ecn (recordKind AR_RECONCILIATION).
 */
function money(value: number): string {
  return Math.round(value || 0).toLocaleString('vi-VN');
}

/** Từng khoản chưa thu của các hợp đồng: đề nghị thanh toán còn mở, hạn, số còn lại. */
function OpenItems({ contracts, showContract }: { contracts: readonly ContractAging[]; showContract: boolean }) {
  const lines = openReceivableLines(contracts);
  if (lines.length === 0) return null;
  return (
    <ul className="mt-1 space-y-0.5 text-[11px] text-slate-600">
      {lines.map((line) => (
        <li key={line.key}>
          {showContract ? `${line.contractCode} · ` : ''}
          {line.label}
          {line.dueDate ? ` · hạn ${isoToVi(line.dueDate)}` : ''} · còn {money(line.remaining)} đ ·{' '}
          <span className={line.overdue ? 'font-bold text-rose-700' : ''}>{line.dueText}</span>
        </li>
      ))}
    </ul>
  );
}

export default function ReceivablesPanel({
  selectedEntity,
  onToast
}: {
  selectedEntity: string;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { contracts, payments, approvals, customers, deploymentHandovers, currentUser } = useERP();
  const [asOf, setAsOf] = useState(vietnamTodayIso());
  const [view, setView] = useState<'customer' | 'contract'>('customer');
  const [openCustomer, setOpenCustomer] = useState<string | null>(null);
  const [records, setRecords] = useState<ReconciliationRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [resultForm, setResultForm] = useState<Record<string, { result: 'AGREED' | 'DISPUTED'; signer: string; amount: string; note: string }>>({});

  useEffect(() => {
    const scope = listEntityScope(currentUser);
    return subscribeErpCollection<ReconciliationRecord>('erp_ecn', setRecords, 300, undefined, [
      ...(scope ? [{ field: 'entity', value: scope }] : []),
      { field: 'recordKind', value: AR_RECON_KIND }
    ]);
  }, [currentUser]);

  const report = useMemo(
    () =>
      agingReport({
        asOf,
        contracts: contracts.filter((row) => selectedEntity === 'ALL' || row.entity === selectedEntity),
        payments,
        credits: approvedCredits(approvals as unknown as Array<Record<string, unknown>>),
        customers,
        handovers: deploymentHandovers
      }),
    [asOf, contracts, payments, approvals, customers, deploymentHandovers, selectedEntity]
  );

  const exportAging = async () => {
    try {
      await downloadXlsx(`tuoi-no-phai-thu-${asOf}`, [...agingXlsxRows(report), [], ...agingDetailXlsxRows(report)], { sheetName: 'Tuổi nợ' });
    } catch (error) {
      onToast(xlsxFailureMessage(error), 'error');
    }
  };

  const statementFor = (customer: CustomerAging) => {
    const entity = customer.entity;
    return {
      entity,
      statement: buildReconciliationStatement({ asOf, entity, customer, contracts, payments })
    };
  };

  const printStatement = (customer: CustomerAging) => {
    const { entity, statement } = statementFor(customer);
    const company = getCompanyProfile(entity);
    printHtmlDocument(
      `Bien_ban_doi_chieu_cong_no_${customer.customerName}`,
      buildReconciliationHtml(statement, {
        name: company.name,
        address: company.address,
        taxId: company.taxId,
        representativeName: company.representativeName,
        chiefAccountant: company.chiefAccountant
      })
    );
  };

  const excelStatement = async (customer: CustomerAging) => {
    const { entity, statement } = statementFor(customer);
    try {
      await downloadXlsx(`doi-chieu-cong-no-${asOf}`, reconciliationXlsxRows(statement, getCompanyProfile(entity).name), {
        sheetName: 'Đối chiếu công nợ'
      });
    } catch (error) {
      onToast(xlsxFailureMessage(error), 'error');
    }
  };

  const markSent = async (customer: CustomerAging) => {
    const { entity, statement } = statementFor(customer);
    if (entity !== 'MIG' && entity !== 'MVN' && entity !== 'MSG') return;
    const built = newReconciliationRecord({
      statement,
      customerKey: customer.customerKey,
      contractIds: customer.contracts.map((c) => c.contractId),
      entity,
      by: currentUser?.fullName || 'Nhân sự MIG',
      byUid: auth.currentUser?.uid || ''
    });
    if (!built.ok) {
      onToast(built.message, 'error');
      return;
    }
    setBusy(true);
    try {
      await saveErpDocument('erp_ecn', built.value);
      onToast(`Đã ghi nhận gửi biên bản ${built.value.code} cho khách.`, 'success');
    } catch (error) {
      onToast(saveErrorText(error, 'Không lưu được biên bản.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveResult = async (record: ReconciliationRecord) => {
    const form = resultForm[record.id];
    if (!form) return;
    const next = recordReconciliationResult(record, {
      result: form.result,
      customerSigner: form.signer,
      customerAmount: form.result === 'DISPUTED' ? Number(form.amount) : undefined,
      note: form.note,
      by: currentUser?.fullName || 'Nhân sự MIG',
      byUid: auth.currentUser?.uid || ''
    });
    if (!next.ok) {
      onToast(next.message, 'error');
      return;
    }
    setBusy(true);
    try {
      await saveErpDocument('erp_ecn', next.value);
      onToast(`Đã ghi xác nhận của khách cho ${record.code}.`, 'success');
      setResultForm((prev) => {
        const copy = { ...prev };
        delete copy[record.id];
        return copy;
      });
    } catch (error) {
      onToast(saveErrorText(error, 'Không lưu được xác nhận.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const t = report.totals;
  const input = 'rounded-lg border border-slate-300 p-1.5';

  return (
    <div className="space-y-4 text-xs">
      <ReceivableReminderBanner selectedEntity={selectedEntity} asOf={asOf} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-slate-900">Tuổi nợ phải thu</h4>
          <p className="text-slate-500">
            Theo đề nghị thanh toán từng đợt. Tiền đã thu (Kế toán trưởng xác nhận) và giảm trừ công nợ đã duyệt trừ vào đợt hạn sớm trước.
            Dưới mỗi khách, mỗi hợp đồng là từng khoản chưa thu.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1">
            Tính đến
            <input type="date" className={input} value={asOf} onChange={(e) => setAsOf(e.target.value || vietnamTodayIso())} />
          </label>
          <select className={input} value={view} onChange={(e) => setView(e.target.value as 'customer' | 'contract')}>
            <option value="customer">Theo khách hàng</option>
            <option value="contract">Theo hợp đồng</option>
          </select>
          <button type="button" className="rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white" onClick={() => void exportAging()}>
            Xuất Excel
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl bg-slate-900 p-3 text-white">
          <div className="text-[10px] uppercase text-slate-300">Còn phải thu</div>
          <div className="font-mono text-sm font-bold">{money(t.outstanding)} đ</div>
        </div>
        {AGING_BUCKETS.map((bucket) => (
          <div key={bucket} className={`rounded-xl border p-3 ${bucket === 'CURRENT' ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}`}>
            <div className="text-[10px] uppercase text-slate-600">{AGING_LABELS[bucket]}</div>
            <div className="font-mono text-sm font-bold">{money(t.buckets[bucket])} đ</div>
          </div>
        ))}
      </div>
      {asOf < vietnamTodayIso() && (
        <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-900">
          Đang xem theo một ngày đã qua. Số đã thu và còn phải thu vẫn là số đến hôm nay, chỉ số ngày quá hạn tính theo ngày đã chọn.
          Biên bản đối chiếu gửi khách nên lập theo ngày hôm nay để tổng đã thanh toán khớp danh sách phiếu thu.
        </p>
      )}
      {t.unscheduled > 0 && (
        <p className="text-slate-500">
          Trong "Trong hạn" có {money(t.unscheduled)} đ chưa lập đề nghị thanh toán (chưa có hạn thu).
        </p>
      )}

      {report.overpaid.length > 0 && (
        <div role="note" className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-900">
          <strong>Khách đã trả thừa, công ty còn nợ lại khách.</strong> Chưa trừ vào nợ của hợp đồng khác:
          <ul className="mt-1 space-y-0.5">
            {report.overpaid.map((row) => (
              <li key={row.contractId}>
                {row.contractCode} · {row.customerName} · thừa {money(row.amount)} đ
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left">
          <thead className="bg-slate-100 text-[11px] font-bold uppercase text-slate-700">
            <tr>
              <th className="p-2">{view === 'customer' ? 'Khách hàng' : 'Hợp đồng / Khách'}</th>
              <th className="p-2">Phụ trách</th>
              <th className="p-2 text-right">Còn phải thu</th>
              {AGING_BUCKETS.map((b) => (
                <th key={b} className="p-2 text-right">
                  {AGING_LABELS[b]}
                </th>
              ))}
              {view === 'customer' && <th className="p-2">Đối chiếu</th>}
            </tr>
          </thead>
          <tbody>
            {view === 'contract' &&
              report.contracts.map((row) => (
                <tr key={row.contractId} className="border-t border-slate-100">
                  <td className="p-2">
                    <div className="font-mono font-bold">{row.contractCode}</div>
                    <div className="text-slate-500">{row.customerName}</div>
                    {row.credits > 0 && <div className="text-amber-700">Đã giảm trừ {money(row.credits)} đ</div>}
                    <OpenItems contracts={[row]} showContract={false} />
                  </td>
                  <td className="p-2">{row.salesOwner || '—'}</td>
                  <td className="p-2 text-right font-mono font-bold">{money(row.outstanding)}</td>
                  {AGING_BUCKETS.map((b) => (
                    <td key={b} className={`p-2 text-right font-mono ${b !== 'CURRENT' && row.buckets[b] > 0 ? 'text-rose-700 font-bold' : ''}`}>
                      {row.buckets[b] ? money(row.buckets[b]) : '—'}
                    </td>
                  ))}
                </tr>
              ))}
            {view === 'customer' &&
              report.customers.map((cust) => {
                const rowKey = `${cust.entity}|${cust.customerKey}`;
                const mine = records
                  .filter((r) => r.customerKey === cust.customerKey && (r.entity || 'MIG') === cust.entity)
                  .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
                const expanded = openCustomer === rowKey;
                return (
                  <React.Fragment key={rowKey}>
                    <tr className="border-t border-slate-100">
                      <td className="p-2">
                        <div className="font-bold">
                          {cust.customerName}
                          {selectedEntity === 'ALL' ? ` · ${cust.entity}` : ''}
                        </div>
                        <div className="text-slate-500">{cust.contracts.map((c) => c.contractCode).join(', ')}</div>
                        <OpenItems contracts={cust.contracts} showContract={cust.contracts.length > 1} />
                      </td>
                      <td className="p-2">{cust.salesOwners.join(', ') || '—'}</td>
                      <td className="p-2 text-right font-mono font-bold">{money(cust.outstanding)}</td>
                      {AGING_BUCKETS.map((b) => (
                        <td key={b} className={`p-2 text-right font-mono ${b !== 'CURRENT' && cust.buckets[b] > 0 ? 'text-rose-700 font-bold' : ''}`}>
                          {cust.buckets[b] ? money(cust.buckets[b]) : '—'}
                        </td>
                      ))}
                      <td className="p-2">
                        <button type="button" className="font-bold text-indigo-700 underline" onClick={() => setOpenCustomer(expanded ? null : rowKey)}>
                          {expanded ? 'Đóng' : `Biên bản (${mine.length})`}
                        </button>
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="bg-slate-50">
                        <td colSpan={4 + AGING_BUCKETS.length} className="space-y-2 p-3">
                          <div className="flex flex-wrap gap-2">
                            <button type="button" className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white" onClick={() => printStatement(cust)}>
                              In / lưu PDF biên bản đối chiếu
                            </button>
                            <button type="button" className="rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white" onClick={() => void excelStatement(cust)}>
                              Xuất Excel
                            </button>
                            <button type="button" disabled={busy} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white" onClick={() => void markSent(cust)}>
                              Ghi nhận đã gửi khách đối chiếu
                            </button>
                          </div>
                          {mine.length === 0 ? (
                            <p className="text-slate-500">Chưa có biên bản đối chiếu nào được ghi nhận.</p>
                          ) : (
                            <ul className="space-y-2">
                              {mine.map((rec) => {
                                const form = resultForm[rec.id];
                                return (
                                  <li key={rec.id} className="rounded-lg border border-slate-200 bg-white p-2">
                                    <div className="flex flex-wrap justify-between gap-2">
                                      <strong>
                                        {rec.code} · tới {isoToVi(rec.asOf)} · còn phải thu {money(rec.outstanding)} đ
                                      </strong>
                                      <span className={`rounded px-2 py-0.5 font-bold ${rec.result === 'AGREED' ? 'bg-emerald-100 text-emerald-800' : rec.result === 'DISPUTED' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                                        {RECON_RESULT_LABELS[rec.result]}
                                      </span>
                                    </div>
                                    {rec.result !== 'SENT' && (
                                      <div className="text-slate-600">
                                        Người xác nhận: {rec.customerSigner}
                                        {rec.result === 'DISPUTED' ? ` · Khách xác nhận ${money(rec.customerAmount || 0)} đ · Chênh lệch ${money(rec.difference || 0)} đ` : ''}
                                        {rec.note ? ` · ${rec.note}` : ''}
                                      </div>
                                    )}
                                    {rec.result === 'SENT' && !form && (
                                      <button
                                        type="button"
                                        className="mt-1 font-bold text-indigo-700 underline"
                                        onClick={() => setResultForm((prev) => ({ ...prev, [rec.id]: { result: 'AGREED', signer: '', amount: '', note: '' } }))}
                                      >
                                        Ghi xác nhận của khách
                                      </button>
                                    )}
                                    {rec.result === 'SENT' && form && (
                                      <div className="mt-1 grid gap-1 sm:grid-cols-4">
                                        <select className={input} value={form.result} onChange={(e) => setResultForm((p) => ({ ...p, [rec.id]: { ...form, result: e.target.value as 'AGREED' | 'DISPUTED' } }))}>
                                          <option value="AGREED">Khách xác nhận khớp</option>
                                          <option value="DISPUTED">Khách báo chênh lệch</option>
                                        </select>
                                        <input className={input} placeholder="Người xác nhận (họ tên, chức danh)" value={form.signer} onChange={(e) => setResultForm((p) => ({ ...p, [rec.id]: { ...form, signer: e.target.value } }))} />
                                        {form.result === 'DISPUTED' && (
                                          <input className={input} type="number" placeholder="Số còn nợ theo khách" value={form.amount} onChange={(e) => setResultForm((p) => ({ ...p, [rec.id]: { ...form, amount: e.target.value } }))} />
                                        )}
                                        <input className={input} placeholder={form.result === 'DISPUTED' ? 'Lý do chênh lệch' : 'Ghi chú (số biên bản khách ký...)'} value={form.note} onChange={(e) => setResultForm((p) => ({ ...p, [rec.id]: { ...form, note: e.target.value } }))} />
                                        <button type="button" disabled={busy} className="rounded-lg bg-emerald-700 px-2 py-1 font-bold text-white" onClick={() => void saveResult(rec)}>
                                          Lưu xác nhận
                                        </button>
                                      </div>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            {(view === 'customer' ? report.customers.length : report.contracts.length) === 0 && (
              <tr>
                <td colSpan={4 + AGING_BUCKETS.length} className="p-4 text-center text-slate-400">
                  Không còn công nợ phải thu.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
