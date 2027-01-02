import type { ERPUserAccount, OrderType } from '../types/erp';
import { financeDutyOf, isAccountActive, isDeptHeadOf, isExecutiveUser } from './dutyRoles';
import { isConfirmedReceipt, type ReceiptStatus } from './financeReceipt';
import { isLegacyProduct } from './salesProcess';
import { effectiveShipmentKind, isShipmentKind, type ShipmentKind } from './shipmentKind';
import { incotermBookingRequired, needsIncotermBooking } from './shipmentTradeTerms';
import { isDeptMember } from './extraDepartments';
import type { SampleCustomerConfirm } from './sampleConfirm';

export const ORDER_ATTACHMENT_LIMIT = 12;
export const ORDER_MAX_ATTACHMENT_BYTES = 30 * 1024 * 1024;

export const ORDER_ATTACHMENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
] as const;

const ID_RE = /^[A-Za-z0-9_-]{4,128}$/;
const PATH_RE = /^mig-orders\/(MIG|MVN|MSG)\/[A-Za-z0-9_-]{4,128}\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_.-]{8,160}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ORDER_TYPES: OrderType[] = [
  'SAN_PHAM_CU',
  'SAN_PHAM_MOI',
  'NGHIEN_CUU_PHAT_TRIEN',
  'GIA_CONG_MOI',
  'GIA_CONG_CU',
  'DON_PHAT_TRIEN'
];

export const INCOTERMS = ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'] as const;
export type Incoterm = (typeof INCOTERMS)[number];

export type SampleStatus = 'SKIPPED' | 'OPEN' | 'MADE' | 'QA_PASS' | 'REDO' | 'PASSED' | 'FAILED';
export type QaResult = '' | 'PASS' | 'FAIL' | 'REDO';
export type CustomerDecision = '' | 'APPROVED' | 'REJECTED';
export type ShipmentStatus = 'DRAFT' | 'BOOKED' | 'DECLARED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
export type CustomsStatus = 'NONE' | 'DRAFT' | 'SUBMITTED' | 'CLEARED' | 'HELD';
export type LegalEntity = 'MIG' | 'MVN' | 'MSG';

export type Gate<T> = { ok: true; value: T } | { ok: false; message: string };

export interface OrderAttachment {
  name: string;
  storagePath: string;
  contentType: string;
  size: number;
}

export interface OrderAcceptance {
  id: string;
  planId: string;
  entity: LegalEntity;
  contractId: string;
  contractCode: string;
  orderType: OrderType;
  sampleRequired: boolean;
  sampleStatus: SampleStatus;
  massOpen: boolean;
  sampleMadeNote: string;
  qaResult: QaResult;
  qaNote: string;
  customerDecision: CustomerDecision;
  customerNote: string;
  attachments: OrderAttachment[];
  /** Lưu đồ V10.03 bước VI: Ban TGĐ duyệt chất lượng mẫu sau QA/KCS đạt, trước khi khách xác nhận. */
  boardQuality?: BoardQualityStamp | null;
  /** Ai xác nhận ý khách: khách tự xác nhận trên cổng hay nhân sự ghi thay (src/utils/sampleConfirm.ts). */
  customerConfirm?: SampleCustomerConfirm | null;
  updatedAt: string;
  updatedByUid: string;
}

export interface BoardQualityStamp {
  by: string;
  byUid: string;
  at: string;
  note: string;
}

export interface OrderLot {
  id: string;
  planId: string;
  entity: LegalEntity;
  contractId: string;
  lotCode: string;
  quantityAccepted: number;
  quantityRejected: number;
  ncrId: string;
  note: string;
  /** Rỗng cho đến khi tạo lô hàng. Sau đó số lượng không đổi. */
  linkedShipmentId: string;
  acceptedFloor: number;
  /** Lưu đồ V10.03 bước VII: Ban TGĐ duyệt chất lượng lô trước khi giữ lô và tạo lô hàng. */
  boardQuality?: BoardQualityStamp | null;
  updatedAt: string;
  updatedByUid: string;
}

export interface OrderShipment {
  id: string;
  planId: string;
  entity: LegalEntity;
  contractId: string;
  lotId: string;
  packingList: string;
  invoiceNumber: string;
  incoterm: '' | Incoterm;
  bookingNo: string;
  customsDeclarationNo: string;
  customsStatus: CustomsStatus;
  /** Tự chọn: lô cũ không có. Xem shipmentKind.ts. */
  shipmentKind?: ShipmentKind;
  /** Tự chọn: lô trong nước có cần Incoterm và booking/BL/AWB không. Xem shipmentTradeTerms.ts. */
  needsIncotermBooking?: boolean;
  status: ShipmentStatus;
  shipDate: string;
  deliveredDate: string;
  attachments: OrderAttachment[];
  updatedAt: string;
  updatedByUid: string;
}

export interface OrderPnl {
  id: string;
  planId: string;
  entity: LegalEntity;
  contractId: string;
  orderType: OrderType;
  quoteApprovalId: string;
  plannedRevenue: number;
  plannedCost: number;
  actualRevenue: number;
  materials: number;
  labour: number;
  overhead: number;
  logistics: number;
  customsFees: number;
  paymentIds: string[];
  note: string;
  locked: boolean;
  lockedByUid: string;
  lockedAt: string;
  updatedAt: string;
  updatedByUid: string;
}

