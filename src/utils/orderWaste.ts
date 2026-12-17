/**
 * Lưu đồ V10.03 giai đoạn VII: tính hao phí hàng lỗi; giai đoạn VIII.1: chỉ giao khách lô đã được
 * Kinh doanh và Ban Công nghệ nghiệm thu nội bộ. Dữ liệu BOM / phiếu bàn giao do hàm máy chủ ghi (erp_order_flow).
 */

export interface FlowBomLine {
  id: string;
  itemCode: string;
  description: string;
  unit: string;
  quantity: number;
  unitCost: number | null;
}

export interface FlowBomVersion {
  version: number;
  lockedAt: string;
  lockedBy: string;
  total: number;
  orderQuantity: number;
  lines: FlowBomLine[];
  reopenReason?: string;
  ecnId?: string;
}

export interface FlowHistory {
  at: string;
  by: string;
  byUid: string;
  action: string;
  note?: string;
}

export interface FlowBom {
  id: string;
  kind: 'BOM';
  entity: string;
  contractId: string;
  contractCode: string;
  version: number;
  status: 'DRAFT' | 'LOCKED';
  lines: FlowBomLine[];
  orderQuantity: number;
  total: number;
  lockedBy: string;
  lockedByUid: string;
  lockedAt: string;
  reopenReason?: string;
  reopenedBy?: string;
  reopenedAt?: string;
  ecnId?: string;
  versions?: FlowBomVersion[];
  history?: FlowHistory[];
  updatedAt: string;
}

export interface FlowStamp {
  by: string;
  byUid: string;
  at: string;
  note: string;
}

export interface FlowHandover {
  id: string;
  kind: 'HANDOVER';
  type: 'SX_KD' | 'RD_TRANSFER';
  entity: string;
  contractId: string;
  contractCode: string;
  planId: string;
  product: string;
  documents: Array<{ name: string; link: string }>;
  lotIds: string[];
  quantityPassed: number;
  quantityFailed: number;
  designVersion: string;
  toDept: string;
  fromDept: string;
  note: string;
  status: 'SENT' | 'RECEIVED' | 'ACCEPTED' | 'RETURNED';
  sentBy: string;
  sentByUid: string;
  sentAt: string;
  receivedBy: string;
  receivedByUid: string;
  receivedAt: string;
  returnReason: string;
  acceptSales?: FlowStamp | null;
  acceptTech?: FlowStamp | null;
  history?: FlowHistory[];
  updatedAt: string;
}

export interface FlowRdProgress {
  id: string;
  kind: 'RD_PROGRESS';
  entity: string;
  planId: string;
  contractId: string;
  steps: Record<string, { status: string; note: string; by: string; byUid: string; at: string }>;
  updatedAt: string;
}

export interface OrderFlowState {
  bom: FlowBom | null;
  handovers: FlowHandover[];
  progress: FlowRdProgress[];
}

export function splitFlowDocs(docs: Array<Record<string, unknown>>): OrderFlowState {
  const bom = (docs.find((d) => d.kind === 'BOM') as FlowBom | undefined) || null;
  const handovers = docs
    .filter((d) => d.kind === 'HANDOVER')
    .map((d) => d as unknown as FlowHandover)
    .sort((a, b) => (b.sentAt || '').localeCompare(a.sentAt || ''));
  const progress = docs.filter((d) => d.kind === 'RD_PROGRESS').map((d) => d as unknown as FlowRdProgress);
  return { bom, handovers, progress };
}

export const BOM_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Nháp, chưa chốt',
  LOCKED: 'Đã chốt'
};

export const HANDOVER_STATUS_LABELS: Record<string, string> = {
  SENT: 'Đã gửi, chờ bên nhận xác nhận',
  RECEIVED: 'Đã nhận, chờ nghiệm thu nội bộ',
  ACCEPTED: 'Đã nghiệm thu nội bộ',
  RETURNED: 'Bị trả lại'
};

export const RD_TRANSFER_STATUS_LABELS: Record<string, string> = {
  SENT: 'Đã gửi, chờ đơn vị nhận xác nhận',
  RECEIVED: 'Đơn vị nhận đã xác nhận',
  RETURNED: 'Bị trả lại'
};

// ---- Hao phí hàng lỗi ----

export interface WasteView {
  accepted: number;
  rejected: number;
  total: number;
  /** % lỗi trên tổng sản xuất, 1 chữ số thập phân. */
  ratePercent: number;
  /** Giá vốn một sản phẩm theo BOM đã chốt; null khi chưa có. */
  unitCost: number | null;
  /** Giá trị hao phí = số lỗi × giá vốn một sản phẩm; null khi chưa có giá vốn. */
  value: number | null;
  costNote: string;
}

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/** Giá vốn một sản phẩm = tổng BOM đã chốt ÷ số lượng đặt hàng ghi trên BOM. */
export function bomUnitCost(bom: Pick<FlowBom, 'status' | 'total' | 'orderQuantity'> | null | undefined): number | null {
  if (!bom || bom.status !== 'LOCKED') return null;
  const total = count(bom.total);
  const qty = count(bom.orderQuantity);
  if (!total || !qty) return null;
  return total / qty;
}

export function defectWaste(
  lots: Array<{ quantityAccepted?: number; quantityRejected?: number }>,
  bom: Pick<FlowBom, 'status' | 'total' | 'orderQuantity'> | null | undefined
): WasteView {
  const accepted = lots.reduce((sum, lot) => sum + count(lot.quantityAccepted), 0);
  const rejected = lots.reduce((sum, lot) => sum + count(lot.quantityRejected), 0);
  const total = accepted + rejected;
  const ratePercent = total > 0 ? Math.round((rejected / total) * 1000) / 10 : 0;
  const unitCost = bomUnitCost(bom);
  const value = unitCost === null ? null : Math.round(unitCost * rejected);
  const costNote = !bom
    ? 'Chưa có BOM nên chưa tính được giá trị hao phí.'
    : bom.status !== 'LOCKED'
      ? 'BOM chưa chốt nên chưa tính giá trị hao phí.'
      : unitCost === null
        ? 'BOM đã chốt nhưng thiếu đơn giá hoặc số lượng đặt.'
        : 'Giá vốn một sản phẩm = tổng BOM đã chốt ÷ số lượng đặt.';
  return { accepted, rejected, total, ratePercent, unitCost, value, costNote };
}

// ---- Giao khách sau nghiệm thu nội bộ ----

/** Lô đã nằm trong phiếu bàn giao SX/CN → KD đã được hai bên nghiệm thu. */
export function internallyAcceptedLotIds(handovers: FlowHandover[]): Set<string> {
  const ids = new Set<string>();
  handovers.forEach((h) => {
    if (h.type === 'SX_KD' && h.status === 'ACCEPTED') (h.lotIds || []).forEach((id) => ids.add(id));
  });
  return ids;
}

export const SHIP_NEEDS_INTERNAL_ACCEPTANCE =
  'Lô phải được bàn giao sang Kinh doanh và được Kinh doanh cùng Ban Công nghệ nghiệm thu nội bộ rồi mới tạo lô hàng giao khách.';

/** Ô tài liệu bàn giao: mỗi dòng "Tên | link" (link không bắt buộc). */
export function parseDocLines(text: string): Array<{ name: string; link: string }> {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, ...rest] = line.split('|');
      return { name: (name || '').trim(), link: rest.join('|').trim() };
    });
}
