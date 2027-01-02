/**
 * Cập nhật giá nhập kho thành phẩm theo giá thành đã duyệt (writeStock, action finishedCostApply).
 *
 * Phiếu nhập "Thành phẩm sản xuất xong" ghi đơn giá do người lập phiếu gõ tay. Sau khi Kế toán trưởng duyệt chứng từ giá
 * thành (Nợ 155 / Có 154 theo mã đơn), kế toán bấm cập nhật:
 * 1. Giá thành của đơn trong tháng chia theo số lượng các dòng nhập thành phẩm của đơn đó trong tháng, phần lẻ dồn dòng cuối.
 * 2. Tính lại giá xuất của đúng các mã thành phẩm đó, từ tháng này đến nay, bằng cùng công thức với khóa sổ
 *    (costItemMonth). Các mã khác không đổi một đồng.
 * 3. Sửa dòng thẻ kho, phiếu, tồn từng kho, danh mục và sổ kỳ đã khóa cho khớp nhau.
 *
 * Kỳ được phép: kỳ chưa khóa, hoặc kỳ khóa gần nhất. Phiếu của các tháng sau kỳ khóa gần nhất còn là giá tạm nên được tính
 * lại theo; có tháng sau đã khóa thì từ chối. Kết quả chỉ phụ thuộc chứng từ giá thành và số lượng, nên bấm lại không
 * cộng dồn. Số tiền lấy từ chứng từ đã duyệt do máy chủ tự đọc, không nhận từ giao diện.
 *
 * Lõi thuần, không phụ thuộc firebase-admin. splitFinishedCost dùng chung với giao diện.
 */
import { whoName, type Who } from './orderFlow';
import {
  applyVoucherDelta,
  balanceDocId,
  canCloseStock,
  costItemMonth,
  costMethodOf,
  itemDocId,
  money,
  periodDocId,
  postingOrder,
  r3,
  settingsDocId,
  STOCK_COLLECTION,
  type CostMethod,
  type Doc,
  type Entity,
  type StockResult,
  type StockWrite,
} from './stock';

export const COSTING_COLLECTION = 'erp_finance_entries';
export const COSTING_154 = 'COSTING_154';
export const FINISHED_PURPOSE = 'SX_HOAN_THANH';
export const FINISHED_KIND = 'FINISHED_COST';
const DOCS_MAX = 2000;
const READ_MAX = 6000;
/** Số dòng thẻ kho sửa tối đa trong một lần (giới hạn dung lượng một giao dịch). */
const CHANGED_MAX = 3000;

type Read = (path: string) => Promise<Doc | null>;
type Query = (collection: string, equals: Record<string, string>, max: number) => Promise<Doc[]>;

const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const n0 = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const vn = (v: number): string => v.toLocaleString('vi-VN');
const mmyyyy = (period: string): string => period.split('-').reverse().join('/');
const pre = (message: string): StockResult => ({ ok: false, code: 'failed-precondition', message });

export function finishedDocId(entity: Entity, period: string): string {
  return `fgc-${entity}-${period}`;
}

export interface FinishedOrder {
  contractCode: string;
  /** Giá thành nhập kho của đơn trong tháng theo chứng từ đã duyệt. */
  cost: number;
  qty: number;
  /** Giá trị đang ghi trên các phiếu nhập thành phẩm của đơn trong tháng. */
  current: number;
  vouchers: string[];
  documents: string[];
}

export interface FinishedCostSplit {
  orders: FinishedOrder[];
  /** Đơn có giá thành nhưng không chia vào phiếu nhập được, kèm lý do. */
  skipped: Array<{ contractCode: string; cost: number; reason: string }>;
  /** Đơn có phiếu nhập thành phẩm trong tháng nhưng chưa có giá thành được duyệt. */
  uncosted: Array<{ contractCode: string; current: number; vouchers: string[] }>;
  /** Giá trị mới của từng dòng nhập, theo id dòng thẻ kho. */
  amounts: Record<string, number>;
  /** Tên chứng từ giá thành của tháng có ghi Nợ 155. */
  documents: string[];
}

interface Receipt {
  moveId: string;
  period: string;
  date: string;
  voucherCode: string;
  qty: number;
  amount: number;
}

