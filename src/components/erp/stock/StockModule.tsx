/**
 * Phân hệ 09 Kho: tồn kho thật (theo phiếu), phiếu nhập / xuất / điều chuyển / kiểm kê, thẻ kho, danh mục, khóa sổ.
 * Ghi qua hàm máy chủ writeStock; số tồn không sửa tay được.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Boxes, ClipboardList, Download, FileText, Link2, Lock, Plus, Warehouse } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { useStockDocs, writeStock } from '../../../lib/stockApi';
import { subscribeErpCollection } from '../../../lib/firebase';
import OrderStockTab from './OrderStockTab';
import { orderEntities } from '../../../../functions/src/stockOrders';
import { isSelfDevContract } from '../../../../functions/src/selfDevProduct';
import { listEntityScope } from '../../../utils/dutyRoles';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import { STOCK_LIST_CAP, listCapWarning } from '../../../utils/listCap';
import { cardRows, cardTotals, sendAttempt, type SendAttempt, stockAbilities, stockRows, vnPeriod, vnToday, voucherDraftIssue, voucherWarehouse } from '../../../utils/stockView';
import {
  COST_METHODS,
  COUNTER_ACCOUNTS,
  DEFAULT_COST_METHOD,
  ITEM_GROUPS,
  PURPOSES,
  VOUCHER_TYPES,
  type ItemGroup,
  type VoucherType
} from '../../../../functions/src/stock';

interface Props {
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

type Tab = 'TON' | 'DON' | 'PHIEU' | 'THE' | 'DANH_MUC' | 'KY';
/** Mục đích phiếu gắn hợp đồng / lô (khớp ORDER_PURPOSES ở functions/src/stockWrite.ts). Xuất bán gắn hợp đồng để giá vốn vào đúng đơn, không gắn lô. */
const ORDER_PURPOSES = ['SX_DON', 'SX_HOAN_THANH', 'TRA_LAI_SX', 'BAN_HANG'];
type D = Record<string, unknown>;

const input = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';
const btn = 'px-3 py-1.5 rounded-lg text-xs font-bold';
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const s = (v: unknown) => (typeof v === 'string' ? v : '');
const qtyText = (v: number) => v.toLocaleString('vi-VN', { maximumFractionDigits: 3 });
const vnd = (v: number) => `${Math.round(v).toLocaleString('vi-VN')} đ`;
const day = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

interface LineDraft {
  itemCode: string;
  qty: string;
  unitCost: string;
}

const emptyLine = (): LineDraft => ({ itemCode: '', qty: '', unitCost: '' });

