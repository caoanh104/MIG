/**
 * Theo dõi lô hàng xuất nhập khẩu (phân hệ 08, Phòng Mua hàng – XNK).
 * Lưu ở collection erp_shipments. Mỗi lô đi qua các bước theo bản mô tả công việc của
 * phòng: đã ship (số bill) → vị trí hiện tại → về Việt Nam → mở tờ khai, chưa nộp thuế →
 * nộp thuế, thông quan → giao kho → hoàn tất hồ sơ. Mỗi lần đổi bước hoặc cập nhật vị trí
 * đều ghi một dòng nhật ký, không ghi đè.
 */
import { vietnamYear } from './vietnamYear';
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

/** Gợi ý ô dự án. Danh sách chuẩn vẫn do phòng Mua hàng chốt; người dùng nhập thêm được. */
export const SHIPMENT_PROJECT_SUGGESTIONS = ['BRD', 'SS', 'Đèn LED'] as const;

export const CURRENCIES = ['USD', 'VND', 'EUR', 'JPY', 'CNY'] as const;
export type GoodsCurrency = (typeof CURRENCIES)[number];

/** Incoterms 2020. Chuỗi rỗng = chưa chọn. */
export const INCOTERMS = ['', 'EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'] as const;
export type Incoterm = (typeof INCOTERMS)[number];

export const PAYMENT_STATUSES = ['CHUA_TT', 'DA_COC', 'TT_MOT_PHAN', 'DA_TT'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  CHUA_TT: 'Chưa thanh toán',
  DA_COC: 'Đã cọc',
  TT_MOT_PHAN: 'Đã thanh toán một phần',
  DA_TT: 'Đã thanh toán đủ'
};

/** Kho hay nhận. Giá trị khác vẫn nhập tự do qua lựa chọn "Khác…". */
export const SHIPMENT_WAREHOUSES = ['Kho Sunhouse', 'Kho Meritronics Đồng Nai', 'Kho R&D Hà Nội'] as const;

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
  vatNkVnd: number;
  freightVnd: number;
  otherCostVnd: number;
  warehouse: string;
  project: string;
  goodsValue: number;
  goodsCurrency: GoodsCurrency;
  incoterm: Incoterm;
  incotermPlace: string;
  paymentStatus: PaymentStatus;
  paymentTermDays: number;
  depositAmount: number;
  paymentNote: string;
  paymentDueDate: string;
  paidDate: string;
  customsOpenDate: string;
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

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Giá trị lô hàng có tối đa 2 số lẻ. Nhận "12,500.50" và "12.500,50". Không dùng cho tiền VND. */
export function amount(value: unknown): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return 0;
    return round2(value);
  }
  if (value === null || value === undefined) return 0;
  let text = String(value).trim().replace(/\s+/g, '');
  if (!text) return 0;
  text = text.replace(/[^\d,.-]/g, '');
  if (!text || text.includes('-')) return 0;
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    text = lastComma > lastDot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
  } else if (lastComma >= 0) {
    const parts = text.split(',');
    const fraction = parts[parts.length - 1];
    text = parts.length > 2 || fraction.length === 3 ? text.replace(/,/g, '') : text.replace(',', '.');
  } else if (lastDot >= 0) {
    const parts = text.split('.');
    const fraction = parts[parts.length - 1];
    if (parts.length > 2 || fraction.length === 3) text = text.replace(/\./g, '');
  }
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) return 0;
  return round2(n);
}

function dateOrEmpty(value: unknown): string {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}

function termDays(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isFinite(n)) return 0;
  const days = Math.trunc(n);
  if (days < 0) return 0;
  if (days > 365) return 365;
  return days;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Mã lô: NK-2026-AB12CD (nhập) hoặc XK-... (xuất). */
export function shipmentCode(direction: ShipmentDirection, nowIso: string, random: () => number = Math.random): string {
  const at = Date.parse(nowIso);
  const year = Number.isFinite(at) ? vietnamYear(new Date(at)) : nowIso.slice(0, 4);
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
  project?: unknown;
  goodsValue?: unknown;
  goodsCurrency?: unknown;
  incoterm?: unknown;
  incotermPlace?: unknown;
  warehouse?: unknown;
}

