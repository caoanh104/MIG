// Vòng đời tài sản văn phòng. Thẻ nằm trên erp_assets; hồ sơ mua sắm, nhật ký,
// bảo trì, kiểm kê và thanh lý nằm trên một collection erp_asset_office (trường kind).
import type { AssetAssignmentRecord, ERPAsset } from '../types/erp';
import { officeAssetVisibleDeptName } from './officeAssetDept';

export const OFFICE_COLLECTION = 'erp_asset_office';

export const OFFICE_GROUPS = [
  'Đồ dùng văn phòng',
  'Nội thất',
  'Thiết bị CNTT',
  'Phương tiện',
  'Công cụ dụng cụ',
] as const;

export type OfficeAssetGroup = (typeof OFFICE_GROUPS)[number];
export type OfficeKind = 'PURCHASE' | 'USAGE' | 'PLAN' | 'REPAIR' | 'STOCKTAKE' | 'DISPOSAL' | 'COUNTER';
export type OfficeEntity = 'MIG' | 'MVN' | 'MSG';
export type MovementKind = 'CAP_PHAT' | 'THU_HOI' | 'DIEU_CHUYEN';
export type StockResult = 'DU' | 'THUA' | 'THIEU' | 'HONG' | 'CHUA';
export type DueState = 'OVERDUE' | 'UPCOMING' | 'OK' | 'NONE';

export interface OfficeActor {
  id?: string;
  role?: string;
  departmentCode?: string;
  departmentName?: string;
  entity?: string;
  status?: string;
  fullName?: string;
  accountKind?: string;
}

export interface PurchaseItem {
  id: string;
  name: string;
  group: OfficeAssetGroup;
  qty: number;
  estimate: number;
  /** Số lượng đã nhận thành thẻ. Thiếu trường nghĩa là chưa nhận. */
  received?: number;
}

export interface StockLine {
  assetId: string;
  assetCode: string;
  name: string;
  result: StockResult;
  note: string;
}

export interface OfficeHistory {
  at: string;
  note: string;
  by: string;
  cost: number;
}

export interface OfficeDoc {
  id: string;
  kind: OfficeKind;
  entity: OfficeEntity;
  ownerUid: string;
  ownerName: string;
  departmentCode: string;
  departmentName: string;
  title: string;
  status: string;
  assetId?: string;
  assetCode?: string;
  note?: string;
  reason?: string;
  supplier?: string;
  result?: string;
  estimate?: number;
  cost?: number;
  items?: PurchaseItem[];
  lines?: StockLine[];
  history?: OfficeHistory[];
  photo?: string;
  cycleEvery?: number;
  cycleUnit?: 'DAY' | 'MONTH';
  nextDue?: string;
  lastDone?: string;
  startAt?: string;
  endAt?: string;
  approvalId?: string;
  /** Kết quả Mục 19, để Hành chính thấy dù không mở được tờ trình của người khác. */
  approvalState?: 'APPROVED' | 'REJECTED';
  /** Số đã nhận theo dòng, dạng id:số. Không nằm trong dòng hàng đã trình. */
  got?: string;
  /** Số lần ghi của phiên kiểm kê, để không ghi đè lẫn nhau. */
  rev?: number;
  createdAt: string;
  updatedAt: string;
}

export type OfficeQueryMode =
  | { kind: 'none' }
  | { kind: 'all' }
  | { kind: 'entity'; entity: OfficeEntity }
  | { kind: 'own'; uid: string };

export interface ReceiptRow {
  itemId: string;
  assetId: string;
  units: number;
  name: string;
  group: OfficeAssetGroup;
  unitCost: number;
  quantityNote: string;
}

const OPTIONAL_STRINGS: (keyof OfficeDoc)[] = [
  'assetId', 'assetCode', 'note', 'reason', 'supplier', 'result', 'photo',
  'cycleUnit', 'nextDue', 'lastDone', 'startAt', 'endAt', 'approvalId', 'approvalState', 'got',
];

export function isOfficeGroup(value: string): value is OfficeAssetGroup {
  return (OFFICE_GROUPS as readonly string[]).includes(value);
}

export function isOfficeAsset(asset: { category?: string }): boolean {
  return isOfficeGroup(asset.category || '');
}

export function officeProfileActive(user: OfficeActor | null | undefined): boolean {
  if (!user) return false;
  if (user.accountKind && user.accountKind !== 'STAFF') return false;
  return !user.status || user.status === 'ACTIVE';
}

/** Hành chính - Nhân sự, Ban Giám đốc và quản trị được sửa danh mục và xử lý phiếu. */
export function isOfficeAssetManager(user: OfficeActor | null | undefined): boolean {
  if (!officeProfileActive(user) || !user) return false;
  return user.role === 'SUPREME_ADMIN'
    || user.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU'
    || user.departmentCode === 'BAN_TONG_GIAM_DOC';
}