/** Nợ 155 / Có 154 (trừ bút toán ngược) theo tháng và mã đơn, từ chứng từ giá thành đã duyệt. */
function costByMonth(docs: readonly Doc[], entity: string): Map<string, Map<string, { cost: number; documents: string[] }>> {
  const out = new Map<string, Map<string, { cost: number; documents: string[] }>>();
  for (const d of docs) {
    if (d.purpose !== COSTING_154 || d.status !== 'APPROVED' || d.entity !== entity) continue;
    const period = text(d.entryDate).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(period) || !Array.isArray(d.lines)) continue;
    const month = out.get(period) || new Map<string, { cost: number; documents: string[] }>();
    out.set(period, month);
    for (const raw of d.lines as Doc[]) {
      if (!raw || typeof raw !== 'object') continue;
      const debit = text(raw.debitAccount);
      const credit = text(raw.creditAccount);
      const sign = debit.startsWith('155') && credit.startsWith('154') ? 1 : debit.startsWith('154') && credit.startsWith('155') ? -1 : 0;
      const code = text(raw.contractCode).trim();
      if (!sign || !code) continue;
      const row = month.get(code) || { cost: 0, documents: [] };
      row.cost += sign * money(n0(raw.amount));
      const name = text(d.code) || text(d.id);
      if (!row.documents.includes(name)) row.documents.push(name);
      month.set(code, row);
    }
  }
  return out;
}

/**
 * Chia giá thành của tháng vào các dòng nhập thành phẩm.
 * `vouchers`: mọi phiếu nhập SX_HOAN_THANH của pháp nhân (cả tháng trước, để phát hiện hàng đã nhập mà chưa tính giá thành).
 */
export function splitFinishedCost(docs: readonly Doc[], vouchers: readonly Doc[], entity: string, period: string): FinishedCostSplit {
  const costs = costByMonth(docs, entity);
  const receipts = new Map<string, Receipt[]>();
  for (const v of vouchers) {
    if (v.kind !== 'VOUCHER' || v.type !== 'NHAP' || v.purpose !== FINISHED_PURPOSE || v.entity !== entity || !Array.isArray(v.lines)) continue;
    const code = text(v.contractCode).trim();
    const list = receipts.get(code) || [];
    receipts.set(code, list);
    (v.lines as Doc[]).forEach((l, i) => {
      list.push({
        moveId: `mv-${text(v.id)}-${i + 1}`,
        period: text(v.date).slice(0, 7),
        date: text(v.date),
        voucherCode: text(v.code) || text(v.id),
        qty: n0(l.qty),
        amount: n0(l.amount),
      });
    });
  }
  const names = (list: Receipt[]) => [...new Set(list.map((r) => r.voucherCode))];
  const out: FinishedCostSplit = { orders: [], skipped: [], uncosted: [], amounts: {}, documents: [] };
  const month = costs.get(period) || new Map<string, { cost: number; documents: string[] }>();
  for (const [contractCode, { cost, documents }] of [...month].sort(([a], [b]) => a.localeCompare(b))) {
    for (const d of documents) if (!out.documents.includes(d)) out.documents.push(d);
    const all = receipts.get(contractCode) || [];
    const mine = all
      .filter((r) => r.period === period)
      .sort((a, b) => a.date.localeCompare(b.date) || a.voucherCode.localeCompare(b.voucherCode) || a.moveId.localeCompare(b.moveId, 'vi', { numeric: true }));
    // Hàng nhập tháng trước mà đến giờ mới tính giá thành: số tiền tháng này gồm cả phần hàng đó.
    const early = [...new Set(all.filter((r) => r.period < period && ![...costs].some(([m, rows]) => m >= r.period && m < period && rows.has(contractCode))).map((r) => r.period))].sort();
    const qty = r3(mine.reduce((s, r) => s + r.qty, 0));
    if (early.length) {
      out.skipped.push({
        contractCode,
        cost,
        reason: `đã nhập kho thành phẩm từ tháng ${early.map(mmyyyy).join(', ')} mà tháng đó chưa tính giá thành, nên giá thành tháng ${mmyyyy(period)} gồm cả số hàng cũ. Tính giá thành tháng đó trước, hoặc ghi phần chênh lệch bằng chứng từ tổng hợp`,
      });
      continue;
    }
    if (!mine.length || !(qty > 0)) {
      out.skipped.push({ contractCode, cost, reason: `không có phiếu nhập kho thành phẩm nào trong tháng ${mmyyyy(period)}` });
      continue;
    }
    if (!(cost > 0)) {
      out.skipped.push({ contractCode, cost, reason: 'tổng giá thành nhập kho không lớn hơn 0' });
      continue;
    }
    let left = cost;
    mine.forEach((r, i) => {
      const amount = i === mine.length - 1 ? left : money((cost * r.qty) / qty);
      out.amounts[r.moveId] = amount;
      left -= amount;
    });
    out.orders.push({ contractCode, cost, qty, current: mine.reduce((s, r) => s + r.amount, 0), vouchers: names(mine), documents });
  }
  for (const [contractCode, list] of [...receipts].sort(([a], [b]) => a.localeCompare(b))) {
    const mine = list.filter((r) => r.period === period);
    if (!mine.length || month.has(contractCode)) continue;
    out.uncosted.push({ contractCode, current: mine.reduce((s, r) => s + r.amount, 0), vouchers: names(mine) });
  }
  return out;
}

