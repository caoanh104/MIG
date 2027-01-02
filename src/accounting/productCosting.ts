/**
 * Tính giá thành theo đơn / lô qua TK 154 (Thông tư 200/2014/TT-BTC, phương pháp kê khai thường xuyên).
 * Lưu đồ V10.03 giai đoạn IX: "P.TCKT phân bổ chi phí, tính giá sp vào hệ thống KT".
 *
 *  - 621 NVL trực tiếp, 622 nhân công trực tiếp: tập hợp thẳng theo mã đơn (contractCode trên dòng sổ).
 *  - 627 chung (và 622 không gắn đơn): phân bổ theo tiêu thức cấu hình: giờ công / doanh thu / NVL / nhân công.
 *  - Số liệu lấy theo SỐ DƯ còn lại đến cuối kỳ (không chỉ phát sinh), nên chạy lại sau khi đã kết chuyển không tính trùng.
 *  - Dở dang cuối kỳ: đơn chưa xong giữ toàn bộ; đơn xong một phần chia theo số lượng (NVL) hoặc khối lượng
 *    hoàn thành tương đương (cấu hình).
 *  - Kết chuyển: Nợ 154 / Có 621, 622, 627; rồi Nợ 155 (nhập kho) hoặc 632 (giao thẳng) / Có 154.
 */
import type { GeneralLedger, LedgerIssue, StoredJournalDoc, StoredJournalLine } from './generalLedger';
import type { DateRange } from './types';

export const COSTING_PURPOSE = 'COSTING_154';
/** Dòng kết chuyển phần chi phí chung được phân bổ: bên Có trừ vào phần chưa gắn đơn, bên Nợ 154 vào đơn. */
export const POOL_REF = 'PHAN_BO';

export type AllocationBasis = 'LABOUR_HOURS' | 'REVENUE' | 'MATERIAL' | 'LABOUR_COST';
export type WipMethod = 'MATERIAL' | 'EQUIVALENT';
export type OrderCostStatus = 'DONE' | 'WIP' | 'PARTIAL';
export type FinishedAccount = '155' | '632';

export const BASIS_LABELS: Record<AllocationBasis, string> = {
  LABOUR_HOURS: 'Giờ công trực tiếp',
  REVENUE: 'Doanh thu của đơn',
  MATERIAL: 'Chi phí NVL trực tiếp',
  LABOUR_COST: 'Chi phí nhân công trực tiếp'
};

export const WIP_METHOD_LABELS: Record<WipMethod, string> = {
  MATERIAL: 'Theo chi phí NVL trực tiếp',
  EQUIVALENT: 'Theo khối lượng hoàn thành tương đương'
};

export interface CostingConfig {
  basis: AllocationBasis;
  wipMethod: WipMethod;
  /** Phân bổ cả 622 không gắn đơn (true) hay để lại trên 622 và báo (false). */
  allocatePooledLabour: boolean;
  accounts: { material: string; labour: string; overhead: string; wip: string };
}

export const DEFAULT_COSTING_CONFIG: CostingConfig = {
  basis: 'LABOUR_HOURS',
  wipMethod: 'MATERIAL',
  allocatePooledLabour: true,
  accounts: { material: '621', labour: '622', overhead: '627', wip: '154' }
};

export interface OrderCostInput {
  contractCode: string;
  status: OrderCostStatus;
  /** Chỉ PARTIAL: số lượng hoàn thành / dở dang, mức độ hoàn thành của dở dang (0–100). */
  completedQty?: number;
  wipQty?: number;
  wipPercent?: number;
  /** Tiêu thức giờ công. */
  labourHours?: number;
  finishedAccount: FinishedAccount;
}

export interface CostElements {
  material: number;
  labour: number;
  overhead: number;
}

export interface OrderCostResult {
  contractCode: string;
  openingWip: CostElements;
  direct: CostElements;
  allocated: { labour: number; overhead: number };
  total: CostElements;
  wipEnd: CostElements;
  finished: CostElements;
  finishedTotal: number;
  unitCost: number | null;
  finishedAccount: FinishedAccount;
  basisValue: number;
  /** Số kết chuyển sang 154 theo đúng tài khoản đã ghi (6271, 6274…), để từng tài khoản con đều hết số dư. */
  transfers?: CostTransfer[];
}