export interface PnlView {
  plannedMargin: number;
  actualCost: number;
  actualMargin: number;
  revenueVariance: number;
  costVariance: number;
  marginVariance: number;
  plannedMarginPercent: number;
  actualMarginPercent: number;
}

type Actor = Pick<ERPUserAccount, 'role' | 'departmentCode' | 'entity' | 'status'> & {
  id?: string;
  financeDuty?: string;
  accountKind?: string;
};

const fail = (message: string): Gate<never> => ({ ok: false, message });

function nowIso(now?: string): string {
  return now || new Date().toISOString();
}

function legalEntity(value: string | undefined): LegalEntity | null {
  if (value === 'MIG' || value === 'MVN' || value === 'MSG') return value;
  return null;
}

function isOrderType(value: string | undefined): value is OrderType {
  return Boolean(value && ORDER_TYPES.includes(value as OrderType));
}

function validId(value: string | undefined): value is string {
  return Boolean(value && ID_RE.test(value));
}

function finiteMoney(value: number): number | null {
  if (!Number.isFinite(value) || value < 0 || value > 1_000_000_000_000) return null;
  return value;
}

function money(value: number): number | null {
  const exact = finiteMoney(value);
  return exact == null ? null : Math.round(exact);
}

function noteOk(value: string, max = 2000): boolean {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
}

/** Sản phẩm cũ và gia công cũ bỏ hàng mẫu. Mọi loại còn lại phải nghiệm thu mẫu trước khi vào loạt. */
export function needsSampleStage(orderType: string | undefined): boolean {
  return !isLegacyProduct(orderType);
}

export function sameFulfillmentEntity(user: Actor | null | undefined, entity: string): boolean {
  if (!isAccountActive(user) || !user) return false;
  if (isExecutiveUser(user) || user.entity === 'ALL') return true;
  return user.entity === entity;
}

function qaUser(user: Actor | null | undefined, entity: string): boolean {
  if (!sameFulfillmentEntity(user, entity) || !user) return false;
  return isExecutiveUser(user) || isDeptMember(user, 'PHONG_QA_QC');
}

function productionUser(user: Actor | null | undefined, entity: string): boolean {
  if (!sameFulfillmentEntity(user, entity) || !user) return false;
  return isExecutiveUser(user) || isDeptMember(user, 'KHOI_SAN_XUAT_MES') || isDeptMember(user, 'PHONG_QA_QC');
}

export function canMarkSampleMade(user: Actor | null | undefined, entity: string): boolean {
  return productionUser(user, entity);
}

export function canRecordQa(user: Actor | null | undefined, entity: string): boolean {
  return qaUser(user, entity);
}

export function canRecordLot(user: Actor | null | undefined, entity: string): boolean {
  return qaUser(user, entity);
}

/** Trưởng phòng KD, hoặc trưởng khối sản xuất khi đơn thuộc MVN, hoặc Ban TGĐ. */
export function canConfirmCustomerApproval(user: Actor | null | undefined, entity: string): boolean {
  if (!sameFulfillmentEntity(user, entity) || !user) return false;
  if (isExecutiveUser(user) || isDeptHeadOf(user, 'PHONG_KINH_DOANH')) return true;
  return entity === 'MVN' && isDeptHeadOf(user, 'KHOI_SAN_XUAT_MES');
}

export function canEditShipment(user: Actor | null | undefined, entity: string): boolean {
  if (!sameFulfillmentEntity(user, entity) || !user) return false;
  if (isExecutiveUser(user)) return true;
  return isDeptMember(user, 'PHONG_MUA_HANG_KHO') || isDeptMember(user, 'PHONG_KINH_DOANH');
}

