/**
 * Hợp đồng "Sản phẩm tự phát triển, phân phối": đợt đặt hàng chọn sản phẩm đã duyệt phân phối, giá theo chính sách đã duyệt,
 * giao từ kho thành phẩm. Đợt thiếu hàng thì cảnh báo và cho lập đề nghị bổ sung (đề nghị mua, phân hệ 08).
 * Máy chủ chặn lại khi xuất kho và khi lập lô (functions/src/selfDevProduct.ts).
 */
import { useEffect, useMemo, useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { subscribeErpCollection } from '../../lib/firebase';
import { useStockDocs, writeStock } from '../../lib/stockApi';
import { listEntityScope } from '../../utils/dutyRoles';
import { stockAbilities, vnToday } from '../../utils/stockView';
import { callOffAmount, callOffTotal, executingEntitiesOf } from '../../utils/contractModel';
import type { ContractCallOff, ERPContract } from '../../types/erp';
import {
  approvedProducts,
  contractEntities,
  deliveredQty,
  ECN_COLLECTION,
  HANDOVER_KIND,
  PLAN_KIND,
  PRICE_POLICY_COLLECTION,
  priceFloor,
  productKey,
  unapprovedGoods
} from '../../../functions/src/selfDevProduct';
import {
  availableByKey,
  belowFloor,
  buildSelfDevCallOff,
  callOffStock,
  deliveryVoucher,
  replenishRequest
} from '../../utils/selfDevCallOff';

type Toast = (message: string, type?: 'success' | 'info' | 'error') => void;
type Rec = Record<string, unknown>;

const vnd = (value: number) => `${value.toLocaleString('vi-VN')} đ`;
const inputClass = 'w-full rounded-lg border border-slate-300 px-2 py-1.5';

export function SelfDevCallOffSection({
  contract,
  items,
  canEdit,
  busy,
  onAdd,
  onToast
}: {
  contract: ERPContract;
  items: ContractCallOff[];
  canEdit: boolean;
  busy: boolean;
  onAdd: (item: ContractCallOff, below: boolean) => Promise<boolean>;
  onToast: Toast;
}) {
  const { currentUser } = useERP();
  const [records, setRecords] = useState<Rec[]>([]);
  const [policies, setPolicies] = useState<Rec[]>([]);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const units = executingEntitiesOf(contract);
  const [stockEntity, setStockEntity] = useState<string>(units[0] || contract.entity);
  const entities = contractEntities(contract as unknown as Rec);

  useEffect(() => {
    const scope = listEntityScope(currentUser);
    const entity = scope ? [{ field: 'entity', value: scope }] : [];
    const fail = () => setCatalogFailed(true);
    const stopEcn = subscribeErpCollection<Rec>(ECN_COLLECTION, setRecords, 1000, fail, [...entity, { field: 'status', value: 'APPROVED' }], [
      { field: 'recordKind', values: [HANDOVER_KIND, PLAN_KIND] }
    ]);
    // Đọc thẳng bảng giá (không dùng dữ liệu mẫu trong bộ nhớ) để giá sàn khớp máy chủ.
    const stopPrice = subscribeErpCollection<Rec>(PRICE_POLICY_COLLECTION, setPolicies, 1000, undefined, entity);
    return () => {
      stopEcn();
      stopPrice();
    };
  }, [currentUser]);

  const approved = useMemo(() => approvedProducts(records, entities), [records, entities.join(',')]);
  const products = useMemo(() => [...approved.values()].sort((a, b) => a.code.localeCompare(b.code, 'vi')), [approved]);
  const floorOf = (key: string) => priceFloor(approved.get(key), records, policies, entities);
  const notApproved = unapprovedGoods(contract as unknown as Rec, approved).filter((line) => line.source === 'DONG_HANG');

  const itemQ = useStockDocs(stockEntity, 'ITEM');
  const whQ = useStockDocs(stockEntity, 'WAREHOUSE');
  const voucherQ = useStockDocs(stockEntity, 'VOUCHER', { contractId: contract.id });
  const available = useMemo(() => availableByKey(itemQ.docs), [itemQ.docs]);
  const abilities = stockAbilities(currentUser, stockEntity);
  const warehouses = whQ.docs.filter((wh) => wh.active !== false);

  const [poCode, setPoCode] = useState('');
  const [product, setProduct] = useState('');
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [reason, setReason] = useState('');
  const [working, setWorking] = useState('');
  const floor = floorOf(product);
  const below = product !== '' && price !== '' && belowFloor(Number(price), floor);

  const pick = (key: string) => {
    setProduct(key);
    const f = floorOf(key);
    if (f.floorVnd > 0) setPrice(String(f.floorVnd));
  };

  const add = async () => {
    const result = buildSelfDevCallOff(
      {
        id: `co-${contract.id}-${Date.now()}`,
        poCode,
        productKey: product,
        quantity: Number(quantity),
        unitPriceVnd: Number(price),
        deliveryDate,
        priceReason: reason,
        uid: currentUser?.id || '',
        now: new Date().toISOString()
      },
      approved,
      floor
    );
    if (!result.ok) {
      onToast(result.message, 'error');
      return;
    }
    if (await onAdd(result.value.callOff, result.value.belowFloor)) {
      setPoCode('');
      setProduct('');
      setQuantity('');
      setPrice('');
      setDeliveryDate('');
      setReason('');
    }
  };

  const run = async (key: string, input: Record<string, unknown> & { action: string; entity: string }, ok: string) => {
    setWorking(key);
    try {
      await writeStock(input);
      onToast(ok, 'success');
      return true;
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Không lưu được.', 'error');
      return false;
    } finally {
      setWorking('');
    }
  };

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <h5 className="font-bold text-slate-900">Các đợt đặt hàng sản phẩm MIG</h5>
      <p className="text-slate-500">
        Chỉ chọn sản phẩm Chi nhánh 1 đã nhận chuyển giao và được chốt. Hàng giao từ kho thành phẩm, không làm mẫu.
      </p>
      {catalogFailed && <p role="alert" className="text-rose-700">Không tải được danh mục sản phẩm đã duyệt. Kiểm tra quyền của tài khoản.</p>}
      {!catalogFailed && products.length === 0 && (
        <p className="text-amber-800">Chưa có sản phẩm nào được duyệt phân phối (có mã sản phẩm). Ban Công nghệ chuyển giao ở mục Chi nhánh 1.</p>
      )}
      {notApproved.length > 0 && (
        <p role="alert" className="text-amber-800">
          Dòng hàng chưa thuộc sản phẩm đã duyệt phân phối: {notApproved.map((line) => line.code || line.label).join(', ')}. Chưa lập lô
          sản xuất được cho hợp đồng này.
        </p>
      )}

      {units.length > 1 && (
        <label className="flex items-center gap-2">
          <span className="font-bold">Kho của đơn vị</span>
          <select aria-label="Đơn vị giữ kho" value={stockEntity} onChange={(e) => setStockEntity(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1">
            {units.map((unit) => (
              <option key={unit} value={unit}>
                {unit}
              </option>
            ))}
          </select>
        </label>
      )}
      {itemQ.failed && <p className="text-slate-500">Tài khoản này không xem được tồn kho của {stockEntity}.</p>}

      {items.length === 0 ? (
        <p className="text-slate-500">Chưa có đợt nào.</p>
      ) : (
        <ul className="space-y-1">
          {items.map((item) => (
            <CallOffRow
              key={item.id}
              item={item}
              contract={contract}
              stockEntity={stockEntity}
              delivered={deliveredQty(voucherQ.docs, contract.id, item.id, productKey(item.productCode))}
              available={item.productCode ? available.get(productKey(item.productCode)) ?? 0 : 0}
              stockKnown={!itemQ.failed && !itemQ.loading}
              approved={!item.productCode || approved.has(productKey(item.productCode))}
              canRequest={canEdit || abilities.keep}
              canDeliver={abilities.keep}
              warehouses={warehouses}
              working={working}
              onRun={run}
              onToast={onToast}
            />
          ))}
          <li className="px-2 pt-1 font-bold">Tổng các đợt: {vnd(callOffTotal(items))}</li>
        </ul>
      )}

      {canEdit && (
        <div className="grid gap-2 sm:grid-cols-2">
          <input aria-label="Số đơn đặt hàng" placeholder="Số đơn đặt hàng" value={poCode} onChange={(e) => setPoCode(e.target.value)} className={inputClass} />
          <select aria-label="Sản phẩm đã duyệt phân phối" value={product} onChange={(e) => pick(e.target.value)} className={inputClass}>
            <option value="">Chọn sản phẩm</option>
            {products.map((p) => (
              <option key={p.key} value={p.key}>
                {p.code} – {p.name}
                {p.version ? ` (${p.version})` : ''}
              </option>
            ))}
          </select>
          <input aria-label="Số lượng" placeholder="Số lượng" type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} className={inputClass} />
          <input aria-label="Đơn giá (đồng)" placeholder="Đơn giá (đồng)" type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} className={inputClass} />
          <input aria-label="Ngày giao" type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} className={inputClass} />
          <button type="button" disabled={busy} onClick={() => void add()} className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white disabled:opacity-50">
            Thêm đợt
          </button>
          {product && (
            <p className="text-slate-600 sm:col-span-2">
              {floor.floorVnd > 0 ? `Giá duyệt: ${vnd(floor.floorVnd)} (${floor.source}).` : 'Sản phẩm chưa có giá duyệt trong kế hoạch kinh doanh hay bảng giá.'}
            </p>
          )}
          {below && (
            <label className="block space-y-1 sm:col-span-2">
              <span className="font-bold text-amber-800">Đơn giá thấp hơn giá duyệt. Ghi lý do</span>
              <textarea aria-label="Lý do giảm giá" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} className={inputClass} />
              <span className="block text-amber-800">
                {contract.approvalStatus === 'APPROVED'
                  ? 'Lưu đợt này thì hợp đồng về chờ Ban TGĐ duyệt lại. Chưa duyệt thì chưa xuất kho giao được.'
                  : 'Ban TGĐ xem lý do khi duyệt hợp đồng. Chưa duyệt thì chưa xuất kho giao được.'}
              </span>
            </label>
          )}
        </div>
      )}
    </section>
  );
}