export function officeQueryMode(user: OfficeActor | null | undefined, uid: string): OfficeQueryMode {
  if (!uid || !officeProfileActive(user) || !user) return { kind: 'none' };
  if (isOfficeAssetManager(user)) {
    if (user.entity === 'ALL') return { kind: 'all' };
    if (user.entity === 'MVN' || user.entity === 'MSG') return { kind: 'entity', entity: user.entity };
    if (!user.entity || user.entity === 'MIG') return { kind: 'entity', entity: 'MIG' };
  }
  return { kind: 'own', uid };
}

export function todayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatViDate(value: string | undefined): string {
  if (!value) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function assetStatusLabel(status: string): string {
  switch (status) {
    case 'IN_USE': return 'Đang sử dụng';
    case 'AVAILABLE': return 'Sẵn sàng';
    case 'MAINTENANCE': return 'Đang bảo trì';
    case 'CALIBRATING': return 'Đang hiệu chuẩn';
    case 'BROKEN': return 'Hỏng';
    case 'LIQUIDATED': return 'Đã thanh lý';
    default: return status;
  }
}

export function movementLabel(kind: MovementKind | undefined): string {
  if (kind === 'THU_HOI') return 'Thu hồi';
  if (kind === 'DIEU_CHUYEN') return 'Điều chuyển';
  return 'Cấp phát';
}

export function stockResultLabel(result: StockResult): string {
  switch (result) {
    case 'DU': return 'Đủ';
    case 'THUA': return 'Thừa';
    case 'THIEU': return 'Thiếu';
    case 'HONG': return 'Hỏng';
    default: return 'Chưa kiểm';
  }
}

export function officeSerial(code: string, entity: OfficeEntity): number {
  const match = new RegExp(`^${entity}-VP-(\\d+)$`).exec(code.trim());
  return match ? Number(match[1]) : 0;
}

export function codesFromSerial(entity: OfficeEntity, start: number, count: number): string[] {
  const rows: string[] = [];
  for (let index = 0; index < count; index += 1) {
    rows.push(`${entity}-VP-${String(start + index).padStart(4, '0')}`);
  }
  return rows;
}

export function nextOfficeCode(entity: OfficeEntity, codes: readonly string[]): string {
  const prefix = `${entity}-VP-`;
  let max = 0;
  const pattern = new RegExp(`^${entity}-VP-(\\d+)$`);
  for (const code of codes) {
    const match = pattern.exec(code.trim());
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

export function duplicateCode(
  code: string,
  assets: readonly { id: string; assetCode: string }[],
  ignoreId?: string,
): boolean {
  const key = code.trim().toLowerCase();
  if (!key) return false;
  return assets.some((asset) => asset.id !== ignoreId && asset.assetCode.trim().toLowerCase() === key);
}

/** Cộng chu kỳ theo lịch UTC để cuối tháng không tràn (31/01 + 1 tháng = 28 hoặc 29/02). */
export function addCycle(fromIso: string, every: number, unit: 'DAY' | 'MONTH'): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(fromIso);
  if (!match || !Number.isInteger(every) || every < 1 || every > 120) return '';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  if (unit === 'MONTH') {
    const cursor = new Date(Date.UTC(year, month - 1 + every, 1));
    const last = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).getUTCDate();
    cursor.setUTCDate(Math.min(day, last));
    return cursor.toISOString().slice(0, 10);
  }
  const cursor = new Date(Date.UTC(year, month - 1, day));
  cursor.setUTCDate(cursor.getUTCDate() + every);
  return cursor.toISOString().slice(0, 10);
}

export function dueState(nextDue: string, today: string, horizonDays = 7): DueState {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDue) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return 'NONE';
  if (nextDue < today) return 'OVERDUE';
  const end = addCycle(today, horizonDays, 'DAY');
  if (end && nextDue <= end) return 'UPCOMING';
  return 'OK';
}

export function dueLabel(nextDue: string, today: string): string {
  const state = dueState(nextDue, today);
  if (state === 'OVERDUE') return 'Quá hạn';
  if (nextDue === today) return 'Đến hạn hôm nay';
  if (state === 'UPCOMING') return 'Sắp đến hạn';
  if (state === 'OK') return 'Còn hạn';
  return 'Chưa có hạn';
}

export function dueBuckets(plans: readonly OfficeDoc[], today: string): { overdue: OfficeDoc[]; upcoming: OfficeDoc[] } {
  const overdue: OfficeDoc[] = [];
  const upcoming: OfficeDoc[] = [];
  for (const plan of plans) {
    if (plan.kind !== 'PLAN' || plan.status !== 'ACTIVE') continue;
    const state = dueState(plan.nextDue || '', today);
    if (state === 'OVERDUE') overdue.push(plan);
    else if (state === 'UPCOMING') upcoming.push(plan);
  }
  return { overdue, upcoming };
}