export function newShipmentIssue(input: NewShipmentInput): string {
  if (!clean(input.title, 300)) return 'Nhập mô tả hàng hóa.';
  if (!clean(input.partner, 200)) return input.direction === 'XUAT' ? 'Nhập tên khách hàng.' : 'Nhập tên nhà cung cấp.';
  return '';
}

export function buildShipment(input: NewShipmentInput, by: string, byUid: string, nowIso: string, random?: () => number): Shipment {
  const code = shipmentCode(input.direction, nowIso, random);
  const stage = firstStage(input.direction);
  const commercial = normalizeCommercial({
    project: input.project,
    goodsValue: input.goodsValue,
    goodsCurrency: input.goodsCurrency,
    incoterm: input.incoterm,
    incotermPlace: input.incotermPlace,
    warehouse: input.warehouse
  });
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
    vatNkVnd: 0,
    freightVnd: 0,
    otherCostVnd: 0,
    ...commercial,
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
  vatNkVnd?: number | string;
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
  const vat = input.vatNkVnd === undefined || input.vatNkVnd === '' ? (shipment.vatNkVnd || 0) : money(input.vatNkVnd);
  const entry: ShipmentLogEntry = { at: nowIso, stage: input.stage, location, note, by };
  const customsOpenDate = input.stage === 'DA_MO_TK' && !dateOrEmpty(shipment.customsOpenDate)
    ? dateOrEmpty(nowIso.slice(0, 10))
    : dateOrEmpty(shipment.customsOpenDate);
  return {
    ...shipment,
    stage: input.stage,
    currentLocation: location || shipment.currentLocation,
    billNo: clean(input.billNo, 80) || shipment.billNo,
    declarationNo: clean(input.declarationNo, 80) || shipment.declarationNo,
    taxVnd: tax,
    vatNkVnd: vat,
    warehouse: clean(input.warehouse, 120) || shipment.warehouse,
    customsOpenDate,
    log: [...(shipment.log || []), entry].slice(-MAX_LOG),
    updatedAt: nowIso
  };
}

export interface CommercialInput {
  project?: unknown;
  goodsValue?: unknown;
  goodsCurrency?: unknown;
  incoterm?: unknown;
  incotermPlace?: unknown;
  paymentStatus?: unknown;
  paymentTermDays?: unknown;
  depositAmount?: unknown;
  paymentNote?: unknown;
  paymentDueDate?: unknown;
  paidDate?: unknown;
  customsOpenDate?: unknown;
  warehouse?: unknown;
}

export interface CommercialFields {
  project: string;
  goodsValue: number;
  goodsCurrency: GoodsCurrency;
  incoterm: Incoterm;
  incotermPlace: string;
  paymentStatus: PaymentStatus;
  paymentTermDays: number;
  depositAmount: number;
  paymentNote: string;
  paymentDueDate: string;
  paidDate: string;
  customsOpenDate: string;
  warehouse: string;
}

const COMMERCIAL_KEYS = [
  'project', 'goodsValue', 'goodsCurrency', 'incoterm', 'incotermPlace',
  'paymentStatus', 'paymentTermDays', 'depositAmount', 'paymentNote',
  'paymentDueDate', 'paidDate', 'customsOpenDate', 'warehouse'
] as const satisfies readonly (keyof CommercialInput)[];

/** Làm sạch trường thương mại. Enum lạ về mặc định, ngày không đúng dạng YYYY-MM-DD thành rỗng. */
export function normalizeCommercial(input: CommercialInput = {}): CommercialFields {
  return {
    project: clean(input.project, 120),
    goodsValue: amount(input.goodsValue),
    goodsCurrency: oneOf(input.goodsCurrency, CURRENCIES, 'USD'),
    incoterm: oneOf(input.incoterm, INCOTERMS, ''),
    incotermPlace: clean(input.incotermPlace, 120),
    paymentStatus: oneOf(input.paymentStatus, PAYMENT_STATUSES, 'CHUA_TT'),
    paymentTermDays: termDays(input.paymentTermDays),
    depositAmount: amount(input.depositAmount),
    paymentNote: clean(input.paymentNote, 300),
    paymentDueDate: dateOrEmpty(input.paymentDueDate),
    paidDate: dateOrEmpty(input.paidDate),
    customsOpenDate: dateOrEmpty(input.customsOpenDate),
    warehouse: clean(input.warehouse, 120)
  };
}

