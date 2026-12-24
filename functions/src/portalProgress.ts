/**
 * Tiến độ đơn hàng cho cổng khách hàng (PartnerPortal), chỉ đọc.
 * Lưu đồ V10.03 giai đoạn VI / VIII.1 (đơn MIG), VII / IX.1 (đơn R&D): "Trao đổi thông tin hiện trạng đến khách hàng",
 * "Thông báo, trao đổi thông tin hàng hóa tới KH".
 *
 * Khách chỉ đọc được erp_contracts / erp_warranty_tickets / erp_acceptances theo viewerEmails (rules portalOwns).
 * Kế hoạch, nghiệm thu mẫu, lô và lô hàng nằm ở collection nội bộ; thay vì mở rules (sát giới hạn 256.000 byte),
 * hàm máy chủ kiểm đúng điều kiện portalOwns (email đã xác minh nằm trong viewerEmails của hợp đồng) rồi trả bản rút gọn:
 * không trả ghi chú nội bộ, số lượng không đạt, NCR, giá, tệp, người phụ trách.
 *
 * Không phụ thuộc firebase-admin để test thuần được.
 */

type Doc = Record<string, unknown>;

export const PROGRESS_LIMITS = { plans: 10, milestones: 40, lots: 80, shipments: 80 } as const;

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

function str(value: unknown, max = 300): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function validContractId(value: unknown): value is string {
  return typeof value === 'string' && ID_RE.test(value);
}

export type ViewDecision = { ok: true } | { ok: false; code: 'permission-denied' | 'failed-precondition'; message: string };

/** Cùng điều kiện với portalOwns trong firestore.rules: đăng nhập, email đã xác minh, email nằm trong viewerEmails. */
export function portalMayView(contract: Doc | null, email: string, emailVerified: boolean): ViewDecision {
  // Không phân biệt "không có" với "không được xem" để khách không dò được mã hợp đồng.
  if (!contract) return { ok: false, code: 'permission-denied', message: 'Email này không được xem hợp đồng.' };
  if (!emailVerified || !email.includes('@')) {
    return { ok: false, code: 'failed-precondition', message: 'Email đăng nhập chưa được xác minh.' };
  }
  const viewers = Array.isArray(contract.viewerEmails) ? contract.viewerEmails.map(normalizeEmail) : [];
  if (!viewers.includes(email)) return { ok: false, code: 'permission-denied', message: 'Email này không được xem hợp đồng.' };
  return { ok: true };
}

export interface PortalMilestone {
  title: string;
  startDate: string;
  dueDate: string;
}

export interface PortalPlan {
  code: string;
  title: string;
  planKind: string;
  milestones: PortalMilestone[];
}

export interface PortalLot {
  lotCode: string;
  quantityAccepted: number;
  qualityApproved: boolean;
  shipped: boolean;
}

export interface PortalShipment {
  lotCode: string;
  status: string;
  shipmentKind: string;
  shipDate: string;
  deliveredDate: string;
  incoterm: string;
  bookingNo: string;
}

/**
 * Hàng mẫu cho khách: id để gọi confirmPortalSample, đang chờ khách xác nhận hay không, và ý khách đã ghi.
 * Không trả lý do ghi thay (nội bộ), ghi chú QA, tên người duyệt.
 */
export interface PortalSample {
  id: string;
  required: boolean;
  status: string;
  awaitingCustomer: boolean;
  decision: string;
  note: string;
  confirmedAt: string;
  confirmedByCustomer: boolean;
}

export interface PortalProgress {
  contractId: string;
  contractCode: string;
  sample: PortalSample | null;
  plans: PortalPlan[];
  lots: PortalLot[];
  shipments: PortalShipment[];
}

function sameContract(doc: Doc, contractId: string, entity: string): boolean {
  return doc.contractId === contractId && (!entity || doc.entity === entity);
}