/**
 * Phần thừa kiểm kê không gõ đơn giá (atAverage) lấy lại giá bình quân của tháng, tính trên tồn đầu và hàng nhập khác.
 * Ghi tiền mới vào `out`, trả danh sách dòng của tháng với tiền đã đổi.
 */
function surplusAtAverage(open: { qty: number; value: number }, moves: Doc[], out: Record<string, number>): Doc[] {
  let { qty, value } = open;
  for (const m of moves) {
    if (m.direction !== 'IN' || m.leg === 'TRANSFER' || m.atAverage === true) continue;
    qty = r3(qty + n0(m.qty));
    value += n0(m.amount);
  }
  if (!(qty > 0)) return moves;
  return moves.map((m) => {
    if (m.atAverage !== true) return m;
    out[text(m.id)] = money((n0(m.qty) * value) / qty);
    return { ...m, amount: out[text(m.id)] };
  });
}

export interface RecostInput {
  /** Mọi dòng thẻ kho của một vật tư, từ trước tới nay. */
  moves: Doc[];
  /** Giá trị mới của các dòng nhập thành phẩm (theo id), của mọi vật tư cũng được. */
  receipts: Record<string, number>;
  period: string;
  method: CostMethod;
}

/**
 * Tiền mới của từng dòng thẻ kho một vật tư sau khi đổi giá nhập. Chỉ dòng từ tháng `period` trở đi mới đổi.
 * BQ_THANG: tính lần lượt từng tháng như khóa sổ. BQ_TUC_THOI: chạy lại theo thứ tự ghi sổ từ lần nhập đầu tiên đổi giá.
 */
export function recostItem(input: RecostInput): Record<string, number> {
  const { receipts, period, method } = input;
  const moves = [...input.moves].sort(postingOrder).map((m) => {
    const next = receipts[text(m.id)];
    return next === undefined ? m : { ...m, amount: next };
  });
  const out: Record<string, number> = {};
  for (const m of moves) out[text(m.id)] = n0(m.amount);
  if (method === 'BQ_THANG') {
    let qty = 0;
    let value = 0;
    for (const m of moves) {
      if (text(m.period) >= period || m.leg === 'TRANSFER') continue;
      const sign = m.direction === 'IN' ? 1 : -1;
      qty = r3(qty + sign * n0(m.qty));
      value += sign * n0(m.amount);
    }
    for (const p of [...new Set(moves.map((m) => text(m.period)).filter((x) => x >= period))].sort()) {
      const cost = costItemMonth({ qty, value }, surplusAtAverage({ qty, value }, moves.filter((m) => m.period === p), out), method);
      Object.assign(out, cost.amounts);
      qty = cost.closeQty;
      value = cost.closeValue;
    }
    return out;
  }
  let qty = 0;
  let value = 0;
  let touched = false;
  for (const m of moves) {
    const id = text(m.id);
    if (receipts[id] !== undefined) touched = true;
    const reprice = touched && text(m.period) >= period;
    if (m.leg === 'TRANSFER') {
      if (reprice && m.direction === 'OUT' && qty > 0) out[id] = money((n0(m.qty) * value) / qty);
      continue;
    }
    if (m.direction === 'IN') {
      if (reprice && m.atAverage === true && qty > 0) out[id] = money((n0(m.qty) * value) / qty);
      qty = r3(qty + n0(m.qty));
      value += out[id];
      continue;
    }
    if (reprice && qty > 0) out[id] = Math.abs(qty - n0(m.qty)) < 1e-9 ? value : money((n0(m.qty) * value) / qty);
    qty = r3(qty - n0(m.qty));
    value = Math.abs(qty) < 1e-9 ? 0 : value - out[id];
  }
  for (const m of moves) {
    if (m.leg !== 'TRANSFER' || m.direction !== 'IN') continue;
    const outId = text(m.id).replace(/i$/, 'o');
    if (outId in out) out[text(m.id)] = out[outId];
  }
  return out;
}

