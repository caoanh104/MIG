/**
 * Điều phối writeStock: đọc đúng tài liệu cần cho từng thao tác (trong giao dịch) rồi gọi lõi thuần stock.ts.
 * Không phụ thuộc firebase-admin: callable truyền vào hàm đọc tài liệu và hàm truy vấn.
 */
import type { Caller, Reader } from './attendanceWrite';
import { whoFor } from './orderFlowWrite';
import { bomDocId, CONTRACT_COLLECTION, LOT_COLLECTION, ORDER_FLOW_COLLECTION } from './orderFlow';
import {
  applyOrderMovement,
  bomStockGate,
  orderEntities,
  ownReserved,
  releaseReservation,
  reservationDocId,
  reserveFromBom,
  reserveKeys,
} from './stockOrders';
import {
  cleanVoucher,
  closePeriod,
  counterDocId,
  entityOf,
  itemDocId,
  periodDocId,
  postVoucher,
  prevPeriod,
  reopenPeriod,
  saveItem,
  saveSettings,
  saveWarehouse,
  settingsDocId,
  STOCK_COLLECTION,
  VOUCHER_TYPES,
  voucherReads,
  warehouseDocId,
  type Doc,
  type StockResult,
  type VoucherInput,
  type VoucherLook,
} from './stock';

/** Truy vấn bằng nhau trên một hay nhiều trường (admin SDK trong giao dịch). */
export type StockQuery = (collection: string, equals: Record<string, string>, max: number) => Promise<Doc[]>;

export const STOCK_ACTIONS = ['itemSave', 'warehouseSave', 'settingsSave', 'voucherPost', 'periodClose', 'periodReopen', 'reserveFromBom', 'reserveRelease'] as const;

/** Mục đích phiếu được gắn hợp đồng / lô. */
const ORDER_PURPOSES: Record<string, string[]> = { XUAT: ['SX_DON'], NHAP: ['SX_HOAN_THANH', 'TRA_LAI_SX'] };

function idOk(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 160 && !id.includes('/') && id !== '.' && id !== '..';
}
export type StockAction = (typeof STOCK_ACTIONS)[number];

const bad = (message: string): StockResult => ({ ok: false, code: 'invalid-argument', message });

export function stockPath(id: string): string {
  return `${STOCK_COLLECTION}/${id}`;
}

/** Đọc phần tài liệu một phiếu cần (kho, vật tư, tồn, số chứng từ, cài đặt). */
export async function loadVoucherLook(v: ReturnType<typeof cleanVoucher> & object, read: Reader): Promise<VoucherLook> {
  const ids = voucherReads(v);
  const prefix = VOUCHER_TYPES[v.type].prefix;
  const [settings, warehouse, toWarehouse, counter, itemDocs, balDocs] = await Promise.all([
    read(stockPath(settingsDocId(v.entity))),
    read(stockPath(warehouseDocId(v.entity, v.warehouseCode))),
    v.toWarehouseCode ? read(stockPath(warehouseDocId(v.entity, v.toWarehouseCode))) : Promise.resolve(null),
    read(stockPath(counterDocId(v.entity, prefix, v.date.slice(0, 4)))),
    Promise.all(ids.items.map((id) => read(stockPath(id)))),
    Promise.all(ids.balances.map((id) => read(stockPath(id)))),
  ]);
  const items: Record<string, Doc | null> = {};
  v.lines.forEach((l, i) => {
    items[l.key] = itemDocs[i];
  });
  const balances: Record<string, Doc | null> = {};
  ids.balances.forEach((id, i) => {
    balances[id] = balDocs[i];
  });
  return { settings, warehouse, toWarehouse, items, balances, counter };
}