/** Một khoản chi phí của đơn nằm ở một tài khoản chi tiết. `pooled`: phần chi phí chung được phân bổ. */
export interface CostTransfer {
  element: keyof CostElements;
  account: string;
  amount: number;
  pooled: boolean;
}

export interface CostingResult {
  period: DateRange;
  orders: OrderCostResult[];
  pooled: { labour: number; overhead: number; material: number };
  issues: LedgerIssue[];
  lines: StoredJournalLine[];
}

const zero = (): CostElements => ({ material: 0, labour: 0, overhead: 0 });
const sum = (c: CostElements) => c.material + c.labour + c.overhead;

/** Số dư (Nợ − Có) theo mã đơn của các TK chi phí, tính đến cuối kỳ. Khóa '' = không gắn đơn. */
function netByContract(ledger: GeneralLedger, account: string, to: string, exact = false): Map<string, number> {
  const out = new Map<string, number>();
  const start = ledger.opening?.date || '';
  const hit = (code: string) => (exact ? code === account : code.startsWith(account));
  for (const line of ledger.lines) {
    if (line.date > to || (start && line.date < start)) continue;
    const d = hit(line.debitAccount);
    const c = hit(line.creditAccount);
    if (d === c) continue;
    const key = c && line.ref === POOL_REF ? '' : line.contractCode || '';
    out.set(key, (out.get(key) || 0) + (d ? line.amount : -line.amount));
  }
  if (ledger.opening && ledger.opening.date <= to) {
    for (const line of ledger.opening.lines) {
      if (!hit(line.account)) continue;
      // Số dư đầu kỳ TK 154: cột "Đối tượng" ghi mã đơn.
      const key = line.partner || '';
      out.set(key, (out.get(key) || 0) + line.debit - line.credit);
    }
  }
  return out;
}

/** Số dư theo mã đơn, tách theo từng tài khoản chi tiết đã ghi, xếp theo mã. */
function netByLeaf(ledger: GeneralLedger, account: string, to: string): Array<[string, Map<string, number>]> {
  const codes = new Set<string>();
  const add = (code: string) => code.startsWith(account) && codes.add(code);
  for (const line of ledger.lines) {
    add(line.debitAccount);
    add(line.creditAccount);
  }
  for (const line of ledger.opening?.lines || []) add(line.account);
  return [...codes].sort().map((code) => [code, netByContract(ledger, code, to, true)]);
}

/** Doanh thu (Có 511 thuần, trừ kết chuyển 911) theo mã đơn trong kỳ. */
function revenueByContract(ledger: GeneralLedger, period: DateRange): Map<string, number> {
  const out = new Map<string, number>();
  for (const line of ledger.lines) {
    if (line.date < period.from || line.date > period.to) continue;
    const credit = line.creditAccount.startsWith('511') && !line.debitAccount.startsWith('911');
    const debit = line.debitAccount.startsWith('511') && !line.creditAccount.startsWith('911');
    if (!credit && !debit) continue;
    out.set(line.contractCode, (out.get(line.contractCode) || 0) + (credit ? line.amount : -line.amount));
  }
  return out;
}

/** Chia `total` theo trọng số, phần lẻ đồng dồn cho dòng có phần dư lớn nhất để tổng khớp đúng. */
export function allocate(total: number, weights: readonly number[]): number[] {
  const positive = weights.map((w) => (w > 0 && Number.isFinite(w) ? w : 0));
  const base = positive.reduce((s, w) => s + w, 0);
  if (!(base > 0) || !total) return weights.map(() => 0);
  const raw = positive.map((w) => (total * w) / base);
  const out = raw.map((x) => Math.trunc(x));
  let rest = total - out.reduce((s, x) => s + x, 0);
  const order = raw.map((x, i) => [Math.abs(x - Math.trunc(x)), i] as const).sort((a, b) => b[0] - a[0]);
  const step = rest > 0 ? 1 : -1;
  for (let k = 0; rest !== 0 && k < order.length * 2; k += 1) {
    const i = order[k % order.length][1];
    if (!positive[i]) continue;
    out[i] += step;
    rest -= step;
  }
  return out;
}