export function compactOfficeDoc(doc: OfficeDoc): OfficeDoc {
  const copy: OfficeDoc = { ...doc, title: doc.title.trim() };
  for (const key of OPTIONAL_STRINGS) {
    const value = copy[key];
    if (value === '' || value === undefined) delete copy[key];
  }
  if (!copy.items?.length) delete copy.items;
  if (!copy.lines?.length) delete copy.lines;
  if (!copy.history?.length) delete copy.history;
  if (copy.cycleEvery === undefined || Number.isNaN(copy.cycleEvery)) delete copy.cycleEvery;
  if (copy.estimate === undefined || Number.isNaN(copy.estimate)) delete copy.estimate;
  if (copy.cost === undefined || Number.isNaN(copy.cost)) delete copy.cost;
  if (copy.rev === undefined || Number.isNaN(copy.rev)) delete copy.rev;
  return copy;
}

/** Hai bản hồ sơ có cùng nội dung hay không, không tính giờ cập nhật và thứ tự trường. */
export function sameOfficeDoc(a: OfficeDoc, b: OfficeDoc): boolean {
  const plain = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(plain);
    if (!value || typeof value !== 'object') return value;
    const row = value as Record<string, unknown>;
    return Object.keys(row).sort().filter((key) => row[key] !== undefined).map((key) => [key, plain(row[key])]);
  };
  const text = (doc: OfficeDoc) => JSON.stringify(plain({ ...compactOfficeDoc(doc), updatedAt: '' }));
  return text(a) === text(b);
}

export function purchaseIssue(doc: Pick<OfficeDoc, 'title' | 'reason' | 'departmentCode' | 'items'>): string {
  const title = doc.title.trim();
  if (!title || title.length > 300) return 'Cần tên đề xuất, tối đa 300 ký tự.';
  if (!doc.reason || doc.reason.trim().length < 5 || doc.reason.trim().length > 2000) return 'Cần lý do đề xuất.';
  if (!doc.departmentCode) return 'Cần phòng đề xuất.';
  const items = doc.items || [];
  if (!items.length) return 'Cần ít nhất một dòng hàng.';
  if (items.length > 40) return 'Tối đa 40 dòng hàng.';
  for (const item of items) {
    if (!item.name.trim() || item.name.trim().length > 300) return 'Mỗi dòng cần tên hàng.';
    if (!isOfficeGroup(item.group)) return 'Nhóm hàng không hợp lệ.';
    if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > 500) return 'Số lượng mỗi dòng từ 1 đến 500.';
    if (!Number.isFinite(item.estimate) || item.estimate < 0 || item.estimate > 1000000000000) return 'Dự toán không hợp lệ.';
  }
  return '';
}

export function purchaseTotal(items: readonly PurchaseItem[] | undefined): number {
  return Math.round((items || []).reduce((sum, item) => sum + (Number.isFinite(item.estimate) ? item.estimate : 0), 0));
}

export function approvalFor(
  doc: Pick<OfficeDoc, 'id' | 'approvalId'>,
  approvals: readonly { id: string; sourceId?: string; sourceType?: string; status: string }[],
): { id: string; status: string } | undefined {
  if (doc.approvalId) {
    const linked = approvals.find((item) => item.id === doc.approvalId);
    if (linked) return linked;
  }
  return approvals.find((item) => item.sourceType === 'erp_asset_office' && item.sourceId === doc.id);
}

export function approvalOutcome(doc: Pick<OfficeDoc, 'approvalState'>, approvalStatus: string | undefined): 'Đã phê duyệt' | 'Từ chối' | undefined {
  if (approvalStatus === 'Đã phê duyệt' || doc.approvalState === 'APPROVED') return 'Đã phê duyệt';
  if (approvalStatus === 'Từ chối' || doc.approvalState === 'REJECTED') return 'Từ chối';
  return undefined;
}

export function canMarkPurchased(doc: OfficeDoc, approvalStatus: string | undefined): boolean {
  return doc.kind === 'PURCHASE' && doc.status === 'SUBMITTED' && approvalOutcome(doc, approvalStatus) === 'Đã phê duyệt';
}

export function canReceiveGoods(doc: OfficeDoc): boolean {
  return doc.kind === 'PURCHASE' && doc.status === 'PURCHASED';
}

export function canCloseDisposal(doc: OfficeDoc, approvalStatus: string | undefined): boolean {
  return doc.kind === 'DISPOSAL' && doc.status === 'SUBMITTED' && approvalOutcome(doc, approvalStatus) === 'Đã phê duyệt';
}

export function remainingQty(item: PurchaseItem): number {
  return Math.max(0, item.qty - Math.max(0, Math.floor(item.received || 0)));
}

