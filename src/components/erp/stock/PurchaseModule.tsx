/**
 * Phân hệ 08 Mua hàng: đề nghị mua (từ BOM đã chốt hoặc lập tay) → duyệt → PO gửi nhà cung cấp → nhận hàng nhập kho.
 * Ghi qua hàm máy chủ writeStock (functions/src/stockPurchase.ts).
 */
import React, { useMemo, useState } from 'react';
import { ClipboardCheck, Download, PackageCheck, Plus, ShoppingCart } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { useStockDocs, writeStock } from '../../../lib/stockApi';
import { auth } from '../../../lib/firebase';
import { useSuppliers } from '../../../hooks/useSuppliers';
import { listEntityScope } from '../../../utils/dutyRoles';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import { receiveDefaults, vnToday, whoOf } from '../../../utils/stockView';
import { orderEntities } from '../../../../functions/src/stockOrders';
import {
  canBuy,
  canDecidePr,
  canRequestPurchase,
  PO_STATUS,
  PR_STATUS,
  PR_THRESHOLD_DEFAULT,
  ROUTES,
  thresholdOf,
  type PoStatus,
  type PrStatus,
  type Route
} from '../../../../functions/src/stockPurchase';
import { canKeepStock } from '../../../../functions/src/stock';
import { REDUCED_VAT_ENDED, reducedVatAllowed, vatPercentChoices } from '../../../../functions/src/vatRate';

