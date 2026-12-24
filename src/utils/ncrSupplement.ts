/**
 * Bổ sung biên bản NCR (GY-0011): mã sản phẩm, nhà cung cấp, tệp hàng lỗi, hạn xử lý,
 * người mua, trưởng phòng Mua hàng và Quản lý Sản xuất.
 * Chỉ áp dụng cho biên bản khâu IQC. Một biên bản một mã. Không có số ngày xử lý mặc định.
 * "Sắp đến hạn" chỉ là cách hiện trên danh sách: hạn trong hôm nay hoặc 3 ngày tới.
 */
import { PRODUCTS_LIST } from '../data/migData';

export const PURCHASING_DEPARTMENT = 'PHONG_MUA_HANG_KHO';
/** Nhóm quyền của đơn vị Quản lý sản xuất (MIG), CN. Đồng Nai (MVN) và Sản xuất (MSG). */
export const PRODUCTION_DEPARTMENT = 'KHOI_SAN_XUAT_MES';
export const SALES_DEPARTMENT = 'PHONG_KINH_DOANH';
export const QUALITY_SUBSYSTEM = '12_CHAT_LUONG';
export const NCR_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const NCR_MAX_IMAGES = 6;
export const NCR_MAX_PDFS = 2;
export const NCR_DUE_SOON_DAYS = 3;
export const NCR_MAX_PROCESS_DAYS = 3660;

export const NCR_CONTENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf'
] as const;

const CONTENT_TYPE_SET = new Set<string>(NCR_CONTENT_TYPES);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type NcrDueState = 'NONE' | 'ON_TRACK' | 'DUE_SOON' | 'OVERDUE';
export type NcrFileKind = 'image' | 'pdf';

export interface NcrDefectFile {
  id: string;
  name: string;
  storagePath: string;
  contentType: string;
  size: number;
  kind: NcrFileKind;
  uploadedAt: string;
}

export interface NcrNamedPerson {
  uid: string;
  name: string;
}

export interface NcrSupplementFields {
  issuedOn?: string;
  productCode?: string;
  productName?: string;
  supplierName?: string;
  processDays?: number | null;
  processDueOn?: string;
  buyerUid?: string;
  buyerName?: string;
  purchasingHeads?: NcrNamedPerson[];
  productionManagers?: NcrNamedPerson[];
  defectFiles?: NcrDefectFile[];
  createdAt?: string;
}

export interface NcrDraft {
  productCode: string;
  supplierName: string;
  issuedOn: string;
  processDays: string;
  processDueOn: string;
  buyerUid: string;
}

export interface CatalogProduct {
  code: string;
  name: string;
}

export interface StaffPick {
  uid: string;
  name: string;
  departmentName: string;
}

type AccountLike = {
  id?: string;
  fullName?: string;
  departmentCode?: string;
  departmentName?: string;
  role?: string;
  entity?: string;
  status?: string;
  accountKind?: string;
};

type PriceLike = {
  productCode?: string;
  productName?: string;
  entity?: string;
};

