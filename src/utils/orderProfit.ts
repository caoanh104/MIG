/**
 * Lãi lỗ đơn hàng: MỘT nguồn chuẩn cho cả "4. Lãi lỗ theo đơn" (OrderFulfillmentPanel) và KD07 (SalesLifecycleManager).
 *
 * Trước đây có hai cách tính chạy song song:
 *  - KD07: doanh thu = giá trị hợp đồng; chi phí = BOM (danh mục hoặc sửa tay) + mọi phiếu chi đã duyệt có mã hợp đồng
 *    + 4 ô chi phí nhập tay (phần mềm, triển khai, thưởng/hoa hồng, dự phòng bảo hành). Tổng danh mục và từng thẻ dự án
 *    còn tính BOM khác nhau.
 *  - erp_order_pnl: kế hoạch từ tờ trình giá đã duyệt (doanh thu, giá vốn); thực tế: doanh thu = tiền thu đã xác nhận,
 *    chi phí = 5 ô Kế toán nhập (vật tư, nhân công, chung, logistics, hải quan); Kế toán trưởng khóa.
 *
 * Nguồn chuẩn: erp_order_pnl (giá kế hoạch do Ban TGĐ duyệt qua tờ trình giá, số thực tế do Kế toán nhập và Kế toán
 * trưởng khóa — đúng lưu đồ V10.03 giai đoạn IX: P.TCKT phân bổ chi phí, tính giá). KD07 đọc từ đây khi đơn đã có bảng
 * lãi lỗ; chỉ khi chưa có mới hiện "ước tính dự án" theo công thức KD07 (tính một lần, dùng chung cho tổng và từng thẻ).
 *
 * Thêm dòng chi phí R&D: phiếu chi đã duyệt ghi Nợ TK 242 (nhóm "Chi phí R&D / Khuôn mẫu") gắn mã hợp đồng. Rules của
 * erp_order_pnl khóa danh sách trường nên dòng này KHÔNG lưu vào bảng lãi lỗ: tính trực tiếp từ sổ phía trình duyệt mỗi
 * lần mở, cộng vào chi phí thực tế (kể cả khi bảng đã khóa, có ghi chú).
 *
 * Phiếu chi tạm ứng (Nợ TK 141) không phải chi phí: chỉ thành chi phí khi quyết toán (Nợ chi phí / Có 141). Cả hai cách
 * tính đều bỏ phiếu Nợ 141.
 */
import { bomIsComplete, bomTotal, type ProjectBomLine } from './projectBom';
import type { OrderPnl } from './orderFulfillment';

export const RD_CATEGORY = 'Chi phí R&D / Khuôn mẫu';
export const RD_ACCOUNT = '242';
export const ADVANCE_ACCOUNT = '141';

export interface LedgerCostEntry {
  id?: string;
  code?: string;
  contractCode?: string;
  category?: string;
  amount?: number;
  status?: string;
  debitAccount?: string;
  creditAccount?: string;
  voucherKind?: string;
  kind?: string;
}

export interface BookedCosts {
  /** Mọi chi phí đã duyệt/đã chi gắn mã hợp đồng, kể cả R&D, trừ tạm ứng. */
  total: number;
  /** Phần ghi Nợ TK 242 (chi phí R&D / khuôn mẫu). */
  rd242: number;
  /** Phiếu Nợ TK 141 (tạm ứng) gắn hợp đồng: không tính chi phí, chỉ để đối chiếu. */
  advances: number;
  rdEntries: Array<{ code: string; amount: number }>;
}

function isBooked(status: string | undefined): boolean {
  return status === 'APPROVED' || status === 'PAID';
}

function isCatalogue(entry: LedgerCostEntry): boolean {
  const id = entry.id || '';
  return (
    entry.kind === 'BANK_CATALOGUE' ||
    entry.kind === 'CHART_CATALOGUE' ||
    entry.kind === 'GENERAL_JOURNAL' ||
    entry.kind === 'OPENING_BALANCE' ||
    entry.kind === 'E_INVOICE' ||
    entry.kind === 'E_INVOICE_CONFIG' ||
    id.startsWith('einv-') ||
    id.startsWith('einvoice-config-') ||
    id.startsWith('gj-') ||
    id.startsWith('opening-balance-') ||
    entry.voucherKind === 'BANK_CATALOGUE' ||
    id.startsWith('bank-catalogue-') ||
    id.startsWith('chart-catalogue-')
  );
}

export function isRdCost(entry: Pick<LedgerCostEntry, 'debitAccount' | 'category'>): boolean {
  if (entry.debitAccount) return entry.debitAccount === RD_ACCOUNT;
  return entry.category === RD_CATEGORY;
}