interface Props {
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

type D = Record<string, unknown>;
const input = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';
const btn = 'px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50';
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const s = (v: unknown) => (typeof v === 'string' ? v : '');
const q = (v: number) => v.toLocaleString('vi-VN', { maximumFractionDigits: 3 });
const vnd = (v: number) => `${Math.round(v).toLocaleString('vi-VN')} đ`;
const day = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const linesOf = (d: D) => (Array.isArray(d.lines) ? (d.lines as D[]) : []);

const PR_TONE: Record<string, string> = {
  NHAP: 'bg-slate-100 text-slate-700', CHO_DUYET: 'bg-amber-100 text-amber-800', DA_DUYET: 'bg-emerald-100 text-emerald-800',
  TU_CHOI: 'bg-red-100 text-red-800', DA_DAT_HANG: 'bg-blue-100 text-blue-800', HUY: 'bg-slate-100 text-slate-400'
};

interface PoPick {
  key: string;
  prId: string;
  prCode: string;
  itemCode: string;
  name: string;
  unit: string;
  remain: number;
  qty: string;
  unitPrice: string;
  quote: string;
  on: boolean;
  leadId: string;
}

const PurchaseModule: React.FC<Props> = ({ onShowToast }) => {
  const { currentUser, contracts, leads } = useERP();
  const scope = listEntityScope(currentUser);
  const [entityPick, setEntityPick] = useState<'MIG' | 'MVN' | 'MSG'>(scope || 'MIG');
  const entity = scope || entityPick;
  const who = whoOf(currentUser, auth.currentUser?.uid);
  const now = Date.now();
  const may = { request: canRequestPurchase(who, entity, now), buy: canBuy(who, entity, now), receive: canKeepStock(who, entity, now) };
  const [busy, setBusy] = useState(false);
  const prQ = useStockDocs(entity, 'PR');
  const poQ = useStockDocs(entity, 'PO');
  const itemQ = useStockDocs(entity, 'ITEM');
  const whQ = useStockDocs(entity, 'WAREHOUSE');
  const setQ = useStockDocs(entity, 'SETTINGS');
  const { suppliers } = useSuppliers(currentUser);
  const entitySuppliers = suppliers.filter((x) => x.entity === entity);
  const settings = setQ.docs[0] || null;
  const items = [...itemQ.docs].filter((i) => i.active !== false).sort((a, b) => s(a.code).localeCompare(s(b.code)));
  const warehouses = whQ.docs.filter((w) => w.active !== false);
  const orderContracts = useMemo(() => contracts.filter((c) => orderEntities(c as unknown as D).includes(entity)), [contracts, entity]);
  const [showDone, setShowDone] = useState(false);
  const prs = [...prQ.docs]
    .filter((p) => showDone || !['HUY', 'DA_DAT_HANG'].includes(s(p.status)))
    .sort((a, b) => s(b.updatedAt).localeCompare(s(a.updatedAt)));
  const pos = [...poQ.docs]
    .filter((p) => showDone || !['HUY', 'DONG', 'DA_NHAN_DU'].includes(s(p.status)))
    .sort((a, b) => s(b.createdAt).localeCompare(s(a.createdAt)));

  const run = async (label: string, data: Record<string, unknown>, after?: () => void) => {
    setBusy(true);
    try {
      await writeStock({ entity, ...data } as { action: string; entity: string });
      onShowToast(label, 'success');
      after?.();
    } catch (error) {
      onShowToast(error instanceof Error ? error.message : 'Không lưu được.', 'error');
    } finally {
      setBusy(false);
    }
  };

  // ---- Đề nghị ----
  const [bomContract, setBomContract] = useState('');
  const [prForm, setPrForm] = useState<{ id: string; contractId: string; neededBy: string; reason: string; ifMatch: string; lines: Array<{ itemCode: string; qty: string; estUnitPrice: string }> } | null>(null);
  const [decide, setDecide] = useState<{ id: string; note: string } | null>(null);

  const editPr = (p: D) =>
    setPrForm({
      id: s(p.id), contractId: s(p.contractId), neededBy: s(p.neededBy), reason: s(p.reason), ifMatch: s(p.updatedAt),
      lines: linesOf(p).map((l) => ({ itemCode: s(l.itemCode), qty: String(n(l.qty)), estUnitPrice: String(n(l.estUnitPrice)) }))
    });

  // ---- PO ----
  const [poForm, setPoForm] = useState<{ supplierId: string; warehouseCode: string; expectedDate: string; vatRate: string; terms: string; picks: PoPick[] } | null>(null);
  const openPo = () => {
    const picks: PoPick[] = [];
    for (const p of prQ.docs.filter((x) => x.status === 'DA_DUYET')) {
      const contract = contracts.find((c) => c.id === p.contractId);
      for (const l of linesOf(p)) {
        const remain = Math.max(0, n(l.qty) - n(l.orderedQty));
        if (remain <= 0) continue;
        picks.push({
          key: `${s(p.id)}|${s(l.itemKey)}`, prId: s(p.id), prCode: s(p.code), itemCode: s(l.itemCode), name: s(l.name), unit: s(l.unit),
          remain, qty: String(remain), unitPrice: String(n(l.estUnitPrice)), quote: '', on: false, leadId: contract?.opportunityId || ''
        });
      }
    }
    if (picks.length === 0) {
      onShowToast('Chưa có đề nghị đã duyệt còn số chưa đặt.', 'info');
      return;
    }
    setPoForm({ supplierId: '', warehouseCode: s(warehouses[0]?.code), expectedDate: '', vatRate: '10', terms: '', picks });
  };
  const quotesFor = (leadId: string, supplierId: string) => {
    const lead = leads.find((l) => l.id === leadId);
    return (lead?.inputQuotes || []).filter((x) => !supplierId || !x.supplierId || x.supplierId === supplierId);
  };

  const [recv, setRecv] = useState<{ id: string; date: string; warehouseCode: string; refNo: string; reason: string; ifMatch: string; qty: Record<string, string> } | null>(null);

  const exportPo = (po: D) => {
    void downloadXlsx(`${s(po.code)}.xlsx`, [
      ['ĐƠN ĐẶT HÀNG', s(po.code)],
      ['Nhà cung cấp', s(po.supplierName)],
      ['Liên hệ', s(po.supplierContact)],
      ['Ngày giao dự kiến', day(s(po.expectedDate))],
      ['Giao tại kho', s(po.warehouseCode)],
      ['Điều khoản', s(po.terms)],
      [],
      ['Mã', 'Tên hàng', 'ĐVT', 'Số lượng', 'Đơn giá (chưa VAT)', 'Thành tiền'],
      ...linesOf(po).map((l) => [s(l.itemCode), s(l.name), s(l.unit), n(l.qty), n(l.unitPrice), n(l.amount)]),
      [],
      ['', '', '', '', 'Cộng', n(po.subtotal)],
      ['', '', '', '', `Thuế GTGT ${n(po.vatRate)}%`, n(po.vatAmount)],
      ['', '', '', '', 'Tổng thanh toán', n(po.total)]
    ], { sheetName: 'PO' })
      .then(() => onShowToast(`Đã tải ${s(po.code)}.`, 'success'))
      .catch((error: unknown) => onShowToast(xlsxFailureMessage(error), 'error'));
  };

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h3 className="text-base font-bold text-slate-900">Mua hàng: đề nghị mua, đơn mua hàng (PO), nhận hàng</h3>
          <p className="text-slate-500">
            Đề nghị từ BOM đã chốt → duyệt (dưới {vnd(thresholdOf(settings))}: Trưởng P. Mua hàng; từ ngưỡng: Ban TGĐ) → PO gửi nhà cung cấp → nhận hàng nhập kho, đối chiếu PO.
          </p>
        </div>
        {!scope && (
          <label className="font-semibold text-slate-600 flex items-center gap-2">
            Pháp nhân
            <select className={input + ' w-24'} value={entityPick} onChange={(e) => setEntityPick(e.target.value as 'MIG' | 'MVN' | 'MSG')}>
              <option value="MIG">MIG</option>
              <option value="MVN">MVN</option>
              <option value="MSG">MSG</option>
            </select>
          </label>
        )}
      </div>
      {(prQ.failed || poQ.failed) && (
        <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-800">Không tải được dữ liệu mua hàng. Phòng của bạn có thể chưa được xem, hoặc mạng đang lỗi.</div>
      )}
      <label className="flex items-center gap-1 text-slate-600">
        <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Hiện cả phiếu đã xong / đã hủy
      </label>

      {/* ĐỀ NGHỊ MUA */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold text-sm flex items-center gap-2"><ClipboardCheck className="w-4 h-4 text-blue-600" /> Đề nghị mua</h4>
          {may.request && (
            <div className="flex flex-wrap gap-2 items-center">
              <select className={input + ' w-64'} value={bomContract} onChange={(e) => setBomContract(e.target.value)}>
                <option value="">Hợp đồng (lập từ BOM đã chốt)</option>
                {orderContracts.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.partnerName}</option>)}
              </select>
              <button type="button" disabled={busy || !bomContract} className={`${btn} bg-blue-600 text-white`} onClick={() => void run('Đã lập đề nghị mua từ BOM (bản nháp).', { action: 'prFromBom', contractId: bomContract })}>
                Lập từ BOM
              </button>
              <button type="button" className={`${btn} bg-slate-100`} onClick={() => setPrForm({ id: '', contractId: '', neededBy: '', reason: '', ifMatch: '', lines: [{ itemCode: '', qty: '', estUnitPrice: '' }] })}>
                <Plus className="inline w-3.5 h-3.5" /> Lập tay
              </button>
            </div>
          )}
        </div>