const SHIPMENT_STATUSES = new Set(['DRAFT', 'BOOKED', 'DECLARED', 'SHIPPED', 'DELIVERED', 'CANCELLED']);
const SAMPLE_STATUSES = new Set(['SKIPPED', 'OPEN', 'MADE', 'QA_PASS', 'REDO', 'PASSED', 'FAILED']);

function shapeSample(acceptance: Doc, status: string): PortalSample {
  const decision = acceptance.customerDecision === 'APPROVED' || acceptance.customerDecision === 'REJECTED' ? acceptance.customerDecision : '';
  const confirm = acceptance.customerConfirm && typeof acceptance.customerConfirm === 'object' ? (acceptance.customerConfirm as Doc) : null;
  const required = acceptance.sampleRequired === true;
  return {
    id: str(acceptance.id, 128),
    required,
    status,
    awaitingCustomer: required && status === 'QA_PASS' && !!acceptance.boardQuality && decision === '',
    decision,
    note: decision ? str(acceptance.customerNote, 2000) : '',
    confirmedAt: decision && confirm ? str(confirm.at, 40) : '',
    confirmedByCustomer: !!decision && confirm?.mode === 'CUSTOMER'
  };
}

export function shapeProgress(input: {
  contractId: string;
  contract: Doc;
  plans: Doc[];
  acceptances: Doc[];
  lots: Doc[];
  shipments: Doc[];
}): PortalProgress {
  const entity = str(input.contract.entity, 8);
  const id = input.contractId;
  const plans: PortalPlan[] = input.plans
    .filter((p) => sameContract(p, id, entity) && p.status === 'APPROVED')
    .slice(0, PROGRESS_LIMITS.plans)
    .map((p) => ({
      code: str(p.code, 64),
      title: str(p.title),
      planKind: p.planKind === 'SAN_XUAT' ? 'SAN_XUAT' : 'THUC_HIEN',
      milestones: (Array.isArray(p.milestones) ? p.milestones : [])
        .filter((m): m is Doc => !!m && typeof m === 'object')
        .slice(0, PROGRESS_LIMITS.milestones)
        .map((m) => ({ title: str(m.title), startDate: str(m.startDate, 32), dueDate: str(m.dueDate, 32) }))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    }));
  const acceptance = input.acceptances.find((a) => sameContract(a, id, entity));
  const sampleStatus = acceptance && typeof acceptance.sampleStatus === 'string' && SAMPLE_STATUSES.has(acceptance.sampleStatus)
    ? acceptance.sampleStatus
    : '';
  const lots = input.lots.filter((l) => sameContract(l, id, entity)).slice(0, PROGRESS_LIMITS.lots);
  const lotCode = new Map(lots.map((l) => [str(l.id, 128), str(l.lotCode, 64)]));
  return {
    contractId: id,
    contractCode: str(input.contract.code, 64),
    sample: acceptance ? shapeSample(acceptance, sampleStatus) : null,
    plans,
    lots: lots.map((l) => ({
      lotCode: str(l.lotCode, 64),
      quantityAccepted: num(l.quantityAccepted),
      qualityApproved: !!l.boardQuality,
      shipped: typeof l.linkedShipmentId === 'string' && l.linkedShipmentId !== ''
    })),
    shipments: input.shipments
      .filter((s) => sameContract(s, id, entity) && typeof s.status === 'string' && SHIPMENT_STATUSES.has(s.status))
      .filter((s) => s.status !== 'DRAFT')
      .slice(0, PROGRESS_LIMITS.shipments)
      .map((s) => ({
        lotCode: lotCode.get(str(s.lotId, 128)) || '',
        status: String(s.status),
        shipmentKind: s.shipmentKind === 'DOMESTIC' ? 'DOMESTIC' : 'EXPORT',
        shipDate: str(s.shipDate, 32),
        deliveredDate: str(s.deliveredDate, 32),
        incoterm: str(s.incoterm, 8),
        bookingNo: str(s.bookingNo, 64)
      }))
  };
}
