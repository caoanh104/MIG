/**
 * Lưu đồ V10.03, bước II: tìm nhà cung cấp, tổng hợp báo giá đầu vào, chọn NCC cho giá vốn tờ trình giá.
 * - InputQuotesEditor: báo giá đầu vào trên một cơ hội (NCC – mặt hàng – đơn giá – leadtime – tệp).
 * - SupplierCostSelect: chọn NCC cho một dòng giá vốn (vẫn gõ tay được).
 * - InputQuotesSummary: bảng so sánh cho TCKT / Ban TGĐ khi xem tờ trình giá.
 * - SupplierDirectoryPanel: danh bạ nhà cung cấp (phân hệ Mua hàng).
 */
import React, { useMemo, useState } from 'react';
import { useERP } from '../../context/ERPContext';
import type { ERPLead, ERPSupplier, PriceCostLine, SupplierInputQuote, SupplierQuoteFile } from '../../types/erp';
import { useSuppliers } from '../../hooks/useSuppliers';
import { openSupplierQuoteFile, saveSupplier, uploadSupplierQuoteFile } from '../../lib/supplierQuoteApi';
import {
  applySupplierQuote,
  buildInputQuote,
  buildSupplier,
  canEditSourcing,
  cheapestQuoteIds,
  costSourceOf,
  inputQuoteIssues,
  quoteCountByItem,
  removeInputQuote,
  supplierChoices,
  supplierIssues,
  upsertInputQuote
} from '../../utils/supplierQuotes';

type Toast = (message: string, type?: 'success' | 'info' | 'error') => void;

function money(value: number): string {
  return `${Math.round(value || 0).toLocaleString('vi-VN')} đ`;
}

function legalOf(value: string | undefined): 'MIG' | 'MVN' | 'MSG' {
  return value === 'MVN' || value === 'MSG' ? value : 'MIG';
}