/** Cơ cấu dở dang đầu kỳ: theo lần tính giá thành đã duyệt gần nhất; không có thì coi là NVL (giả định). */
export function previousWipSplit(entries: readonly StoredJournalDoc[], contractCode: string, before: string): CostElements | null {
  let best: { date: string; wip: CostElements } | null = null;
  for (const entry of entries) {
    if (entry.status !== 'APPROVED' || (entry as { purpose?: string }).purpose !== COSTING_PURPOSE) continue;
    const date = entry.entryDate || '';
    if (!date || date > before) continue;
    const rows = (entry as { costing?: unknown }).costing;
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      if (r.contractCode !== contractCode) continue;
      const wip = { material: Number(r.wipMaterial) || 0, labour: Number(r.wipLabour) || 0, overhead: Number(r.wipOverhead) || 0 };
      if (!best || date >= best.date) best = { date, wip };
    }
  }
  return best ? best.wip : null;
}

function splitOpening(total: number, hint: CostElements | null): CostElements {
  if (!total) return zero();
  if (!hint || !sum(hint)) return { material: total, labour: 0, overhead: 0 };
  const [material, labour, overhead] = allocate(total, [hint.material, hint.labour, hint.overhead]);
  return { material, labour, overhead };
}

export function runCosting(input: {
  ledger: GeneralLedger;
  entries: readonly StoredJournalDoc[];
  period: DateRange;
  orders: readonly OrderCostInput[];
  config?: CostingConfig;
}): CostingResult {
  const config = input.config || DEFAULT_COSTING_CONFIG;
  const { ledger, period } = input;
  const acc = config.accounts;
  const issues: LedgerIssue[] = [];
  const material = netByContract(ledger, acc.material, period.to);
  const labour = netByContract(ledger, acc.labour, period.to);
  const overhead = netByContract(ledger, acc.overhead, period.to);
  const wip = netByContract(ledger, acc.wip, period.to);
  const codes = input.orders.map((o) => o.contractCode);
  const known = new Set(codes);
  const pooledOf = (map: Map<string, number>) => [...map].filter(([k]) => !known.has(k)).reduce((s, [, v]) => s + v, 0);
  const pooled = { material: pooledOf(material), labour: pooledOf(labour), overhead: pooledOf(overhead) };

  const directOf = (code: string): CostElements => ({
    material: material.get(code) || 0,
    labour: labour.get(code) || 0,
    overhead: overhead.get(code) || 0
  });
  const revenue = config.basis === 'REVENUE' ? revenueByContract(ledger, period) : new Map<string, number>();
  const basisValue = (order: OrderCostInput): number => {
    switch (config.basis) {
      case 'LABOUR_HOURS':
        return Math.max(0, Number(order.labourHours) || 0);
      case 'REVENUE':
        return Math.max(0, revenue.get(order.contractCode) || 0);
      case 'MATERIAL':
        return Math.max(0, directOf(order.contractCode).material);
      case 'LABOUR_COST':
        return Math.max(0, directOf(order.contractCode).labour);
    }
  };
  const weights = input.orders.map(basisValue);
  const hasBasis = weights.some((w) => w > 0);
  const transfers: CostTransfer[][] = input.orders.map(() => []);
  const leaves = { material: netByLeaf(ledger, acc.material, period.to), labour: netByLeaf(ledger, acc.labour, period.to), overhead: netByLeaf(ledger, acc.overhead, period.to) };
  for (const element of ['material', 'labour', 'overhead'] as const) {
    for (const [account, map] of leaves[element]) {
      input.orders.forEach((order, index) => {
        const amount = map.get(order.contractCode) || 0;
        if (amount) transfers[index].push({ element, account, amount, pooled: false });
      });
    }
  }
  /** Phân bổ từng tài khoản chi tiết rồi cộng lại, để tài khoản nào cũng kết chuyển hết số của nó. */
  const sharePool = (element: 'labour' | 'overhead'): number[] => {
    const shares = weights.map(() => 0);
    if (!hasBasis) return shares;
    for (const [account, map] of leaves[element]) {
      allocate(pooledOf(map), weights).forEach((amount, index) => {
        shares[index] += amount;
        if (amount) transfers[index].push({ element, account, amount, pooled: true });
      });
    }
    return shares;
  };
  const overheadShare = sharePool('overhead');
  const labourShare = config.allocatePooledLabour ? sharePool('labour') : weights.map(() => 0);

  if ((pooled.overhead || (config.allocatePooledLabour && pooled.labour)) && !hasBasis && input.orders.length) {
    issues.push({
      level: 'error',
      code: 'NO_BASIS',
      message: `Chưa có số liệu tiêu thức "${BASIS_LABELS[config.basis]}" cho đơn nào, chưa phân bổ được chi phí chung.`
    });
  }
  if (pooled.material) {
    issues.push({
      level: 'warning',
      code: 'POOLED_MATERIAL',
      message: `TK ${acc.material} còn ${pooled.material.toLocaleString('vi-VN')} đ không gắn mã đơn trong danh sách. Ghi lại mã đơn trên chứng từ xuất kho.`,
      amount: pooled.material
    });
  }
  if (pooled.labour && !config.allocatePooledLabour) {
    issues.push({ level: 'warning', code: 'POOLED_LABOUR', message: `TK ${acc.labour} còn ${pooled.labour.toLocaleString('vi-VN')} đ không gắn mã đơn.`, amount: pooled.labour });
  }

  const orders: OrderCostResult[] = input.orders.map((order, index) => {
    const direct = directOf(order.contractCode);
    const openingWip = splitOpening(wip.get(order.contractCode) || 0, previousWipSplit(input.entries, order.contractCode, period.to));
    const allocated = { labour: labourShare[index], overhead: overheadShare[index] };
    const total: CostElements = {
      material: openingWip.material + direct.material,
      labour: openingWip.labour + direct.labour + allocated.labour,
      overhead: openingWip.overhead + direct.overhead + allocated.overhead
    };
    let wipEnd = zero();
    if (order.status === 'WIP') wipEnd = { ...total };
    else if (order.status === 'PARTIAL') {
      const done = Math.max(0, Number(order.completedQty) || 0);
      const left = Math.max(0, Number(order.wipQty) || 0);
      const pct = Math.min(100, Math.max(0, Number(order.wipPercent) || 0)) / 100;
      if (done + left > 0) {
        const share = (value: number, units: number) => Math.round((value * units) / (done + units || 1));
        wipEnd.material = share(total.material, left);
        if (config.wipMethod === 'EQUIVALENT') {
          wipEnd.labour = share(total.labour, left * pct);
          wipEnd.overhead = share(total.overhead, left * pct);
        }
      }
      // Thiếu một trong hai số thì công thức đẩy toàn bộ chi phí sang giá thành: chặn lập bút toán.
      if (!(done > 0) || !(left > 0)) {
        issues.push({
          level: 'error',
          code: 'PARTIAL_QTY',
          message: `Đơn ${order.contractCode} xong một phần: nhập cả số lượng xong và số lượng dở. Chưa xong sản phẩm nào thì chọn "Đang làm", xong hết thì chọn "Đã xong".`
        });
      }
    }
    const finished: CostElements = {
      material: total.material - wipEnd.material,
      labour: total.labour - wipEnd.labour,
      overhead: total.overhead - wipEnd.overhead
    };
    const finishedTotal = sum(finished);
    const qty = order.status === 'PARTIAL' ? Number(order.completedQty) || 0 : Number(order.completedQty) || 0;
    return {
      contractCode: order.contractCode,
      openingWip,
      direct,
      allocated,
      total,
      wipEnd,
      finished,
      finishedTotal,
      unitCost: qty > 0 && finishedTotal ? Math.round(finishedTotal / qty) : null,
      finishedAccount: order.finishedAccount,
      basisValue: weights[index],
      transfers: transfers[index]
    };
  });

  for (const order of orders) {
    for (const key of ['material', 'labour', 'overhead'] as const) {
      if (order.total[key] < 0 || order.wipEnd[key] < 0) {
        issues.push({ level: 'error', code: 'NEGATIVE', message: `Đơn ${order.contractCode}: chi phí âm, kiểm tra lại chứng từ.` });
        break;
      }
    }
  }

  return { period, orders, pooled, issues, lines: costingLines(orders, config) };
}

