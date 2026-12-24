import type {
  ERPApprovalRequest,
  ExecutionPlan,
  OrderType,
  PlanMilestone,
  PriceCostLine,
  QuoteLineItem,
  SalesApprovalKind,
  SalesApprovalRoute,
  SalesApprovalSettings
} from '../types/erp';
import { approvalEntity } from './approvals';

export const DEFAULT_APPROVAL_THRESHOLD_VND = 200_000_000;
export const DEFAULT_SLA_WORKING_DAYS = 2;

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  SAN_PHAM_CU: 'Sản phẩm cũ',
  SAN_PHAM_MOI: 'Sản phẩm mới',
  NGHIEN_CUU_PHAT_TRIEN: 'Cần nghiên cứu phát triển',
  GIA_CONG_MOI: 'Đơn gia công (mới)',
  GIA_CONG_CU: 'Đơn gia công (cũ)',
  DON_PHAT_TRIEN: 'Đơn phát triển'
};

export const ROUTE_LABELS: Record<SalesApprovalRoute, string> = {
  TRUONG_PHONG_KD: 'Trưởng phòng KD',
  BAN_TONG_GIAM_DOC: 'Ban Tổng Giám đốc'
};

export const FEASIBILITY_LABELS: Record<string, string> = {
  NONE: 'Chưa trình duyệt nhận làm đơn',
  PENDING: 'Chờ duyệt nhận làm đơn',
  APPROVED: 'Đã duyệt nhận làm đơn',
  REJECTED: 'Trả lại — sửa rồi trình lại',
  HEAD_RETURNED: 'Trưởng phòng KD không đồng ý — sửa rồi trình lại'
};

type FeasibilityTicket = { status?: string; headReview?: { agree?: boolean } | null };

/** Đơn R&D: Trưởng phòng KD không đồng ý, phiếu còn chờ nhưng về lại Kinh doanh. */
function returnedByHead(approval: FeasibilityTicket | null | undefined): boolean {
  return Boolean(approval && approval.status === 'Chờ phê duyệt' && approval.headReview?.agree === false);
}

/**
 * Nhãn trên CRM.
 * `null`: đã đọc và phiếu không tồn tại → chưa trình.
 * `undefined`: danh sách chưa về, hoặc bị từ chối đọc → giữ trạng thái cơ hội, không kết luận chưa trình.
 */
export function feasibilityStatusLabel(
  status: string | undefined,
  approval?: FeasibilityTicket | null
): string {
  if (status === 'APPROVED' || approval?.status === 'Đã phê duyệt') return FEASIBILITY_LABELS.APPROVED;
  if (returnedByHead(approval)) return FEASIBILITY_LABELS.HEAD_RETURNED;
  if (approval?.status === 'Từ chối' || (status === 'REJECTED' && approval !== null)) return FEASIBILITY_LABELS.REJECTED;
  if (approval?.status === 'Chờ phê duyệt' || (status === 'PENDING' && approval !== null)) return FEASIBILITY_LABELS.PENDING;
  return FEASIBILITY_LABELS.NONE;
}

/** Nút trình lại chỉ hiện khi phiếu thật sự không còn, hoặc phiếu đã bị trả lại. */
export function canFileFeasibility(
  status: string | undefined,
  approval?: FeasibilityTicket | null
): boolean {
  if (returnedByHead(approval)) return true;
  if (status === 'APPROVED' || approval?.status === 'Đã phê duyệt' || approval?.status === 'Chờ phê duyệt') return false;
  if (approval === undefined && (status === 'PENDING' || status === 'REJECTED')) return false;
  return true;
}

/**
 * Phiếu đang hiện trên dòng CRM. Chỉ hai nguồn:
 * `live` — snapshot hiện tại: object = tài liệu, null = đã đọc và không còn, undefined = chưa có snapshot vòng này.
 * `pendingSubmit` — phiếu vừa ghi thành công, hiện ngay là chờ duyệt.
 * Tài liệu sống luôn thắng. Phiếu vừa trình thắng snapshot "không còn" cũ. Khi không còn cả hai thì là chưa trình.
 */
export function displayedFeasibilityApproval<T extends { status?: string }>(input: {
  live: T | null | undefined;
  pendingSubmit?: T | null;
}): T | null | undefined {
  if (input.live) return input.live;
  if (input.pendingSubmit) return input.pendingSubmit;
  if (input.live === null) return null;
  return undefined;
}

export const PLAN_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Kế hoạch nháp',
  PENDING: 'Chờ duyệt kế hoạch',
  APPROVED: 'Đã duyệt kế hoạch',
  REJECTED: 'Kế hoạch bị trả lại'
};