export function bookedContractCosts(entries: readonly LedgerCostEntry[], contractCode: string | undefined): BookedCosts {
  const code = (contractCode || '').trim();
  const out: BookedCosts = { total: 0, rd242: 0, advances: 0, rdEntries: [] };
  if (!code) return out;
  for (const entry of entries) {
    if ((entry.contractCode || '').trim() !== code) continue;
    if (!isBooked(entry.status) || entry.voucherKind === 'PHIEU_THU' || isCatalogue(entry)) continue;
    const amount = Math.max(0, Math.round(Number(entry.amount) || 0));
    if (!amount) continue;
    if (entry.debitAccount === ADVANCE_ACCOUNT) {
      out.advances += amount;
      continue;
    }
    out.total += amount;
    if (isRdCost(entry)) {
      out.rd242 += amount;
      out.rdEntries.push({ code: entry.code || entry.id || '', amount });
    }
  }
  return out;
}

export interface OrderPnlFigures {
  plannedRevenue: number;
  plannedCost: number;
  plannedMargin: number;
  plannedMarginPercent: number;
  actualRevenue: number;
  /** 5 ô Kế toán nhập (đã lưu trong erp_order_pnl). */
  storedActualCost: number;
  /** Chi phí R&D (TK 242) tính từ sổ, không lưu trong bảng. */
  rdCost: number;
  actualCost: number;
  actualMargin: number;
  actualMarginPercent: number;
  revenueVariance: number;
  costVariance: number;
  marginVariance: number;
  locked: boolean;
  /** Đã có chi phí thực tế nào chưa (5 ô hoặc R&D). */
  hasActualCost: boolean;
}

function percent(margin: number, base: number): number {
  return base > 0 ? Math.round((margin / base) * 1000) / 10 : 0;
}

/** Số liệu bảng lãi lỗ theo đơn. Bảng chưa khóa lấy doanh thu thực tế từ phiếu thu đã xác nhận. */
export function orderPnlFigures(
  pnl: Pick<OrderPnl, 'plannedRevenue' | 'plannedCost' | 'actualRevenue' | 'materials' | 'labour' | 'overhead' | 'logistics' | 'customsFees' | 'locked'>,
  input: { confirmedRevenue: number; rdCost: number }
): OrderPnlFigures {
  const actualRevenue = pnl.locked ? pnl.actualRevenue : Math.max(0, Math.round(input.confirmedRevenue || 0));
  const storedActualCost = pnl.materials + pnl.labour + pnl.overhead + pnl.logistics + pnl.customsFees;
  const rdCost = Math.max(0, Math.round(input.rdCost || 0));
  const actualCost = storedActualCost + rdCost;
  const plannedMargin = pnl.plannedRevenue - pnl.plannedCost;
  const actualMargin = actualRevenue - actualCost;
  return {
    plannedRevenue: pnl.plannedRevenue,
    plannedCost: pnl.plannedCost,
    plannedMargin,
    plannedMarginPercent: percent(plannedMargin, pnl.plannedRevenue),
    actualRevenue,
    storedActualCost,
    rdCost,
    actualCost,
    actualMargin,
    actualMarginPercent: percent(actualMargin, actualRevenue),
    revenueVariance: actualRevenue - pnl.plannedRevenue,
    costVariance: actualCost - pnl.plannedCost,
    marginVariance: actualMargin - plannedMargin,
    locked: Boolean(pnl.locked),
    hasActualCost: actualCost > 0
  };
}

export interface ProjectFinancialsLike {
  contractValue: number;
  collectedAmount: number;
  hardwareBomCost: number;
  softwareCloudCost: number;
  deploymentLaborCost: number;
  commissionAndBonusCost: number;
  warrantyReserveCost: number;
}

export interface ProjectEstimate {
  bomLines: ProjectBomLine[];
  costReady: boolean;
  bomValue: number;
  /** Phiếu chi đã duyệt gắn mã hợp đồng (trừ tạm ứng Nợ 141), gồm cả R&D. */
  projectExpenseTotal: number;
  rdCost: number;
  extraCost: number;
  totalCost: number;
  netProfit: number;
  profitMargin: string;
}

/**
 * Ước tính lãi lỗ dự án KD07 khi đơn chưa có bảng lãi lỗ. Công thức của thẻ dự án KD07 (bản đầy đủ hơn), dùng chung
 * cho cả tổng danh mục: BOM sửa tay > BOM danh mục > giá vốn đã lưu khi danh mục làm dự án lỗ vô lý.
 */