export function canReadOrderPnl(user: Actor | null | undefined, entity: string): boolean {
  if (!sameFulfillmentEntity(user, entity) || !user) return false;
  if (isExecutiveUser(user) || user.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN') return true;
  return isDeptHeadOf(user, 'PHONG_KINH_DOANH');
}

export function canEditOrderPnl(user: Actor | null | undefined, entity: string): boolean {
  if (!sameFulfillmentEntity(user, entity) || !user) return false;
  return user.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN';
}

export function canLockOrderPnl(user: Actor | null | undefined, entity: string): boolean {
  return canEditOrderPnl(user, entity) && financeDutyOf(user) === 'KE_TOAN_TRUONG';
}

export function initialAcceptance(input: {
  planId: string;
  entity: string;
  contractId: string;
  contractCode: string;
  orderType: string | undefined;
  planStatus: string | undefined;
  uid: string;
  now?: string;
}): Gate<OrderAcceptance> {
  const entity = legalEntity(input.entity);
  if (!entity) return fail('Pháp nhân không hợp lệ.');
  if (input.planStatus !== 'APPROVED') return fail('Chỉ mở nghiệm thu sau khi kế hoạch đã được duyệt.');
  if (!validId(input.planId) || !validId(input.contractId) || !validId(input.uid)) return fail('Mã hồ sơ không hợp lệ.');
  if (!isOrderType(input.orderType)) return fail('Kế hoạch chưa có loại đơn.');
  const code = input.contractCode.trim();
  if (!code || code.length > 64) return fail('Mã hợp đồng không hợp lệ.');
  const sampleRequired = needsSampleStage(input.orderType);
  return {
    ok: true,
    value: {
      id: input.planId,
      planId: input.planId,
      entity,
      contractId: input.contractId,
      contractCode: code,
      orderType: input.orderType,
      sampleRequired,
      sampleStatus: sampleRequired ? 'OPEN' : 'SKIPPED',
      massOpen: !sampleRequired,
      sampleMadeNote: '',
      qaResult: '',
      qaNote: '',
      customerDecision: '',
      customerNote: '',
      attachments: [],
      boardQuality: null,
      updatedAt: nowIso(input.now),
      updatedByUid: input.uid
    }
  };
}

function stamp<T extends { updatedAt: string; updatedByUid: string }>(value: T, uid: string, now?: string): T {
  return { ...value, updatedAt: nowIso(now), updatedByUid: uid };
}

export function markSampleMade(current: OrderAcceptance, note: string, uid: string, now?: string): Gate<OrderAcceptance> {
  if (!current.sampleRequired) return fail('Đơn sản phẩm cũ không làm hàng mẫu.');
  if (current.sampleStatus !== 'OPEN' && current.sampleStatus !== 'REDO') {
    return fail('Chỉ ghi nhận làm mẫu khi đang chờ mẫu hoặc đang làm lại.');
  }
  if (!noteOk(note)) return fail('Cần ghi chú làm hàng mẫu.');
  return {
    ok: true,
    value: stamp(
      {
        ...current,
        sampleStatus: 'MADE',
        sampleMadeNote: note.trim(),
        qaResult: '',
        qaNote: '',
        customerDecision: '',
        customerNote: '',
        boardQuality: null
      },
      uid,
      now
    )
  };
}

export function recordSampleQa(
  current: OrderAcceptance,
  result: 'PASS' | 'FAIL' | 'REDO',
  note: string,
  uid: string,
  now?: string
): Gate<OrderAcceptance> {
  if (!current.sampleRequired) return fail('Đơn sản phẩm cũ không có bước KCS mẫu.');
  if (current.sampleStatus !== 'MADE' && current.sampleStatus !== 'QA_PASS') {
    return fail('QA/KCS ghi kết quả sau khi đã làm hàng mẫu và trước khi khách chốt.');
  }
  if (current.customerDecision) return fail('Khách đã được xác nhận. Không ghi đè kết quả KCS.');
  if (!noteOk(note)) return fail('Cần ghi chú kết quả QA/KCS.');
  const sampleStatus: SampleStatus = result === 'PASS' ? 'QA_PASS' : result === 'FAIL' ? 'FAILED' : 'REDO';
  return {
    ok: true,
    value: stamp(
      {
        ...current,
        sampleStatus,
        qaResult: result,
        qaNote: note.trim(),
        customerDecision: '',
        customerNote: '',
        massOpen: false,
        // Ghi lại kết quả KCS thì Ban TGĐ duyệt chất lượng mẫu lại.
        boardQuality: null
      },
      uid,
      now
    )
  };
}

export function confirmSampleCustomer(
  current: OrderAcceptance,
  decision: 'APPROVED' | 'REJECTED',
  note: string,
  uid: string,
  now?: string
): Gate<OrderAcceptance> {
  if (current.sampleStatus !== 'QA_PASS') return fail('Chỉ xác nhận ý khách sau khi QA/KCS đạt.');
  if (!current.boardQuality) return fail('Chờ Ban Tổng Giám đốc duyệt chất lượng mẫu rồi mới gửi khách xác nhận.');
  if (!noteOk(note)) return fail('Cần ghi chú ý kiến khách hàng.');
  const passed = decision === 'APPROVED';
  return {
    ok: true,
    value: stamp(
      {
        ...current,
        sampleStatus: passed ? 'PASSED' : 'FAILED',
        customerDecision: decision,
        customerNote: note.trim(),
        massOpen: passed
      },
      uid,
      now
    )
  };
}

export function reopenSample(current: OrderAcceptance, note: string, uid: string, now?: string): Gate<OrderAcceptance> {
  if (current.sampleStatus !== 'FAILED') return fail('Chỉ làm lại mẫu khi kết quả đang là không đạt.');
  if (!noteOk(note)) return fail('Cần ghi chú lý do làm lại.');
  return {
    ok: true,
    value: stamp(
      {
        ...current,
        sampleStatus: 'REDO',
        qaResult: 'REDO',
        qaNote: note.trim(),
        customerDecision: '',
        customerNote: '',
        massOpen: false,
        boardQuality: null
      },
      uid,
      now
    )
  };
}

export function attachmentIssue(file: OrderAttachment): string | null {
  const name = file.name?.trim() || '';
  if (!name || name.length > 180) return 'Tên tệp không hợp lệ.';
  if (!PATH_RE.test(file.storagePath || '')) return 'Đường dẫn tệp không hợp lệ.';
  if (!ORDER_ATTACHMENT_TYPES.includes(file.contentType as (typeof ORDER_ATTACHMENT_TYPES)[number])) {
    return 'Chỉ nhận ảnh, PDF, Word hoặc Excel.';
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size >= ORDER_MAX_ATTACHMENT_BYTES) {
    return 'Tệp trống hoặc vượt quá 30 MB.';
  }
  return null;
}

export function addAcceptanceAttachment(
  current: OrderAcceptance,
  file: OrderAttachment,
  uid: string,
  now?: string
): Gate<OrderAcceptance> {
  const issue = attachmentIssue(file);
  if (issue) return fail(issue);
  if (current.attachments.some((item) => item.storagePath === file.storagePath)) {
    return { ok: true, value: current };
  }
  if (current.attachments.length >= ORDER_ATTACHMENT_LIMIT) return fail('Mỗi hồ sơ tối đa 12 tệp.');
  return {
    ok: true,
    value: stamp({ ...current, attachments: [...current.attachments, { ...file, name: file.name.trim() }] }, uid, now)
  };
}

export function massProductionGate(acceptance: Pick<OrderAcceptance, 'sampleRequired' | 'sampleStatus' | 'massOpen'>): Gate<true> {
  if (acceptance.massOpen && (!acceptance.sampleRequired || acceptance.sampleStatus === 'PASSED' || acceptance.sampleStatus === 'SKIPPED')) {
    return { ok: true, value: true };
  }
  if (acceptance.sampleRequired && acceptance.sampleStatus !== 'PASSED') {
    return fail('Sản phẩm mới chỉ được nghiệm thu hàng loạt sau khi khách chấp nhận hàng mẫu.');
  }
  return fail('Chưa mở được nghiệm thu hàng loạt.');
}

export function initialLot(input: {
  id: string;
  acceptance: OrderAcceptance;
  lotCode: string;
  quantityAccepted: number;
  quantityRejected: number;
  ncrId?: string;
  ncrEntity?: string;
  ncrPlanId?: string;
  ncrContractId?: string;
  note?: string;
  uid: string;
  now?: string;
}): Gate<OrderLot> {
  const open = massProductionGate(input.acceptance);
  if (!open.ok) return open;
  if (!validId(input.id) || !validId(input.uid)) return fail('Mã lô không hợp lệ.');
  const lotCode = input.lotCode.trim();
  if (!lotCode || lotCode.length > 64) return fail('Cần mã lô, tối đa 64 ký tự.');
  const accepted = money(input.quantityAccepted);
  const rejected = money(input.quantityRejected);
  if (accepted == null || rejected == null) return fail('Số lượng nghiệm thu không hợp lệ.');
  if (accepted + rejected <= 0) return fail('Cần số lượng đạt hoặc không đạt.');
  const ncrId = (input.ncrId || '').trim();
  if (ncrId && !validId(ncrId)) return fail('Mã NCR không hợp lệ.');
  if (ncrId && input.ncrEntity !== input.acceptance.entity) return fail('NCR phải thuộc cùng pháp nhân với đơn.');
  if (ncrId && input.ncrPlanId !== input.acceptance.planId && input.ncrContractId !== input.acceptance.contractId) {
    return fail('NCR phải thuộc cùng kế hoạch hoặc cùng hợp đồng.');
  }
  const note = (input.note || '').trim();
  if (note.length > 2000) return fail('Ghi chú lô quá dài.');
  return {
    ok: true,
    value: {
      id: input.id,
      planId: input.acceptance.planId,
      entity: input.acceptance.entity,
      contractId: input.acceptance.contractId,
      lotCode,
      quantityAccepted: accepted,
      quantityRejected: rejected,
      ncrId,
      note,
      linkedShipmentId: '',
      acceptedFloor: 0,
      boardQuality: null,
      updatedAt: nowIso(input.now),
      updatedByUid: input.uid
    }
  };
}

/** Mã lô đã dùng trong đơn này chưa (không phân biệt hoa thường, bỏ khoảng trắng hai đầu). */
export function lotCodeTaken(lots: ReadonlyArray<{ lotCode?: string }>, lotCode: string): boolean {
  const wanted = lotCode.trim().toLowerCase();
  if (!wanted) return false;
  return lots.some((lot) => (lot.lotCode || '').trim().toLowerCase() === wanted);
}

export function releaseLotReservation(lot: OrderLot, uid: string, now?: string): Gate<OrderLot> {
  if (!lot.linkedShipmentId) return fail('Lô chưa gắn lô hàng.');
  if (!validId(uid)) return fail('Phiên đăng nhập không hợp lệ.');
  return {
    ok: true,
    value: stamp({ ...lot, linkedShipmentId: '', acceptedFloor: 0 }, uid, now)
  };
}

export function reserveLotForShipment(lot: OrderLot, shipmentId: string, uid: string, now?: string): Gate<OrderLot> {
  if (!validId(shipmentId) || !validId(uid)) return fail('Mã lô hàng không hợp lệ.');
  if (lot.linkedShipmentId && lot.linkedShipmentId !== shipmentId) return fail('Lô đã được giữ cho một lô hàng khác.');
  if (lot.quantityAccepted <= 0) return fail('Chỉ giữ lô khi đã có số lượng đạt.');
  if (!lot.boardQuality) return fail('Chờ Ban Tổng Giám đốc duyệt chất lượng lô rồi mới tạo lô hàng.');
  return {
    ok: true,
    value: stamp({ ...lot, linkedShipmentId: shipmentId, acceptedFloor: lot.quantityAccepted }, uid, now)
  };
}

export function updateLot(
  current: OrderLot,
  patch: {
    quantityAccepted: number;
    quantityRejected: number;
    ncrId?: string;
    ncrEntity?: string;
    ncrPlanId?: string;
    ncrContractId?: string;
    note?: string;
    lotCode?: string;
  },
  uid: string,
  now?: string
): Gate<OrderLot> {
  const accepted = money(patch.quantityAccepted);
  const rejected = money(patch.quantityRejected);
  if (accepted == null || rejected == null) return fail('Số lượng nghiệm thu không hợp lệ.');
  if (accepted + rejected <= 0) return fail('Cần số lượng đạt hoặc không đạt.');
  const ncrId = (patch.ncrId || '').trim();
  if (ncrId && !validId(ncrId)) return fail('Mã NCR không hợp lệ.');
  if (ncrId && patch.ncrEntity !== current.entity) return fail('NCR phải thuộc cùng pháp nhân với đơn.');
  if (ncrId && patch.ncrPlanId !== current.planId && patch.ncrContractId !== current.contractId) {
    return fail('NCR phải thuộc cùng kế hoạch hoặc cùng hợp đồng.');
  }
  if (current.linkedShipmentId && (accepted !== current.quantityAccepted || rejected !== current.quantityRejected)) {
    return fail('Lô đã gắn lô hàng. Không đổi số lượng đạt hoặc không đạt.');
  }
  const lotCode = (patch.lotCode || current.lotCode).trim();
  if (!lotCode || lotCode.length > 64) return fail('Cần mã lô, tối đa 64 ký tự.');
  const note = (patch.note ?? current.note).trim();
  if (note.length > 2000) return fail('Ghi chú lô quá dài.');
  return {
    ok: true,
    value: stamp(
      {
        ...current,
        lotCode,
        quantityAccepted: accepted,
        quantityRejected: rejected,
        ncrId,
        note,
        // Đổi số lượng thì Ban TGĐ duyệt chất lượng lô lại.
        boardQuality:
          accepted === current.quantityAccepted && rejected === current.quantityRejected ? current.boardQuality ?? null : null
      },
      uid,
      now
    )
  };
}

const SHIP_EDGE: Record<ShipmentStatus, ShipmentStatus[]> = {
  DRAFT: ['BOOKED', 'CANCELLED'],
  BOOKED: ['DECLARED', 'CANCELLED'],
  DECLARED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: []
};

export function canAdvanceShipment(from: ShipmentStatus, to: ShipmentStatus, kind: ShipmentKind = 'EXPORT'): boolean {
  if (kind === 'DOMESTIC' && from === 'BOOKED' && to === 'SHIPPED') return true;
  return from === to || SHIP_EDGE[from].includes(to);
}

export function initialShipment(input: {
  id: string;
  acceptance: OrderAcceptance;
  lot: OrderLot;
  uid: string;
  now?: string;
}): Gate<OrderShipment> {
  const open = massProductionGate(input.acceptance);
  if (!open.ok) return open;
  if (input.lot.planId !== input.acceptance.planId || input.lot.entity !== input.acceptance.entity) {
    return fail('Lô không thuộc đơn này.');
  }
  if (input.lot.quantityAccepted <= 0) return fail('Chỉ xuất hàng sau khi lô có số lượng đạt.');
  if (!input.lot.boardQuality) return fail('Chờ Ban Tổng Giám đốc duyệt chất lượng lô rồi mới tạo lô hàng.');
  if (input.lot.linkedShipmentId !== input.id || input.lot.acceptedFloor !== input.lot.quantityAccepted) {
    return fail('Cần giữ số lượng đạt của lô trước khi tạo lô hàng.');
  }
  if (!validId(input.id) || !validId(input.uid)) return fail('Mã lô hàng không hợp lệ.');
  return {
    ok: true,
    value: {
      id: input.id,
      planId: input.acceptance.planId,
      entity: input.acceptance.entity,
      contractId: input.acceptance.contractId,
      lotId: input.lot.id,
      packingList: '',
      invoiceNumber: '',
      incoterm: '',
      bookingNo: '',
      customsDeclarationNo: '',
      customsStatus: 'NONE',
      status: 'DRAFT',
      shipDate: '',
      deliveredDate: '',
      attachments: [],
      updatedAt: nowIso(input.now),
      updatedByUid: input.uid
    }
  };
}

export function saveShipment(
  current: OrderShipment,
  patch: Partial<Pick<OrderShipment, 'shipmentKind' | 'needsIncotermBooking' | 'packingList' | 'invoiceNumber' | 'incoterm' | 'bookingNo' | 'customsDeclarationNo' | 'customsStatus' | 'status' | 'shipDate' | 'deliveredDate' | 'attachments'>> & {
    status: ShipmentStatus;
  },
  uid: string,
  now?: string
): Gate<OrderShipment> {
  if (current.status === 'DELIVERED' || current.status === 'CANCELLED') {
    if (patch.status !== current.status) return fail('Lô hàng đã kết thúc.');
    const same =
      (patch.packingList ?? current.packingList).trim() === current.packingList &&
      (patch.invoiceNumber ?? current.invoiceNumber).trim() === current.invoiceNumber &&
      (patch.incoterm ?? current.incoterm) === current.incoterm &&
      (patch.bookingNo ?? current.bookingNo).trim() === current.bookingNo &&
      (patch.customsDeclarationNo ?? current.customsDeclarationNo).trim() === current.customsDeclarationNo &&
      (patch.customsStatus ?? current.customsStatus) === current.customsStatus &&
      (patch.shipDate ?? current.shipDate).trim() === current.shipDate &&
      (patch.deliveredDate ?? current.deliveredDate).trim() === current.deliveredDate;
    if (!same) return fail('Lô hàng đã kết thúc. Chỉ được thêm chứng từ.');
  } else if (
    !canAdvanceShipment(
      current.status,
      patch.status,
      effectiveShipmentKind({ ...current, shipmentKind: patch.shipmentKind ?? current.shipmentKind })
    )
  ) {
    return fail('Không nhảy cóc trạng thái xuất hàng.');
  }
  const next: OrderShipment = stamp(
    {
      ...current,
      packingList: (patch.packingList ?? current.packingList).trim(),
      invoiceNumber: (patch.invoiceNumber ?? current.invoiceNumber).trim(),
      incoterm: patch.incoterm ?? current.incoterm,
      bookingNo: (patch.bookingNo ?? current.bookingNo).trim(),
      customsDeclarationNo: (patch.customsDeclarationNo ?? current.customsDeclarationNo).trim(),
      customsStatus: patch.customsStatus ?? current.customsStatus,
      status: patch.status,
      shipDate: (patch.shipDate ?? current.shipDate).trim(),
      deliveredDate: (patch.deliveredDate ?? current.deliveredDate).trim(),
      attachments: patch.attachments ?? current.attachments
    },
    uid,
    now
  );
  // Lô còn mở luôn ghi loại rõ ràng (rules coi lô thiếu trường là xuất khẩu). Lô đã kết thúc giữ nguyên
  // vì rules chỉ cho thêm chứng từ.
  const chosenKind = patch.shipmentKind ?? current.shipmentKind;
  if (chosenKind !== undefined && !isShipmentKind(chosenKind)) return fail('Loại lô giao không hợp lệ.');
  if (current.status === 'DELIVERED' || current.status === 'CANCELLED') {
    if (current.shipmentKind === undefined) delete next.shipmentKind;
    if (current.needsIncotermBooking === undefined) delete next.needsIncotermBooking;
  } else {
    next.shipmentKind = chosenKind ?? effectiveShipmentKind(current);
    // Ô tích "cần Incoterm / vận đơn" cũng ghi rõ (rules coi lô thiếu trường là đã tích).
    const chosenTerms = patch.needsIncotermBooking ?? current.needsIncotermBooking;
    if (chosenTerms !== undefined && typeof chosenTerms !== 'boolean') return fail('Ô "cần Incoterm / vận đơn" không hợp lệ.');
    next.needsIncotermBooking = chosenTerms ?? needsIncotermBooking(current);
  }
  const kind = effectiveShipmentKind(next);
  if (next.packingList.length > 2000 || next.invoiceNumber.length > 64 || next.bookingNo.length > 64) {
    return fail('Packing list, số hóa đơn hoặc số vận đơn quá dài.');
  }
  if (next.customsDeclarationNo.length > 64) return fail('Số tờ khai quá dài.');
  if (next.incoterm && !INCOTERMS.includes(next.incoterm)) return fail('Incoterm không hợp lệ.');
  if (!['NONE', 'DRAFT', 'SUBMITTED', 'CLEARED', 'HELD'].includes(next.customsStatus)) {
    return fail('Trạng thái hải quan không hợp lệ.');
  }
  if (next.shipDate && !DAY_RE.test(next.shipDate)) return fail('Ngày xuất hàng dùng dạng YYYY-MM-DD.');
  if (next.deliveredDate && !DAY_RE.test(next.deliveredDate)) return fail('Ngày giao hàng dùng dạng YYYY-MM-DD.');
  const moving = next.status !== 'DRAFT' && next.status !== 'CANCELLED';
  if (moving) {
    if (!next.packingList || !next.invoiceNumber) {
      return fail('Cần packing list và số hóa đơn trước khi rời nháp.');
    }
    if (incotermBookingRequired(next) && (!next.bookingNo || !next.incoterm)) {
      return fail(
        kind === 'EXPORT'
          ? 'Lô xuất khẩu cần Incoterm và số booking/BL/AWB trước khi rời nháp.'
          : 'Lô này đã tích "cần Incoterm / vận đơn" nên phải có Incoterm và số booking/BL/AWB trước khi rời nháp. Bỏ tích nếu lô trong nước không cần.'
      );
    }
  }
  if (kind === 'EXPORT' && (next.status === 'DECLARED' || next.status === 'SHIPPED' || next.status === 'DELIVERED')) {
    if (!next.customsDeclarationNo) return fail('Lô xuất khẩu cần số tờ khai hải quan. Nếu đây là lô giao trong nước, hãy đổi "Loại lô giao" sang giao trong nước.');
    if (!['SUBMITTED', 'CLEARED', 'HELD'].includes(next.customsStatus)) {
      return fail('Lô xuất khẩu cần tờ khai ở trạng thái đã nộp, thông quan hoặc đang giữ. Nếu đây là lô giao trong nước, hãy đổi "Loại lô giao" sang giao trong nước.');
    }
  }
  if ((next.status === 'SHIPPED' || next.status === 'DELIVERED') && !next.shipDate) {
    return fail('Cần ngày xuất hàng.');
  }
  if (next.status === 'DELIVERED' && !next.deliveredDate) return fail('Cần ngày giao hàng.');
  for (const file of next.attachments) {
    const issue = attachmentIssue(file);
    if (issue) return fail(issue);
  }
  if (next.attachments.length > ORDER_ATTACHMENT_LIMIT) return fail('Mỗi lô hàng tối đa 12 tệp.');
  return { ok: true, value: next };
}

export interface PriceSheetPick {
  id: string;
  kind?: string;
  status?: string;
  entity?: string;
  sourceType?: string;
  sourceId?: string;
  sellingTotal?: number;
  costTotal?: number;
  updatedAt?: string;
}

export function selectApprovedPriceSheet(
  approvals: PriceSheetPick[],
  contract: { entity?: string; quoteId?: string; convertedFromQuoteId?: string; opportunityId?: string },
  quotes: Array<{ id: string; opportunityId?: string }>
): PriceSheetPick | null {
  const quoteIds = new Set<string>();
  if (contract.quoteId) quoteIds.add(contract.quoteId);
  if (contract.convertedFromQuoteId) quoteIds.add(contract.convertedFromQuoteId);
  for (const quote of quotes) {
    if (contract.opportunityId && quote.opportunityId === contract.opportunityId) quoteIds.add(quote.id);
  }
  const rows = approvals.filter(
    (item) =>
      item.kind === 'PRICE_SHEET' &&
      item.status === 'Đã phê duyệt' &&
      item.entity === contract.entity &&
      item.sourceType === 'erp_quotes' &&
      item.sourceId &&
      quoteIds.has(item.sourceId) &&
      typeof item.sellingTotal === 'number' &&
      typeof item.costTotal === 'number'
  );
  rows.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  return rows[0] || null;
}

export function pnlView(pnl: Pick<OrderPnl, 'plannedRevenue' | 'plannedCost' | 'actualRevenue' | 'materials' | 'labour' | 'overhead' | 'logistics' | 'customsFees'>): PnlView {
  const plannedMargin = pnl.plannedRevenue - pnl.plannedCost;
  const actualCost = pnl.materials + pnl.labour + pnl.overhead + pnl.logistics + pnl.customsFees;
  const actualMargin = pnl.actualRevenue - actualCost;
  const percent = (margin: number, base: number) => (base > 0 ? Math.round((margin / base) * 1000) / 10 : 0);
  return {
    plannedMargin,
    actualCost,
    actualMargin,
    revenueVariance: pnl.actualRevenue - pnl.plannedRevenue,
    costVariance: actualCost - pnl.plannedCost,
    marginVariance: actualMargin - plannedMargin,
    plannedMarginPercent: percent(plannedMargin, pnl.plannedRevenue),
    actualMarginPercent: percent(actualMargin, pnl.actualRevenue)
  };
}

/**
 * Phần doanh thu (chưa thuế GTGT) trong một đồng khách trả, theo hợp đồng: giá trước thuế ÷ tổng thanh toán.
 * Kế hoạch lãi lỗ lấy giá bán chưa thuế từ tờ trình giá, nên doanh thu thực tế cũng phải bỏ thuế GTGT.
 * Hợp đồng thiếu số liệu thì coi như không có thuế (1).
 */
export function revenueShareOfReceipts(contract: { value?: number; subtotalValue?: number; taxAmount?: number } | null | undefined): number {
  const total = Number(contract?.value) || 0;
  const subtotal = Number(contract?.subtotalValue);
  // Phụ lục chỉ đổi tổng giá trị, không đổi tiền hàng và thuế đã tách: tỷ lệ lấy từ hai số đã tách.
  const split = Number(contract?.taxAmount);
  if (subtotal > 0 && split > 0) return subtotal / (subtotal + split);
  if (total > 0 && Number.isFinite(subtotal) && subtotal > 0 && subtotal <= total) return subtotal / total;
  const tax = Number(contract?.taxAmount);
  if (total > 0 && Number.isFinite(tax) && tax > 0 && tax < total) return (total - tax) / total;
  return 1;
}

export function actualRevenueFromPayments(
  payments: Array<{ id?: string; contractId?: string; amount?: number; paymentType?: string; invoiceNumber?: string } & ReceiptStatus>,
  contractId: string,
  revenueShare = 1
): { actualRevenue: number; paymentIds: string[]; invoiceNumbers: string[] } {
  let sum = 0;
  const paymentIds: string[] = [];
  const invoiceNumbers: string[] = [];
  for (const payment of payments) {
    if (payment.contractId !== contractId || !isConfirmedReceipt(payment)) continue;
    const amount = Number(payment.amount) || 0;
    sum += payment.paymentType === 'REFUND' ? -Math.abs(amount) : amount;
    if (payment.id && paymentIds.length < 40) paymentIds.push(payment.id);
    if (payment.invoiceNumber && !invoiceNumbers.includes(payment.invoiceNumber)) invoiceNumbers.push(payment.invoiceNumber);
  }
  const share = Number.isFinite(revenueShare) && revenueShare > 0 && revenueShare <= 1 ? revenueShare : 1;
  return { actualRevenue: Math.max(0, Math.round(sum * share)), paymentIds, invoiceNumbers };
}

export function initialPnl(input: {
  planId: string;
  entity: string;
  contractId: string;
  orderType: string | undefined;
  planStatus: string | undefined;
  sheet: PriceSheetPick;
  uid: string;
  now?: string;
}): Gate<OrderPnl> {
  const entity = legalEntity(input.entity);
  if (!entity) return fail('Pháp nhân không hợp lệ.');
  if (input.planStatus !== 'APPROVED') return fail('Lãi lỗ chỉ mở sau khi kế hoạch đã được duyệt.');
  if (!validId(input.planId) || !validId(input.contractId) || !validId(input.uid) || !validId(input.sheet.id)) {
    return fail('Mã hồ sơ không hợp lệ.');
  }
  if (!isOrderType(input.orderType)) return fail('Kế hoạch chưa có loại đơn.');
  if (input.sheet.kind !== 'PRICE_SHEET' || input.sheet.status !== 'Đã phê duyệt' || input.sheet.entity !== entity) {
    return fail('Cần tờ trình giá đã duyệt của cùng pháp nhân.');
  }
  const plannedRevenue = finiteMoney(input.sheet.sellingTotal ?? -1);
  const plannedCost = finiteMoney(input.sheet.costTotal ?? -1);
  if (plannedRevenue == null || plannedRevenue <= 0 || plannedCost == null) {
    return fail('Tờ trình giá chưa có doanh thu hoặc giá vốn kế hoạch.');
  }
  return {
    ok: true,
    value: {
      id: input.planId,
      planId: input.planId,
      entity,
      contractId: input.contractId,
      orderType: input.orderType,
      quoteApprovalId: input.sheet.id,
      plannedRevenue,
      plannedCost,
      actualRevenue: 0,
      materials: 0,
      labour: 0,
      overhead: 0,
      logistics: 0,
      customsFees: 0,
      paymentIds: [],
      note: '',
      locked: false,
      lockedByUid: '',
      lockedAt: '',
      updatedAt: nowIso(input.now),
      updatedByUid: input.uid
    }
  };
}

export function applyPnlActuals(
  current: OrderPnl,
  patch: {
    actualRevenue: number;
    materials: number;
    labour: number;
    overhead: number;
    logistics: number;
    customsFees: number;
    paymentIds: string[];
    note?: string;
  },
  uid: string,
  now?: string
): Gate<OrderPnl> {
  if (current.locked) return fail('Bảng lãi lỗ đã khóa.');
  const fields = {
    actualRevenue: money(patch.actualRevenue),
    materials: money(patch.materials),
    labour: money(patch.labour),
    overhead: money(patch.overhead),
    logistics: money(patch.logistics),
    customsFees: money(patch.customsFees)
  };
  if (Object.values(fields).some((value) => value == null)) return fail('Chi phí thực tế không hợp lệ.');
  const note = (patch.note ?? current.note).trim();
  if (note.length > 2000) return fail('Ghi chú lãi lỗ quá dài.');
  const paymentIds = patch.paymentIds.filter((id) => validId(id)).slice(0, 40);
  return {
    ok: true,
    value: stamp(
      {
        ...current,
        actualRevenue: fields.actualRevenue as number,
        materials: fields.materials as number,
        labour: fields.labour as number,
        overhead: fields.overhead as number,
        logistics: fields.logistics as number,
        customsFees: fields.customsFees as number,
        paymentIds,
        note
      },
      uid,
      now
    )
  };
}

export function lockOrderPnl(current: OrderPnl, uid: string, now?: string): Gate<OrderPnl> {
  if (current.locked) return fail('Bảng lãi lỗ đã khóa.');
  if (!validId(uid)) return fail('Phiên đăng nhập không hợp lệ.');
  const lockedAt = nowIso(now);
  return {
    ok: true,
    value: stamp({ ...current, locked: true, lockedByUid: uid, lockedAt }, uid, lockedAt)
  };
}

export const SAMPLE_STATUS_LABELS: Record<SampleStatus, string> = {
  SKIPPED: 'Bỏ qua hàng mẫu',
  OPEN: 'Chờ làm hàng mẫu',
  MADE: 'Đã làm mẫu — chờ QA/KCS',
  QA_PASS: 'KCS đạt — chờ khách',
  REDO: 'Làm lại hàng mẫu',
  PASSED: 'Khách chấp nhận mẫu',
  FAILED: 'Không đạt'
};

export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  DRAFT: 'Nháp',
  BOOKED: 'Đã booking',
  DECLARED: 'Đã khai hải quan',
  SHIPPED: 'Đã xuất',
  DELIVERED: 'Đã giao',
  CANCELLED: 'Đã hủy'
};

export const CUSTOMS_STATUS_LABELS: Record<CustomsStatus, string> = {
  NONE: 'Chưa khai',
  DRAFT: 'Tờ khai nháp',
  SUBMITTED: 'Đã nộp',
  CLEARED: 'Đã thông quan',
  HELD: 'Đang giữ'
};