export function isSalesProcessKind(kind: unknown): kind is SalesApprovalKind {
  return kind === 'FEASIBILITY' || kind === 'PRICE_SHEET' || kind === 'EXECUTION_PLAN';
}

export function orderTypesForEntity(entity: string | undefined): OrderType[] {
  if (entity === 'MVN') return ['GIA_CONG_MOI', 'GIA_CONG_CU', 'DON_PHAT_TRIEN'];
  if (entity === 'ALL') {
    return [
      'SAN_PHAM_CU',
      'SAN_PHAM_MOI',
      'NGHIEN_CUU_PHAT_TRIEN',
      'GIA_CONG_MOI',
      'GIA_CONG_CU',
      'DON_PHAT_TRIEN'
    ];
  }
  return ['SAN_PHAM_CU', 'SAN_PHAM_MOI', 'NGHIEN_CUU_PHAT_TRIEN'];
}

export function orderTypeLabel(value: string | undefined): string {
  if (!value) return 'Chưa phân loại';
  return ORDER_TYPE_LABELS[value as OrderType] || 'Chưa phân loại';
}

/** Sản phẩm cũ / đơn gia công cũ: dưới ngưỡng thì bỏ cổng nhận đơn. Tuyến duyệt vẫn theo số tiền. */
export function isLegacyProduct(orderType: string | undefined): boolean {
  return orderType === 'SAN_PHAM_CU' || orderType === 'GIA_CONG_CU';
}

export function salesSettingsDocId(entity: string): string {
  const legal = entity === 'MVN' || entity === 'MSG' ? entity : 'MIG';
  return `sales-approval-${legal}`;
}

export function resolveSalesSettings(
  docs: Array<Pick<SalesApprovalSettings, 'entity' | 'amountThresholdVnd' | 'slaWorkingDays'>> | undefined,
  entity: string | undefined
): { amountThresholdVnd: number; slaWorkingDays: number } {
  const legal = entity === 'MVN' || entity === 'MSG' ? entity : 'MIG';
  const found = (docs || []).find((item) => item.entity === legal);
  const threshold = found?.amountThresholdVnd;
  const sla = found?.slaWorkingDays;
  return {
    amountThresholdVnd:
      typeof threshold === 'number' && threshold >= 0 ? threshold : DEFAULT_APPROVAL_THRESHOLD_VND,
    slaWorkingDays: typeof sla === 'number' && sla >= 1 ? Math.min(30, Math.floor(sla)) : DEFAULT_SLA_WORKING_DAYS
  };
}

/** Dưới ngưỡng: Trưởng phòng KD. Từ ngưỡng trở lên: Ban Tổng Giám đốc. Mọi loại đơn. */
export function routeForAmount(
  amountVnd: number,
  _orderType: string | undefined,
  thresholdVnd: number
): SalesApprovalRoute {
  const amount = Number.isFinite(amountVnd) ? amountVnd : 0;
  const threshold = Number.isFinite(thresholdVnd) ? thresholdVnd : DEFAULT_APPROVAL_THRESHOLD_VND;
  if (amount < threshold) return 'TRUONG_PHONG_KD';
  return 'BAN_TONG_GIAM_DOC';
}

/**
 * Duyệt nhận làm đơn (lưu đồ v4), chỉ theo giá trị và pháp nhân.
 * MVN dưới ngưỡng: Trưởng phòng KH-SX-KD. Từ ngưỡng: Ban TGĐ.
 * MIG và MSG không có Trưởng phòng KD nên Ban TGĐ duyệt mọi giá trị.
 */
export function feasibilityRoute(
  entity: string | undefined,
  amountVnd: number,
  thresholdVnd: number
): SalesApprovalRoute {
  if (entity === 'MVN') return routeForAmount(amountVnd, undefined, thresholdVnd);
  return 'BAN_TONG_GIAM_DOC';
}

export function feasibilityRouteLabel(route: SalesApprovalRoute | undefined, entity?: string): string {
  if (route === 'TRUONG_PHONG_KD' && entity === 'MVN') return 'Trưởng phòng KH-SX-KD';
  if (route && route in ROUTE_LABELS) return ROUTE_LABELS[route];
  return '';
}

export type QuotationGate =
  | { ok: true; bypass: boolean }
  | { ok: false; bypass: false; message: string };