export function projectEstimate(input: {
  fin: ProjectFinancialsLike;
  explicitBom: ProjectBomLine[];
  catalogBom: ProjectBomLine[];
  booked: BookedCosts;
}): ProjectEstimate {
  const { fin, explicitBom, catalogBom, booked } = input;
  const storedBom = fin.hardwareBomCost || 0;
  const extraCost =
    (fin.softwareCloudCost || 0) +
    (fin.deploymentLaborCost || 0) +
    (fin.commissionAndBonusCost || 0) +
    (fin.warrantyReserveCost || 0);
  const catalogWouldLoseMoney =
    bomIsComplete(catalogBom) &&
    fin.contractValue - bomTotal(catalogBom) - extraCost < 0 &&
    storedBom > 0 &&
    fin.contractValue - storedBom - extraCost >= 0;
  const bomLines: ProjectBomLine[] = explicitBom.length ? explicitBom : catalogWouldLoseMoney ? [] : catalogBom;
  const costReady = explicitBom.length
    ? bomIsComplete(explicitBom)
    : catalogWouldLoseMoney
    ? storedBom > 0
    : bomIsComplete(bomLines);
  const bomValue = explicitBom.length
    ? bomTotal(explicitBom)
    : catalogWouldLoseMoney
    ? storedBom
    : costReady
    ? bomTotal(bomLines)
    : 0;
  const totalCost = bomValue + booked.total + extraCost;
  const netProfit = costReady ? fin.contractValue - totalCost : 0;
  const profitMargin = costReady && fin.contractValue > 0 ? ((netProfit / fin.contractValue) * 100).toFixed(1) : '—';
  return {
    bomLines,
    costReady,
    bomValue,
    projectExpenseTotal: booked.total,
    rdCost: booked.rd242,
    extraCost,
    totalCost,
    netProfit,
    profitMargin
  };
}

export type ProfitBasis = 'LOCKED' | 'ACTUAL_SO_FAR' | 'PLANNED' | 'ESTIMATE' | 'NOT_READY';

export const PROFIT_BASIS_LABELS: Record<ProfitBasis, string> = {
  LOCKED: 'Theo bảng lãi lỗ đơn đã khóa (Kế toán)',
  ACTUAL_SO_FAR: 'Theo bảng lãi lỗ đơn, số thực tế tạm tính (chưa khóa)',
  PLANNED: 'Theo bảng lãi lỗ đơn, số kế hoạch (chưa có chi phí thực tế)',
  ESTIMATE: 'Ước tính dự án KD07 (đơn chưa có bảng lãi lỗ)',
  NOT_READY: 'Chưa tính được (thiếu giá vốn)'
};

export interface CanonicalProfit {
  basis: ProfitBasis;
  revenue: number;
  cost: number;
  margin: number;
  marginPercent: string;
  rdCost: number;
  /** Có bảng erp_order_pnl cho đơn này (nguồn chuẩn). */
  fromOrderPnl: boolean;
}

/** Con số lãi lỗ hiển thị: bảng lãi lỗ đơn nếu có, nếu không thì ước tính KD07. */
export function canonicalProfit(input: {
  pnl?: Pick<OrderPnl, 'plannedRevenue' | 'plannedCost' | 'actualRevenue' | 'materials' | 'labour' | 'overhead' | 'logistics' | 'customsFees' | 'locked'> | null;
  confirmedRevenue: number;
  estimate: ProjectEstimate;
  contractValue: number;
}): CanonicalProfit {
  const { pnl, estimate } = input;
  if (pnl) {
    const f = orderPnlFigures(pnl, { confirmedRevenue: input.confirmedRevenue, rdCost: estimate.rdCost });
    if (f.locked || f.hasActualCost) {
      return {
        basis: f.locked ? 'LOCKED' : 'ACTUAL_SO_FAR',
        revenue: f.actualRevenue,
        cost: f.actualCost,
        margin: f.actualMargin,
        marginPercent: f.actualRevenue > 0 ? f.actualMarginPercent.toFixed(1) : '—',
        rdCost: f.rdCost,
        fromOrderPnl: true
      };
    }
    return {
      basis: 'PLANNED',
      revenue: f.plannedRevenue,
      cost: f.plannedCost,
      margin: f.plannedMargin,
      marginPercent: f.plannedRevenue > 0 ? f.plannedMarginPercent.toFixed(1) : '—',
      rdCost: f.rdCost,
      fromOrderPnl: true
    };
  }
  if (!estimate.costReady) {
    return {
      basis: 'NOT_READY',
      revenue: input.contractValue,
      cost: 0,
      margin: 0,
      marginPercent: '—',
      rdCost: estimate.rdCost,
      fromOrderPnl: false
    };
  }
  return {
    basis: 'ESTIMATE',
    revenue: input.contractValue,
    cost: estimate.totalCost,
    margin: estimate.netProfit,
    marginPercent: estimate.profitMargin,
    rdCost: estimate.rdCost,
    fromOrderPnl: false
  };
}

/** Bảng lãi lỗ của hợp đồng: một hợp đồng có thể có nhiều kế hoạch; lấy bảng đã khóa, rồi bảng cập nhật sau cùng. */
export function pnlForContract<T extends Pick<OrderPnl, 'contractId' | 'locked' | 'updatedAt'>>(
  pnls: readonly T[],
  contractId: string | undefined
): T | null {
  if (!contractId) return null;
  const rows = pnls.filter((p) => p.contractId === contractId);
  if (!rows.length) return null;
  rows.sort((a, b) => Number(b.locked) - Number(a.locked) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  return rows[0];
}
