/**
 * Theo dõi lô hàng xuất nhập khẩu (phân hệ 08, Phòng Mua hàng – XNK).
 * Lưu ở collection erp_shipments. Mỗi lô đi qua các bước theo bản mô tả công việc của
 * phòng: đã ship (số bill) → vị trí hiện tại → về Việt Nam → mở tờ khai, chưa nộp thuế →
 * nộp thuế, thông quan → giao kho → hoàn tất hồ sơ. Mỗi lần đổi bước hoặc cập nhật vị trí
 * đều ghi một dòng nhật ký, không ghi đè.
 */
export type ShipmentDirection = 'NHAP' | 'XUAT';
export type ShipmentMode = 'EXPRESS' | 'AIR' | 'SEA' | 'ROAD';
export type ImportStage = 'CHO_SHIP' | 'DA_SHIP' | 'DANG_VAN_CHUYEN' | 'DA_VE_VN' | 'DA_MO_TK' | 'DA_THONG_QUAN' | 'DA_GIAO_KHO' | 'HOAN_TAT';
export type ExportStage = 'CHUAN_BI' | 'DA_BOOKING' | 'DA_MO_TK' | 'DA_THONG_QUAN' | 'DA_GIAO_HANG' | 'HOAN_TAT';
export type ShipmentStage = ImportStage | ExportStage;
export type LegalEntity = 'MIG' | 'MVN' | 'MSG';

export const SHIPMENT_KIND = 'SHIPMENT';
export const SHIPMENT_COLLECTION = 'erp_shipments';
export const MAX_LOG = 200;
export const MAX_ISSUES = 50;

export const IMPORT_STAGES: ImportStage[] = ['CHO_SHIP', 'DA_SHIP', 'DANG_VAN_CHUYEN', 'DA_VE_VN', 'DA_MO_TK', 'DA_THONG_QUAN', 'DA_GIAO_KHO', 'HOAN_TAT'];
export const EXPORT_STAGES: ExportStage[] = ['CHUAN_BI', 'DA_BOOKING', 'DA_MO_TK', 'DA_THONG_QUAN', 'DA_GIAO_HANG', 'HOAN_TAT'];
export const ALL_STAGES: ShipmentStage[] = Array.from(new Set<ShipmentStage>([...IMPORT_STAGES, ...EXPORT_STAGES]));

export const STAGE_LABELS: Record<ShipmentStage, string> = {
  CHO_SHIP: 'Chờ nhà cung cấp ship',
  DA_SHIP: 'Đã ship, có số bill',
  DANG_VAN_CHUYEN: 'Đang vận chuyển',
  DA_VE_VN: 'Hàng đã về Việt Nam',
  DA_MO_TK: 'Đã mở tờ khai, chưa nộp thuế',
  DA_THONG_QUAN: 'Đã nộp thuế, thông quan',
  DA_GIAO_KHO: 'Đã giao kho',
  HOAN_TAT: 'Hoàn tất hồ sơ',
  CHUAN_BI: 'Chuẩn bị hàng và chứng từ',
  DA_BOOKING: 'Đã booking vận chuyển',
  DA_GIAO_HANG: 'Đã giao cho hãng vận chuyển'
};

export const MODE_LABELS: Record<ShipmentMode, string> = {
  EXPRESS: 'Chuyển phát nhanh (DHL, FedEx...)',
  AIR: 'Đường hàng không',
  SEA: 'Đường biển',
  ROAD: 'Đường bộ'
};

export const DOC_KEYS = ['invoice', 'packingList', 'bill', 'co', 'other'] as const;
export type ShipmentDocKey = typeof DOC_KEYS[number];
export const DOC_LABELS: Record<ShipmentDocKey, string> = {
  invoice: 'Invoice',
  packingList: 'Packing list',
  bill: 'AWB / B/L',
  co: 'C/O',
  other: 'Chứng từ khác'
};

export interface ShipmentLogEntry {
  at: string;
  stage: ShipmentStage;
  location: string;
  note: string;
  by: string;
}

export interface ShipmentIssue {
  id: string;
  text: string;
  owner: string;
  status: 'MO' | 'DONG';
  by: string;
  at: string;
  closedAt?: string | null;
}

