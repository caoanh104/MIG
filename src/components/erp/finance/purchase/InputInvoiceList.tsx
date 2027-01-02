import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { viFromIso } from '../../../../accounting/bankCatalogue';
import { effectiveChartFor, openAccounts } from '../../../../accounting/chartCatalogue';
import {
  blankDraft,
  DEFAULT_DIFFERENCE_ACCOUNT,
  differenceAccountAllowed,
  draftFromInvoice,
  findDuplicate,
  INPUT_INVOICE_DIFF_PURPOSE,
  INPUT_KIND_LABELS,
  invoiceLabel,
  isLiveInvoice,
  matchGoods,
  openGoods,
  paidByAdvance,
  planAttach,
  receiptCoverage,
  type DifferenceChoice,
  type InputInvoiceDraft,
  type PurchaseReceipt,
  type StoredInputInvoice
} from '../../../../accounting/inputInvoice';
import { partnerKey } from '../../../../accounting/generalLedger';
import { regimeOfDay } from '../../../../accounting/regime';
import type { DateRange } from '../../../../accounting/types';
import { saveErrorText } from '../../../../utils/saveErrorText';
import { AccountPicker, btn, btnDark, btnGreen, cls, Notice, ReasonButton, vnd, type PurchaseProps } from './shared';

interface Props extends PurchaseProps {
  invoices: readonly StoredInputInvoice[];
  receipts: readonly PurchaseReceipt[];
  range: DateRange;
  label: string;
  onOpenForm: (draft: InputInvoiceDraft, editingId?: string) => void;
}

function stateOf(item: StoredInputInvoice): { text: string; tone: string } {
  if (item.invoice.cancelled) return { text: 'Đã bỏ', tone: 'text-slate-500' };
  if (item.status === 'REJECTED') return { text: 'Đã từ chối', tone: 'text-red-700' };
  if (item.invoice.waiting) return { text: 'Chờ sửa phiếu nhập, chưa ghi sổ', tone: 'text-amber-800' };
  if (item.status === 'APPROVED') return { text: item.journal ? 'Đã vào sổ' : 'Đã duyệt, không có bút toán', tone: 'text-emerald-700' };
  return { text: 'Chờ duyệt', tone: 'text-amber-800' };
}