function commercialOf(shipment: Partial<Shipment>): CommercialInput {
  return {
    project: shipment.project,
    goodsValue: shipment.goodsValue,
    goodsCurrency: shipment.goodsCurrency,
    incoterm: shipment.incoterm,
    incotermPlace: shipment.incotermPlace,
    paymentStatus: shipment.paymentStatus,
    paymentTermDays: shipment.paymentTermDays,
    depositAmount: shipment.depositAmount,
    paymentNote: shipment.paymentNote,
    paymentDueDate: shipment.paymentDueDate,
    paidDate: shipment.paidDate,
    customsOpenDate: shipment.customsOpenDate,
    warehouse: shipment.warehouse
  };
}

function mergedCommercial(shipment: Partial<Shipment>, input: CommercialInput): CommercialFields {
  const patch: CommercialInput = { ...normalizeCommercial(commercialOf(shipment)) };
  for (const key of COMMERCIAL_KEYS) {
    if (Object.prototype.hasOwnProperty.call(input, key) && input[key] !== undefined) patch[key] = input[key];
  }
  return normalizeCommercial(patch);
}

/** Lô nhập đã giao kho thì không được xóa tên kho. */
export function commercialUpdateIssue(shipment: Shipment, input: CommercialInput): string {
  const next = mergedCommercial(shipment, input);
  const order = stagesFor(shipment.direction);
  if (shipment.direction === 'NHAP' && order.indexOf(shipment.stage) >= order.indexOf('DA_GIAO_KHO') && !next.warehouse) {
    return 'Giao kho thì ghi kho nhận hàng.';
  }
  return '';
}

/** Ghi đè thông tin thương mại và thêm một dòng nhật ký, không xóa lịch sử bước. */
export function applyCommercialUpdate(shipment: Shipment, input: CommercialInput, by: string, nowIso: string): Shipment {
  const commercial = mergedCommercial(shipment, input);
  const entry: ShipmentLogEntry = {
    at: nowIso,
    stage: shipment.stage,
    location: '',
    note: 'Cập nhật thông tin thương mại/thanh toán',
    by
  };
  return {
    ...shipment,
    ...commercial,
    log: [...(shipment.log || []), entry].slice(-MAX_LOG),
    updatedAt: nowIso
  };
}

export interface OriginInput {
  title: string;
  partner: string;
  poRefs: string;
  carrier: string;
  mode: ShipmentMode;
  etd: string;
  eta: string;
  owner: string;
}

interface NormalizedOrigin {
  title: string;
  partner: string;
  poRefs: string;
  carrier: string;
  mode: ShipmentMode | '';
  etd: string;
  eta: string;
  owner: string;
  etdInvalid: boolean;
  etaInvalid: boolean;
}