        {prForm && (
          <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/40 space-y-2">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <select className={input} value={prForm.contractId} disabled={!!prForm.id} onChange={(e) => setPrForm({ ...prForm, contractId: e.target.value })}>
                <option value="">Không gắn hợp đồng</option>
                {orderContracts.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </select>
              <label className="flex items-center gap-2">Cần hàng trước <input type="date" className={input} value={prForm.neededBy} onChange={(e) => setPrForm({ ...prForm, neededBy: e.target.value })} /></label>
              <input className={input} placeholder="Lý do / mục đích mua" value={prForm.reason} onChange={(e) => setPrForm({ ...prForm, reason: e.target.value })} />
            </div>
            {prForm.lines.map((l, i) => (
              <div key={i} className="grid grid-cols-12 gap-2">
                <select className={input + ' col-span-6'} value={l.itemCode} onChange={(e) => setPrForm({ ...prForm, lines: prForm.lines.map((x, j) => (j === i ? { ...x, itemCode: e.target.value } : x)) })}>
                  <option value="">Chọn vật tư</option>
                  {items.map((it) => <option key={it.id} value={s(it.code)}>{s(it.code)} – {s(it.name)}</option>)}
                </select>
                <input className={input + ' col-span-2'} type="number" min="0" step="any" placeholder="Số lượng" value={l.qty} onChange={(e) => setPrForm({ ...prForm, lines: prForm.lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)) })} />
                <input className={input + ' col-span-3'} type="number" min="0" step="any" placeholder="Đơn giá dự kiến" value={l.estUnitPrice} onChange={(e) => setPrForm({ ...prForm, lines: prForm.lines.map((x, j) => (j === i ? { ...x, estUnitPrice: e.target.value } : x)) })} />
                <button type="button" className="col-span-1 text-red-600" onClick={() => setPrForm({ ...prForm, lines: prForm.lines.filter((_, j) => j !== i) })}>Bỏ</button>
              </div>
            ))}
            <button type="button" className="text-blue-700 font-semibold" onClick={() => setPrForm({ ...prForm, lines: [...prForm.lines, { itemCode: '', qty: '', estUnitPrice: '' }] })}>+ Thêm dòng</button>
            <div className="flex gap-2">
              <button type="button" disabled={busy} className={`${btn} bg-emerald-600 text-white`} onClick={() => void run('Đã lưu đề nghị mua.', {
                action: 'prSave', id: prForm.id || undefined, contractId: prForm.contractId || undefined, neededBy: prForm.neededBy, reason: prForm.reason,
                ...(prForm.ifMatch ? { ifMatch: prForm.ifMatch } : {}),
                lines: prForm.lines.filter((l) => l.itemCode).map((l) => ({ itemCode: l.itemCode, qty: Number(l.qty), ...(l.estUnitPrice !== '' ? { estUnitPrice: Number(l.estUnitPrice) } : {}) }))
              }, () => setPrForm(null))}>Lưu nháp</button>
              <button type="button" className={`${btn} bg-slate-200`} onClick={() => setPrForm(null)}>Hủy</button>
            </div>
          </div>
        )}

        {prs.length === 0 && !prQ.loading && <p className="text-slate-500">Chưa có đề nghị mua.</p>}
        {prs.map((p) => {
          const status = s(p.status) as PrStatus;
          // Máy chủ ghi người lập bằng mã đăng nhập; mã hồ sơ nhân sự có thể khác (whoOf).
          const mine = p.createdByUid === who.uid;
          const editable = (status === 'NHAP' || status === 'TU_CHOI') && (mine || may.buy);
          return (
            <div key={p.id} className="p-3 rounded-xl border border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-blue-700">{s(p.code)}</span>
                  <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${PR_TONE[status] || ''}`}>{PR_STATUS[status] || status}</span>
                  {s(p.routeTo) && <span className="text-slate-500">Duyệt: {ROUTES[s(p.routeTo) as Route]}</span>}
                  {s(p.contractCode) && <span className="text-blue-700">HĐ {s(p.contractCode)}</span>}
                  <span className="text-slate-500">{p.source === 'BOM' ? `Từ BOM phiên bản ${n(p.bomVersion)}` : 'Lập tay'} · {s(p.createdBy)}</span>
                  {s(p.neededBy) && <span className="text-slate-500">Cần trước {day(s(p.neededBy))}</span>}
                </div>
                <div className="font-mono font-bold">{vnd(n(p.total))}</div>
              </div>
              {Array.isArray(p.notInCatalog) && (p.notInCatalog as string[]).length > 0 && (
                <div className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-900">Mã BOM chưa có trong danh mục, chưa đưa vào đề nghị: {(p.notInCatalog as string[]).join(', ')}.</div>
              )}
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-600">
                  <tr><th className="p-1">Mã</th><th className="p-1">Tên</th><th className="p-1 text-right">Đề nghị</th><th className="p-1 text-right">Đã đặt</th><th className="p-1 text-right">Đơn giá dự kiến</th><th className="p-1">Căn cứ BOM</th></tr>
                </thead>
                <tbody>
                  {linesOf(p).map((l) => (
                    <tr key={s(l.itemKey)}>
                      <td className="p-1 font-mono">{s(l.itemCode)}</td><td className="p-1">{s(l.name)}</td>
                      <td className="p-1 text-right">{q(n(l.qty))} {s(l.unit)}</td><td className="p-1 text-right">{n(l.orderedQty) ? q(n(l.orderedQty)) : ''}</td>
                      <td className="p-1 text-right">{vnd(n(l.estUnitPrice))}</td>
                      <td className="p-1 text-[11px] text-slate-500">
                        {typeof l.bomQty === 'number' ? `BOM ${q(n(l.bomQty))} − đã xuất ${q(n(l.issuedQty))} − đang giữ ${q(n(l.reservedQty))} − tồn trống ${q(n(l.freeQty))} − đang lo ${q(n(l.openPrQty))}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {s(p.decisionNote) && <div className="text-slate-600">Ý kiến duyệt ({s(p.decidedBy)}): {s(p.decisionNote)}</div>}
              <div className="flex flex-wrap gap-2">
                {editable && <button type="button" className={`${btn} bg-slate-100`} onClick={() => editPr(p)}>Sửa</button>}
                {editable && <button type="button" disabled={busy} className={`${btn} bg-blue-600 text-white`} onClick={() => void run('Đã trình duyệt đề nghị mua.', { action: 'prSubmit', id: p.id })}>Trình duyệt</button>}
                {status === 'CHO_DUYET' && canDecidePr(who, p, now) && (
                  decide?.id === p.id ? (
                    <>
                      <input className={input + ' max-w-xs'} placeholder="Ý kiến (bắt buộc khi từ chối)" value={decide.note} onChange={(e) => setDecide({ id: p.id, note: e.target.value })} />
                      <button type="button" disabled={busy} className={`${btn} bg-emerald-600 text-white`} onClick={() => void run('Đã duyệt đề nghị mua.', { action: 'prDecide', id: p.id, decision: 'approve', note: decide.note || 'Đồng ý' }, () => setDecide(null))}>Duyệt</button>
                      <button type="button" disabled={busy} className={`${btn} bg-red-600 text-white`} onClick={() => void run('Đã từ chối đề nghị mua.', { action: 'prDecide', id: p.id, decision: 'reject', note: decide.note }, () => setDecide(null))}>Từ chối</button>
                    </>
                  ) : (
                    <button type="button" className={`${btn} bg-amber-500 text-white`} onClick={() => setDecide({ id: p.id, note: '' })}>Xét duyệt</button>
                  )
                )}
                {['NHAP', 'TU_CHOI', 'CHO_DUYET', 'DA_DUYET'].includes(status) && (mine || may.buy) && !linesOf(p).some((l) => n(l.orderedQty) > 0) && (
                  <button type="button" disabled={busy} className={`${btn} bg-slate-100 text-red-700`} onClick={() => {
                    const reason = window.prompt('Lý do hủy đề nghị?') || '';
                    if (reason.trim()) void run('Đã hủy đề nghị.', { action: 'prCancel', id: p.id, reason });
                  }}>Hủy</button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* PO */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-bold text-sm flex items-center gap-2"><ShoppingCart className="w-4 h-4 text-indigo-600" /> Đơn mua hàng (PO)</h4>
          {may.buy && <button type="button" className={`${btn} bg-indigo-600 text-white`} onClick={openPo}><Plus className="inline w-3.5 h-3.5" /> Lập PO từ đề nghị đã duyệt</button>}
        </div>

        {poForm && (
          <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-2">
            <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
              <select className={input} value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })}>
                <option value="">Chọn nhà cung cấp</option>
                {entitySuppliers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
              <select className={input} value={poForm.warehouseCode} onChange={(e) => setPoForm({ ...poForm, warehouseCode: e.target.value })}>
                {warehouses.map((w) => <option key={s(w.id)} value={s(w.code)}>Giao tại {s(w.code)}</option>)}
              </select>
              <label className="flex items-center gap-1">Giao dự kiến <input type="date" className={input} value={poForm.expectedDate} onChange={(e) => setPoForm({ ...poForm, expectedDate: e.target.value })} /></label>
              <select className={input} value={poForm.vatRate} onChange={(e) => setPoForm({ ...poForm, vatRate: e.target.value })}>
                {vatPercentChoices(vnToday()).map((v) => <option key={v} value={String(v)}>VAT {v}%</option>)}
              </select>
              <input className={input} placeholder="Điều khoản thanh toán, giao hàng" value={poForm.terms} onChange={(e) => setPoForm({ ...poForm, terms: e.target.value })} />
            </div>
            {!reducedVatAllowed(vnToday()) && <p className="text-slate-500">{REDUCED_VAT_ENDED}</p>}
            {entitySuppliers.length === 0 && <p className="text-amber-700">Chưa có nhà cung cấp của {entity} trong danh bạ (mục Nhà cung cấp bên dưới).</p>}
            <table className="w-full text-left">
              <thead className="bg-white"><tr><th className="p-1" /><th className="p-1">Đề nghị</th><th className="p-1">Mã</th><th className="p-1 text-right">Còn chưa đặt</th><th className="p-1">Số đặt</th><th className="p-1">Báo giá đầu vào</th><th className="p-1">Đơn giá (chưa VAT)</th></tr></thead>
              <tbody>
                {poForm.picks.map((pk, i) => {
                  const quotes = quotesFor(pk.leadId, poForm.supplierId);
                  const set = (patch: Partial<PoPick>) => setPoForm({ ...poForm, picks: poForm.picks.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                  return (
                    <tr key={pk.key}>
                      <td className="p-1"><input type="checkbox" checked={pk.on} onChange={(e) => set({ on: e.target.checked })} /></td>
                      <td className="p-1 font-mono">{pk.prCode}</td>
                      <td className="p-1">{pk.itemCode} – {pk.name}</td>
                      <td className="p-1 text-right">{q(pk.remain)} {pk.unit}</td>
                      <td className="p-1"><input className={input + ' w-24'} type="number" min="0" step="any" value={pk.qty} onChange={(e) => set({ qty: e.target.value })} /></td>
                      <td className="p-1">
                        <select className={input} value={pk.quote} onChange={(e) => {
                          const qt = quotes.find((x) => x.id === e.target.value);
                          set({ quote: e.target.value, unitPrice: qt ? String(qt.unitPriceVnd) : pk.unitPrice });
                        }}>
                          <option value="">Không dùng báo giá</option>
                          {quotes.map((x) => <option key={x.id} value={x.id}>{x.supplierName}: {x.item} – {vnd(x.unitPriceVnd)}</option>)}
                        </select>
                      </td>
                      <td className="p-1"><input className={input + ' w-28'} type="number" min="0" step="any" value={pk.unitPrice} onChange={(e) => set({ unitPrice: e.target.value })} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex gap-2">
              <button type="button" disabled={busy || !poForm.supplierId} className={`${btn} bg-emerald-600 text-white`} onClick={() => void run('Đã lập PO.', {
                action: 'poCreate', supplierId: poForm.supplierId, warehouseCode: poForm.warehouseCode, expectedDate: poForm.expectedDate,
                vatRate: Number(poForm.vatRate), terms: poForm.terms,
                lines: poForm.picks.filter((x) => x.on).map((x) => ({
                  prId: x.prId, itemCode: x.itemCode, qty: Number(x.qty), unitPrice: x.unitPrice === '' ? undefined : Number(x.unitPrice),
                  ...(x.quote ? { leadId: x.leadId, quoteId: x.quote } : {})
                }))
              }, () => setPoForm(null))}>Lập PO</button>
              <button type="button" className={`${btn} bg-slate-200`} onClick={() => setPoForm(null)}>Hủy</button>
            </div>
          </div>
        )}

        {pos.length === 0 && !poQ.loading && <p className="text-slate-500">Chưa có PO.</p>}
        {pos.map((po) => {
          const status = s(po.status) as PoStatus;
          const open = ['MOI', 'DA_GUI', 'NHAN_MOT_PHAN'].includes(status);
          return (
            <div key={po.id} className="p-3 rounded-xl border border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-indigo-700">{s(po.code)}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">{PO_STATUS[status] || status}</span>
                  <strong>{s(po.supplierName)}</strong>
                  {s(po.expectedDate) && <span className="text-slate-500">Giao dự kiến {day(s(po.expectedDate))}</span>}
                  <span className="text-slate-500">Kho {s(po.warehouseCode)}</span>
                </div>
                <div className="font-mono font-bold">{vnd(n(po.total))} <span className="text-[10px] text-slate-500">(gồm VAT {n(po.vatRate)}%)</span></div>
              </div>
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-600"><tr><th className="p-1">Mã</th><th className="p-1">Tên</th><th className="p-1 text-right">Đặt</th><th className="p-1 text-right">Đã nhận</th><th className="p-1 text-right">Đơn giá</th><th className="p-1">Đề nghị / HĐ</th>{recv?.id === po.id && <th className="p-1">Thực nhận lần này</th>}</tr></thead>
                <tbody>
                  {linesOf(po).map((l, i, all) => (
                    <tr key={`${s(l.prId)}|${s(l.itemKey)}`}>
                      <td className="p-1 font-mono">{s(l.itemCode)}</td><td className="p-1">{s(l.name)}</td>
                      <td className="p-1 text-right">{q(n(l.qty))} {s(l.unit)}</td>
                      <td className={`p-1 text-right ${n(l.receivedQty) < n(l.qty) ? 'text-amber-700' : 'text-emerald-700'}`}>{q(n(l.receivedQty))}</td>
                      <td className="p-1 text-right">{vnd(n(l.unitPrice))}{typeof l.quotePrice === 'number' && l.quotePrice !== l.unitPrice ? <span className="text-[10px] text-slate-500"> (báo giá {vnd(n(l.quotePrice))})</span> : ''}</td>
                      <td className="p-1 text-[11px] text-slate-500">{s(l.prCode)}{s(l.contractCode) ? ` · HĐ ${s(l.contractCode)}` : ''}</td>
                      {recv?.id === po.id && (
                        all.findIndex((x) => x.itemKey === l.itemKey) < i
                          ? <td className="p-1 text-[11px] text-slate-500">Ghi chung ở dòng trên</td>
                          : <td className="p-1"><input className={input + ' w-24'} type="number" min="0" step="any" value={recv.qty[s(l.itemKey)] ?? ''} onChange={(e) => setRecv({ ...recv, qty: { ...recv.qty, [s(l.itemKey)]: e.target.value } })} /></td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {recv?.id === po.id && (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <input type="date" className={input} value={recv.date} max={vnToday()} onChange={(e) => setRecv({ ...recv, date: e.target.value })} />
                  <select className={input} value={recv.warehouseCode} onChange={(e) => setRecv({ ...recv, warehouseCode: e.target.value })}>
                    {warehouses.map((w) => <option key={s(w.id)} value={s(w.code)}>Nhập kho {s(w.code)}</option>)}
                  </select>
                  <input className={input} placeholder="Số hóa đơn / phiếu giao NCC" value={recv.refNo} onChange={(e) => setRecv({ ...recv, refNo: e.target.value })} />
                  <input className={input} placeholder="Ghi chú kiểm đếm (bắt buộc khi nhận thừa)" value={recv.reason} onChange={(e) => setRecv({ ...recv, reason: e.target.value })} />
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`${btn} bg-slate-100 flex items-center gap-1`} onClick={() => exportPo(po)}><Download className="w-3.5 h-3.5" /> Tải PO (Excel)</button>
                {may.buy && status === 'MOI' && <button type="button" disabled={busy} className={`${btn} bg-blue-600 text-white`} onClick={() => void run('Đã ghi nhận gửi PO cho nhà cung cấp.', { action: 'poUpdate', id: po.id, op: 'send' })}>Đã gửi NCC</button>}
                {may.receive && open && (recv?.id === po.id ? (
                  <>
                    <button type="button" disabled={busy} className={`${btn} bg-emerald-600 text-white`} onClick={() => void run('Đã nhập kho theo PO.', {
                      action: 'poReceive', id: po.id, date: recv.date, warehouseCode: recv.warehouseCode, refNo: recv.refNo, reason: recv.reason, ifMatch: recv.ifMatch,
                      lines: Object.entries(recv.qty).filter(([, v]) => v !== '').map(([key, v]) => ({ itemCode: s(linesOf(po).find((l) => l.itemKey === key)?.itemCode), qty: Number(v) }))
                    }, () => setRecv(null))}>Ghi phiếu nhập</button>
                    <button type="button" className={`${btn} bg-slate-200`} onClick={() => setRecv(null)}>Thôi</button>
                  </>
                ) : (
                  <button type="button" className={`${btn} bg-emerald-50 text-emerald-800 flex items-center gap-1`} onClick={() => setRecv({
                    id: po.id, date: vnToday(), warehouseCode: s(po.warehouseCode), refNo: '', reason: '', ifMatch: s(po.updatedAt),
                    qty: receiveDefaults(linesOf(po))
                  })}><PackageCheck className="w-3.5 h-3.5" /> Nhận hàng, kiểm đếm</button>
                ))}
                {may.buy && open && (
                  <button type="button" disabled={busy} className={`${btn} bg-slate-100 text-red-700`} onClick={() => {
                    const received = linesOf(po).some((l) => n(l.receivedQty) > 0);
                    const reason = window.prompt(received ? 'Lý do đóng PO khi chưa nhận đủ?' : 'Lý do hủy PO?') || '';
                    if (reason.trim()) void run(received ? 'Đã đóng PO.' : 'Đã hủy PO.', { action: 'poUpdate', id: po.id, op: received ? 'close' : 'cancel', reason });
                  }}>{linesOf(po).some((l) => n(l.receivedQty) > 0) ? 'Đóng PO (thiếu hàng)' : 'Hủy PO'}</button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {currentUser && (currentUser.role === 'SUPREME_ADMIN' || currentUser.departmentCode === 'BAN_TONG_GIAM_DOC') && (
        <ThresholdBox current={n(settings?.prThresholdVnd) || PR_THRESHOLD_DEFAULT} busy={busy} onSave={(v) => void run('Đã đổi ngưỡng duyệt.', { action: 'purchaseSettingsSave', prThresholdVnd: v })} />
      )}
    </div>
  );
};

const ThresholdBox: React.FC<{ current: number; busy: boolean; onSave: (v: number) => void }> = ({ current, busy, onSave }) => {
  const [v, setV] = useState(String(current));
  return (
    <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center gap-2">
      <span className="font-semibold">Ngưỡng đề nghị mua lên Ban TGĐ (đ)</span>
      <input className={input + ' w-40'} type="number" min="0" value={v} onChange={(e) => setV(e.target.value)} />
      <button type="button" disabled={busy} className={`${btn} bg-slate-800 text-white`} onClick={() => onSave(Number(v))}>Lưu ngưỡng</button>
    </div>
  );
};

export default PurchaseModule;