export function emptyNcrDraft(): NcrDraft {
  return {
    productCode: '',
    supplierName: '',
    issuedOn: '',
    processDays: '',
    processDueOn: '',
    buyerUid: ''
  };
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function todayIso(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

export function isoDateInVietnam(value: string | undefined): string {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return isIsoDate(value) ? value : '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return todayIso(date);
}

export function addCalendarDays(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysBetween(from: string, to: string): number | null {
  if (!isIsoDate(from) || !isIsoDate(to)) return null;
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

export function formatVnDate(iso: string): string {
  if (!isIsoDate(iso)) return '';
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size < 0) return '';
  if (size < 1024) return `${Math.round(size)} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/** Ngày lập. Biên bản cũ không có ngày lập thì lấy createdAt, rồi mốc lịch sử đầu tiên. */
export function ncrAnchorDate(record: {
  issuedOn?: string;
  createdAt?: string;
  history?: Array<{ at?: string }>;
}): string {
  if (isIsoDate(record.issuedOn)) return record.issuedOn;
  const created = isoDateInVietnam(record.createdAt);
  if (created) return created;
  const first = record.history?.find((event) => event?.at);
  return isoDateInVietnam(first?.at);
}

export function ncrDeadline(record: {
  issuedOn?: string;
  createdAt?: string;
  history?: Array<{ at?: string }>;
  processDays?: number | null;
  processDueOn?: string;
}): { issued: string; due: string; days: number | null } {
  const issued = ncrAnchorDate(record);
  if (isIsoDate(record.processDueOn)) {
    return { issued, due: record.processDueOn, days: issued ? daysBetween(issued, record.processDueOn) : null };
  }
  if (typeof record.processDays === 'number' && Number.isInteger(record.processDays) && record.processDays >= 0 && issued) {
    return { issued, due: addCalendarDays(issued, record.processDays), days: record.processDays };
  }
  return { issued, due: '', days: null };
}

export function ncrDueState(due: string, today: string): NcrDueState {
  if (!isIsoDate(due) || !isIsoDate(today)) return 'NONE';
  if (due < today) return 'OVERDUE';
  const span = daysBetween(today, due);
  if (span != null && span <= NCR_DUE_SOON_DAYS) return 'DUE_SOON';
  return 'ON_TRACK';
}

export function ncrDueLabel(state: NcrDueState): string {
  if (state === 'OVERDUE') return 'Quá hạn';
  if (state === 'DUE_SOON') return 'Sắp đến hạn';
  if (state === 'ON_TRACK') return 'Còn hạn';
  return '';
}

export function ncrFieldsEditable(status: string | undefined): boolean {
  return status === 'OPEN' || status === 'IN_PROGRESS' || status === 'REJECTED';
}

export function catalogProducts(
  entity: string,
  pricePolicies: PriceLike[] = []
): CatalogProduct[] {
  const rows = new Map<string, CatalogProduct>();
  for (const item of PRODUCTS_LIST) {
    if (item.entity !== entity || !item.code) continue;
    rows.set(item.code, { code: item.code, name: item.name || item.code });
  }
  for (const policy of pricePolicies) {
    const code = (policy.productCode || '').trim();
    if (!code || policy.entity !== entity || rows.has(code)) continue;
    rows.set(code, { code, name: (policy.productName || '').trim() || code });
  }
  return [...rows.values()].sort((a, b) => a.code.localeCompare(b.code, 'vi'));
}

function usableAccount(account: AccountLike | null | undefined): account is AccountLike & { id: string } {
  if (!account?.id) return false;
  if (account.accountKind === 'CUSTOMER') return false;
  if (account.status === 'LOCKED' || account.status === 'DELETED') return false;
  return true;
}

function coversEntity(account: AccountLike, entity: string): boolean {
  return account.entity === entity || account.entity === 'ALL';
}

function toPick(account: AccountLike & { id: string }): StaffPick {
  return {
    uid: account.id,
    name: (account.fullName || '').trim() || account.id,
    departmentName: (account.departmentName || '').trim()
  };
}

function picks(
  accounts: AccountLike[],
  entity: string,
  headsOnly: boolean
): StaffPick[] {
  const rows: StaffPick[] = [];
  for (const account of accounts) {
    if (!usableAccount(account) || !coversEntity(account, entity)) continue;
    if (headsOnly && (account.role !== 'DEPT_HEAD' || account.departmentCode !== PURCHASING_DEPARTMENT)) continue;
    rows.push(toPick(account));
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

export function buyerOptions(accounts: AccountLike[], entity: string): StaffPick[] {
  return picks(accounts, entity, false);
}

/** Trưởng phòng Mua hàng: vai trò DEPT_HEAD của phòng PHONG_MUA_HANG_KHO, cùng pháp nhân hoặc ALL. */
export function purchasingHeadsOf(accounts: AccountLike[], entity: string): StaffPick[] {
  return picks(accounts, entity, true);
}

/**
 * Quản lý Sản xuất: nhân sự nhóm quyền KHOI_SAN_XUAT_MES cùng pháp nhân hoặc ALL.
 * orgStructure gắn đơn vị "Quản lý sản xuất" (MIG), "CN. Đồng Nai" (MVN) và "Sản xuất" (MSG)
 * vào nhóm quyền này. Không chỉ lấy DEPT_HEAD vì MIG giao trưởng phòng cho Tổng Giám đốc
 * (hồ sơ BAN_TONG_GIAM_DOC).
 */
export function productionManagersOf(accounts: AccountLike[], entity: string): StaffPick[] {
  const rows: StaffPick[] = [];
  for (const account of accounts) {
    if (!usableAccount(account) || !coversEntity(account, entity)) continue;
    if (account.departmentCode !== PRODUCTION_DEPARTMENT) continue;
    rows.push(toPick(account));
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

export function ncrDisplayedHeads(
  record: { purchasingHeads?: NcrNamedPerson[] } | null | undefined,
  accounts: AccountLike[],
  entity: string
): NcrNamedPerson[] {
  const live = purchasingHeadsOf(accounts, entity).map((head) => ({ uid: head.uid, name: head.name }));
  if (live.length) return live;
  return (record?.purchasingHeads || []).filter((head) => head?.uid && head?.name);
}

export function ncrDisplayedProduction(
  record: { productionManagers?: NcrNamedPerson[] } | null | undefined,
  accounts: AccountLike[],
  entity: string
): NcrNamedPerson[] {
  const live = productionManagersOf(accounts, entity).map((person) => ({ uid: person.uid, name: person.name }));
  if (live.length) return live;
  return (record?.productionManagers || []).filter((person) => person?.uid && person?.name);
}

/** Bổ sung GY-0011 (mã, NCC, ảnh, hạn, người mua) chỉ dùng cho khâu IQC. */
export function ncrIsIqc(stage: unknown): boolean {
  return stage === 'IQC';
}

export function ncrDueApplies(record: { stage?: string; status?: string }): boolean {
  return ncrIsIqc(record.stage) && ncrTracksDeadline(record.status);
}

/** Biên bản IPQC/OQC cũ đã lưu trường bổ sung hoặc tệp: vẫn hiện chỉ đọc. issuedOn tự điền không tính. */
export function ncrHasSavedSupplement(record: NcrSupplementFields | null | undefined): boolean {
  if (!record) return false;
  if ((record.productCode || '').trim()) return true;
  if ((record.supplierName || '').trim()) return true;
  if ((record.buyerUid || '').trim() || (record.buyerName || '').trim()) return true;
  if (isIsoDate(record.processDueOn)) return true;
  if (typeof record.processDays === 'number' && Number.isInteger(record.processDays) && record.processDays >= 0) return true;
  if ((record.defectFiles || []).length > 0) return true;
  if ((record.purchasingHeads || []).some((head) => head?.uid && head?.name)) return true;
  if ((record.productionManagers || []).some((person) => person?.uid && person?.name)) return true;
  return false;
}

/**
 * Phòng Kinh doanh xem phân hệ 12 và biên bản NCR IQC, kể cả khi erp_departments trên máy thật
 * chưa kịp thêm 12_CHAT_LUONG. Cùng cách Mục 17 mở cho Kinh doanh khi seed đổi mà dữ liệu quyền cũ còn.
 */
export function ncrSalesQualitySubsystems(
  user: { departmentCode?: string; accountKind?: string; status?: string } | null | undefined
): string[] {
  if (!user || user.departmentCode !== SALES_DEPARTMENT) return [];
  if (user.accountKind && user.accountKind !== 'STAFF') return [];
  if (user.status && user.status !== 'ACTIVE') return [];
  return [QUALITY_SUBSYSTEM];
}

export function applyNcrDraftChange(draft: NcrDraft, patch: Partial<NcrDraft>, issuedFallback: string): NcrDraft {
  const next: NcrDraft = { ...draft, ...patch };
  const issued = next.issuedOn || issuedFallback;
  if (Object.prototype.hasOwnProperty.call(patch, 'processDays')) {
    if (!next.processDays.trim()) next.processDueOn = '';
    else {
      const days = Number(next.processDays);
      if (Number.isInteger(days) && days >= 0 && days <= NCR_MAX_PROCESS_DAYS && isIsoDate(issued)) {
        next.processDueOn = addCalendarDays(issued, days);
      }
    }
  } else if (Object.prototype.hasOwnProperty.call(patch, 'processDueOn')) {
    const span = daysBetween(issued, next.processDueOn);
    next.processDays = span != null && span >= 0 && span <= NCR_MAX_PROCESS_DAYS ? String(span) : '';
    if (!next.processDueOn) next.processDays = '';
  } else if (Object.prototype.hasOwnProperty.call(patch, 'issuedOn') && next.processDays.trim()) {
    const days = Number(next.processDays);
    if (Number.isInteger(days) && days >= 0 && days <= NCR_MAX_PROCESS_DAYS && isIsoDate(issued)) {
      next.processDueOn = addCalendarDays(issued, days);
    }
  }
  return next;
}

export function draftFromRecord(record: NcrSupplementFields & { history?: Array<{ at?: string }> }): NcrDraft {
  const deadline = ncrDeadline(record);
  return {
    productCode: record.productCode || '',
    supplierName: record.supplierName || '',
    issuedOn: deadline.issued,
    processDays: deadline.days != null && deadline.due ? String(deadline.days) : '',
    processDueOn: deadline.due,
    buyerUid: record.buyerUid || ''
  };
}

export function supplementIssue(
  draft: NcrDraft,
  issuedFallback: string,
  catalog: CatalogProduct[],
  buyers: StaffPick[],
  legacyProductCode = ''
): string | null {
  const code = draft.productCode.trim();
  if (code && code !== legacyProductCode && !catalog.some((item) => item.code === code)) {
    return 'Mã sản phẩm phải chọn từ danh mục của pháp nhân này.';
  }
  if (draft.supplierName.trim().length > 200) return 'Tên nhà cung cấp quá dài.';
  if (draft.buyerUid && !buyers.some((buyer) => buyer.uid === draft.buyerUid)) {
    return 'Người mua không thuộc pháp nhân của biên bản.';
  }
  const issued = draft.issuedOn || issuedFallback;
  const hasDays = draft.processDays.trim() !== '';
  const hasDue = draft.processDueOn.trim() !== '';
  if ((hasDays || hasDue) && !isIsoDate(issued)) return 'Cần ngày lập biên bản để tính hạn.';
  if (issued && !isIsoDate(issued)) return 'Ngày lập biên bản không hợp lệ.';
  if (!hasDays && !hasDue) return null;
  const days = Number(draft.processDays);
  if (!Number.isInteger(days) || days < 0 || days > NCR_MAX_PROCESS_DAYS) {
    return 'Số ngày xử lý không hợp lệ. Để trống nếu chưa chốt hạn.';
  }
  if (!isIsoDate(draft.processDueOn)) return 'Ngày hạn xử lý không hợp lệ.';
  if (daysBetween(issued, draft.processDueOn) !== days) {
    return 'Hạn xử lý phải tính từ ngày lập biên bản.';
  }
  return null;
}

export function supplementFromDraft(
  draft: NcrDraft,
  catalog: CatalogProduct[],
  buyers: StaffPick[],
  heads: NcrNamedPerson[],
  legacyProductName = '',
  issuedFallback = '',
  productionManagers: NcrNamedPerson[] = []
): NcrSupplementFields {
  const issuedOn = draft.issuedOn || issuedFallback;
  const code = draft.productCode.trim();
  const product = catalog.find((item) => item.code === code);
  const buyer = buyers.find((item) => item.uid === draft.buyerUid);
  const fields: NcrSupplementFields = {
    issuedOn,
    productCode: code,
    productName: product?.name || (code ? legacyProductName : ''),
    supplierName: draft.supplierName.trim(),
    buyerUid: buyer?.uid || '',
    buyerName: buyer?.name || '',
    purchasingHeads: heads.map((head) => ({ uid: head.uid, name: head.name })),
    productionManagers: productionManagers.map((person) => ({ uid: person.uid, name: person.name }))
  };
  if (draft.processDays.trim() && isIsoDate(draft.processDueOn)) {
    fields.processDays = Number(draft.processDays);
    fields.processDueOn = draft.processDueOn;
  } else {
    fields.processDays = null;
    fields.processDueOn = '';
  }
  return fields;
}

export function ncrContentType(file: { name: string; type: string }): string {
  const raw = (file.type || '').trim().toLowerCase();
  if (raw === 'image/jpg') return 'image/jpeg';
  if (CONTENT_TYPE_SET.has(raw)) return raw;
  const ext = file.name.toLowerCase().split('.').pop() || '';
  const fromExt: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    heic: 'image/heic',
    heif: 'image/heif',
    pdf: 'application/pdf'
  };
  return fromExt[ext] || raw;
}

export function ncrFileKind(contentType: string): NcrFileKind | null {
  if (contentType === 'application/pdf') return 'pdf';
  if (contentType.startsWith('image/') && CONTENT_TYPE_SET.has(contentType)) return 'image';
  return null;
}

export function countNcrFiles(files: Array<{ kind?: string; contentType?: string }>): { images: number; pdfs: number } {
  let images = 0;
  let pdfs = 0;
  for (const file of files) {
    const kind = file.kind || ncrFileKind(file.contentType || '');
    if (kind === 'image') images += 1;
    else if (kind === 'pdf') pdfs += 1;
  }
  return { images, pdfs };
}

export function ncrAttachmentIssue(
  file: { name: string; type: string; size: number },
  counts: { images: number; pdfs: number }
): string | null {
  const contentType = ncrContentType(file);
  const kind = ncrFileKind(contentType);
  if (!kind) return 'Chỉ nhận ảnh (png, jpg, webp, heic) và PDF.';
  if (!Number.isFinite(file.size) || file.size <= 0) return 'Tệp đang trống.';
  if (file.size > NCR_MAX_FILE_BYTES) return 'Mỗi tệp tối đa 10 MB.';
  if (kind === 'image' && counts.images >= NCR_MAX_IMAGES) return `Mỗi mã tối đa ${NCR_MAX_IMAGES} ảnh.`;
  if (kind === 'pdf' && counts.pdfs >= NCR_MAX_PDFS) return `Mỗi mã tối đa ${NCR_MAX_PDFS} PDF.`;
  return null;
}

export function ncrImageReminder(productCode: string, imageCount: number): string | null {
  if (!productCode.trim() || imageCount > 0) return null;
  return 'Nên đính ít nhất 1 ảnh hàng lỗi cho mã sản phẩm. Biên bản vẫn được lưu.';
}

/** Biên bản đã đóng không còn việc phải báo sắp hạn hay quá hạn. */
export function ncrTracksDeadline(status: string | undefined): boolean {
  return status !== 'CLOSED';
}

export function ncrNoticeLine(
  record: {
    code?: string;
    status?: string;
    stage?: string;
    buyerName?: string;
    purchasingHeads?: NcrNamedPerson[];
    productionManagers?: NcrNamedPerson[];
    issuedOn?: string;
    createdAt?: string;
    history?: Array<{ at?: string }>;
    processDays?: number | null;
    processDueOn?: string;
    entity?: string;
  },
  accounts: AccountLike[],
  today: string
): string | null {
  if (!ncrDueApplies(record)) return null;
  const deadline = ncrDeadline(record);
  const state = ncrDueState(deadline.due, today);
  if (state !== 'DUE_SOON' && state !== 'OVERDUE') return null;
  const heads = ncrDisplayedHeads(record, accounts, record.entity || '');
  const production = ncrDisplayedProduction(record, accounts, record.entity || '');
  const buyer = (record.buyerName || '').trim() || 'chưa chọn người mua';
  const headText = heads.length ? heads.map((head) => head.name).join(', ') : 'chưa có trưởng phòng Mua hàng';
  const productionText = production.length
    ? production.map((person) => person.name).join(', ')
    : 'chưa có Quản lý Sản xuất';
  return `${record.code || 'NCR'}: ${ncrDueLabel(state)} ${formatVnDate(deadline.due)}. Báo ${buyer}, ${headText} và ${productionText}.`;
}

export function ncrStoragePathOk(entity: string, ncrId: string, storagePath: string): boolean {
  return storagePath.startsWith(`mig-ncr/${entity}/${ncrId}/`) && !storagePath.includes('..');
}