function CallOffRow({
  item,
  contract,
  stockEntity,
  delivered,
  available,
  stockKnown,
  approved,
  canRequest,
  canDeliver,
  warehouses,
  working,
  onRun,
  onToast
}: {
  item: ContractCallOff;
  contract: ERPContract;
  stockEntity: string;
  delivered: number;
  available: number;
  stockKnown: boolean;
  approved: boolean;
  canRequest: boolean;
  canDeliver: boolean;
  warehouses: Rec[];
  working: string;
  onRun: (key: string, input: Record<string, unknown> & { action: string; entity: string }, ok: string) => Promise<boolean>;
  onToast: Toast;
}) {
  const stock = callOffStock(item, delivered, available);
  const [warehouse, setWarehouse] = useState('');
  const [qty, setQty] = useState('');
  const belowPrice = (item.floorPriceVnd || 0) > 0 && item.unitPriceVnd < (item.floorPriceVnd || 0);

  const deliver = async () => {
    const built = deliveryVoucher({
      entity: stockEntity,
      contractId: contract.id,
      callOff: item,
      warehouseCode: warehouse,
      qty: Number(qty),
      date: vnToday(),
      partner: contract.partnerName || ''
    });
    if (!built.ok) {
      onToast(built.message, 'error');
      return;
    }
    if (await onRun(`giao-${item.id}`, built.value, `Đã xuất kho giao đợt ${item.poCode}.`)) setQty('');
  };

  return (
    <li className="space-y-1 rounded-lg bg-slate-50 px-2 py-1">
      <div>
        <strong>{item.poCode}</strong> — {item.description}: {item.quantity.toLocaleString('vi-VN')} × {vnd(item.unitPriceVnd)} ={' '}
        {vnd(callOffAmount(item))} · giao {item.deliveryDate}
      </div>
      {!item.productCode && <p className="text-amber-800">Đợt cũ chưa chọn sản phẩm trong danh mục, chưa xuất kho giao được.</p>}
      {item.productCode && !approved && <p className="text-amber-800">Sản phẩm của đợt chưa được duyệt phân phối.</p>}
      {belowPrice && (
        <p className="text-amber-800">
          Giá thấp hơn giá duyệt {vnd(item.floorPriceVnd || 0)}. Lý do: {item.priceReason || '(chưa ghi)'}
        </p>
      )}
      {item.productCode && (
        <p className="text-slate-600">
          Đã giao {stock.delivered.toLocaleString('vi-VN')} · còn {stock.remaining.toLocaleString('vi-VN')}
          {stockKnown ? ` · tồn kho ${stockEntity} còn ${stock.available.toLocaleString('vi-VN')}` : ''}
        </p>
      )}
      {item.productCode && stockKnown && stock.shortage > 0 && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-amber-800">
          <span>Thiếu {stock.shortage.toLocaleString('vi-VN')} để giao đủ đợt này.</span>
          {canRequest && (
            <button
              type="button"
              disabled={working !== ''}
              onClick={() =>
                void onRun(
                  `bs-${item.id}`,
                  replenishRequest(stockEntity, contract.id, item, stock.shortage),
                  'Đã lập đề nghị bổ sung hàng (bản nháp). Trình duyệt ở phân hệ Mua hàng.'
                )
              }
              className="rounded-lg border border-amber-600 px-2 py-1 font-bold disabled:opacity-50"
            >
              Lập đề nghị bổ sung hàng
            </button>
          )}
        </div>
      )}
      {item.productCode && canDeliver && stock.remaining > 0 && (
        <div className="grid gap-2 sm:grid-cols-[1fr_110px_auto]">
          <select aria-label={`Kho xuất đợt ${item.poCode}`} value={warehouse} onChange={(e) => setWarehouse(e.target.value)} className={inputClass}>
            <option value="">Chọn kho thành phẩm</option>
            {warehouses.map((wh) => (
              <option key={String(wh.id)} value={String(wh.code || '')}>
                {String(wh.code || '')} – {String(wh.name || '')}
              </option>
            ))}
          </select>
          <input aria-label={`Số lượng giao đợt ${item.poCode}`} type="number" min={1} placeholder="Số lượng" value={qty} onChange={(e) => setQty(e.target.value)} className={inputClass} />
          <button type="button" disabled={working !== ''} onClick={() => void deliver()} className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white disabled:opacity-50">
            Xuất kho giao
          </button>
        </div>
      )}
    </li>
  );
}
