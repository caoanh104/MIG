export type EcnStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
export type NcrStatus = 'OPEN' | 'IN_PROGRESS' | 'PENDING_CLOSE' | 'CLOSED' | 'REJECTED';
export type ScanStatus = 'PENDING_CONFIRM' | 'CONFIRMED' | 'REJECTED';
export type ScanDecision = 'QC_PASS' | 'QC_FAIL' | 'HANDOFF';

export interface StatusEvent {
  at: string;
  by: string;
  byUid: string;
  from: string;
  to: string;
  comment: string;
}

export interface EcnRecord {
  id: string;
  code: string;
  title: string;
  productCode: string;
  description: string;
  status: EcnStatus;
  entity: 'MIG' | 'MVN' | 'MSG';
  requestedBy: string;
  requestedByUid: string;
  history: StatusEvent[];
  rejectReason?: string;
  approvedBy?: string;
  approvedAt?: string;
  updatedAt: string;
}

export interface NcrRecord {
  id: string;
  code: string;
  title: string;
  description: string;
  status: NcrStatus;
  entity: 'MIG' | 'MVN' | 'MSG';
  ownerName: string;
  ownerUid: string;
  rootCause: string;
  correctiveAction: string;
  requestedBy: string;
  requestedByUid: string;
  history: StatusEvent[];
  rejectReason?: string;
  /** Khâu kiểm tra phát hiện lỗi (IQC/IPQC/OQC). Biên bản cũ không có. */
  stage?: 'IQC' | 'IPQC' | 'OQC';
  /** Mã đơn vị phụ trách xử lý, xem utils/qualityOwnership. */
  ownerUnitId?: string;
  /** Ngày lập biên bản (YYYY-MM-DD). Biên bản cũ không có thì dùng createdAt. */
  issuedOn?: string;
  createdAt?: string;
  /** Mã chọn từ danh mục sản phẩm của đúng pháp nhân. Biên bản cũ không có. */
  productCode?: string;
  productName?: string;
  /** Nhà cung cấp, nhập tay. */
  supplierName?: string;
  /** Số ngày xử lý kể từ ngày lập. Không có giá trị mặc định. */
  processDays?: number | null;
  /** Hạn xử lý YYYY-MM-DD, tính từ ngày lập cộng số ngày. */
  processDueOn?: string;
  buyerUid?: string;
  buyerName?: string;
  purchasingHeads?: Array<{ uid: string; name: string }>;
  productionManagers?: Array<{ uid: string; name: string }>;
  defectFiles?: Array<{
    id: string;
    name: string;
    storagePath: string;
    contentType: string;
    size: number;
    kind: 'image' | 'pdf';
    uploadedAt: string;
  }>;
  updatedAt: string;
}

export interface ScanRecord {
  id: string;
  code: string;
  stepName: string;
  serialOrCode: string;
  decision: ScanDecision;
  status: ScanStatus;
  entity: 'MIG' | 'MVN' | 'MSG';
  note: string;
  requestedBy: string;
  requestedByUid: string;
  history: StatusEvent[];
  rejectReason?: string;
  /** Kế hoạch sản xuất / thực hiện đã duyệt mà lần quét thuộc về (lưu đồ VI). Bản cũ không có. */
  planId?: string;
  contractCode?: string;
  updatedAt: string;
}

export function appendHistory(
  history: StatusEvent[] | undefined,
  event: Omit<StatusEvent, 'at'> & { at?: string }
): StatusEvent[] {
  const next: StatusEvent = {
    at: event.at || new Date().toISOString(),
    by: event.by,
    byUid: event.byUid,
    from: event.from,
    to: event.to,
    comment: event.comment.trim()
  };
  return [...(history || []), next].slice(-40);
}

export function ecnStatusOf(record: { status?: string }): EcnStatus {
  if (record.status === 'PENDING_APPROVAL' || record.status === 'APPROVED' || record.status === 'REJECTED') {
    return record.status;
  }
  return 'DRAFT';
}

export function ncrStatusOf(record: { status?: string }): NcrStatus {
  if (
    record.status === 'IN_PROGRESS' ||
    record.status === 'PENDING_CLOSE' ||
    record.status === 'CLOSED' ||
    record.status === 'REJECTED'
  ) {
    return record.status;
  }
  return 'OPEN';
}

export function scanStatusOf(record: { status?: string }): ScanStatus {
  if (record.status === 'CONFIRMED' || record.status === 'REJECTED') return record.status;
  return 'PENDING_CONFIRM';
}

const ECN_EDGE: Record<EcnStatus, EcnStatus[]> = {
  DRAFT: ['PENDING_APPROVAL'],
  PENDING_APPROVAL: ['APPROVED', 'REJECTED'],
  APPROVED: [],
  REJECTED: ['DRAFT']
};

const NCR_EDGE: Record<NcrStatus, NcrStatus[]> = {
  OPEN: ['IN_PROGRESS'],
  IN_PROGRESS: ['PENDING_CLOSE'],
  PENDING_CLOSE: ['CLOSED', 'REJECTED'],
  CLOSED: [],
  REJECTED: ['IN_PROGRESS']
};

const SCAN_EDGE: Record<ScanStatus, ScanStatus[]> = {
  PENDING_CONFIRM: ['CONFIRMED', 'REJECTED'],
  CONFIRMED: [],
  REJECTED: []
};

export function canTransit(kind: 'ecn' | 'ncr' | 'scan', from: string, to: string): boolean {
  if (kind === 'ecn') return ECN_EDGE[ecnStatusOf({ status: from })].includes(to as EcnStatus);
  if (kind === 'ncr') return NCR_EDGE[ncrStatusOf({ status: from })].includes(to as NcrStatus);
  return SCAN_EDGE[scanStatusOf({ status: from })].includes(to as ScanStatus);
}

export function ncrReadyToClose(record: Pick<NcrRecord, 'ownerName' | 'rootCause' | 'correctiveAction'>): string | null {
  if (!record.ownerName.trim()) return 'Chưa gán người phụ trách.';
  if (!record.rootCause.trim()) return 'Chưa ghi nguyên nhân gốc.';
  if (!record.correctiveAction.trim()) return 'Chưa ghi hành động khắc phục.';
  return null;
}
