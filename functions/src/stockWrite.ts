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
  APPROVAL_COLLECTION,
  cancelPr,
  createPo,
  decidePr,
  LEAD_COLLECTION,
  planPoReceipt,
  savePr,
  savePurchaseSettings,
  submitPr,
  suggestFromBom,
  SUPPLIER_COLLECTION,
  updatePo,
} from './stockPurchase';
import { itemKey } from './stock';
import { planSaleDelivery } from './selfDevDelivery';
import { planFinishedCost } from './stockFinishedCost';
import {
  BACKDATE_MONTHS_MAX,
  canKeepStock,
  cleanVoucher,
  closePeriod,
  counterDocId,
  entityOf,
  itemDocId,
  laterPeriods,
  laterStock,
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
  type Entity,
} from './stock';

/** Truy vấn bằng nhau trên một hay nhiều trường (admin SDK trong giao dịch). */
export type StockQuery = (collection: string, equals: Record<string, string>, max: number) => Promise<Doc[]>;

export const STOCK_ACTIONS = [
  'itemSave', 'warehouseSave', 'settingsSave', 'voucherPost', 'periodClose', 'periodReopen', 'reserveFromBom', 'reserveRelease',
  'prFromBom', 'prSave', 'prSubmit', 'prDecide', 'prCancel', 'poCreate', 'poUpdate', 'poReceive', 'purchaseSettingsSave',
  'finishedCostApply',
] as const;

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

/** Mức đọc thẻ kho của một kỳ. */
const PERIOD_READ_MAX = 6000;