export async function planStockWrite(
  caller: Caller,
  raw: unknown,
  read: Reader,
  query: StockQuery,
  now: string,
  newId: (prefix: string) => string
): Promise<StockResult> {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const action = input.action as StockAction;
  if (!(STOCK_ACTIONS as readonly string[]).includes(String(action))) return bad('Thao tác không hợp lệ.');
  const w = await whoFor(caller, read);
  const entity = entityOf(input.entity);
  if (!entity) return bad('Chọn pháp nhân.');

  if (action === 'itemSave') {
    const code = typeof input.code === 'string' ? input.code : '';
    if (!code.trim() || code.includes('/') || code.length > 64) return bad('Mã vật tư không hợp lệ.');
    const prev = await read(stockPath(itemDocId(entity, code)));
    return saveItem(w, input as never, prev, now);
  }
  if (action === 'warehouseSave') {
    const code = typeof input.code === 'string' ? input.code.trim().toUpperCase() : '';
    if (!/^[A-Z0-9_-]{1,20}$/.test(code)) return bad('Mã kho gồm chữ in hoa, số, "-" hoặc "_", tối đa 20 ký tự.');
    const prev = await read(stockPath(warehouseDocId(entity, code)));
    return saveWarehouse(w, input as never, prev, now);
  }
  if (action === 'settingsSave') {
    const prev = await read(stockPath(settingsDocId(entity)));
    return saveSettings(w, { entity, costMethod: input.costMethod }, prev, now);
  }
  if (action === 'voucherPost') {
    const v = cleanVoucher(input as unknown as VoucherInput, now);
    if (typeof v === 'string') return bad(v);
    const contractId = idOk(input.contractId) ? input.contractId : '';
    const lotId = idOk(input.lotId) ? input.lotId : '';
    const orderPurpose = (ORDER_PURPOSES[v.type] || []).includes(v.purpose);
    if (v.purpose === 'SX_DON' && !contractId) return bad('Xuất sản xuất theo đơn: chọn hợp đồng.');
    if ((contractId || lotId) && !orderPurpose) return bad('Chỉ phiếu xuất sản xuất theo đơn, nhập thành phẩm, trả lại vật tư mới gắn hợp đồng.');
    if (lotId && !contractId) return bad('Chọn hợp đồng của lô.');
    const look = await loadVoucherLook(v, read);
    if (!contractId) return postVoucher(w, v, look, now, newId('vc'));

    const [contract, bom, lot, reservation] = await Promise.all([
      read(`${CONTRACT_COLLECTION}/${contractId}`),
      v.purpose === 'SX_DON' ? read(`${ORDER_FLOW_COLLECTION}/${bomDocId(contractId)}`) : Promise.resolve(null),
      lotId ? read(`${LOT_COLLECTION}/${lotId}`) : Promise.resolve(null),
      read(stockPath(reservationDocId(v.entity, contractId))),
    ]);
    if (!contract) return { ok: false, code: 'not-found', message: 'Không tìm thấy hợp đồng.' };
    if (!orderEntities(contract).includes(v.entity)) return bad(`Hợp đồng ${String(contract.code || '')} không do ${v.entity} ký hoặc thực hiện.`);
    if (v.purpose === 'SX_DON') {
      const gate = bomStockGate(bom, String(contract.code || ''));
      if (gate) return { ok: false, code: 'failed-precondition', message: gate };
    }
    if (lotId && (!lot || lot.contractId !== contractId)) return bad('Lô không thuộc hợp đồng đã chọn.');
    const voucherId = newId('vc');
    const posted = postVoucher(w, v, look, now, voucherId, {
      links: { contractId, contractCode: String(contract.code || '').slice(0, 64), lotId, lotCode: lot ? String(lot.lotCode || '').slice(0, 64) : '' },
      ownReserved: v.purpose === 'SX_DON' ? ownReserved(reservation) : undefined,
    });
    if (!posted.ok || v.purpose === 'SX_HOAN_THANH') return posted;
    const voucherCode = String(posted.writes[0].data.code || '');
    const rsv = applyOrderMovement(
      posted.writes,
      reservation,
      { entity: v.entity, contract, contractId, voucherId, voucherCode },
      v.lines.map((l) => ({ key: l.key, itemCode: l.itemCode, qty: l.qty })),
      v.purpose === 'SX_DON' ? 'OUT' : 'IN',
      w,
      now
    );
    return { ...posted, writes: [...posted.writes, rsv] };
  }
  if (action === 'reserveFromBom' || action === 'reserveRelease') {
    if (!idOk(input.contractId)) return bad('Chọn hợp đồng.');
    const contractId = input.contractId;
    const [contract, bom, reservation] = await Promise.all([
      read(`${CONTRACT_COLLECTION}/${contractId}`),
      action === 'reserveFromBom' ? read(`${ORDER_FLOW_COLLECTION}/${bomDocId(contractId)}`) : Promise.resolve(null),
      read(stockPath(reservationDocId(entity, contractId))),
    ]);
    const keys = reserveKeys(bom, reservation);
    const docs = await Promise.all(keys.map((k) => read(stockPath(itemDocId(entity, k)))));
    const items: Record<string, Doc | null> = {};
    keys.forEach((k, i) => {
      items[k] = docs[i];
    });
    if (action === 'reserveFromBom') return reserveFromBom(w, { entity, contractId }, { contract, bom, reservation, items }, now);
    return releaseReservation(w, { entity, contractId, itemCode: input.itemCode, reason: input.reason }, { reservation, items }, now);
  }
  const period = typeof input.period === 'string' ? input.period : '';
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return bad('Kỳ không hợp lệ (năm-tháng).');
  if (action === 'periodReopen') {
    const [settings, current] = await Promise.all([read(stockPath(settingsDocId(entity))), read(stockPath(periodDocId(entity, period)))]);
    return reopenPeriod(w, { entity, period, reason: input.reason }, { settings, current }, now);
  }
  // periodClose: đọc toàn bộ phát sinh của kỳ, danh mục, tồn, phiếu.
  const MAX = 6000;
  const [settings, previous, current, moves, items, balances, vouchers] = await Promise.all([
    read(stockPath(settingsDocId(entity))),
    read(stockPath(periodDocId(entity, prevPeriod(period)))),
    read(stockPath(periodDocId(entity, period))),
    query(STOCK_COLLECTION, { entity, kind: 'MOVE', period }, MAX),
    query(STOCK_COLLECTION, { entity, kind: 'ITEM' }, MAX),
    query(STOCK_COLLECTION, { entity, kind: 'BALANCE' }, MAX),
    query(STOCK_COLLECTION, { entity, kind: 'VOUCHER', period }, MAX),
  ]);
  return closePeriod(w, { entity, period }, { settings, previous, current, moves, items, balances, vouchers }, now);
}