const StockModule: React.FC<Props> = ({ onShowToast }) => {
  const { currentUser, contracts } = useERP();
  const scope = listEntityScope(currentUser);
  const [entityPick, setEntityPick] = useState<'MIG' | 'MVN' | 'MSG'>(scope || (currentUser?.entity === 'MVN' ? 'MVN' : 'MIG'));
  const entity = scope || entityPick;
  const can = stockAbilities(currentUser, entity);
  const [tab, setTab] = useState<Tab>('TON');
  const [busy, setBusy] = useState(false);

  const itemsQ = useStockDocs(entity, 'ITEM');
  const whQ = useStockDocs(entity, 'WAREHOUSE');
  const balQ = useStockDocs(entity, 'BALANCE');
  const setQ = useStockDocs(entity, 'SETTINGS');
  const perQ = useStockDocs(entity, 'PERIOD');
  const [period, setPeriod] = useState(vnPeriod());
  const vchQ = useStockDocs(entity, 'VOUCHER', { period }, tab === 'PHIEU');
  const [cardItem, setCardItem] = useState('');
  const [cardWh, setCardWh] = useState('');
  const movesQ = useStockDocs(entity, 'MOVE', { itemKey: cardItem }, tab === 'THE' && !!cardItem);

  const rows = useMemo(() => stockRows(itemsQ.docs), [itemsQ.docs]);
  const warehouses = useMemo(() => [...whQ.docs].sort((a, b) => s(a.code).localeCompare(s(b.code))), [whQ.docs]);
  const activeWh = warehouses.filter((w) => w.active !== false);
  const settings = setQ.docs[0] || null;
  const failed = itemsQ.failed || whQ.failed;
  const capWarning = listCapWarning(
    [
      { label: 'Danh mục vật tư', count: itemsQ.docs.length },
      { label: 'Tồn theo kho', count: balQ.docs.length },
      { label: 'Phiếu kho của tháng đang xem', count: vchQ.docs.length },
      { label: 'Thẻ kho của vật tư đang xem', count: movesQ.docs.length }
    ],
    STOCK_LIST_CAP
  );

  const [search, setSearch] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const shown = rows.filter((r) => (!onlyLow || r.low) && (!search || `${r.code} ${r.name}`.toLowerCase().includes(search.toLowerCase())));
  const lowCount = rows.filter((r) => r.low).length;
  const totalValue = rows.reduce((sum, r) => sum + r.value, 0);
  const balancesOf = (key: string) => balQ.docs.filter((b) => b.itemKey === key && n(b.qty) !== 0);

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

  // ---- Phiếu ----
  const [vType, setVType] = useState<VoucherType>('NHAP');
  const [vDate, setVDate] = useState(vnToday());
  const [vWh, setVWh] = useState('');
  const [vToWh, setVToWh] = useState('');
  const [vPurpose, setVPurpose] = useState('MUA_HANG');
  const [vCounter, setVCounter] = useState('');
  const [vRef, setVRef] = useState('');
  const [vPartner, setVPartner] = useState('');
  const [vReason, setVReason] = useState('');
  const [vLines, setVLines] = useState<LineDraft[]>([emptyLine()]);
  const [showVoucher, setShowVoucher] = useState(false);
  const [vContract, setVContract] = useState('');
  const [vLot, setVLot] = useState('');
  const [lots, setLots] = useState<Array<{ id: string; lotCode?: string }>>([]);
  const orderPurpose = ORDER_PURPOSES.includes(vPurpose) && (vType === 'NHAP' || vType === 'XUAT');
  const orderContracts = useMemo(
    // Hợp đồng giao theo đợt (sản phẩm tự phát triển): phiếu xuất bán lập ở màn hợp đồng vì phải chọn đợt.
    () => contracts.filter((c) => orderEntities(c as unknown as D).includes(entity) && (vPurpose !== 'BAN_HANG' || !isSelfDevContract(c as unknown as D))),
    [contracts, entity, vPurpose]
  );
  const pickedContract = orderContracts.find((c) => c.id === vContract);
  useEffect(() => {
    setVLot('');
    if (!pickedContract) {
      setLots([]);
      return;
    }
    return subscribeErpCollection<{ id: string; lotCode?: string }>('erp_order_lots', setLots, 100, undefined, [
      { field: 'entity', value: pickedContract.entity || 'MIG' },
      { field: 'contractId', value: pickedContract.id }
    ]);
  }, [pickedContract?.id, pickedContract?.entity]);
  const purposes = vType === 'NHAP' || vType === 'XUAT' ? PURPOSES[vType] : null;

  const attempt = useRef<SendAttempt | null>(null);
  const resetVoucher = () => {
    attempt.current = null;
    setVLines([emptyLine()]);
    setVRef('');
    setVPartner('');
    setVReason('');
    setVContract('');
    setVLot('');
    setShowVoucher(false);
  };

  const submitVoucher = () => {
    const whCodes = activeWh.map((w) => s(w.code));
    const issue = voucherDraftIssue({ type: vType, warehouseCode: vWh, activeWarehouseCodes: whCodes, lines: vLines });
    if (issue) {
      onShowToast(issue, 'error');
      return;
    }
    const lines = vLines
      .filter((l) => l.itemCode)
      .map((l) => ({
        itemCode: l.itemCode,
        ...(vType === 'KIEM_KE' ? { countedQty: Number(l.qty) } : { qty: Number(l.qty) }),
        ...(l.unitCost !== '' ? { unitCost: Number(l.unitCost) } : {})
      }));
    const payload = {
      action: 'voucherPost',
      entity,
      type: vType,
      date: vDate,
      warehouseCode: voucherWarehouse(vWh, whCodes),
      toWarehouseCode: vToWh,
      purpose: vPurpose,
      counterAccount: vCounter,
      refNo: vRef,
      partner: vPartner,
      reason: vReason,
      ...(orderPurpose && vContract && pickedContract ? { contractId: vContract, lotId: vPurpose === 'BAN_HANG' ? '' : vLot } : {}),
      lines
    };
    attempt.current = sendAttempt(attempt.current, payload, () => crypto.randomUUID());
    void run(`Đã ghi ${VOUCHER_TYPES[vType].label.toLowerCase()}.`, { ...payload, requestKey: attempt.current.key }, resetVoucher);
  };

  // ---- Danh mục ----
  const [itemForm, setItemForm] = useState<{ code: string; name: string; unit: string; group: ItemGroup; minQty: string; note: string; ifMatch: string; active: boolean } | null>(null);
  const [whForm, setWhForm] = useState<{ code: string; name: string; address: string; bins: string; ifMatch: string; active: boolean } | null>(null);

  const exportStock = () => {
    void downloadXlsx(`Ton-kho-${entity}-${vnToday()}.xlsx`, [
      ['Mã', 'Tên', 'ĐVT', 'TK', 'Tồn', 'Giữ chỗ', 'Khả dụng', 'Tối thiểu', 'Đơn giá BQ', 'Giá trị', 'Theo kho', 'Dưới mức'],
      ...shown.map((r) => [
        r.code, r.name, r.unit, r.account, r.qty, r.reserved, r.available, r.minQty, Math.round(r.avgCost), Math.round(r.value),
        balancesOf(r.key).map((b) => `${s(b.warehouseCode)}: ${qtyText(n(b.qty))}`).join('; '), r.low ? 'Có' : ''
      ])
    ], { sheetName: 'Ton kho' })
      .then(() => onShowToast('Đã tải bảng tồn kho.', 'success'))
      .catch((error: unknown) => onShowToast(xlsxFailureMessage(error), 'error'));
  };

  const card = cardRows(movesQ.docs, cardWh);
  const cardSum = cardTotals(card, !cardWh);
  const cardRow = rows.find((r) => r.key === cardItem);

  const tabs: Array<[Tab, string, React.ReactNode]> = [
    ['TON', 'Tồn kho', <Boxes key="i" className="w-4 h-4" />],
    ['DON', 'Theo đơn', <Link2 key="i" className="w-4 h-4" />],
    ['PHIEU', 'Phiếu kho', <FileText key="i" className="w-4 h-4" />],
    ['THE', 'Thẻ kho', <ClipboardList key="i" className="w-4 h-4" />],
    ['DANH_MUC', 'Danh mục', <Warehouse key="i" className="w-4 h-4" />],
    ['KY', 'Khóa sổ', <Lock key="i" className="w-4 h-4" />]
  ];

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h3 className="text-base font-bold text-slate-900">Kho: tồn kho, phiếu nhập xuất, thẻ kho</h3>
          <p className="text-xs text-slate-500">
            Tồn = nhập − xuất, chỉ đổi khi ghi phiếu. Không xuất quá tồn. Giá xuất kho: {COST_METHODS[(s(settings?.costMethod) || DEFAULT_COST_METHOD) as keyof typeof COST_METHODS]}.
          </p>
        </div>
        {!scope && (
          <label className="text-xs font-semibold text-slate-600 flex items-center gap-2">
            Pháp nhân
            <select className={input + ' w-24'} value={entityPick} onChange={(e) => setEntityPick(e.target.value as 'MIG' | 'MVN' | 'MSG')}>
              <option value="MIG">MIG</option>
              <option value="MVN">MVN</option>
              <option value="MSG">MSG</option>
            </select>
          </label>
        )}
      </div>

      {failed && (
        <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800">
          Không tải được dữ liệu kho. Phòng của bạn có thể chưa được xem kho, hoặc mạng đang lỗi.
        </div>
      )}

      {capWarning && (
        <div role="alert" className="p-3 rounded-lg border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-900">{capWarning}</div>
      )}

      <div className="flex flex-wrap gap-2">
        {tabs.map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`${btn} flex items-center gap-1.5 ${tab === id ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            {icon}
            {label}
            {id === 'TON' && lowCount > 0 && <span className="ml-1 px-1.5 rounded bg-amber-400 text-amber-950">{lowCount}</span>}
          </button>
        ))}
      </div>

      {tab === 'TON' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs">
              <div className="text-slate-500">Số mã vật tư</div>
              <div className="text-xl font-bold font-mono">{rows.filter((r) => r.active).length}</div>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs">
              <div className="text-slate-500">Giá trị tồn (giá tạm trong kỳ chưa khóa)</div>
              <div className="text-xl font-bold font-mono">{vnd(totalValue)}</div>
            </div>
            <div className={`p-4 rounded-xl border text-xs ${lowCount ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'}`}>
              <div className="text-slate-500">Dưới mức tối thiểu</div>
              <div className="text-xl font-bold font-mono text-amber-700">{lowCount}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input className={input + ' max-w-xs'} placeholder="Tìm mã, tên vật tư" value={search} onChange={(e) => setSearch(e.target.value)} />
            <label className="text-xs flex items-center gap-1">
              <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} /> Chỉ mã dưới mức
            </label>
            <button type="button" onClick={exportStock} className={`${btn} bg-slate-100 hover:bg-slate-200 flex items-center gap-1`}>
              <Download className="w-3.5 h-3.5" /> Tải Excel
            </button>
          </div>
          {rows.length === 0 && !itemsQ.loading ? (
            <p className="text-xs text-slate-500">
              Chưa có vật tư nào. Vào tab Danh mục để khai báo kho và vật tư, rồi ghi phiếu nhập (tồn đầu kỳ hoặc mua hàng).
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-semibold">
                  <tr>
                    <th className="p-2">Mã</th>
                    <th className="p-2">Tên</th>
                    <th className="p-2">ĐVT</th>
                    <th className="p-2">TK</th>
                    <th className="p-2 text-right">Tồn</th>
                    <th className="p-2 text-right">Giữ cho đơn</th>
                    <th className="p-2 text-right">Khả dụng</th>
                    <th className="p-2 text-right">Tối thiểu</th>
                    <th className="p-2 text-right">Giá trị</th>
                    <th className="p-2">Theo kho</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map((r) => (
                    <tr key={r.id} className={r.low ? 'bg-amber-50' : ''}>
                      <td className="p-2 font-mono font-bold">
                        <button type="button" className="text-blue-700 hover:underline" onClick={() => { setCardItem(r.key); setTab('THE'); }}>
                          {r.code}
                        </button>
                      </td>
                      <td className="p-2">{r.name}{!r.active && <span className="ml-1 text-slate-400">(ngừng dùng)</span>}</td>
                      <td className="p-2">{r.unit}</td>
                      <td className="p-2">{r.account}</td>
                      <td className="p-2 text-right font-mono">{qtyText(r.qty)}</td>
                      <td className="p-2 text-right font-mono">{r.reserved ? qtyText(r.reserved) : ''}</td>
                      <td className="p-2 text-right font-mono font-bold">
                        {qtyText(r.available)}
                        {r.low && <AlertTriangle className="inline w-3.5 h-3.5 ml-1 text-amber-600" aria-label="Dưới mức tối thiểu" />}
                      </td>
                      <td className="p-2 text-right font-mono">{r.minQty ? qtyText(r.minQty) : ''}</td>
                      <td className="p-2 text-right font-mono">{vnd(r.value)}</td>
                      <td className="p-2 text-[11px] text-slate-600">
                        {balancesOf(r.key).map((b) => `${s(b.warehouseCode)}: ${qtyText(n(b.qty))}`).join(' · ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'DON' && <OrderStockTab entity={entity} canKeep={can.keep} busy={busy} run={run} />}

      {tab === 'PHIEU' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-semibold flex items-center gap-2">
              Tháng
              <input type="month" className={input + ' w-40'} value={period} onChange={(e) => setPeriod(e.target.value || vnPeriod())} />
            </label>
            {can.keep && (
              <button type="button" onClick={() => setShowVoucher((v) => !v)} className={`${btn} bg-blue-600 text-white flex items-center gap-1`}>
                <Plus className="w-3.5 h-3.5" /> Lập phiếu
              </button>
            )}
          </div>

          {showVoucher && (
            <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/40 space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                <label className="space-y-1">
                  <span className="font-semibold">Loại phiếu</span>
                  <select className={input} value={vType} onChange={(e) => {
                    const t = e.target.value as VoucherType;
                    setVType(t);
                    setVPurpose(t === 'NHAP' ? 'MUA_HANG' : t === 'XUAT' ? 'SX_CHUNG' : '');
                    setVCounter('');
                  }}>
                    {(Object.keys(VOUCHER_TYPES) as VoucherType[])
                      .filter((t) => t !== 'KIEM_KE' || can.adjust)
                      .map((t) => <option key={t} value={t}>{VOUCHER_TYPES[t].label}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Ngày chứng từ</span>
                  <input type="date" className={input} value={vDate} max={vnToday()} onChange={(e) => setVDate(e.target.value)} />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">{vType === 'DIEU_CHUYEN' ? 'Kho xuất' : 'Kho'}</span>
                  <select className={input} value={vWh} onChange={(e) => setVWh(e.target.value)}>
                    <option value="">Chọn kho</option>
                    {activeWh.map((w) => <option key={s(w.id)} value={s(w.code)}>{s(w.code)} – {s(w.name)}</option>)}
                  </select>
                </label>
                {vType === 'DIEU_CHUYEN' && (
                  <label className="space-y-1">
                    <span className="font-semibold">Kho nhận</span>
                    <select className={input} value={vToWh} onChange={(e) => setVToWh(e.target.value)}>
                      <option value="">Chọn kho</option>
                      {activeWh.filter((w) => w.code !== vWh).map((w) => <option key={s(w.id)} value={s(w.code)}>{s(w.code)} – {s(w.name)}</option>)}
                    </select>
                  </label>
                )}
                {purposes && (
                  <label className="space-y-1">
                    <span className="font-semibold">Mục đích</span>
                    <select className={input} value={vPurpose} onChange={(e) => { setVPurpose(e.target.value); setVCounter(''); }}>
                      {Object.entries(purposes).map(([k, p]) => <option key={k} value={k}>{p.label}{p.counter ? ` (TK ${p.counter})` : ''}</option>)}
                    </select>
                  </label>
                )}
                {purposes && vPurpose !== 'TON_DAU' && (
                  <label className="space-y-1">
                    <span className="font-semibold">TK đối ứng</span>
                    <select className={input} value={vCounter || purposes[vPurpose]?.counter || ''} onChange={(e) => setVCounter(e.target.value)}>
                      {COUNTER_ACCOUNTS.map((a) => <option key={a} value={a}>{a}</option>)}
                    </select>
                  </label>
                )}
                {orderPurpose && (
                  <>
                    <label className="space-y-1">
                      <span className="font-semibold">Hợp đồng{vPurpose === 'SX_DON' ? ' (bắt buộc)' : ''}</span>
                      <select className={input} value={vContract} onChange={(e) => setVContract(e.target.value)}>
                        <option value="">{vPurpose === 'SX_DON' ? 'Chọn hợp đồng' : 'Không gắn hợp đồng'}</option>
                        {orderContracts.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.partnerName}</option>)}
                      </select>
                    </label>
                    {vContract && vPurpose !== 'BAN_HANG' && (
                      <label className="space-y-1">
                        <span className="font-semibold">Lô sản xuất (tùy chọn)</span>
                        <select className={input} value={vLot} onChange={(e) => setVLot(e.target.value)}>
                          <option value="">Không chọn lô</option>
                          {lots.map((l) => <option key={l.id} value={l.id}>{l.lotCode || l.id}</option>)}
                        </select>
                      </label>
                    )}
                  </>
                )}
                {(vType === 'NHAP' || vType === 'XUAT') && (
                  <>
                    <label className="space-y-1">
                      <span className="font-semibold">Số hóa đơn / chứng từ gốc</span>
                      <input className={input} value={vRef} onChange={(e) => setVRef(e.target.value)} />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold">{vType === 'NHAP' ? 'Người giao / NCC' : 'Người nhận'}</span>
                      <input className={input} value={vPartner} onChange={(e) => setVPartner(e.target.value)} />
                    </label>
                  </>
                )}
              </div>
              <label className="block space-y-1">
                <span className="font-semibold">{vType === 'KIEM_KE' ? 'Lý do, thành phần kiểm kê (bắt buộc)' : 'Diễn giải'}</span>
                <input className={input} value={vReason} onChange={(e) => setVReason(e.target.value)} />
              </label>
              <div className="space-y-2">
                {vLines.map((l, i) => {
                  const r = rows.find((x) => x.code === l.itemCode);
                  return (
                    <div key={i} className="grid grid-cols-12 gap-2 items-center">
                      <select className={input + ' col-span-5'} value={l.itemCode} onChange={(e) => setVLines(vLines.map((x, j) => (j === i ? { ...x, itemCode: e.target.value } : x)))}>
                        <option value="">Chọn vật tư</option>
                        {rows.filter((x) => x.active || vType !== 'NHAP').map((x) => (
                          <option key={x.id} value={x.code}>{x.code} – {x.name} (tồn {qtyText(x.qty)} {x.unit})</option>
                        ))}
                      </select>
                      <input
                        className={input + ' col-span-3'}
                        type="number"
                        min="0"
                        step="any"
                        placeholder={vType === 'KIEM_KE' ? 'Số đếm thực tế' : 'Số lượng'}
                        value={l.qty}
                        onChange={(e) => setVLines(vLines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))}
                      />
                      {(vType === 'NHAP' || vType === 'KIEM_KE') ? (
                        <input
                          className={input + ' col-span-3'}
                          type="number"
                          min="0"
                          step="any"
                          placeholder={vType === 'NHAP' ? 'Đơn giá (chưa VAT)' : 'Đơn giá phần thừa (tùy chọn)'}
                          value={l.unitCost}
                          onChange={(e) => setVLines(vLines.map((x, j) => (j === i ? { ...x, unitCost: e.target.value } : x)))}
                        />
                      ) : (
                        <span className="col-span-3 text-[11px] text-slate-500">{r ? `Giá tạm ${vnd(r.avgCost)}/${r.unit}` : ''}</span>
                      )}
                      <button type="button" className="col-span-1 text-red-600" onClick={() => setVLines(vLines.length > 1 ? vLines.filter((_, j) => j !== i) : [emptyLine()])}>
                        Bỏ
                      </button>
                    </div>
                  );
                })}
                <button type="button" className="text-blue-700 font-semibold" onClick={() => setVLines([...vLines, emptyLine()])}>+ Thêm dòng</button>
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={submitVoucher} className={`${btn} bg-emerald-600 text-white disabled:opacity-50`}>Ghi phiếu</button>
                <button type="button" onClick={resetVoucher} className={`${btn} bg-slate-200`}>Hủy</button>
              </div>
              <p className="text-[11px] text-slate-500">
                Phiếu đã ghi không sửa được. Sai thì ghi phiếu ngược lại hoặc kiểm kê điều chỉnh.
              </p>
            </div>
          )}

          {vchQ.docs.length === 0 && !vchQ.loading ? (
            <p className="text-xs text-slate-500">Tháng {period.split('-').reverse().join('/')} chưa có phiếu kho.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-semibold">
                  <tr>
                    <th className="p-2">Số phiếu</th>
                    <th className="p-2">Ngày</th>
                    <th className="p-2">Loại / mục đích</th>
                    <th className="p-2">Kho</th>
                    <th className="p-2">TK đối ứng</th>
                    <th className="p-2">Vật tư</th>
                    <th className="p-2 text-right">Giá trị</th>
                    <th className="p-2">Người ghi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...vchQ.docs].sort((a, b) => s(b.createdAt).localeCompare(s(a.createdAt))).map((v) => (
                    <tr key={v.id}>
                      <td className="p-2 font-mono font-bold">{s(v.code)}</td>
                      <td className="p-2">{day(s(v.date))}</td>
                      <td className="p-2">
                        {VOUCHER_TYPES[s(v.type) as VoucherType]?.label || s(v.type)}
                        {s(v.purposeLabel) && <div className="text-[11px] text-slate-500">{s(v.purposeLabel)}</div>}
                        {s(v.contractCode) && <div className="text-[11px] text-blue-700">HĐ {s(v.contractCode)}{s(v.lotCode) ? ` · lô ${s(v.lotCode)}` : ''}</div>}
                        {s(v.poCode) && <div className="text-[11px] text-blue-700">{s(v.poCode)}</div>}
                      </td>
                      <td className="p-2">{s(v.warehouseCode)}{s(v.toWarehouseCode) ? ` → ${s(v.toWarehouseCode)}` : ''}</td>
                      <td className="p-2">{s(v.counterAccount)}</td>
                      <td className="p-2 text-[11px]">
                        {(Array.isArray(v.lines) ? (v.lines as D[]) : []).map((l) => (
                          <div key={s(l.itemKey)}>
                            {s(l.itemCode)}: {v.type === 'KIEM_KE' ? `sổ ${qtyText(n(l.bookQty))}, đếm ${qtyText(n(l.countedQty))}, lệch ${qtyText(n(l.diff))}` : `${qtyText(n(l.qty))} ${s(l.unit)}`}
                            {typeof l.docQty === 'number' && n(l.diff) !== 0 && <span className="text-amber-700"> (chứng từ {qtyText(n(l.docQty))}, lệch {qtyText(n(l.diff))})</span>}
                          </div>
                        ))}
                      </td>
                      <td className="p-2 text-right font-mono">
                        {vnd(n(v.totalAmount))}
                        {v.costFinal !== true && v.type !== 'NHAP' && <div className="text-[10px] text-slate-400">giá tạm</div>}
                      </td>
                      <td className="p-2">{s(v.createdBy)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'THE' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 items-center">
            <select className={input + ' max-w-sm'} value={cardItem} onChange={(e) => setCardItem(e.target.value)}>
              <option value="">Chọn vật tư</option>
              {rows.map((r) => <option key={r.id} value={r.key}>{r.code} – {r.name}</option>)}
            </select>
            <select className={input + ' max-w-[200px]'} value={cardWh} onChange={(e) => setCardWh(e.target.value)}>
              <option value="">Mọi kho</option>
              {warehouses.map((w) => <option key={s(w.id)} value={s(w.code)}>{s(w.code)}</option>)}
            </select>
          </div>
          {cardItem && cardRow && (
            <div className="text-xs text-slate-600">
              Tồn hiện tại {qtyText(cardRow.qty)} {cardRow.unit} · giữ cho đơn {qtyText(cardRow.reserved)} · giá trị {vnd(cardRow.value)}.
              Cộng các dòng: nhập {qtyText(cardSum.inQty)} ({vnd(cardSum.inValue)}), xuất {qtyText(cardSum.outQty)} ({vnd(cardSum.outValue)}).
            </div>
          )}
          {cardItem && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-semibold">
                  <tr>
                    <th className="p-2">Ngày</th>
                    <th className="p-2">Số phiếu</th>
                    <th className="p-2">Kho</th>
                    <th className="p-2">Diễn giải</th>
                    <th className="p-2 text-right">Nhập</th>
                    <th className="p-2 text-right">Xuất</th>
                    <th className="p-2 text-right">Tồn kho sau</th>
                    <th className="p-2 text-right">Thành tiền</th>
                    <th className="p-2">TK Nợ / Có</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {card.map((m) => (
                    <tr key={s(m.id)}>
                      <td className="p-2">{day(s(m.date))}</td>
                      <td className="p-2 font-mono">{s(m.voucherCode)}</td>
                      <td className="p-2">{s(m.warehouseCode)}</td>
                      <td className="p-2">
                        {m.leg === 'TRANSFER' ? `Điều chuyển ${m.direction === 'IN' ? 'từ' : 'sang'} ${s(m.transferWarehouseCode)}` : VOUCHER_TYPES[s(m.voucherType) as VoucherType]?.label}
                        {s(m.contractCode) && <span className="text-blue-700"> · HĐ {s(m.contractCode)}</span>}
                      </td>
                      <td className="p-2 text-right font-mono">{m.direction === 'IN' ? qtyText(n(m.qty)) : ''}</td>
                      <td className="p-2 text-right font-mono">{m.direction === 'OUT' ? qtyText(n(m.qty)) : ''}</td>
                      <td className="p-2 text-right font-mono">{qtyText(n(m.qtyAfter))}</td>
                      <td className="p-2 text-right font-mono">{vnd(n(m.amount))}{m.costFinal !== true && m.direction === 'OUT' ? '*' : ''}</td>
                      <td className="p-2 font-mono">
                        {m.direction === 'IN' ? `${s(m.account)} / ${s(m.counterAccount) || '—'}` : `${s(m.counterAccount)} / ${s(m.account)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1 text-[11px] text-slate-500">* Giá tạm, tính lại khi Kế toán khóa sổ tháng (bình quân gia quyền cả tháng).</p>
            </div>
          )}
        </div>
      )}

      {tab === 'DANH_MUC' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-sm">Kho</h4>
              {can.keep && (
                <button type="button" className={`${btn} bg-blue-600 text-white`} onClick={() => setWhForm({ code: entity === 'MVN' ? 'KHO-DN' : 'KHO-HN', name: entity === 'MVN' ? 'Kho Nhà máy Đồng Nai' : 'Kho Hà Nội', address: '', bins: '', ifMatch: '', active: true })}>
                  + Thêm kho
                </button>
              )}
            </div>
            {whForm && (
              <div className="p-3 border border-blue-200 rounded-lg space-y-2 bg-blue-50/40">
                <input className={input} placeholder="Mã kho (VD KHO-HN)" disabled={!!whForm.ifMatch} value={whForm.code} onChange={(e) => setWhForm({ ...whForm, code: e.target.value.toUpperCase() })} />
                <input className={input} placeholder="Tên kho" value={whForm.name} onChange={(e) => setWhForm({ ...whForm, name: e.target.value })} />
                <input className={input} placeholder="Địa chỉ" value={whForm.address} onChange={(e) => setWhForm({ ...whForm, address: e.target.value })} />
                <input className={input} placeholder="Vị trí trong kho, cách nhau dấu phẩy (tùy chọn)" value={whForm.bins} onChange={(e) => setWhForm({ ...whForm, bins: e.target.value })} />
                <label className="flex items-center gap-1"><input type="checkbox" checked={whForm.active} onChange={(e) => setWhForm({ ...whForm, active: e.target.checked })} /> Đang dùng</label>
                <div className="flex gap-2">
                  <button type="button" disabled={busy} className={`${btn} bg-emerald-600 text-white`} onClick={() => void run('Đã lưu kho.', {
                    action: 'warehouseSave', code: whForm.code, name: whForm.name, address: whForm.address,
                    bins: whForm.bins.split(',').map((b) => b.trim()).filter(Boolean), active: whForm.active, ifMatch: whForm.ifMatch
                  }, () => setWhForm(null))}>Lưu kho</button>
                  <button type="button" className={`${btn} bg-slate-200`} onClick={() => setWhForm(null)}>Hủy</button>
                </div>
              </div>
            )}
            {warehouses.length === 0 && <p className="text-slate-500">Chưa khai báo kho.</p>}
            {warehouses.map((w) => (
              <div key={s(w.id)} className="p-2 border border-slate-200 rounded-lg flex justify-between gap-2">
                <div>
                  <div className="font-bold">{s(w.code)} – {s(w.name)} {w.active === false && <span className="text-slate-400">(ngừng dùng)</span>}</div>
                  <div className="text-slate-500">{s(w.address)}{Array.isArray(w.bins) && w.bins.length ? ` · Vị trí: ${(w.bins as string[]).join(', ')}` : ''}</div>
                </div>
                {can.keep && (
                  <button type="button" className="text-blue-700 font-semibold" onClick={() => setWhForm({ code: s(w.code), name: s(w.name), address: s(w.address), bins: Array.isArray(w.bins) ? (w.bins as string[]).join(', ') : '', ifMatch: s(w.updatedAt), active: w.active !== false })}>Sửa</button>
                )}
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-sm">Vật tư, linh kiện</h4>
              {can.keep && (
                <button type="button" className={`${btn} bg-blue-600 text-white`} onClick={() => setItemForm({ code: '', name: '', unit: 'Cái', group: 'NVL', minQty: '', note: '', ifMatch: '', active: true })}>
                  + Thêm vật tư
                </button>
              )}
            </div>
            {itemForm && (
              <div className="p-3 border border-blue-200 rounded-lg space-y-2 bg-blue-50/40">
                <input className={input} placeholder="Mã vật tư (trùng mã trong BOM)" disabled={!!itemForm.ifMatch} value={itemForm.code} onChange={(e) => setItemForm({ ...itemForm, code: e.target.value })} />
                <input className={input} placeholder="Tên vật tư" value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} />
                <div className="grid grid-cols-3 gap-2">
                  <input className={input} placeholder="ĐVT" value={itemForm.unit} onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })} />
                  <select className={input} value={itemForm.group} onChange={(e) => setItemForm({ ...itemForm, group: e.target.value as ItemGroup })}>
                    {(Object.keys(ITEM_GROUPS) as ItemGroup[]).map((g) => <option key={g} value={g}>{ITEM_GROUPS[g].label} ({ITEM_GROUPS[g].account})</option>)}
                  </select>
                  <input className={input} type="number" min="0" step="any" placeholder="Tồn tối thiểu" value={itemForm.minQty} onChange={(e) => setItemForm({ ...itemForm, minQty: e.target.value })} />
                </div>
                <input className={input} placeholder="Ghi chú (thông số, nhà sản xuất...)" value={itemForm.note} onChange={(e) => setItemForm({ ...itemForm, note: e.target.value })} />
                <label className="flex items-center gap-1"><input type="checkbox" checked={itemForm.active} onChange={(e) => setItemForm({ ...itemForm, active: e.target.checked })} /> Đang dùng</label>
                <div className="flex gap-2">
                  <button type="button" disabled={busy} className={`${btn} bg-emerald-600 text-white`} onClick={() => void run('Đã lưu vật tư.', {
                    action: 'itemSave', code: itemForm.code, name: itemForm.name, unit: itemForm.unit, group: itemForm.group,
                    minQty: itemForm.minQty === '' ? 0 : Number(itemForm.minQty), note: itemForm.note, active: itemForm.active, ifMatch: itemForm.ifMatch
                  }, () => setItemForm(null))}>Lưu vật tư</button>
                  <button type="button" className={`${btn} bg-slate-200`} onClick={() => setItemForm(null)}>Hủy</button>
                </div>
                <p className="text-[11px] text-slate-500">Số tồn không nhập ở đây. Tồn đầu kỳ ghi bằng phiếu nhập, mục đích "Tồn đầu kỳ".</p>
              </div>
            )}
            <div className="max-h-[480px] overflow-y-auto space-y-1">
              {rows.map((r) => {
                const doc = itemsQ.docs.find((d) => d.id === r.id);
                return (
                  <div key={r.id} className="p-2 border border-slate-200 rounded-lg flex justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold">{r.code}</span> – {r.name} · {r.unit} · TK {r.account}
                      {r.minQty ? ` · tối thiểu ${qtyText(r.minQty)}` : ''} {!r.active && <span className="text-slate-400">(ngừng dùng)</span>}
                    </div>
                    {can.keep && doc && (
                      <button type="button" className="text-blue-700 font-semibold" onClick={() => setItemForm({
                        code: r.code, name: r.name, unit: r.unit, group: (s(doc.group) || 'NVL') as ItemGroup,
                        minQty: r.minQty ? String(r.minQty) : '', note: s(doc.note), ifMatch: s(doc.updatedAt), active: r.active
                      })}>Sửa</button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'KY' && (
        <PeriodPanel
          entity={entity}
          settings={settings}
          periods={perQ.docs}
          can={can}
          busy={busy}
          run={run}
        />
      )}
    </div>
  );
};

const PeriodPanel: React.FC<{
  entity: string;
  settings: D | null;
  periods: D[];
  can: { close: boolean; reopen: boolean };
  busy: boolean;
  run: (label: string, data: Record<string, unknown>, after?: () => void) => Promise<void>;
}> = ({ settings, periods, can, busy, run }) => {
  const method = (s(settings?.costMethod) || DEFAULT_COST_METHOD) as keyof typeof COST_METHODS;
  const last = s(settings?.lastClosedPeriod);
  const first = s(settings?.firstPeriod);
  const next = last ? (() => {
    const [y, m] = last.split('-').map(Number);
    return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  })() : first;
  const [reason, setReason] = useState('');
  const sorted = [...periods].sort((a, b) => s(b.period).localeCompare(s(a.period)));
  return (
    <div className="space-y-4 text-xs">
      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
        <div className="font-bold text-sm">Phương pháp tính giá xuất kho</div>
        <p className="text-slate-600">
          Đang dùng: <strong>{COST_METHODS[method]}</strong>. Trong tháng, phiếu xuất ghi giá tạm (bình quân lúc xuất).
          Khi khóa sổ, máy chủ tính lại đơn giá bình quân cả tháng cho từng vật tư và sửa giá trị mọi phiếu xuất trong tháng.
        </p>
        {can.close && (
          <select className={input + ' max-w-xs'} value={method} disabled={busy} onChange={(e) => {
            const picked = e.target.value as keyof typeof COST_METHODS;
            // Phương pháp tính giá dùng nhất quán trong năm; đổi sẽ tính lại giá xuất của mọi tháng chưa khóa.
            if (window.confirm(`Đổi sang "${COST_METHODS[picked]}"? Giá xuất của các tháng chưa khóa sẽ tính theo cách mới.`)) {
              void run('Đã đổi phương pháp tính giá.', { action: 'settingsSave', costMethod: picked });
            }
          }}>
            {(Object.keys(COST_METHODS) as Array<keyof typeof COST_METHODS>).map((k) => <option key={k} value={k}>{COST_METHODS[k]}</option>)}
          </select>
        )}
      </div>
      <div className="p-4 rounded-xl border border-slate-200 space-y-2">
        <div className="font-bold text-sm">Khóa sổ kho theo tháng</div>
        <p className="text-slate-600">
          Kỳ đã khóa gần nhất: <strong>{last ? last.split('-').reverse().join('/') : 'chưa có'}</strong>.
          {next ? ` Kỳ cần khóa tiếp: ${next.split('-').reverse().join('/')}.` : ' Chưa có phát sinh.'} Kỳ đã khóa không ghi thêm phiếu.
        </p>
        {/* Máy chủ chỉ cho khóa kỳ đã qua: tháng hiện tại hiện lời nhắc thay cho nút luôn báo lỗi. */}
        {can.close && next && next >= vnToday().slice(0, 7) && (
          <p className="text-slate-500">Kỳ {next.split('-').reverse().join('/')} chưa kết thúc. Khóa sổ được từ ngày đầu tháng sau.</p>
        )}
        {can.close && next && next < vnToday().slice(0, 7) && (
          <button type="button" disabled={busy} className={`${btn} bg-slate-800 text-white disabled:opacity-50`} onClick={() => void run(`Đã khóa sổ kỳ ${next}.`, { action: 'periodClose', period: next })}>
            Khóa sổ kỳ {next.split('-').reverse().join('/')}
          </button>
        )}
        {can.reopen && last && (
          <div className="flex gap-2 items-center">
            <input className={input + ' max-w-sm'} placeholder="Lý do mở lại kỳ" value={reason} onChange={(e) => setReason(e.target.value)} />
            <button type="button" disabled={busy} className={`${btn} bg-red-600 text-white disabled:opacity-50`} onClick={() => void run(`Đã mở lại kỳ ${last}.`, { action: 'periodReopen', period: last, reason }, () => setReason(''))}>
              Mở lại kỳ {last.split('-').reverse().join('/')}
            </button>
          </div>
        )}
      </div>
      {sorted.map((p) => {
        const items = Object.values((p.items || {}) as Record<string, D>);
        return (
          <details key={s(p.id)} className="p-3 rounded-lg border border-slate-200">
            <summary className="cursor-pointer font-semibold">
              Kỳ {s(p.period).split('-').reverse().join('/')} · {p.status === 'CLOSED' ? 'đã khóa' : 'đã mở lại'} · {s(p.closedBy)} · {items.length} mã
            </summary>
            <div className="overflow-x-auto mt-2">
              <table className="w-full text-left">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="p-1">Mã</th><th className="p-1">TK</th>
                    <th className="p-1 text-right">Tồn đầu</th><th className="p-1 text-right">Nhập</th><th className="p-1 text-right">Xuất</th>
                    <th className="p-1 text-right">Tồn cuối</th><th className="p-1 text-right">Đơn giá BQ</th><th className="p-1 text-right">Giá trị cuối</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={s(i.key)}>
                      <td className="p-1 font-mono">{s(i.code)}</td><td className="p-1">{s(i.account)}</td>
                      <td className="p-1 text-right">{qtyText(n(i.openQty))}</td><td className="p-1 text-right">{qtyText(n(i.inQty))}</td>
                      <td className="p-1 text-right">{qtyText(n(i.outQty))}</td><td className="p-1 text-right">{qtyText(n(i.closeQty))}</td>
                      <td className="p-1 text-right">{vnd(n(i.avgCost))}</td><td className="p-1 text-right">{vnd(n(i.closeValue))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        );
      })}
    </div>
  );
};

export default StockModule;