/** Đọc phần tài liệu một phiếu cần (kho, vật tư, tồn, số chứng từ, cài đặt; phiếu lùi ngày thì thêm phát sinh sau ngày đó). */
export async function loadVoucherLook(v: ReturnType<typeof cleanVoucher> & object, read: Reader, query: StockQuery, now: string): Promise<VoucherLook> {
  const ids = voucherReads(v);
  const prefix = VOUCHER_TYPES[v.type].prefix;
  const periods = laterPeriods(v, now);
  const [settings, warehouse, toWarehouse, counter, itemDocs, balDocs, moveDocs] = await Promise.all([
    read(stockPath(settingsDocId(v.entity))),
    read(stockPath(warehouseDocId(v.entity, v.warehouseCode))),
    v.toWarehouseCode ? read(stockPath(warehouseDocId(v.entity, v.toWarehouseCode))) : Promise.resolve(null),
    read(stockPath(counterDocId(v.entity, prefix, v.date.slice(0, 4)))),
    Promise.all(ids.items.map((id) => read(stockPath(id)))),
    Promise.all(ids.balances.map((id) => read(stockPath(id)))),
    Promise.all(periods.map((period) => query(STOCK_COLLECTION, { entity: v.entity, kind: 'MOVE', period }, PERIOD_READ_MAX))),
  ]);
  const items: Record<string, Doc | null> = {};
  v.lines.forEach((l, i) => {
    items[l.key] = itemDocs[i];
  });
  const balances: Record<string, Doc | null> = {};
  ids.balances.forEach((id, i) => {
    balances[id] = balDocs[i];
  });
  const later = periods.length ? laterStock(moveDocs.flat(), v.warehouseCode, v.date) : undefined;
  const laterCapped = moveDocs.some((docs) => docs.length >= PERIOD_READ_MAX);
  return { settings, warehouse, toWarehouse, items, balances, counter, later, laterCapped };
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
    // Phiếu lùi ngày đọc thẻ kho nhiều kỳ: xét quyền và giới hạn số tháng trước khi đọc.
    const back = laterPeriods(v, now).length; // tính cả tháng chứng từ và tháng hiện tại
    if (back > 0 && !canKeepStock(w, v.entity, Date.parse(now))) {
      return { ok: false, code: 'permission-denied', message: 'Chỉ P. Mua hàng, khối Sản xuất, P. TC-KT hoặc Ban TGĐ ghi phiếu kho.' };
    }
    if (back - 1 > BACKDATE_MONTHS_MAX) return bad(`Chỉ ghi phiếu lùi tối đa ${BACKDATE_MONTHS_MAX} tháng.`);
    // Khóa lần gửi do giao diện đặt: mất mạng rồi bấm ghi lại thì trả phiếu đã ghi, không ghi phiếu thứ hai.
    const requestKey = typeof input.requestKey === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(input.requestKey) ? input.requestKey : '';
    const voucherId = requestKey ? `vc-${entity}-${requestKey}` : newId('vc');
    if (requestKey) {
      const done = await read(stockPath(voucherId));
      if (done) {
        if (done.createdByUid !== w.uid) return bad('Khóa lần gửi đã được dùng. Mở lại form lập phiếu rồi ghi lại.');
        return { ok: true, id: voucherId, writes: [] };
      }
    }
    const contractId = idOk(input.contractId) ? input.contractId : '';
    const lotId = idOk(input.lotId) ? input.lotId : '';
    const orderPurpose = (ORDER_PURPOSES[v.type] || []).includes(v.purpose);
    // Xuất bán gắn hợp đồng / đợt đặt hàng (hợp đồng sản phẩm tự phát triển giao từ kho thành phẩm): selfDevDelivery.ts.
    if (v.type === 'XUAT' && v.purpose === 'BAN_HANG' && contractId) {
      if (lotId) return bad('Phiếu xuất bán không gắn lô sản xuất.');
      const callOffId = idOk(input.callOffId) ? input.callOffId : '';
      return planSaleDelivery(w, v, await loadVoucherLook(v, read, query, now), { contractId, callOffId }, read, query, now, voucherId);
    }
    if (v.purpose === 'SX_DON' && !contractId) return bad('Xuất sản xuất theo đơn: chọn hợp đồng.');
    if ((contractId || lotId) && !orderPurpose) return bad('Chỉ phiếu xuất sản xuất theo đơn, nhập thành phẩm, trả lại vật tư mới gắn hợp đồng.');
    if (lotId && !contractId) return bad('Chọn hợp đồng của lô.');
    const look = await loadVoucherLook(v, read, query, now);
    if (!contractId) return postVoucher(w, v, look, now, voucherId);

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
  if (action.startsWith('pr') || action.startsWith('po') || action === 'purchaseSettingsSave') {
    return planPurchase(w, action, input, entity, read, query, now, newId);
  }
  const period = typeof input.period === 'string' ? input.period : '';
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return bad('Kỳ không hợp lệ (năm-tháng).');
  if (action === 'finishedCostApply') return planFinishedCost(w, { entity, period }, read, query, now);
  if (action === 'periodReopen') {
    const [settings, current] = await Promise.all([read(stockPath(settingsDocId(entity))), read(stockPath(periodDocId(entity, period)))]);
    return reopenPeriod(w, { entity, period, reason: input.reason }, { settings, current }, now);
  }
  // periodClose: đọc toàn bộ phát sinh của kỳ, danh mục, tồn, phiếu.
  const MAX = PERIOD_READ_MAX;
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

const yearOf = (now: string) => new Date(Date.parse(now) + 7 * 3600 * 1000).toISOString().slice(0, 4);

async function readItems(entity: Entity, codes: string[], read: Reader): Promise<Record<string, Doc | null>> {
  const keys = [...new Set(codes.filter((c) => c && !c.includes('/') && c.length <= 64).map(itemKey))];
  const docs = await Promise.all(keys.map((k) => read(stockPath(itemDocId(entity, k)))));
  const out: Record<string, Doc | null> = {};
  keys.forEach((k, i) => {
    out[k] = docs[i];
  });
  return out;
}

const lineCodes = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.map((r) => (r && typeof r === 'object' && typeof (r as Doc).itemCode === 'string' ? String((r as Doc).itemCode).trim() : '')) : [];

async function planPurchase(
  w: Awaited<ReturnType<typeof whoFor>>,
  action: StockAction,
  input: Record<string, unknown>,
  entity: Entity,
  read: Reader,
  query: StockQuery,
  now: string,
  newId: (prefix: string) => string
): Promise<StockResult> {
  if (action === 'purchaseSettingsSave') {
    return savePurchaseSettings(w, { entity, prThresholdVnd: input.prThresholdVnd }, await read(stockPath(settingsDocId(entity))), now);
  }
  if (action === 'prFromBom') {
    if (!idOk(input.contractId)) return bad('Chọn hợp đồng.');
    const contractId = input.contractId;
    const [contract, bom, reservation, prs, pos, counter] = await Promise.all([
      read(`${CONTRACT_COLLECTION}/${contractId}`),
      read(`${ORDER_FLOW_COLLECTION}/${bomDocId(contractId)}`),
      read(stockPath(reservationDocId(entity, contractId))),
      query(STOCK_COLLECTION, { entity, kind: 'PR', contractId }, 500),
      query(STOCK_COLLECTION, { entity, kind: 'PO' }, 2000),
      read(stockPath(`ctr-${entity}-DN-${yearOf(now)}`)),
    ]);
    if (!contract) return { ok: false, code: 'not-found', message: 'Không tìm thấy hợp đồng.' };
    const gate = bomStockGate(bom, String(contract.code || ''));
    if (gate) return { ok: false, code: 'failed-precondition', message: gate };
    const items = await readItems(entity, lineCodes((bom as Doc).lines), read);
    const sug = suggestFromBom(bom as Doc, reservation, items, prs, pos, entity, contractId);
    if (sug.lines.length === 0) {
      return {
        ok: false,
        code: 'failed-precondition',
        message: sug.notInCatalog.length
          ? `Không có vật tư nào cần mua trong danh mục. Mã BOM chưa có trong danh mục: ${sug.notInCatalog.join(', ')}.`
          : 'BOM không thiếu vật tư nào (đã tính tồn còn trống, đang giữ, đã xuất, đề nghị và PO đang mở). Giữ chỗ theo BOM ở màn Kho nếu chưa giữ.',
      };
    }
    return savePr(
      w,
      { entity, contractId, lines: sug.lines, source: 'BOM', reason: `Thiếu vật tư theo BOM phiên bản ${String((bom as Doc).version ?? '')}`, bomVersion: Number((bom as Doc).version) || 0, notInCatalog: sug.notInCatalog },
      { pr: null, contract, items, counter },
      now,
      newId('pr')
    );
  }
  if (action === 'prSave') {
    const id = idOk(input.id) ? input.id : '';
    const prev = id ? await read(stockPath(id)) : null;
    if (id && (!prev || prev.kind !== 'PR')) return { ok: false, code: 'not-found', message: 'Không tìm thấy đề nghị.' };
    const contractId = idOk(input.contractId) ? input.contractId : prev ? String(prev.contractId || '') : '';
    const [contract, items, counter] = await Promise.all([
      contractId ? read(`${CONTRACT_COLLECTION}/${contractId}`) : Promise.resolve(null),
      readItems(entity, lineCodes(input.lines), read),
      prev ? Promise.resolve(null) : read(stockPath(`ctr-${entity}-DN-${yearOf(now)}`)),
    ]);
    return savePr(
      w,
      { entity, contractId, lines: input.lines, neededBy: input.neededBy, reason: input.reason, ifMatch: input.ifMatch },
      { pr: prev, contract, items, counter },
      now,
      newId('pr')
    );
  }
  if (action === 'prSubmit' || action === 'prDecide' || action === 'prCancel') {
    if (!idOk(input.id)) return bad('Thiếu mã đề nghị.');
    const pr = await read(stockPath(input.id));
    if (!pr || pr.kind !== 'PR' || pr.entity !== entity) return { ok: false, code: 'not-found', message: 'Không tìm thấy đề nghị.' };
    if (action === 'prSubmit') return submitPr(w, pr, await read(stockPath(settingsDocId(entity))), now);
    const approvalId = String(pr.approvalId || '');
    const approval = idOk(approvalId) && approvalId.startsWith('apr-stk-') ? await read(`${APPROVAL_COLLECTION}/${approvalId}`) : null;
    if (action === 'prDecide') return decidePr(w, { decision: input.decision, note: input.note }, { pr, approval }, now);
    return cancelPr(w, { reason: input.reason }, { pr, approval }, now);
  }
  if (action === 'poCreate') {
    if (!idOk(input.supplierId)) return bad('Chọn nhà cung cấp.');
    const raw = Array.isArray(input.lines) ? (input.lines as Doc[]) : [];
    const prIds = [...new Set(raw.map((l) => l && l.prId).filter(idOk))];
    const leadIds = [...new Set(raw.map((l) => l && l.leadId).filter(idOk))];
    const whCode = typeof input.warehouseCode === 'string' ? input.warehouseCode.trim().toUpperCase() : '';
    const [supplier, prDocs, leadDocs, warehouse, counter] = await Promise.all([
      read(`${SUPPLIER_COLLECTION}/${input.supplierId}`),
      Promise.all(prIds.map((id) => read(stockPath(id)))),
      Promise.all(leadIds.map((id) => read(`${LEAD_COLLECTION}/${id}`))),
      /^[A-Z0-9_-]{1,20}$/.test(whCode) ? read(stockPath(warehouseDocId(entity, whCode))) : Promise.resolve(null),
      read(stockPath(`ctr-${entity}-PO-${yearOf(now)}`)),
    ]);
    const prs: Record<string, Doc | null> = {};
    prIds.forEach((id, i) => {
      prs[id] = prDocs[i] && prDocs[i]!.kind === 'PR' ? { ...prDocs[i]!, id } : null;
    });
    const leads: Record<string, Doc | null> = {};
    leadIds.forEach((id, i) => {
      leads[id] = leadDocs[i];
    });
    return createPo(
      w,
      { entity, supplierId: input.supplierId, warehouseCode: whCode, expectedDate: input.expectedDate, vatRate: input.vatRate, terms: input.terms, note: input.note, lines: input.lines },
      { supplier: supplier ? { ...supplier, id: input.supplierId } : null, prs, leads, warehouse, counter },
      now,
      newId('po')
    );
  }
  // poUpdate / poReceive
  if (!idOk(input.id)) return bad('Thiếu mã PO.');
  const po = await read(stockPath(input.id));
  if (!po || po.kind !== 'PO' || po.entity !== entity) return { ok: false, code: 'not-found', message: 'Không tìm thấy PO.' };
  if (action === 'poUpdate') {
    const ids = (Array.isArray(po.prIds) ? po.prIds : []).filter(idOk);
    const docs = await Promise.all(ids.map((id) => read(stockPath(id))));
    const prs: Record<string, Doc | null> = {};
    ids.forEach((id, i) => {
      prs[id] = docs[i];
    });
    return updatePo(w, { op: input.op, reason: input.reason, ifMatch: input.ifMatch }, { po, prs }, now);
  }
  if (typeof input.ifMatch === 'string' && po.updatedAt !== input.ifMatch) {
    return { ok: false, code: 'aborted', message: 'PO vừa được người khác cập nhật. Tải lại rồi thử lại.' };
  }
  const plan = planPoReceipt(w, { entity, date: input.date, warehouseCode: input.warehouseCode, refNo: input.refNo, reason: input.reason, lines: input.lines }, po, now);
  if (!plan.ok) return plan.result;
  const v = cleanVoucher(plan.voucher as unknown as VoucherInput, now);
  if (typeof v === 'string') return bad(v);
  const look = await loadVoucherLook(v, read, query, now);
  const voucherId = newId('vc');
  const posted = postVoucher(w, v, look, now, voucherId, { links: plan.links, docQty: plan.docQty });
  if (!posted.ok) return posted;
  const code = String(posted.writes[0].data.code || '');
  const prevHistory = Array.isArray(po.history) ? (po.history as Doc[]) : [];
  const poAfter = {
    ...plan.poAfter,
    receiptIds: [...(Array.isArray(po.receiptIds) ? po.receiptIds : []), voucherId].slice(-200),
    history: [...prevHistory, { at: now, byUid: w.uid, by: String(w.actor?.fullName || w.uid), action: 'NHAN_HANG', note: code }].slice(-60),
  };
  return { ...posted, writes: [...posted.writes, { id: String(po.id || input.id), data: { ...poAfter, id: String(po.id || input.id) } }] };
}