function itemKey(item: string): string {
  return item.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function FileLink({ leadId, file, onToast }: { leadId: string; file: SupplierQuoteFile; onToast: Toast }) {
  return (
    <button
      type="button"
      className="font-semibold text-indigo-700 underline"
      onClick={() => {
        openSupplierQuoteFile(leadId, file.path).catch((error) =>
          onToast(error instanceof Error ? error.message : 'Không mở được tệp báo giá.', 'error')
        );
      }}
    >
      {file.name}
    </button>
  );
}

/** Bảng báo giá đầu vào, dùng cả chỗ sửa (editable) và chỗ xem trên tờ trình giá. */
function InputQuotesTable({
  lead,
  rows,
  usedIds,
  onRemove,
  onToast
}: {
  lead: Pick<ERPLead, 'id'>;
  rows: SupplierInputQuote[];
  usedIds?: Set<string>;
  onRemove?: (id: string) => void;
  onToast: Toast;
}) {
  const cheapest = cheapestQuoteIds(rows);
  const counts = quoteCountByItem(rows);
  const sorted = [...rows].sort((a, b) => itemKey(a.item).localeCompare(itemKey(b.item)) || a.unitPriceVnd - b.unitPriceVnd);
  if (sorted.length === 0) {
    return <p className="text-slate-500">Chưa có báo giá đầu vào nào.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full text-left text-[11px]">
        <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
          <tr>
            <th className="p-1.5">Mặt hàng</th>
            <th className="p-1.5">Nhà cung cấp</th>
            <th className="p-1.5 text-right">SL</th>
            <th className="p-1.5 text-right">Đơn giá</th>
            <th className="p-1.5 text-right">Leadtime</th>
            <th className="p-1.5">Tệp</th>
            {onRemove && <th className="p-1.5" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {sorted.map((row) => {
            const single = (counts.get(itemKey(row.item)) || 0) < 2;
            return (
              <tr key={row.id} className={cheapest.has(row.id) && !single ? 'bg-emerald-50/60' : ''}>
                <td className="p-1.5">
                  <div className="font-semibold text-slate-800">{row.item}</div>
                  {single && <div className="text-[10px] text-amber-700">Mới có 1 báo giá</div>}
                  {row.note && <div className="text-[10px] text-slate-500">{row.note}</div>}
                </td>
                <td className="p-1.5">
                  {row.supplierName}
                  {cheapest.has(row.id) && !single && (
                    <span className="ml-1 rounded bg-emerald-600 px-1 text-[9px] font-bold text-white">Rẻ nhất</span>
                  )}
                  {usedIds?.has(row.id) && (
                    <span className="ml-1 rounded bg-indigo-600 px-1 text-[9px] font-bold text-white">Đang dùng</span>
                  )}
                </td>
                <td className="p-1.5 text-right font-mono">{row.quantity.toLocaleString('vi-VN')}</td>
                <td className="p-1.5 text-right font-mono">{money(row.unitPriceVnd)}</td>
                <td className="p-1.5 text-right">{row.leadTimeDays} ngày</td>
                <td className="p-1.5">
                  {row.file ? <FileLink leadId={lead.id} file={row.file} onToast={onToast} /> : <span className="text-slate-400">—</span>}
                </td>
                {onRemove && (
                  <td className="p-1.5 text-right">
                    <button type="button" className="font-bold text-rose-700" onClick={() => onRemove(row.id)}>
                      Xóa
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Nhập nhanh một NCC mới vào danh bạ. Trả NCC đã lưu. */
function SupplierQuickAdd({
  entity,
  initialName,
  onSaved,
  onCancel,
  onToast
}: {
  entity: 'MIG' | 'MVN' | 'MSG';
  initialName?: string;
  onSaved: (supplier: ERPSupplier) => void;
  onCancel: () => void;
  onToast: Toast;
}) {
  const { currentUser } = useERP();
  const [name, setName] = useState(initialName || '');
  const [items, setItems] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-1.5 rounded-lg border border-indigo-200 bg-indigo-50/50 p-2">
      <div className="font-bold text-indigo-900">Thêm nhà cung cấp vào danh bạ {entity}</div>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
        <input aria-label="Tên nhà cung cấp" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên NCC" className="rounded border border-slate-300 p-1.5" />
        <input aria-label="Mặt hàng NCC bán" value={items} onChange={(e) => setItems(e.target.value)} placeholder="Mặt hàng (IC, PCB, vỏ nhựa...)" className="rounded border border-slate-300 p-1.5" />
        <input aria-label="Liên hệ NCC" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Người liên hệ, điện thoại, email" className="rounded border border-slate-300 p-1.5" />
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          className="rounded bg-indigo-600 px-2 py-1 font-bold text-white disabled:opacity-60"
          onClick={async () => {
            const issues = supplierIssues({ name, items, contact });
            if (issues.length) {
              onToast(issues[0], 'error');
              return;
            }
            setBusy(true);
            try {
              const supplier = buildSupplier({ name, items, contact }, entity, currentUser?.fullName || 'Kinh doanh');
              await saveSupplier(supplier);
              onSaved(supplier);
              onToast(`Đã thêm nhà cung cấp ${supplier.name}.`, 'success');
            } catch (error) {
              onToast(error instanceof Error ? error.message : 'Không lưu được nhà cung cấp.', 'error');
            } finally {
              setBusy(false);
            }
          }}
        >
          Lưu NCC
        </button>
        <button type="button" className="rounded bg-slate-100 px-2 py-1" onClick={onCancel}>
          Bỏ qua
        </button>
      </div>
    </div>
  );
}

/** Báo giá đầu vào trên cơ hội: thêm, xóa dòng, đính tệp báo giá của NCC. */
export function InputQuotesEditor({ lead, onToast }: { lead: ERPLead; onToast: Toast }) {
  const { currentUser, upsertLead, leads } = useERP();
  const live = leads.find((item) => item.id === lead.id) || lead;
  const rows = live.inputQuotes || [];
  const entity = legalOf(live.entity);
  const editable = canEditSourcing(currentUser, entity);
  const { suppliers } = useSuppliers(currentUser);
  const choices = useMemo(() => supplierChoices(suppliers, rows), [suppliers, rows]);
  const [supplierName, setSupplierName] = useState('');
  const [item, setItem] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [leadTime, setLeadTime] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const picked = suppliers.find((supplier) => supplier.name === supplierName);

  const save = async (next: SupplierInputQuote[]) => {
    await upsertLead({ ...live, inputQuotes: next, updatedAt: new Date().toISOString() });
  };

  return (
    <div className="space-y-2 text-xs">
      <InputQuotesTable
        lead={live}
        rows={rows}
        onToast={onToast}
        onRemove={
          editable
            ? (id) => {
                save(removeInputQuote(rows, id)).catch((error) =>
                  onToast(error instanceof Error ? error.message : 'Không xóa được dòng báo giá.', 'error')
                );
              }
            : undefined
        }
      />
      {editable && (
        <form
          className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const draft = {
              supplierId: picked?.id,
              supplierName,
              item,
              quantity: Number(quantity),
              unitPriceVnd: Number(unitPrice),
              leadTimeDays: Number(leadTime),
              validUntil: validUntil || undefined,
              note
            };
            const issues = inputQuoteIssues(draft);
            if (issues.length) {
              onToast(issues[0], 'error');
              return;
            }
            setBusy(true);
            try {
              const uploaded = file ? await uploadSupplierQuoteFile(live.id, file) : null;
              const row = buildInputQuote({ ...draft, file: uploaded }, currentUser?.fullName || 'Kinh doanh');
              await save(upsertInputQuote(rows, row));
              setItem('');
              setUnitPrice('');
              setLeadTime('');
              setValidUntil('');
              setNote('');
              setFile(null);
              onToast(`Đã thêm báo giá ${row.supplierName} cho ${row.item}.`, 'success');
            } catch (error) {
              onToast(error instanceof Error ? error.message : 'Không lưu được báo giá đầu vào.', 'error');
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="font-bold text-slate-800">Thêm báo giá nhà cung cấp</div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            <label className="col-span-2 block">
              <span className="text-[10px] font-semibold text-slate-500">Nhà cung cấp</span>
              <input
                list={`ncc-${live.id}`}
                value={supplierName}
                onChange={(event) => setSupplierName(event.target.value)}
                placeholder="Chọn trong danh bạ hoặc gõ tên"
                className="mt-0.5 w-full rounded border border-slate-300 bg-white p-1.5"
              />
              <datalist id={`ncc-${live.id}`}>
                {choices.map((choice) => (
                  <option key={choice.id || choice.name} value={choice.name} />
                ))}
              </datalist>
            </label>
            <label className="col-span-2 block">
              <span className="text-[10px] font-semibold text-slate-500">Mặt hàng</span>
              <input value={item} onChange={(event) => setItem(event.target.value)} placeholder="Ví dụ: PCB 4 lớp, IC STM32" className="mt-0.5 w-full rounded border border-slate-300 bg-white p-1.5" />
            </label>
            <label className="block">
              <span className="text-[10px] font-semibold text-slate-500">Số lượng</span>
              <input type="number" min={0} value={quantity} onChange={(event) => setQuantity(event.target.value)} className="mt-0.5 w-full rounded border border-slate-300 bg-white p-1.5 font-mono" />
            </label>
            <label className="block">
              <span className="text-[10px] font-semibold text-slate-500">Đơn giá (đ)</span>
              <input type="number" min={0} value={unitPrice} onChange={(event) => setUnitPrice(event.target.value)} className="mt-0.5 w-full rounded border border-slate-300 bg-white p-1.5 font-mono" />
            </label>
            <label className="block">
              <span className="text-[10px] font-semibold text-slate-500">Leadtime (ngày)</span>
              <input type="number" min={0} value={leadTime} onChange={(event) => setLeadTime(event.target.value)} className="mt-0.5 w-full rounded border border-slate-300 bg-white p-1.5 font-mono" />
            </label>
            <label className="block">
              <span className="text-[10px] font-semibold text-slate-500">Hiệu lực đến</span>
              <input type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} className="mt-0.5 w-full rounded border border-slate-300 bg-white p-1.5" />
            </label>
            <label className="col-span-2 block">
              <span className="text-[10px] font-semibold text-slate-500">Ghi chú (MOQ, điều kiện giao...)</span>
              <input value={note} onChange={(event) => setNote(event.target.value)} className="mt-0.5 w-full rounded border border-slate-300 bg-white p-1.5" />
            </label>
            <label className="col-span-2 block">
              <span className="text-[10px] font-semibold text-slate-500">Tệp báo giá của NCC (PDF, Excel, ảnh; tối đa 20 MB)</span>
              <input type="file" onChange={(event) => setFile(event.target.files?.[0] || null)} className="mt-0.5 w-full text-[11px]" />
            </label>
          </div>
          {supplierName.trim() && !picked && !adding && (
            <p className="text-[11px] text-amber-800">
              {supplierName} chưa có trong danh bạ.{' '}
              <button type="button" className="font-bold text-indigo-700" onClick={() => setAdding(true)}>
                Thêm vào danh bạ
              </button>
            </p>
          )}
          {adding && (
            <SupplierQuickAdd
              entity={entity}
              initialName={supplierName}
              onToast={onToast}
              onCancel={() => setAdding(false)}
              onSaved={(supplier) => {
                setSupplierName(supplier.name);
                setAdding(false);
              }}
            />
          )}
          <button disabled={busy} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white disabled:opacity-60">
            {busy ? 'Đang lưu...' : 'Thêm báo giá'}
          </button>
        </form>
      )}
      {!editable && <p className="text-[11px] text-slate-500">Phòng Kinh doanh, Mua hàng hoặc Ban TGĐ cập nhật báo giá đầu vào.</p>}
    </div>
  );
}

/** Chọn NCC cho một dòng giá vốn. Đổi lựa chọn thì giá vốn lấy đơn giá báo giá; gõ tay vẫn được. */
export function SupplierCostSelect({
  line,
  quotes,
  onChange,
  className
}: {
  line: PriceCostLine;
  quotes: SupplierInputQuote[];
  onChange: (next: PriceCostLine) => void;
  className?: string;
}) {
  if (quotes.length === 0) return null;
  const source = costSourceOf(line, quotes);
  return (
    <div className={className || 'col-span-12 flex flex-wrap items-center gap-1 text-[10px]'}>
      <select
        aria-label={`Nguồn giá vốn ${line.description}`}
        value={line.supplierQuoteId || ''}
        onChange={(event) => onChange(applySupplierQuote(line, quotes.find((row) => row.id === event.target.value)))}
        className="rounded border border-slate-300 bg-white p-1"
      >
        <option value="">Giá vốn gõ tay</option>
        {quotes.map((row) => (
          <option key={row.id} value={row.id}>
            {row.supplierName} · {row.item} · {money(row.unitPriceVnd)} · {row.leadTimeDays} ngày
          </option>
        ))}
      </select>
      {source.kind === 'SUPPLIER' && source.edited && <span className="font-semibold text-amber-700">Đã sửa tay khác báo giá NCC</span>}
      {source.kind === 'MISSING' && <span className="font-semibold text-rose-700">Báo giá NCC đã bị xóa</span>}
    </div>
  );
}

/** Báo giá đầu vào của một cơ hội, theo id báo giá hoặc id cơ hội, chỉ để đọc (TCKT, Ban TGĐ). */
export function useLeadInputQuotes(opts: { leadId?: string; quoteId?: string }): { lead?: ERPLead; rows: SupplierInputQuote[] } {
  const { leads, quotes } = useERP();
  const quote = opts.quoteId ? quotes.find((item) => item.id === opts.quoteId) : undefined;
  const leadId = opts.leadId || quote?.opportunityId;
  const lead = leadId ? leads.find((item) => item.id === leadId) : undefined;
  return { lead, rows: lead?.inputQuotes || [] };
}

export function InputQuotesSummary({
  quoteId,
  lines,
  onToast
}: {
  quoteId?: string;
  lines?: PriceCostLine[];
  onToast: Toast;
}) {
  const { lead, rows } = useLeadInputQuotes({ quoteId });
  if (!lead) return null;
  const used = new Set((lines || []).map((line) => line.supplierQuoteId).filter((id): id is string => Boolean(id)));
  const manual = (lines || []).filter((line) => !line.supplierQuoteId).length;
  return (
    <details className="rounded border border-slate-200 bg-white p-1.5">
      <summary className="cursor-pointer font-semibold text-slate-700">
        Báo giá đầu vào ({rows.length} dòng){manual > 0 && lines?.length ? ` · ${manual} dòng giá vốn gõ tay` : ''}
      </summary>
      <div className="mt-1">
        <InputQuotesTable lead={lead} rows={rows} usedIds={used} onToast={onToast} />
      </div>
    </details>
  );
}

/** Danh bạ nhà cung cấp (phân hệ Mua hàng). */
export function SupplierDirectoryPanel({ onToast }: { onToast: Toast }) {
  const { currentUser, leads } = useERP();
  const { suppliers, failed } = useSuppliers(currentUser);
  const [filter, setFilter] = useState('');
  const [adding, setAdding] = useState(false);
  const entity = legalOf(currentUser?.entity);
  const editable = canEditSourcing(currentUser, entity);
  const usage = useMemo(() => {
    const map = new Map<string, number>();
    for (const lead of leads) {
      for (const row of lead.inputQuotes || []) {
        const key = itemKey(row.supplierName);
        map.set(key, (map.get(key) || 0) + 1);
      }
    }
    return map;
  }, [leads]);
  const shown = suppliers.filter((supplier) => {
    const text = itemKey(`${supplier.name} ${supplier.items} ${supplier.contact}`);
    return !filter.trim() || text.includes(itemKey(filter));
  });
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">Danh bạ nhà cung cấp</h3>
          <p className="text-slate-500">
            Kinh doanh và Mua hàng dùng chung khi tổng hợp báo giá đầu vào cho tờ trình giá (lưu đồ bước II).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Tìm tên, mặt hàng" className="rounded-lg border border-slate-300 p-1.5" />
          {editable && (
            <button type="button" className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white" onClick={() => setAdding(true)}>
              Thêm NCC
            </button>
          )}
        </div>
      </div>
      {adding && (
        <SupplierQuickAdd entity={entity} onToast={onToast} onCancel={() => setAdding(false)} onSaved={() => setAdding(false)} />
      )}
      {failed && <p className="text-rose-700">Không tải được danh bạ nhà cung cấp. Có thể bản rules mới chưa được phát hành.</p>}
      {shown.length === 0 ? (
        <p className="text-slate-500">Chưa có nhà cung cấp nào.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
              <tr>
                <th className="p-2">Nhà cung cấp</th>
                <th className="p-2">Mặt hàng</th>
                <th className="p-2">Liên hệ</th>
                <th className="p-2">Pháp nhân</th>
                <th className="p-2 text-right">Số báo giá đã nhận</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((supplier) => (
                <tr key={supplier.id}>
                  <td className="p-2 font-semibold text-slate-900">{supplier.name}</td>
                  <td className="p-2">{supplier.items}</td>
                  <td className="p-2">{supplier.contact}</td>
                  <td className="p-2">{supplier.entity}</td>
                  <td className="p-2 text-right font-mono">{usage.get(itemKey(supplier.name)) || 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