export function quotationGate(
  lead: { feasibilityStatus?: string; orderType?: string; estimatedValue?: number },
  thresholdVnd: number,
  approval?: { status?: string } | null
): QuotationGate {
  if (lead.feasibilityStatus === 'APPROVED') return { ok: true, bypass: false };
  if (lead.feasibilityStatus === 'PENDING') {
    if (approval === null || (approval && approval.status !== 'Chờ phê duyệt' && approval.status !== 'Đã phê duyệt')) {
      return {
        ok: false,
        bypass: false,
        message: 'Chưa trình duyệt nhận làm đơn. Trình duyệt trước khi lập báo giá.'
      };
    }
    return { ok: false, bypass: false, message: 'Đơn đang chờ duyệt nhận làm đơn.' };
  }
  if (lead.feasibilityStatus === 'REJECTED') {
    return {
      ok: false,
      bypass: false,
      message: 'Duyệt nhận làm đơn đã bị trả lại. Sửa nội dung và trình lại trước khi lập báo giá.'
    };
  }
  const amount = lead.estimatedValue || 0;
  if (isLegacyProduct(lead.orderType) && amount < thresholdVnd) return { ok: true, bypass: true };
  return {
    ok: false,
    bypass: false,
    message:
      'Cần được duyệt nhận làm đơn trước khi lập báo giá. Chỉ đơn sản phẩm cũ dưới ngưỡng được bỏ qua cổng này.'
  };
}

export function priceSheetTotals(lines: PriceCostLine[]): {
  costTotal: number;
  sellingTotal: number;
  marginPercent: number;
} {
  const costTotal = lines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.costUnit) || 0), 0);
  const sellingTotal = lines.reduce(
    (sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.sellUnit) || 0),
    0
  );
  const marginPercent =
    sellingTotal > 0 ? Math.round(((sellingTotal - costTotal) / sellingTotal) * 1000) / 10 : 0;
  return { costTotal, sellingTotal, marginPercent };
}

/** Cộng ngày làm việc theo lịch Việt Nam (thứ Hai–thứ Sáu). */
export function addWorkingDays(from: Date, workingDays: number): Date {
  const days = Math.max(1, Math.floor(workingDays) || DEFAULT_SLA_WORKING_DAYS);
  const cursor = new Date(from.getTime());
  let added = 0;
  while (added < days) {
    cursor.setTime(cursor.getTime() + 24 * 60 * 60 * 1000);
    const vn = new Date(cursor.getTime() + VN_OFFSET_MS);
    const weekday = vn.getUTCDay();
    if (weekday !== 0 && weekday !== 6) added += 1;
  }
  return cursor;
}

export function isApprovalOverdue(
  item: { status?: string; dueAt?: string },
  now: Date = new Date()
): boolean {
  if (item.status !== 'Chờ phê duyệt' || !item.dueAt) return false;
  const due = new Date(item.dueAt);
  if (Number.isNaN(due.getTime())) return false;
  return now.getTime() > due.getTime();
}

export function formatDueVi(iso: string | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(date);
}

export function planKindForEntity(entity: string | undefined): 'THUC_HIEN' | 'SAN_XUAT' {
  return entity === 'MVN' ? 'SAN_XUAT' : 'THUC_HIEN';
}

export function planTitleForEntity(entity: string | undefined): string {
  return entity === 'MVN' ? 'Duyệt kế hoạch sản xuất' : 'Duyệt kế hoạch thực hiện';
}

/**
 * Lưu đồ V10.03 bước IV → V: chỉ hợp đồng Ban TGĐ đã duyệt (approvalStatus APPROVED) mới lập/trình kế hoạch.
 * Chữ ký Bên B hay trạng thái hiệu lực không thay được bước duyệt. Xem src/utils/contractGates.ts.
 */
export function contractReadyForPlan(contract: {
  status?: string;
  approvalStatus?: string;
  partyBSignature?: { signed?: boolean };
}): boolean {
  return contract.approvalStatus === 'APPROVED';
}