const ELEMENT_LABELS: Record<keyof CostElements, string> = { material: 'NVL', labour: 'nhân công', overhead: 'sản xuất chung' };

/** Bút toán kết chuyển: Nợ 154 / Có 621, 622, 627 theo đơn; Nợ 155 hoặc 632 / Có 154 phần hoàn thành. */
export function costingLines(orders: readonly OrderCostResult[], config: CostingConfig = DEFAULT_COSTING_CONFIG): StoredJournalLine[] {
  const acc = config.accounts;
  const lines: StoredJournalLine[] = [];
  for (const order of orders) {
    const parts = order.transfers || [
      { element: 'material', account: acc.material, amount: order.direct.material, pooled: false },
      { element: 'labour', account: acc.labour, amount: order.direct.labour, pooled: false },
      { element: 'labour', account: acc.labour, amount: order.allocated.labour, pooled: true },
      { element: 'overhead', account: acc.overhead, amount: order.direct.overhead, pooled: false },
      { element: 'overhead', account: acc.overhead, amount: order.allocated.overhead, pooled: true }
    ] satisfies CostTransfer[];
    const moved = parts.map(({ element, account, amount, pooled }): [string, number, string, string] => [
      account,
      amount,
      `${ELEMENT_LABELS[element]}${pooled ? ' phân bổ' : element === 'overhead' ? '' : ' trực tiếp'}`,
      pooled ? POOL_REF : ''
    ]);
    for (const [account, amount, label, ref] of moved) {
      const base = { contractCode: order.contractCode, ...(ref ? { ref } : {}) };
      if (amount > 0) {
        lines.push({ debitAccount: acc.wip, creditAccount: account, amount, ...base, note: `Kết chuyển chi phí ${label} đơn ${order.contractCode}` });
      } else if (amount < 0) {
        lines.push({ debitAccount: account, creditAccount: acc.wip, amount: -amount, ...base, note: `Giảm chi phí ${label} đơn ${order.contractCode}` });
      }
    }
    if (order.finishedTotal > 0) {
      lines.push({
        debitAccount: order.finishedAccount,
        creditAccount: acc.wip,
        amount: order.finishedTotal,
        contractCode: order.contractCode,
        note: order.finishedAccount === '155' ? `Nhập kho thành phẩm đơn ${order.contractCode}` : `Giá vốn đơn ${order.contractCode} (giao thẳng)`
      });
    }
  }
  return lines;
}