export function receiptCardId(requestId: string, itemId: string, index: number): string {
  return `ast-${requestId}-${itemId}-${index}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 120);
}

export function receiptDone(items: readonly PurchaseItem[]): boolean {
  return items.length > 0 && items.every((item) => remainingQty(item) === 0);
}

/** Mỗi chiếc một thẻ khi số lượng nhỏ. Lô lớn (văn phòng phẩm) gom một thẻ ghi số lượng. */
export function expandReceipt(
  requestId: string,
  items: readonly PurchaseItem[],
  take: readonly { itemId: string; qty: number }[],
): { ok: true; items: PurchaseItem[]; rows: ReceiptRow[] } | { ok: false; message: string } {
  const rows: ReceiptRow[] = [];
  const nextItems = items.map((item) => ({ ...item }));
  if (!take.length) return { ok: false, message: 'Chọn ít nhất một dòng để nhận.' };
  for (const line of take) {
    const item = nextItems.find((entry) => entry.id === line.itemId);
    if (!item) return { ok: false, message: 'Dòng hàng không còn trên đề xuất.' };
    const qty = Math.floor(line.qty);
    const left = remainingQty(item);
    if (!Number.isInteger(qty) || qty < 1) return { ok: false, message: 'Số lượng nhận phải từ 1.' };
    if (qty > left) return { ok: false, message: `Không nhận "${item.name}" nhiều hơn số còn lại (${left}).` };
    const start = Math.max(0, Math.floor(item.received || 0));
    if (qty <= 20) {
      const unit = Math.round(item.estimate / item.qty);
      for (let index = 0; index < qty; index += 1) {
        rows.push({
          itemId: item.id,
          assetId: receiptCardId(requestId, item.id, start + index),
          units: 1,
          name: item.name.trim(),
          group: item.group,
          unitCost: unit,
          quantityNote: '',
        });
      }
    } else {
      rows.push({
        itemId: item.id,
        assetId: receiptCardId(requestId, item.id, start),
        units: qty,
        name: `${item.name.trim()} (${qty} chiếc)`.slice(0, 300),
        group: item.group,
        unitCost: Math.round(item.estimate * (qty / item.qty)),
        quantityNote: `${qty} chiếc`,
      });
    }
    item.received = start + qty;
  }
  return { ok: true, items: nextItems, rows };
}

/** Số đã nhận, không sửa dòng hàng đã trình. */
export function parseGot(got: string | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!got) return out;
  for (const part of got.split(',')) {
    const cut = part.indexOf(':');
    if (cut <= 0) continue;
    const qty = Number(part.slice(cut + 1));
    if (Number.isInteger(qty) && qty > 0) out[part.slice(0, cut)] = qty;
  }
  return out;
}

export function formatGot(items: readonly PurchaseItem[]): string {
  return items
    .filter((item) => (item.received || 0) > 0)
    .map((item) => `${item.id}:${Math.floor(item.received || 0)}`)
    .join(',');
}

export function applyGot(items: readonly PurchaseItem[], got: string | undefined): PurchaseItem[] {
  const map = parseGot(got);
  return items.map((item) => ({ ...item, received: map[item.id] || 0 }));
}

/** Chia lô ghi để mỗi batch Firestore còn chỗ cho hồ sơ đề xuất. */
export function receiptChunks<T>(rows: readonly T[], size = 400): T[][] {
  const out: T[][] = [];
  const step = Math.max(1, Math.floor(size));
  for (let index = 0; index < rows.length; index += step) out.push(rows.slice(index, index + step));
  return out;
}

/** Khoảng mã số, bỏ mã chữ như MIG-VP-TEST vì chữ đứng sau chữ số. */
export function officeCodeSpan(entity: OfficeEntity): { start: string; end: string } {
  return { start: `${entity}-VP-0000`, end: `${entity}-VP-9999` };
}

export function buildOfficeAsset(input: {
  id: string;
  assetCode: string;
  name: string;
  group: OfficeAssetGroup;
  entity: OfficeEntity;
  value: number;
  purchaseDate: string;
  supplier: string;
  warrantyUntil: string;
  location: string;
  room: string;
  department: string;
  holderName: string;
  holderPosition: string;
  conditionNote: string;
  status: ERPAsset['status'];
  shared: boolean;
  purchaseRequestId?: string;
  model?: string;
  serialNumber?: string;
  quantityNote?: string;
  nowIso: string;
}): ERPAsset {
  const note = [input.conditionNote.trim(), input.quantityNote?.trim() || ''].filter(Boolean).join(' · ');
  return {
    id: input.id,
    assetCode: input.assetCode.trim(),
    name: input.name.trim(),
    category: input.group,
    department: input.department.trim(),
    entity: input.entity,
    serialNumber: (input.serialNumber || '').trim(),
    model: (input.model || '').trim(),
    value: Math.max(0, Math.round(input.value)),
    purchaseDate: input.purchaseDate,
    warrantyUntil: input.warrantyUntil,
    status: input.status,
    holderName: input.holderName.trim() || 'Kho hành chính',
    holderPosition: input.holderPosition.trim(),
    holderDept: input.department.trim(),
    location: input.location.trim(),
    supplier: input.supplier.trim(),
    room: input.room.trim(),
    conditionNote: input.conditionNote.trim(),
    shared: input.shared,
    purchaseRequestId: input.purchaseRequestId,
    specsSummary: note || input.group,
    assignmentHistory: [],
    updatedAt: input.nowIso,
  };
}

export function officeAssetIssue(asset: Pick<ERPAsset, 'assetCode' | 'name' | 'category' | 'value' | 'purchaseDate'>): string {
  if (!asset.assetCode.trim() || asset.assetCode.trim().length > 64) return 'Cần mã tài sản, tối đa 64 ký tự.';
  if (!asset.name.trim() || asset.name.trim().length > 300) return 'Cần tên tài sản.';
  if (!isOfficeGroup(asset.category)) return 'Nhóm tài sản văn phòng không hợp lệ.';
  if (!Number.isFinite(asset.value) || asset.value < 0) return 'Nguyên giá không được âm.';
  if (!asset.purchaseDate.trim()) return 'Cần ngày mua.';
  return '';
}

/**
 * Thu hồi, điều chuyển: bên giao là người đang giữ, không phải nhân sự hành chính đang thao tác.
 * Cấp phát: bên giao là người hành chính đang thao tác, kèm phòng của chính người đó.
 */
export function movementFrom(asset: Pick<ERPAsset, 'holderName' | 'holderDept' | 'department'>, kind: MovementKind, actorName: string, actorDept = ''): { fromPerson: string; fromDepartment: string } {
  if (kind === 'THU_HOI' || kind === 'DIEU_CHUYEN') {
    return {
      fromPerson: asset.holderName.trim() || 'Người đang giữ',
      fromDepartment: (asset.holderDept || asset.department || '').trim(),
    };
  }
  return {
    fromPerson: actorName.trim() || 'Hành chính',
    fromDepartment: (actorDept || asset.holderDept || asset.department || '').trim(),
  };
}

export function movementBlocked(asset: Pick<ERPAsset, 'status'>): string {
  if (asset.status === 'LIQUIDATED') return 'Tài sản đã thanh lý, không cấp phát hay điều chuyển.';
  return '';
}

export function buildMovementRecord(input: {
  id: string;
  kind: MovementKind;
  date: string;
  fromPerson: string;
  fromDepartment: string;
  toPerson: string;
  toPosition: string;
  toDepartment: string;
  location: string;
  room: string;
  condition: string;
  purpose: string;
}): AssetAssignmentRecord {
  const prefix = input.kind === 'THU_HOI' ? 'BBTH' : input.kind === 'DIEU_CHUYEN' ? 'BBDC' : 'BBBG';
  return {
    id: input.id,
    handoverCode: `${prefix}-${input.id.replace(/[^a-zA-Z0-9]/g, '').slice(-8)}`,
    date: input.date,
    fromPerson: input.fromPerson.trim(),
    fromDepartment: input.fromDepartment.trim(),
    toPerson: input.toPerson.trim(),
    toPosition: input.toPosition.trim(),
    toDepartment: input.toDepartment.trim(),
    location: input.location.trim(),
    room: input.room.trim(),
    condition: input.condition.trim(),
    purpose: input.purpose.trim(),
    movementKind: input.kind,
    approvalStatus: 'PENDING',
  };
}

export function movementIssue(record: Pick<AssetAssignmentRecord, 'movementKind' | 'toPerson' | 'toDepartment' | 'location' | 'condition'>): string {
  if (!record.toDepartment.trim()) return 'Cần phòng nhận.';
  if (record.movementKind !== 'THU_HOI' && !record.toPerson.trim()) return 'Cần người nhận.';
  if (!record.location.trim()) return 'Cần vị trí.';
  if (!record.condition.trim()) return 'Cần tình trạng lúc bàn giao.';
  return '';
}

export function applyMovement(asset: ERPAsset, record: AssetAssignmentRecord, nowIso: string): ERPAsset {
  const kind = record.movementKind || 'CAP_PHAT';
  const history = [record, ...(asset.assignmentHistory || [])];
  if (kind === 'THU_HOI') {
    return {
      ...asset,
      status: 'AVAILABLE',
      holderName: record.toPerson.trim() || 'Kho hành chính',
      holderPosition: '',
      holderDept: record.toDepartment,
      department: record.toDepartment,
      location: record.location,
      room: '',
      conditionNote: record.condition,
      assignmentHistory: history,
      updatedAt: nowIso,
    };
  }
  return {
    ...asset,
    status: asset.status === 'BROKEN' ? 'BROKEN' : 'IN_USE',
    holderName: record.toPerson,
    holderPosition: record.toPosition,
    holderDept: record.toDepartment,
    department: record.toDepartment || asset.department,
    location: record.location,
    room: record.room || asset.room,
    conditionNote: record.condition,
    assignmentHistory: history,
    updatedAt: nowIso,
  };
}

export function usageIssue(doc: Pick<OfficeDoc, 'assetId' | 'startAt' | 'endAt' | 'note'>): string {
  if (!doc.assetId) return 'Chọn tài sản dùng chung.';
  if (!doc.startAt) return 'Cần thời điểm bắt đầu.';
  if (doc.endAt && doc.endAt < doc.startAt) return 'Giờ trả phải sau giờ nhận.';
  if (doc.note && doc.note.length > 2000) return 'Ghi chú quá dài.';
  return '';
}

export function planIssue(doc: Pick<OfficeDoc, 'assetId' | 'cycleEvery' | 'cycleUnit' | 'nextDue' | 'title'>): string {
  if (!doc.assetId) return 'Chọn tài sản cần bảo dưỡng.';
  if (!doc.title.trim()) return 'Cần tên kế hoạch.';
  if (!doc.cycleEvery || !Number.isInteger(doc.cycleEvery) || doc.cycleEvery < 1 || doc.cycleEvery > 120) {
    return 'Chu kỳ từ 1 đến 120.';
  }
  if (doc.cycleUnit !== 'DAY' && doc.cycleUnit !== 'MONTH') return 'Chu kỳ tính theo ngày hoặc tháng.';
  if (!doc.nextDue || !/^\d{4}-\d{2}-\d{2}$/.test(doc.nextDue)) return 'Cần ngày đến hạn.';
  return '';
}

export function completePlan(plan: OfficeDoc, today: string, note: string, by: string, cost: number, nowIso: string): OfficeDoc {
  const every = plan.cycleEvery || 1;
  const unit = plan.cycleUnit === 'DAY' ? 'DAY' : 'MONTH';
  const next = addCycle(today, every, unit);
  const entry: OfficeHistory = {
    at: today,
    note: note.trim().slice(0, 500),
    by: by.trim().slice(0, 120),
    cost: Math.max(0, Math.round(cost || 0)),
  };
  return {
    ...plan,
    lastDone: today,
    nextDue: next || plan.nextDue,
    history: [...(plan.history || []), entry].slice(-40),
    updatedAt: nowIso,
  };
}

export function repairIssue(doc: Pick<OfficeDoc, 'assetId' | 'reason' | 'photo'>): string {
  if (!doc.assetId) return 'Chọn tài sản bị hỏng.';
  const text = doc.reason?.trim() || '';
  if (text.length < 5 || text.length > 2000) return 'Mô tả hỏng từ 5 đến 2000 ký tự.';
  if (doc.photo && doc.photo.length > 160000) return 'Ảnh quá lớn. Chọn ảnh nhỏ hơn.';
  return '';
}

export function repairCloseIssue(result: string, cost: number): string {
  if (result.trim().length < 2 || result.trim().length > 2000) return 'Cần kết quả xử lý.';
  if (!Number.isFinite(cost) || cost < 0) return 'Chi phí không được âm.';
  return '';
}

export function disposalIssue(doc: Pick<OfficeDoc, 'assetId' | 'reason' | 'estimate'>): string {
  if (!doc.assetId) return 'Chọn tài sản đề nghị thanh lý.';
  if (!doc.reason || doc.reason.trim().length < 5) return 'Cần lý do thanh lý.';
  if (doc.estimate === undefined || !Number.isFinite(doc.estimate) || doc.estimate < 0) return 'Cần giá trị thanh lý dự kiến.';
  return '';
}

export function applyLiquidation(asset: ERPAsset, nowIso: string): ERPAsset {
  return {
    ...asset,
    status: 'LIQUIDATED',
    shared: false,
    holderName: 'Đã thanh lý',
    holderPosition: '',
    updatedAt: nowIso,
  };
}

export interface StockAsset {
  id: string;
  assetCode: string;
  name: string;
  entity: string;
  category?: string;
  status?: string;
  department?: string;
  holderDept?: string;
  room?: string;
}

/** Thẻ cũ ghi "Phòng hành chính nhân sự", thẻ mới ghi "Văn phòng": cùng một phòng, kiểm kê phải gom chung. */
function deptKey(value: string | undefined): string {
  return officeAssetVisibleDeptName('', (value || '').trim()).toLowerCase();
}

export function stockDepartmentMatch(asset: StockAsset, departmentName: string): boolean {
  if (!departmentName.trim()) return true;
  const key = deptKey(departmentName);
  return [asset.department, asset.holderDept, asset.room].some((value) => deptKey(value) === key);
}

/** Danh sách phòng để chọn khi mở phiên kiểm kê: mỗi phòng một dòng, không lặp theo tên cũ và tên mới. */
export function stockDepartmentNames(names: readonly (string | undefined)[]): string[] {
  const seen = new Map<string, string>();
  for (const raw of names) {
    const name = officeAssetVisibleDeptName('', (raw || '').trim());
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  }
  return [...seen.values()];
}

/** Số tiền gõ vào hộp hỏi: nhận 1500000, 1.500.000 hoặc 1,500,000. null khi không đọc được. */
export function parseVnd(raw: string): number | null {
  const text = raw.trim().replace(/\s|đ$/gi, '');
  if (text === '') return 0;
  if (!/^(\d+|\d{1,3}([.,]\d{3})+)$/.test(text)) return null;
  return Number(text.replace(/[.,]/g, ''));
}

export function seedStockLines(
  assets: readonly StockAsset[],
  entity: string,
  departmentName: string,
  includeTechnical = false,
): { lines: StockLine[]; omitted: number } {
  const pool = assets.filter((asset) => asset.entity === entity
    && asset.status !== 'LIQUIDATED'
    && stockDepartmentMatch(asset, departmentName)
    && (includeTechnical || isOfficeAsset(asset)));
  const lines = pool.slice(0, 400).map((asset) => ({
    assetId: asset.id,
    assetCode: asset.assetCode,
    name: asset.name,
    result: 'CHUA' as const,
    note: '',
  }));
  return { lines, omitted: Math.max(0, pool.length - lines.length) };
}

export function codeFromScan(raw: string): string {
  const text = raw.trim();
  if (!text) return '';
  try {
    const url = new URL(text);
    const query = url.searchParams.get('assetVerify') || url.searchParams.get('asset') || '';
    if (query.trim()) return decodeURIComponent(query.trim());
  } catch {
    // Không phải URL: coi cả chuỗi là mã.
  }
  const match = /assetVerify=([^&\s]+)/.exec(text);
  if (match) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return text;
}

export function applyScan(
  lines: readonly StockLine[],
  known: readonly StockAsset[],
  raw: string,
): { lines: StockLine[]; message: string } {
  const code = codeFromScan(raw);
  if (!code) return { lines: [...lines], message: 'Chưa có mã.' };
  const next = lines.map((line) => ({ ...line }));
  const found = next.find((line) => line.assetCode.toLowerCase() === code.toLowerCase());
  if (found) {
    if (found.result !== 'HONG') found.result = 'DU';
    return { lines: next, message: found.result === 'HONG' ? `${code} đang ghi hỏng.` : `Đã tick ${code}.` };
  }
  if (next.length >= 400) return { lines: next, message: 'Phiên kiểm kê đã đủ 400 dòng.' };
  const asset = known.find((item) => item.assetCode.toLowerCase() === code.toLowerCase() || item.id === code);
  next.push({
    assetId: asset?.id || '',
    assetCode: asset?.assetCode || code,
    name: asset?.name || 'Không có trong danh mục phiên này',
    result: 'THUA',
    note: asset ? 'Ngoài phạm vi phòng đang kiểm' : 'Không thấy trong danh mục',
  });
  return { lines: next, message: `${asset?.assetCode || code} ghi thừa.` };
}

export function setStockResult(lines: readonly StockLine[], assetCode: string, result: StockResult, note?: string): StockLine[] {
  return lines.map((line) => (
    line.assetCode === assetCode
      ? { ...line, result, note: note === undefined ? line.note : note.slice(0, 300) }
      : line
  ));
}

/** Ghép kết quả hai người kiểm: giữ chỉnh sửa của từng bên so với mốc chung, không để lần ghi sau xóa mã người kia. */
export function mergeStockLines(base: readonly StockLine[], local: readonly StockLine[], remote: readonly StockLine[]): StockLine[] {
  const keyOf = (line: StockLine) => `${line.assetCode}\n${line.name}`;
  const baseMap = new Map(base.map((line) => [keyOf(line), line]));
  const changed = new Map<string, StockLine>();
  for (const line of local) {
    const prev = baseMap.get(keyOf(line));
    if (!prev || prev.result !== line.result || prev.note !== line.note) changed.set(keyOf(line), line);
  }
  const seen = new Set<string>();
  const merged: StockLine[] = remote.map((line) => {
    const key = keyOf(line);
    seen.add(key);
    return changed.get(key) || line;
  });
  for (const line of local) {
    const key = keyOf(line);
    if (!seen.has(key)) merged.push(changed.get(key) || line);
  }
  return merged;
}

export function closeStockLines(lines: readonly StockLine[]): StockLine[] {
  return lines.map((line) => (line.result === 'CHUA' ? { ...line, result: 'THIEU' as const } : line));
}

/**
 * Người khác vừa ghi phiên kiểm kê: ghép phần mình đổi vào bản mới nhất. Khi chốt phiên, dòng mình chưa kiểm
 * (thành "thiếu" lúc chốt) không được đè lên kết quả người kia vừa tick.
 */
export function mergeStocktake(base: OfficeDoc, next: OfficeDoc, remote: OfficeDoc): OfficeDoc {
  const closing = next.status === 'CLOSED';
  const before = new Map((base.lines || []).map((line) => [line.assetCode, line.result]));
  const mine = closing
    ? (next.lines || []).map((line) => (line.result === 'THIEU' && before.get(line.assetCode) === 'CHUA' ? { ...line, result: 'CHUA' as const } : line))
    : next.lines || [];
  const merged = mergeStockLines(base.lines || [], mine, remote.lines || []);
  return { ...next, lines: closing ? closeStockLines(merged) : merged, rev: (remote.rev || 0) + 1 };
}

export function stockSummary(lines: readonly StockLine[]): Record<StockResult, number> {
  const summary: Record<StockResult, number> = { DU: 0, THUA: 0, THIEU: 0, HONG: 0, CHUA: 0 };
  for (const line of lines) summary[line.result] += 1;
  return summary;
}

export function stocktakeSheet(doc: OfficeDoc): (string | number)[][] {
  const summary = stockSummary(doc.lines || []);
  return [
    ['Mã tài sản', 'Tên', 'Kết quả', 'Ghi chú'],
    ...(doc.lines || []).map((line) => [line.assetCode, line.name, stockResultLabel(line.result), line.note]),
    [],
    ['Đủ', summary.DU, 'Thừa', summary.THUA],
    ['Thiếu', summary.THIEU, 'Hỏng', summary.HONG],
  ];
}

export function officeStatusLabel(doc: OfficeDoc, approvalStatus?: string): string {
  if (doc.kind === 'PURCHASE' || doc.kind === 'DISPOSAL') {
    if (doc.status === 'DRAFT') return 'Nháp';
    if (doc.status === 'SUBMITTED' && approvalOutcome(doc, approvalStatus) === 'Đã phê duyệt') return doc.kind === 'PURCHASE' ? 'Đã duyệt' : 'Đã duyệt thanh lý';
    if (doc.status === 'SUBMITTED' && approvalOutcome(doc, approvalStatus) === 'Từ chối') return 'Bị từ chối';
    if (doc.status === 'SUBMITTED') return 'Chờ phê duyệt';
    if (doc.status === 'PURCHASED') return 'Đã mua';
    if (doc.status === 'RECEIVED') return 'Đã nhận hàng';
    if (doc.status === 'DONE') return 'Đã thanh lý';
  }
  if (doc.kind === 'REPAIR') {
    if (doc.status === 'OPEN') return 'Chờ xử lý';
    if (doc.status === 'IN_PROGRESS') return 'Đang xử lý';
    if (doc.status === 'DONE') return 'Đã xong';
  }
  if (doc.kind === 'PLAN') return doc.status === 'PAUSED' ? 'Tạm dừng' : 'Đang theo dõi';
  if (doc.kind === 'STOCKTAKE') return doc.status === 'CLOSED' ? 'Đã chốt' : 'Đang kiểm';
  if (doc.kind === 'USAGE') return 'Đã ghi';
  return doc.status;
}

/** Nội dung đưa vào tiêu đề tờ trình để người duyệt đọc được khi không mở được hồ sơ. */
export function approvalSummary(doc: OfficeDoc): string {
  if (doc.kind === 'PURCHASE') {
    const lines = (doc.items || []).map((item) => `${item.qty} ${item.name.trim()} (${Math.round(item.estimate).toLocaleString('vi-VN')} đ)`).join('; ');
    return `${doc.title.trim()}. ${lines}. Lý do: ${(doc.reason || '').trim()}. Phòng: ${doc.departmentName}.`.slice(0, 2000);
  }
  if (doc.kind === 'DISPOSAL') {
    return `Thanh lý ${doc.assetCode || ''} ${doc.title.trim()}. Lý do: ${(doc.reason || '').trim()}. Giá trị dự kiến: ${Math.round(doc.estimate || 0).toLocaleString('vi-VN')} đ.`.slice(0, 2000);
  }
  return doc.title.trim().slice(0, 2000);
}

export function officeSaveError(error: unknown): string {
  const code = String((error as { code?: string })?.code || '');
  const message = error instanceof Error ? error.message : '';
  if (code.includes('permission-denied') || message.toLowerCase().includes('permission')) {
    return 'Bạn không có quyền ghi hồ sơ này.';
  }
  return 'Không lưu được. Thử lại sau.';
}