export function buildSalesApproval(params: {
  id: string;
  title: string;
  dept: string;
  requester: string;
  requesterUid?: string;
  createdByUid?: string;
  entity?: string;
  sourceType: string;
  sourceId: string;
  moduleCode: string;
  kind: SalesApprovalKind;
  amountVnd: number;
  orderType?: OrderType;
  thresholdVnd: number;
  slaWorkingDays: number;
  brief?: string;
  priceLines?: PriceCostLine[];
  quoteItems?: QuoteLineItem[];
  milestones?: PlanMilestone[];
  reworkCount?: number;
  now?: Date;
}): ERPApprovalRequest {
  const totals = params.priceLines ? priceSheetTotals(params.priceLines) : undefined;
  const dueAt = addWorkingDays(params.now || new Date(), params.slaWorkingDays).toISOString();
  return {
    id: params.id,
    title: params.title,
    dept: params.dept,
    requester: params.requester,
    requesterUid: params.requesterUid,
    createdByUid: params.createdByUid,
    entity: approvalEntity(params.entity),
    status: 'Chờ phê duyệt',
    createdAt: new Date().toLocaleDateString('vi-VN'),
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    moduleCode: params.moduleCode,
    kind: params.kind,
    amountVnd: Math.max(0, Math.round(params.amountVnd || 0)),
    orderType: params.orderType,
    routeTo:
      params.kind === 'FEASIBILITY'
        ? feasibilityRoute(params.entity, params.amountVnd || 0, params.thresholdVnd)
        : routeForAmount(params.amountVnd || 0, params.orderType, params.thresholdVnd),
    dueAt,
    reworkCount: params.reworkCount ?? 0,
    brief: params.brief?.trim() || undefined,
    priceLines: params.priceLines,
    quoteItems: params.quoteItems,
    marginPercent: totals?.marginPercent,
    costTotal: totals ? Math.round(totals.costTotal) : undefined,
    sellingTotal: totals?.sellingTotal,
    milestones: params.milestones,
    // Tờ trình mới chưa có xác nhận của Kế toán (ghi đè xác nhận cũ nếu trùng mã phiếu).
    financeConfirm: null,
    // Duyệt nhận làm đơn: chưa có đánh giá của Trưởng phòng KD (đơn R&D). Ghi null vì lưu kiểu merge.
    ...(params.kind === 'FEASIBILITY' ? { headReview: null } : {}),
    updatedAt: new Date().toISOString()
  };
}

export function resubmitSalesApproval(
  existing: ERPApprovalRequest,
  patch: Partial<ERPApprovalRequest> & { amountVnd: number; orderType?: OrderType },
  settings: { amountThresholdVnd: number; slaWorkingDays: number },
  now: Date = new Date()
): ERPApprovalRequest {
  const priceLines = patch.priceLines || existing.priceLines;
  const totals = priceLines ? priceSheetTotals(priceLines) : undefined;
  const orderType = patch.orderType || existing.orderType;
  return {
    ...existing,
    ...patch,
    // Trình lại: Kế toán phải xác nhận giá bán lại. Ghi null vì lưu kiểu merge (firestore.rules buộc null).
    financeConfirm: null,
    // Trình lại: Trưởng phòng KD đánh giá lại (đơn R&D).
    ...(existing.kind === 'FEASIBILITY' ? { headReview: null } : {}),
    orderType,
    priceLines,
    milestones: patch.milestones || existing.milestones,
    amountVnd: Math.max(0, Math.round(patch.amountVnd || 0)),
    marginPercent: totals?.marginPercent ?? existing.marginPercent,
    costTotal: totals ? Math.round(totals.costTotal) : existing.costTotal,
    sellingTotal: totals?.sellingTotal ?? existing.sellingTotal,
    status: 'Chờ phê duyệt',
    routeTo:
      existing.kind === 'FEASIBILITY'
        ? feasibilityRoute(existing.entity, patch.amountVnd || 0, settings.amountThresholdVnd)
        : routeForAmount(patch.amountVnd || 0, orderType, settings.amountThresholdVnd),
    dueAt: addWorkingDays(now, settings.slaWorkingDays).toISOString(),
    reworkCount: (existing.reworkCount || 0) + 1,
    updatedAt: now.toISOString()
  };
}

export function buildExecutionPlan(params: {
  id: string;
  code: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  title: string;
  contractId?: string;
  contractCode?: string;
  opportunityId?: string;
  projectCode?: string;
  milestones: PlanMilestone[];
  status: ExecutionPlan['status'];
  amountVnd: number;
  orderType?: OrderType;
  thresholdVnd: number;
  requesterUid?: string;
  createdByUid?: string;
  approvalId?: string;
  rejectReason?: string;
}): ExecutionPlan {
  return {
    id: params.id,
    code: params.code,
    entity: params.entity,
    title: params.title,
    planKind: planKindForEntity(params.entity),
    opportunityId: params.opportunityId,
    contractId: params.contractId,
    contractCode: params.contractCode,
    projectCode: params.projectCode,
    milestones: params.milestones,
    status: params.status,
    approvalId: params.approvalId,
    routeTo: routeForAmount(params.amountVnd, params.orderType, params.thresholdVnd),
    amountVnd: Math.max(0, Math.round(params.amountVnd || 0)),
    orderType: params.orderType,
    requesterUid: params.requesterUid,
    createdByUid: params.createdByUid,
    rejectReason: params.rejectReason,
    updatedAt: new Date().toISOString()
  };
}