function enteredDate(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Cùng giới hạn chuỗi với buildShipment. Ngày rỗng hoặc YYYY-MM-DD. Owner rỗng giữ người cũ. */
function normalizeOrigin(shipment: Shipment, input: OriginInput): NormalizedOrigin {
  const etdEntered = enteredDate(input.etd);
  const etaEntered = enteredDate(input.eta);
  const etd = dateOrEmpty(input.etd);
  const eta = dateOrEmpty(input.eta);
  return {
    title: clean(input.title, 300),
    partner: clean(input.partner, 200),
    poRefs: clean(input.poRefs, 300),
    carrier: clean(input.carrier, 120),
    mode: input.mode && MODE_LABELS[input.mode] ? input.mode : '',
    etd,
    eta,
    owner: clean(input.owner, 120) || shipment.owner,
    etdInvalid: etdEntered !== '' && etd === '',
    etaInvalid: etaEntered !== '' && eta === ''
  };
}

function clipOriginValue(value: string): string {
  const shown = value.trim() ? value.trim() : '(trống)';
  return shown.length > 40 ? `${shown.slice(0, 40)}…` : shown;
}

function showOriginDate(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('/') : value;
}

function originChanges(shipment: Shipment, next: NormalizedOrigin): string[] {
  const partnerLabel = shipment.direction === 'XUAT' ? 'Khách hàng' : 'Nhà cung cấp';
  const modeLabel = next.mode ? MODE_LABELS[next.mode] : '';
  const rows: Array<[boolean, string]> = [
    [next.title !== shipment.title, `Mô tả hàng hóa: ${clipOriginValue(shipment.title)} → ${clipOriginValue(next.title)}`],
    [next.partner !== shipment.partner, `${partnerLabel}: ${clipOriginValue(shipment.partner)} → ${clipOriginValue(next.partner)}`],
    [next.poRefs !== shipment.poRefs, `Số PO: ${clipOriginValue(shipment.poRefs)} → ${clipOriginValue(next.poRefs)}`],
    [next.carrier !== shipment.carrier, `Hãng vận chuyển: ${clipOriginValue(shipment.carrier)} → ${clipOriginValue(next.carrier)}`],
    [next.mode !== shipment.mode, `Hình thức: ${clipOriginValue(MODE_LABELS[shipment.mode] || shipment.mode || '')} → ${clipOriginValue(modeLabel)}`],
    [next.etd !== shipment.etd, `Ngày đi: ${clipOriginValue(showOriginDate(shipment.etd))} → ${clipOriginValue(showOriginDate(next.etd))}`],
    [next.eta !== shipment.eta, `Ngày dự kiến về: ${clipOriginValue(showOriginDate(shipment.eta))} → ${clipOriginValue(showOriginDate(next.eta))}`],
    [next.owner !== shipment.owner, `Người phụ trách: ${clipOriginValue(shipment.owner)} → ${clipOriginValue(next.owner)}`]
  ];
  return rows.filter((row) => row[0]).map((row) => row[1]);
}

/** '' nếu được sửa thông tin gốc. Owner để trống không tính là xóa người phụ trách. */
export function originUpdateIssue(shipment: Shipment, input: OriginInput): string {
  const next = normalizeOrigin(shipment, input);
  if (!next.title) return 'Nhập mô tả hàng hóa.';
  if (!next.partner) return shipment.direction === 'XUAT' ? 'Nhập tên khách hàng.' : 'Nhập tên nhà cung cấp.';
  if (!next.mode) return 'Chọn hình thức vận chuyển.';
  if (next.etdInvalid) return 'Ngày đi không đúng dạng.';
  if (next.etaInvalid) return 'Ngày về dự kiến không đúng dạng.';
  if (next.etd && next.eta && next.eta < next.etd) return 'Ngày về dự kiến không thể trước ngày đi.';
  if (!originChanges(shipment, next).length) return 'Chưa có thông tin nào thay đổi.';
  return '';
}

/** Sửa 8 trường gốc và thêm một dòng nhật ký. Không đổi mã, chiều, pháp nhân, bill, bước, chứng từ, thương mại, chi phí. */
export function applyOriginUpdate(shipment: Shipment, input: OriginInput, by: string, nowIso: string): Shipment {
  const next = normalizeOrigin(shipment, input);
  const mode = next.mode || shipment.mode;
  const entry: ShipmentLogEntry = {
    at: nowIso,
    stage: shipment.stage,
    location: '',
    note: clean(`Sửa thông tin lô: ${originChanges(shipment, { ...next, mode }).join('; ')}`, 500),
    by
  };
  return {
    ...shipment,
    title: next.title,
    partner: next.partner,
    poRefs: next.poRefs,
    carrier: next.carrier,
    mode,
    etd: next.etd,
    eta: next.eta,
    owner: next.owner,
    log: [...(shipment.log || []), entry].slice(-MAX_LOG),
    updatedAt: nowIso
  };
}

/** Hạn thanh toán gợi ý = ngày đi + N ngày. Trả '' nếu ngày đi hoặc số ngày không dùng được. */
export function suggestDueDate(etd: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(etd || '')) return '';
  const n = Math.trunc(Number(days));
  if (!Number.isFinite(n) || n < 0 || n > 365) return '';
  const [year, month, day] = etd.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

/** Khi chọn đã thanh toán đủ mà chưa có ngày, gợi ý hôm nay. Người dùng vẫn sửa được. */
export function suggestPaidDate(status: unknown, paidDate: unknown, todayIso: string): string {
  const paid = dateOrEmpty(paidDate);
  if (oneOf(status, PAYMENT_STATUSES, 'CHUA_TT') === 'DA_TT' && !paid) return dateOrEmpty(String(todayIso || '').slice(0, 10));
  return paid;
}

/** Quá hạn khi đã có hạn, hạn trước hôm nay, và chưa thanh toán đủ. */
export function isPaymentOverdue(shipment: { paymentDueDate?: string; paymentStatus?: string }, todayIso: string): boolean {
  const due = dateOrEmpty(shipment.paymentDueDate);
  const today = dateOrEmpty(String(todayIso || '').slice(0, 10));
  if (!due || !today) return false;
  return due < today && oneOf(shipment.paymentStatus, PAYMENT_STATUSES, 'CHUA_TT') !== 'DA_TT';
}

/**
 * Ngày mở tờ khai để hiển thị. Trường trống thì lấy ngày của dòng nhật ký DA_MO_TK đầu tiên.
 * Chỉ để xem: không ghi lại vào lô.
 */
export function customsOpenDisplay(shipment: { customsOpenDate?: string; log?: ShipmentLogEntry[] }): string {
  const stored = dateOrEmpty(shipment.customsOpenDate);
  if (stored) return stored;
  const entry = (shipment.log || []).find((line) => line?.stage === 'DA_MO_TK' && typeof line.at === 'string');
  return entry ? dateOrEmpty(entry.at.slice(0, 10)) : '';
}

/** Điền mặc định cho lô cũ thiếu trường mới. Giữ mọi khóa khác để lần lưu sau không làm mất dữ liệu. */
export function readShipment<T extends Partial<Shipment> & { id: string }>(raw: T): T & Shipment {
  const commercial = normalizeCommercial(commercialOf(raw));
  return {
    ...raw,
    docs: { invoice: false, packingList: false, bill: false, co: false, other: false, ...(raw.docs || {}) },
    issues: Array.isArray(raw.issues) ? raw.issues : [],
    log: Array.isArray(raw.log) ? raw.log : [],
    vatNkVnd: money(raw.vatNkVnd),
    ...commercial
  } as T & Shipment;
}

export function usedShipmentProjects(rows: Array<{ project?: string }>): string[] {
  const found = new Set<string>();
  for (const row of rows) {
    const project = clean(row?.project, 120);
    if (project) found.add(project);
  }
  return Array.from(found).sort((a, b) => a.localeCompare(b, 'vi'));
}

export function shipmentProjectSuggestions(rows: Array<{ project?: string }>): string[] {
  return Array.from(new Set<string>([...SHIPMENT_PROJECT_SUGGESTIONS, ...usedShipmentProjects(rows)]));
}

const SHIPMENT_CSV_BASE = ['Mã lô', 'Pháp nhân', 'Hàng hóa', 'Số PO', 'Hãng vận chuyển', 'Số bill', 'ETD', 'ETA', 'Bước', 'Vị trí', 'Số tờ khai', 'Thuế NK (đ)', 'Thuế VAT NK (đ)', 'Cước (đ)', 'Kho nhận', 'Vấn đề mở', 'Phụ trách'] as const;

export function shipmentCsvHeaders(direction: ShipmentDirection): string[] {
  const partner = direction === 'XUAT' ? 'Khách hàng' : 'Nhà cung cấp';
  return [
    SHIPMENT_CSV_BASE[0], SHIPMENT_CSV_BASE[1], SHIPMENT_CSV_BASE[2], partner, ...SHIPMENT_CSV_BASE.slice(3),
    'Dự án', 'Giá trị', 'Tiền tệ', 'Incoterm', 'Địa điểm giao', 'Tình trạng TT', 'TT sau (ngày)', 'Đã cọc', 'Hạn TT', 'Ngày TT', 'Ngày mở TKHQ'
  ];
}

export function shipmentCsvValues(shipment: Shipment): Array<string | number> {
  const row = readShipment(shipment);
  return [
    row.code, row.entity, row.title, row.partner, row.poRefs, row.carrier, row.billNo, row.etd, row.eta,
    STAGE_LABELS[row.stage], row.currentLocation, row.declarationNo, row.taxVnd, row.vatNkVnd, row.freightVnd, row.warehouse,
    openIssues(row), row.owner,
    row.project, row.goodsValue, row.goodsCurrency, row.incoterm, row.incotermPlace,
    PAYMENT_STATUS_LABELS[row.paymentStatus], row.paymentTermDays, row.depositAmount, row.paymentDueDate, row.paidDate,
    customsOpenDisplay(row)
  ];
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