export default function InputInvoiceList(props: Props) {
  const { entries, entity, todayIso, mayPrepare, mayApprove, actorName, onSave, onShowToast, invoices, receipts, range, label, onOpenForm } = props;
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [attaching, setAttaching] = useState('');
  const [dropping, setDropping] = useState('');
  const needle = partnerKey(query);
  const rows = invoices.filter((item) => {
    const inPeriod = item.entryDate >= range.from && item.entryDate <= range.to;
    // Hóa đơn còn việc phải làm thì hiện ở mọi kỳ.
    const todo = isLiveInvoice(item) && (item.invoice.waiting || item.status !== 'APPROVED');
    if (!inPeriod && !todo && !needle) return false;
    return !needle || partnerKey(`${item.invoice.supplier} ${item.invoice.sellerName} ${item.invoice.taxId} ${item.invoice.series} ${item.invoice.number} ${item.code}`).includes(needle);
  });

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

  const approve = (item: StoredInputInvoice) => {
    const other = findDuplicate(entries, item.invoice, item.id);
    if (other && !other.invoice.waiting) {
      onShowToast(`Không duyệt được: hóa đơn ${invoiceLabel(item.invoice)} của người bán này đã có chứng từ khác. Từ chối một trong hai.`, 'error');
      return;
    }
    void run(() => onSave({ ...(item.doc as Record<string, unknown>), id: item.id, status: 'APPROVED', approvedBy: actorName }), item.journal ? 'Đã duyệt, hóa đơn đã vào sổ.' : 'Đã duyệt hóa đơn.');
  };

  const reject = (item: StoredInputInvoice, reason: string) =>
    void run(async () => {
      // Chênh lệch ghi sau của hóa đơn này hết hiệu lực theo hóa đơn.
      for (const entry of entries) {
        if (entry.purpose === INPUT_INVOICE_DIFF_PURPOSE && entry.sourceRef === item.id && entry.status !== 'REJECTED') {
          await onSave({ ...(entry as Record<string, unknown>), id: entry.id || '', status: 'REJECTED', rejectReason: reason, approvedBy: '' });
        }
      }
      await onSave({ ...(item.doc as Record<string, unknown>), id: item.id, status: 'REJECTED', rejectReason: reason, approvedBy: '' });
    }, item.status === 'APPROVED' ? 'Đã hủy ghi sổ hóa đơn.' : 'Đã từ chối hóa đơn.');

  const drop = (item: StoredInputInvoice) =>
    void run(async () => {
      await onSave({ ...(item.doc as Record<string, unknown>), id: item.id, inputInvoice: { ...item.invoice, cancelled: true } });
      setDropping('');
    }, 'Đã bỏ hóa đơn đang chờ.');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {mayPrepare && (
          <button type="button" onClick={() => onOpenForm(blankDraft(todayIso))} className={`${btnGreen} flex items-center gap-1.5`}>
            <Plus className="h-3.5 w-3.5" aria-hidden /> Nhập hóa đơn đầu vào
          </button>
        )}
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm nhà cung cấp, mã số thuế, số hóa đơn" aria-label="Tìm hóa đơn đầu vào" className={`${cls} w-full sm:w-72`} />
      </div>
      {rows.length === 0 && <Notice tone="slate">{needle ? 'Không tìm thấy hóa đơn nào.' : `${label} chưa có hóa đơn đầu vào nào.`}</Notice>}
      <ul className="space-y-2">
        {rows.map((item) => {
          const inv = item.invoice;
          const state = stateOf(item);
          const open = isLiveInvoice(item) && !inv.waiting ? openGoods(item, entries) : 0;
          const pending = isLiveInvoice(item) && !inv.waiting && item.status !== 'APPROVED';
          return (
            <li key={item.id} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900">{inv.supplier}</div>
                  <div className="text-slate-600">
                    {inv.kind === 'IMPORT' ? 'Tờ khai hải quan' : 'Hóa đơn'} <span className="font-mono font-bold text-slate-900">{inv.kind === 'IMPORT' ? inv.number : `${inv.series} số ${inv.number}`}</span> ngày{' '}
                    {inv.invoiceDate ? viFromIso(inv.invoiceDate) : '?'} · hạch toán {item.entryDate ? viFromIso(item.entryDate) : '?'}
                  </div>
                  <div className="text-slate-600">
                    {INPUT_KIND_LABELS[inv.kind]}
                    {inv.taxId ? ` · MST ${inv.taxId}` : ''}
                    {inv.dueDate ? ` · hạn trả ${viFromIso(inv.dueDate)}` : ''}
                    {inv.receipts.length ? ` · phiếu nhập ${inv.receipts.map((r) => r.code || r.id).join(', ')}` : ''}
                    {inv.poCode ? ` · ${inv.poCode}` : ''}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono font-bold">{vnd(inv.total)} đ</div>
                  <div className="text-slate-600">
                    thuế {vnd(inv.tax)} đ{inv.tax && !inv.deductible ? ' (không khấu trừ)' : ''}
                  </div>
                  <div className={`font-bold ${state.tone}`}>{state.text}</div>
                </div>
              </div>
              {item.lines.length > 0 && (
                <div className="mt-1 font-mono text-[11px] text-slate-600">
                  {item.lines.slice(0, 5).map((l, i) => (
                    <div key={i}>
                      Nợ {l.debitAccount} / Có {l.creditAccount}: {vnd(Number(l.amount) || 0)}
                    </div>
                  ))}
                  {item.lines.length > 5 && <div>và {item.lines.length - 5} dòng nữa</div>}
                </div>
              )}
              {open !== 0 && (
                <div className="mt-1 text-amber-800">
                  {open < 0
                    ? `Phiếu nhập đã gắn cao hơn hóa đơn ${vnd(-open)} đ, chưa ghi chênh lệch.`
                    : `${inv.receipts.length ? `Còn ${vnd(open)} đ tiền hàng chưa có phiếu nhập.` : 'Chưa có phiếu nhập kho.'} Tiền hàng chỉ lên sổ khi có phiếu nhập.`}
                </div>
              )}
              <div className="mt-2 flex flex-wrap items-start gap-2 empty:hidden">
                {pending && mayApprove && (
                  <button type="button" disabled={busy} onClick={() => approve(item)} className="rounded-lg bg-emerald-600 px-2 py-1 font-bold text-white disabled:opacity-50">
                    Duyệt
                  </button>
                )}
                {pending && mayApprove && <ReasonButton label="Từ chối" busy={busy} onConfirm={(reason) => reject(item, reason)} />}
                {item.status === 'APPROVED' && mayApprove && (
                  <ReasonButton
                    label="Hủy ghi sổ"
                    hint="Dùng khi hóa đơn đã duyệt bị nhập sai, sau đó nhập lại. Nếu thuế của hóa đơn này đã khấu trừ cuối kỳ thì kiểm tra lại bút toán khấu trừ."
                    busy={busy}
                    onConfirm={(reason) => reject(item, reason)}
                  />
                )}
                {mayPrepare && (open > 0 || (open < 0 && inv.receipts.length > 0)) && (
                  <button type="button" onClick={() => setAttaching(attaching === item.id ? '' : item.id)} className="rounded-lg border border-slate-300 bg-white px-2 py-1">
                    {inv.receipts.length ? 'Xử lý phần lệch' : 'Gắn phiếu nhập'}
                  </button>
                )}
                {mayPrepare && isLiveInvoice(item) && inv.waiting && (
                  <>
                    <button type="button" onClick={() => onOpenForm(draftFromInvoice(item), item.id)} className="rounded-lg bg-slate-900 px-2 py-1 font-bold text-white">
                      Nhập tiếp
                    </button>
                    {dropping === item.id ? (
                      <>
                        <button type="button" disabled={busy} onClick={() => drop(item)} className="rounded-lg bg-red-700 px-2 py-1 font-bold text-white disabled:opacity-50">
                          Bỏ hẳn hóa đơn này
                        </button>
                        <button type="button" onClick={() => setDropping('')} className="rounded-lg border border-slate-300 bg-white px-2 py-1">
                          Giữ lại
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={() => setDropping(item.id)} className="rounded-lg border border-slate-300 bg-white px-2 py-1">
                        Bỏ
                      </button>
                    )}
                  </>
                )}
                {mayPrepare && item.status === 'REJECTED' && !findDuplicate(entries, inv, item.id) && (
                  <button type="button" onClick={() => onOpenForm(draftFromInvoice(item))} className="rounded-lg border border-slate-300 bg-white px-2 py-1">
                    Sửa và nhập lại
                  </button>
                )}
              </div>
              {attaching === item.id && <AttachReceipts {...props} item={item} open={open} receipts={receipts} onClose={() => setAttaching('')} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function AttachReceipts({ item, open, entries, entity, todayIso, actorName, receipts, invoices, onSave, onShowToast, onClose }: Props & { item: StoredInputInvoice; open: number; onClose: () => void }) {
  const [ids, setIds] = useState<string[]>([]);
  const [difference, setDifference] = useState<DifferenceChoice>('');
  const [account, setAccount] = useState(DEFAULT_DIFFERENCE_ACCOUNT);
  const [entryDate, setEntryDate] = useState(todayIso);
  const [busy, setBusy] = useState(false);
  const accounts = useMemo(() => openAccounts(effectiveChartFor(entries, entity, regimeOfDay(entryDate))), [entries, entity, entryDate]);
  const coverage = receiptCoverage(invoices);
  const left = (r: PurchaseReceipt) => r.total - (coverage.get(r.id) || 0);
  const key = partnerKey(item.invoice.supplier);
  const linked = item.invoice.receipts.length > 0;
  const rows = receipts.filter((r) => open > 0 && !paidByAdvance(r) && left(r) > 0 && (!r.supplier || partnerKey(r.supplier) === key));
  const chosen = rows.filter((r) => ids.includes(r.id));
  const match = matchGoods(open, chosen, coverage);
  const ready = chosen.length > 0 || (linked && difference === 'POST');

  const save = async () => {
    const plan = planAttach({ item, entries, receipts: chosen, difference, differenceAccount: account, entryDate, knownAccount: (code) => accounts.some((a) => a.code === code), preparedBy: actorName });
    if (plan.ok === false) {
      onShowToast(plan.error, 'error');
      return;
    }
    setBusy(true);
    try {
      // Gắn phiếu trước, ghi chênh lệch sau: lỗi giữa chừng thì phần lệch vẫn hiện trên hóa đơn để lập lại, không có chứng từ mồ côi.
      if (plan.update) await onSave(plan.update);
      if (plan.journal) {
        try {
          await onSave(plan.journal);
        } catch (error) {
          onShowToast(`${plan.update ? 'Đã gắn phiếu nhập nhưng chưa' : 'Chưa'} lập được phần chênh lệch. ${saveErrorText(error, 'Bấm Xử lý phần lệch để lập lại.')}`, 'error');
          return;
        }
      }
      onShowToast(plan.journal ? `${plan.update ? 'Đã gắn phiếu nhập. Phần' : 'Đã lập phần'} chênh lệch chờ Kế toán trưởng duyệt.` : 'Đã gắn phiếu nhập vào hóa đơn.', 'success');
      onClose();
    } catch (error) {
      onShowToast(saveErrorText(error, 'Không gắn được phiếu nhập.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 space-y-2 rounded-lg border border-slate-300 bg-slate-50 p-2">
      <div className="font-semibold">{open > 0 ? `Chọn phiếu nhập của ${item.invoice.supplier} (hóa đơn còn ${vnd(open)} đ tiền hàng)` : 'Ghi phần chênh lệch với phiếu nhập đã gắn'}</div>
      {open > 0 && rows.length === 0 && <p className="text-slate-600">Chưa có phiếu nhập nào của nhà cung cấp này còn thiếu hóa đơn.</p>}
      {rows.map((r) => (
        <label key={r.id} className="flex items-start gap-2 rounded-lg bg-white px-2 py-1.5">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={ids.includes(r.id)}
            onChange={(e) => {
              setIds(e.target.checked ? [...ids, r.id] : ids.filter((id) => id !== r.id));
              setDifference('');
            }}
          />
          <span>
            <span className="font-mono font-bold">{r.code}</span> · {viFromIso(r.date)} · {vnd(left(r))} đ{item.invoice.poId && r.poId === item.invoice.poId ? ` · cùng ${r.poCode}` : ''}
          </span>
        </label>
      ))}
      {(chosen.length > 0 || linked) && match.difference !== 0 && (
        <Notice>
          <div className="font-bold">
            Tiền hàng hóa đơn {match.difference > 0 ? 'cao hơn' : 'thấp hơn'} phiếu nhập {vnd(Math.abs(match.difference))} đ.
          </div>
          {chosen.length > 0 && (
            <label className="mt-1 flex items-center gap-2">
              <input type="radio" name={`attach-${item.id}`} checked={difference === 'PARTIAL'} onChange={() => setDifference('PARTIAL')} />
              {match.difference > 0 ? 'Phần còn lại sẽ có phiếu nhập sau' : 'Phần còn lại của phiếu nhập sẽ có hóa đơn khác'}
            </label>
          )}
          <label className="mt-1 flex items-center gap-2">
            <input type="radio" name={`attach-${item.id}`} checked={difference === 'POST'} onChange={() => setDifference('POST')} /> Ghi chênh lệch vào tài khoản
          </label>
          {difference === 'POST' && (
            <div className="mt-1 flex flex-wrap gap-2">
              <AccountPicker value={account} onValue={setAccount} accounts={accounts} allow={differenceAccountAllowed} label="Tài khoản ghi chênh lệch" className="w-full bg-white sm:w-80" />
              <input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} aria-label="Ngày hạch toán chênh lệch" className={`${cls} bg-white`} />
            </div>
          )}
        </Notice>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={onClose} className={btn}>
          Đóng
        </button>
        <button type="button" onClick={save} disabled={busy || !ready} title={ready ? undefined : linked ? 'Chọn phiếu nhập hoặc cách ghi phần lệch' : 'Chọn phiếu nhập trước'} className={btnDark}>
          {busy ? 'Đang lưu…' : chosen.length ? 'Gắn vào hóa đơn' : 'Lập phần chênh lệch'}
        </button>
      </div>
    </div>
  );
}