export async function planFinishedCost(w: Who, input: { entity: Entity; period: string }, read: Read, query: Query, now: string): Promise<StockResult> {
  const { entity, period } = input;
  if (!canCloseStock(w, entity, Date.parse(now))) {
    return { ok: false, code: 'permission-denied', message: 'Chỉ P. TC-KT hoặc Ban TGĐ cập nhật giá nhập kho thành phẩm.' };
  }
  const settings = await read(`${STOCK_COLLECTION}/${settingsDocId(entity)}`);
  const last = text(settings?.lastClosedPeriod);
  if (last && period < last) {
    return pre(`Kho đã khóa đến tháng ${mmyyyy(last)} nên không sửa được giá của tháng ${mmyyyy(period)}. Chỉ cập nhật được tháng khóa gần nhất hoặc tháng chưa khóa. Kế toán trưởng mở lại sổ kho lần lượt từ tháng ${mmyyyy(last)} về, hoặc ghi chênh lệch bằng chứng từ tổng hợp.`);
  }
  const locked = last === period;
  const [docs, receipts, closed] = await Promise.all([
    query(COSTING_COLLECTION, { entity, purpose: COSTING_154, status: 'APPROVED' }, DOCS_MAX),
    query(STOCK_COLLECTION, { entity, kind: 'VOUCHER', purpose: FINISHED_PURPOSE }, READ_MAX),
    locked ? read(`${STOCK_COLLECTION}/${periodDocId(entity, period)}`) : Promise.resolve(null),
  ]);
  if (docs.length >= DOCS_MAX || receipts.length >= READ_MAX) return pre('Có quá nhiều chứng từ giá thành hoặc phiếu nhập thành phẩm để tính trong một lần. Liên hệ quản trị.');
  const split = splitFinishedCost(docs, receipts, entity, period);
  if (!split.documents.length) {
    return pre(`Tháng ${mmyyyy(period)} chưa có chứng từ giá thành nào được duyệt có ghi Nợ 155 (nhập kho thành phẩm). Lập ở phân hệ 15, tab Giá thành, chọn "155 Thành phẩm", Kế toán trưởng duyệt rồi bấm lại.`);
  }
  const skippedText = split.skipped.map((s) => `đơn ${s.contractCode}: ${s.reason}`).join('; ');
  if (!split.orders.length) return pre(`Chưa cập nhật được đơn nào: ${skippedText}.`);

  const lineOf = new Map<string, { voucher: Doc; line: Doc }>();
  for (const v of receipts) (Array.isArray(v.lines) ? (v.lines as Doc[]) : []).forEach((line, i) => lineOf.set(`mv-${text(v.id)}-${i + 1}`, { voucher: v, line }));
  const keys = [...new Set(Object.entries(split.amounts).filter(([id, amount]) => n0(lineOf.get(id)?.line.amount) !== amount).map(([id]) => text(lineOf.get(id)?.line.itemKey)))].sort();
  const done = `${split.orders.length} đơn: ${split.orders.map((o) => `${o.contractCode} ${vn(o.cost)} đ cho ${vn(o.qty)} sản phẩm`).join('; ')}`;
  const note = `${skippedText ? ` Chưa cập nhật ${skippedText}.` : ''}`;
  if (!keys.length) return { ok: true, id: finishedDocId(entity, period), writes: [], info: `Giá nhập kho thành phẩm đã đúng theo giá thành, không có gì thay đổi.${note}` };

  const method = locked ? costMethodOf(closed) : costMethodOf(settings);
  const [itemDocs, moveDocs] = await Promise.all([
    Promise.all(keys.map((k) => read(`${STOCK_COLLECTION}/${itemDocId(entity, k)}`))),
    Promise.all(keys.map((k) => query(STOCK_COLLECTION, { entity, kind: 'MOVE', itemKey: k }, READ_MAX))),
  ]);
  const balDelta: Record<string, number> = {};
  const voucherDelta: Record<string, Record<string, number>> = {};
  const writes: StockWrite[] = [];
  const closedItems = { ...((closed?.items || {}) as Record<string, Doc>) };
  let laterChanged = 0;
  let feedsProduction = false;
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const item = itemDocs[i];
    const moves = moveDocs[i];
    if (!item) return pre(`Không tìm thấy mã thành phẩm ${key} trong danh mục vật tư.`);
    if (moves.length >= READ_MAX) return pre(`Mã ${text(item.code)} có quá nhiều dòng thẻ kho để tính lại trong một lần. Liên hệ quản trị.`);
    if (locked && costMethodOf(settings) !== method && moves.some((m) => text(m.period) > period)) {
      return pre(`Sau tháng ${mmyyyy(period)} công ty đã đổi phương pháp tính giá xuất kho và mã ${text(item.code)} đã có phiếu mới. Kế toán trưởng mở lại sổ kho tháng ${mmyyyy(period)}, cập nhật giá rồi khóa lại.`);
    }
    const next = recostItem({ moves, receipts: split.amounts, period, method });
    let delta = 0;
    for (const m of moves) {
      const id = text(m.id);
      const amount = next[id];
      const d = amount - n0(m.amount);
      const typed = split.amounts[id] !== undefined;
      if (d === 0) continue;
      const sign = m.direction === 'IN' ? 1 : -1;
      const balId = balanceDocId(entity, text(m.warehouseCode), text(m.itemCode));
      balDelta[balId] = (balDelta[balId] || 0) + sign * d;
      if (m.leg !== 'TRANSFER') delta += sign * d;
      if (m.leg !== 'TRANSFER' || m.direction === 'OUT') {
        const vd = (voucherDelta[text(m.voucherId)] ||= {});
        vd[key] = (vd[key] || 0) + d;
      }
      if (text(m.period) > period) laterChanged += 1;
      if (m.direction === 'OUT' && m.leg !== 'TRANSFER' && /^(621|627|154)/.test(text(m.counterAccount))) feedsProduction = true;
      writes.push({
        id,
        data: {
          ...m,
          amount,
          unitCost: n0(m.qty) > 0 ? amount / n0(m.qty) : 0,
          repricedAt: now,
          ...(typed ? { costSource: COSTING_154, typedAmount: m.typedAmount ?? n0(m.amount) } : {}),
        },
      });
    }
    // Giá dùng khi hết tồn lấy theo lần nhập gần nhất: chỉ đổi khi lần đó là phiếu nhập thành phẩm vừa sửa giá.
    const lastIn = [...moves].sort(postingOrder).filter((m) => m.direction === 'IN' && m.voucherType === 'NHAP').pop();
    const lastId = text(lastIn?.id);
    const lastCost = split.amounts[lastId] !== undefined && n0(lastIn?.qty) > 0 ? next[lastId] / n0(lastIn?.qty) : n0(item.lastCost);
    writes.push({ id: text(item.id), data: { ...item, value: n0(item.value) + delta, lastCost, updatedAt: now } });

    if (locked) {
      // Sổ kỳ đã khóa là số đầu kỳ của tháng sau: phải khớp thẻ kho trước khi sửa, và khớp lại sau khi sửa.
      const before = monthTotals(moves, period, (m) => n0(m.amount));
      const after = monthTotals(moves, period, (m) => next[text(m.id)]);
      const old = closedItems[key];
      if (!old || r3(n0(old.closeQty)) !== before.closeQty || n0(old.closeValue) !== before.closeValue) {
        return pre(`Mã ${text(item.code)}: số đã khóa tháng ${mmyyyy(period)} không khớp thẻ kho. Kế toán trưởng mở lại rồi khóa lại kỳ trước khi cập nhật giá.`);
      }
      closedItems[key] = { ...old, ...after };
    }
  }
  if (writes.length > CHANGED_MAX) return pre('Có quá nhiều dòng kho phải tính lại trong một lần. Liên hệ quản trị.');

  // Phiếu và tồn từng kho của các dòng đổi giá.
  const receiptDoc = new Map(receipts.map((v) => [text(v.id), v]));
  const voucherIds = Object.keys(voucherDelta);
  const balanceIds = Object.keys(balDelta).filter((id) => balDelta[id] !== 0);
  const [voucherDocs, balanceDocs] = await Promise.all([
    Promise.all(voucherIds.map((id) => (receiptDoc.has(id) ? Promise.resolve(receiptDoc.get(id)!) : read(`${STOCK_COLLECTION}/${id}`)))),
    Promise.all(balanceIds.map((id) => read(`${STOCK_COLLECTION}/${id}`))),
  ]);
  for (let i = 0; i < voucherIds.length; i += 1) {
    const v = voucherDocs[i];
    if (!v) return pre('Thiếu phiếu kho của một dòng thẻ kho. Liên hệ quản trị.');
    const data = applyVoucherDelta(v, voucherDelta[voucherIds[i]], now);
    // Chỉ khóa sổ mới chốt giá: giữ nguyên trạng thái giá tạm / giá chốt của phiếu.
    data.costFinal = v.costFinal === true;
    if (v.purpose === FINISHED_PURPOSE && Object.keys(voucherDelta[voucherIds[i]]).length) Object.assign(data, { costSource: COSTING_154, costedAt: now });
    writes.push({ id: voucherIds[i], data });
  }
  for (let i = 0; i < balanceIds.length; i += 1) {
    const b = balanceDocs[i];
    if (!b) return pre('Thiếu số tồn theo kho của một mã thành phẩm. Liên hệ quản trị.');
    writes.push({ id: balanceIds[i], data: { ...b, value: n0(b.value) + balDelta[balanceIds[i]], updatedAt: now } });
  }
  if (locked && closed) writes.push({ id: text(closed.id) || periodDocId(entity, period), data: { ...closed, items: closedItems, finishedCostAt: now } });
  const sid = settingsDocId(entity);
  if (settings) writes.push({ id: sid, data: { ...settings, updatedAt: now } });

  const id = finishedDocId(entity, period);
  const prev = await read(`${STOCK_COLLECTION}/${id}`);
  const history = Array.isArray(prev?.history) ? (prev!.history as Doc[]) : [];
  const stamp = { at: now, byUid: w.uid, by: whoName(w) };
  writes.push({
    id,
    data: {
      kind: FINISHED_KIND,
      id,
      entity,
      period,
      orders: split.orders,
      skipped: split.skipped,
      documents: split.documents,
      history: [...history, { ...stamp, total: split.orders.reduce((s, o) => s + o.cost, 0) }].slice(-30),
      updatedAt: now,
      updatedBy: stamp.by,
      updatedByUid: w.uid,
    },
  });
  return {
    ok: true,
    id,
    writes,
    info: `Đã cập nhật giá nhập kho thành phẩm tháng ${mmyyyy(period)} theo giá thành, ${done}.${laterChanged ? ` Tính lại giá tạm của ${laterChanged} dòng kho ở các tháng sau.` : ''}${feedsProduction ? ' Có thành phẩm xuất dùng cho đơn khác nên giá thành các đơn đó cần tính lại.' : ''}${note}`,
  };
}

function monthTotals(moves: Doc[], period: string, amountOf: (m: Doc) => number) {
  const sum = { openQty: 0, openValue: 0, inQty: 0, inValue: 0, outQty: 0, outValue: 0, closeQty: 0, closeValue: 0, avgCost: 0 };
  for (const m of moves) {
    if (m.leg === 'TRANSFER' || text(m.period) > period) continue;
    const sign = m.direction === 'IN' ? 1 : -1;
    const qty = n0(m.qty);
    const amount = amountOf(m);
    if (text(m.period) < period) {
      sum.openQty = r3(sum.openQty + sign * qty);
      sum.openValue += sign * amount;
    } else if (sign > 0) {
      sum.inQty = r3(sum.inQty + qty);
      sum.inValue += amount;
    } else {
      sum.outQty = r3(sum.outQty + qty);
      sum.outValue += amount;
    }
  }
  const baseQty = r3(sum.openQty + sum.inQty);
  sum.closeQty = r3(baseQty - sum.outQty);
  sum.closeValue = sum.openValue + sum.inValue - sum.outValue;
  sum.avgCost = baseQty > 0 ? (sum.openValue + sum.inValue) / baseQty : 0;
  return sum;
}