/** Bảng chi tiết lưu kèm chứng từ kết chuyển (đọc lại cho dở dang kỳ sau và lãi lỗ theo đơn). */
export function costingRecord(orders: readonly OrderCostResult[]): Array<Record<string, unknown>> {
  return orders.map((o) => ({
    contractCode: o.contractCode,
    finishedAccount: o.finishedAccount,
    material: o.finished.material,
    labour: o.finished.labour,
    overhead: o.finished.overhead,
    finishedTotal: o.finishedTotal,
    wipMaterial: o.wipEnd.material,
    wipLabour: o.wipEnd.labour,
    wipOverhead: o.wipEnd.overhead,
    unitCost: o.unitCost ?? 0
  }));
}

/** Mã đơn có chi phí sản xuất hoặc dở dang còn lại đến cuối kỳ (gợi ý danh sách đơn cần tính). */
export function contractsWithCost(ledger: GeneralLedger, to: string, config: CostingConfig = DEFAULT_COSTING_CONFIG): string[] {
  const acc = config.accounts;
  const codes = new Set<string>();
  for (const account of [acc.material, acc.labour, acc.overhead, acc.wip]) {
    for (const [code, value] of netByContract(ledger, account, to)) if (code && value) codes.add(code);
  }
  return [...codes].sort((a, b) => a.localeCompare(b));
}

/**
 * Giá thành thực tế của một đơn từ các chứng từ kết chuyển đã duyệt (phần hoàn thành, kể cả nhập kho 155).
 * Dùng cho "Lãi lỗ theo đơn": NVL, nhân công, chi phí chung lấy từ đây thay vì gõ tay.
 */
export function costedOrderCost(entries: readonly StoredJournalDoc[], contractCode: string): CostElements & { total: number; documents: string[] } {
  const out = { material: 0, labour: 0, overhead: 0, total: 0, documents: [] as string[] };
  const code = contractCode.trim();
  if (!code) return out;
  for (const entry of entries) {
    if (entry.status !== 'APPROVED' || (entry as { purpose?: string }).purpose !== COSTING_PURPOSE) continue;
    const rows = (entry as { costing?: unknown }).costing;
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      if (r.contractCode !== code) continue;
      out.material += Number(r.material) || 0;
      out.labour += Number(r.labour) || 0;
      out.overhead += Number(r.overhead) || 0;
      out.documents.push(String(entry.code || entry.id || ''));
    }
  }
  out.total = out.material + out.labour + out.overhead;
  return out;
}