export interface Shipment {
  id: string;
  kind: typeof SHIPMENT_KIND;
  code: string;
  direction: ShipmentDirection;
  entity: LegalEntity;
  title: string;
  partner: string;
  poRefs: string;
  carrier: string;
  mode: ShipmentMode;
  billNo: string;
  etd: string;
  eta: string;
  stage: ShipmentStage;
  currentLocation: string;
  declarationNo: string;
  taxVnd: number;
  freightVnd: number;
  otherCostVnd: number;
  warehouse: string;
  owner: string;
  docs: Record<ShipmentDocKey, boolean>;
  issues: ShipmentIssue[];
  log: ShipmentLogEntry[];
  createdBy: string;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export function stagesFor(direction: ShipmentDirection): ShipmentStage[] {
  return direction === 'XUAT' ? EXPORT_STAGES : IMPORT_STAGES;
}

export function firstStage(direction: ShipmentDirection): ShipmentStage {
  return stagesFor(direction)[0];
}

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function money(value: unknown): number {
  // Tiền VND không có phần lẻ: "12.500.000" hay "12,500,000" đều là 12500000.
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(/[^\d]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

/** Mã lô: NK-2026-AB12CD (nhập) hoặc XK-... (xuất). */
export function shipmentCode(direction: ShipmentDirection, nowIso: string, random: () => number = Math.random): string {
  const year = nowIso.slice(0, 4);
  const tail = Math.floor(random() * 36 ** 6).toString(36).toUpperCase().padStart(6, '0');
  return `${direction === 'XUAT' ? 'XK' : 'NK'}-${year}-${tail}`;
}

export interface NewShipmentInput {
  direction: ShipmentDirection;
  entity: LegalEntity;
  title: string;
  partner: string;
  poRefs?: string;
  carrier?: string;
  mode?: ShipmentMode;
  billNo?: string;
  etd?: string;
  eta?: string;
  owner?: string;
}

export function newShipmentIssue(input: NewShipmentInput): string {
  if (!clean(input.title, 300)) return 'Nhập mô tả hàng hóa.';
  if (!clean(input.partner, 200)) return input.direction === 'XUAT' ? 'Nhập tên khách hàng.' : 'Nhập tên nhà cung cấp.';
  return '';
}

export function buildShipment(input: NewShipmentInput, by: string, byUid: string, nowIso: string, random?: () => number): Shipment {
  const code = shipmentCode(input.direction, nowIso, random);
  const stage = firstStage(input.direction);
  return {
    id: `shp-${code.toLowerCase()}`,
    kind: SHIPMENT_KIND,
    code,
    direction: input.direction,
    entity: input.entity,
    title: clean(input.title, 300),
    partner: clean(input.partner, 200),
    poRefs: clean(input.poRefs, 300),
    carrier: clean(input.carrier, 120),
    mode: input.mode && MODE_LABELS[input.mode] ? input.mode : 'EXPRESS',
    billNo: clean(input.billNo, 80),
    etd: clean(input.etd, 10),
    eta: clean(input.eta, 10),
    stage,
    currentLocation: '',
    declarationNo: '',
    taxVnd: 0,
    freightVnd: 0,
    otherCostVnd: 0,
    warehouse: '',
    owner: clean(input.owner, 120) || by,
    docs: { invoice: false, packingList: false, bill: false, co: false, other: false },
    issues: [],
    log: [{ at: nowIso, stage, location: '', note: 'Tạo lô hàng', by }],
    createdBy: by,
    createdByUid: byUid,
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

export interface StageUpdateInput {
  stage: ShipmentStage;
  location?: string;
  note?: string;
  billNo?: string;
  declarationNo?: string;
  taxVnd?: number | string;
  warehouse?: string;
}

/** Điều kiện tối thiểu của từng bước. Trả '' nếu hợp lệ. */
export function stageUpdateIssue(shipment: Shipment, input: StageUpdateInput): string {
  if (!stagesFor(shipment.direction).includes(input.stage)) return 'Bước không hợp lệ với loại lô hàng này.';
  const bill = clean(input.billNo, 80) || shipment.billNo;
  const declaration = clean(input.declarationNo, 80) || shipment.declarationNo;
  const warehouse = clean(input.warehouse, 120) || shipment.warehouse;
  const order = stagesFor(shipment.direction);
  const reached = (s: ShipmentStage) => order.indexOf(input.stage) >= order.indexOf(s);
  if (shipment.direction === 'NHAP' && reached('DA_SHIP') && !bill) return 'Lô đã ship phải có số bill (AWB hoặc B/L).';
  if (reached('DA_MO_TK') && !declaration) return 'Đã mở tờ khai thì nhập số tờ khai.';
  if (shipment.direction === 'NHAP' && reached('DA_GIAO_KHO') && !warehouse) return 'Giao kho thì ghi kho nhận hàng.';
  if (input.stage === shipment.stage && !clean(input.location, 200) && !clean(input.note, 500)) {
    return 'Cùng bước cũ thì ghi vị trí mới hoặc ghi chú.';
  }
  return '';
}

/** Áp cập nhật bước: giữ nguyên các trường cũ, thêm một dòng nhật ký. */
export function applyStageUpdate(shipment: Shipment, input: StageUpdateInput, by: string, nowIso: string): Shipment {
  const location = clean(input.location, 200);
  const note = clean(input.note, 500);
  const tax = input.taxVnd === undefined || input.taxVnd === '' ? shipment.taxVnd : money(input.taxVnd);
  const entry: ShipmentLogEntry = { at: nowIso, stage: input.stage, location, note, by };
  return {
    ...shipment,
    stage: input.stage,
    currentLocation: location || shipment.currentLocation,
    billNo: clean(input.billNo, 80) || shipment.billNo,
    declarationNo: clean(input.declarationNo, 80) || shipment.declarationNo,
    taxVnd: tax,
    warehouse: clean(input.warehouse, 120) || shipment.warehouse,
    log: [...shipment.log, entry].slice(-MAX_LOG),
    updatedAt: nowIso
  };
}

export function addIssue(shipment: Shipment, text: string, owner: string, by: string, nowIso: string, random: () => number = Math.random): Shipment {
  const body = clean(text, 500);
  if (!body) return shipment;
  const issue: ShipmentIssue = {
    id: `is-${Math.floor(random() * 36 ** 6).toString(36)}`,
    text: body,
    owner: clean(owner, 120) || by,
    status: 'MO',
    by,
    at: nowIso,
    closedAt: null
  };
  return { ...shipment, issues: [...shipment.issues, issue].slice(-MAX_ISSUES), updatedAt: nowIso };
}

export function closeIssue(shipment: Shipment, issueId: string, nowIso: string): Shipment {
  return {
    ...shipment,
    issues: shipment.issues.map((i) => (i.id === issueId && i.status === 'MO' ? { ...i, status: 'DONG', closedAt: nowIso } : i)),
    updatedAt: nowIso
  };
}

export function openIssues(shipment: Pick<Shipment, 'issues'>): number {
  return (shipment.issues || []).filter((i) => i.status === 'MO').length;
}

/** Quá ETA mà hàng nhập chưa về Việt Nam, hoặc hàng xuất chưa giao cho hãng. */
export function isLate(shipment: Pick<Shipment, 'direction' | 'stage' | 'eta'>, todayIso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(shipment.eta || '')) return false;
  const order = stagesFor(shipment.direction);
  const arrived = shipment.direction === 'XUAT' ? 'DA_GIAO_HANG' : 'DA_VE_VN';
  return shipment.eta < todayIso.slice(0, 10) && order.indexOf(shipment.stage) < order.indexOf(arrived as ShipmentStage);
}

export function countByStage(rows: Array<Pick<Shipment, 'stage'>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[r.stage] = (out[r.stage] || 0) + 1;
  return out;
}

interface WriterLike {
  role?: string;
  departmentCode?: string;
  status?: string;
}

/** Nhập và sửa lô hàng: như rules inventoryProfile (Mua hàng – Kho, Sản xuất, Ban TGĐ, quản trị). */
export function canWriteShipments(user: WriterLike | null | undefined): boolean {
  if (!user || (user.status && user.status !== 'ACTIVE')) return false;
  return user.role === 'SUPREME_ADMIN' ||
    ['BAN_TONG_GIAM_DOC', 'PHONG_MUA_HANG_KHO', 'KHOI_SAN_XUAT_MES'].includes(user.departmentCode || '');
}
