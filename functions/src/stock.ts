/**
 * Kho (phân hệ 09): danh mục vật tư, kho, phiếu nhập / xuất / điều chuyển / kiểm kê, thẻ kho, tồn và giá xuất kho.
 * Căn cứ: sheet "Cấu trúc phòng ban" (P. Mua hàng – XNK: mua hàng & kiểm soát tồn kho, kiểm đếm, bàn giao cho kho;
 * P. QLSX / CN Đồng Nai: quản lý tồn kho; P. TC-KT: xuất kho, quản lý kho phần mềm, giá thành) và lưu đồ giai đoạn VI.
 *
 * Mọi ghi vào erp_stock đi qua hàm máy chủ writeStock (stockCallables.ts), trong một giao dịch:
 * - Số tồn chỉ đổi khi ghi phiếu. Không có thao tác sửa tay số tồn (danh mục không nhận qty / value).
 * - Xuất vượt tồn bị chặn (không âm kho). Hai người cùng ghi: giao dịch xếp lượt, không ghi đè.
 * Rules chỉ cho đọc theo phòng (match /erp_stock).
 *
 * File này là lõi thuần (không phụ thuộc firebase-admin) để giao diện dùng lại và test chạy không cần emulator.
 *
 * Kế toán đọc (tính giá thành 154): tài liệu kind 'MOVE' (dòng thẻ kho) có account (152/153/155/156),
 * counterAccount (331, 621, 632...), amount, period, contractId, costFinal. Xem mô tả PR.
 */
import { entityOk, headOf, isActive, isBoard, memberOf, whoName, type Who } from './orderFlow';

export const STOCK_COLLECTION = 'erp_stock';

export type Entity = 'MIG' | 'MVN' | 'MSG';
export type Doc = Record<string, unknown>;

export interface StockWrite {
  id: string;
  data: Doc;
  /** Collection khác erp_stock (vd. tờ trình erp_approvals do máy chủ tạo). Bỏ trống: erp_stock. */
  collection?: string;
}

export type StockResult =
  | { ok: true; id: string; writes: StockWrite[]; /** Câu báo kết quả để giao diện hiện lại. */ info?: string }
  | { ok: false; code: 'invalid-argument' | 'permission-denied' | 'failed-precondition' | 'not-found' | 'aborted'; message: string };

const deny = (message = 'Không có quyền thực hiện thao tác này.'): StockResult => ({ ok: false, code: 'permission-denied', message });
const bad = (message: string): StockResult => ({ ok: false, code: 'invalid-argument', message });
const pre = (message: string): StockResult => ({ ok: false, code: 'failed-precondition', message });
const missing = (message: string): StockResult => ({ ok: false, code: 'not-found', message });
const stale = (message = 'Dữ liệu vừa được người khác cập nhật. Tải lại rồi thử lại.'): StockResult => ({ ok: false, code: 'aborted', message });

export const LINES_MAX = 100;
export const TEXT_MAX = 300;
export const NOTE_MAX = 1000;
export const BINS_MAX = 50;
export const QTY_MAX = 1e9;
export const COST_MAX = 1e12;
/** Kỳ khóa sổ đọc tối đa bấy nhiêu dòng thẻ kho trong một giao dịch. */
export const PERIOD_MOVES_MAX = 5000;

const str = (v: unknown): v is string => typeof v === 'string';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown): string => (str(v) ? v : '');
const n0 = (v: unknown): number => (num(v) ? v : 0);
const clip = (v: unknown, max: number): string => text(v).trim().slice(0, max);

/** Số lượng làm tròn 3 chữ số thập phân (kg, mét...). */
export const r3 = (x: number): number => Math.round(x * 1000) / 1000;
/** Tiền làm tròn đồng. */
export const money = (x: number): number => Math.round(x);

export function entityOf(v: unknown): Entity | null {
  return v === 'MIG' || v === 'MVN' || v === 'MSG' ? v : null;
}

// ---- Danh mục ----

/** Nhóm vật tư và tài khoản kho mặc định (Thông tư 200). */
export const ITEM_GROUPS = {
  NVL: { label: 'Nguyên vật liệu, linh kiện', account: '152' },
  CCDC: { label: 'Công cụ, dụng cụ', account: '153' },
  TP: { label: 'Thành phẩm', account: '155' },
  HH: { label: 'Hàng hóa', account: '156' },
} as const;
export type ItemGroup = keyof typeof ITEM_GROUPS;
export const STOCK_ACCOUNTS = ['152', '153', '155', '156'] as const;

/** Mã vật tư: giữ nguyên cách viết để hiển thị; khóa so sánh là chữ hoa, bỏ khoảng trắng hai đầu (khớp mã BOM). */
export function itemKey(code: string): string {
  return code.trim().toUpperCase();
}

export function itemCodeIssue(code: string): string {
  const c = code.trim();
  if (!c) return 'Nhập mã vật tư.';
  if (c.length > 64) return 'Mã vật tư tối đa 64 ký tự.';
  if (c.includes('/')) return 'Mã vật tư không được có dấu "/".';
  return '';
}

export function itemDocId(entity: Entity, code: string): string {
  return `it-${entity}-${encodeURIComponent(itemKey(code))}`;
}

export function warehouseCodeIssue(code: string): string {
  return /^[A-Z0-9_-]{1,20}$/.test(code) ? '' : 'Mã kho gồm chữ in hoa, số, "-" hoặc "_", tối đa 20 ký tự.';
}

export function warehouseDocId(entity: Entity, code: string): string {
  return `wh-${entity}-${code}`;
}

export function balanceDocId(entity: Entity, warehouseCode: string, code: string): string {
  return `bal-${entity}-${warehouseCode}-${encodeURIComponent(itemKey(code))}`;
}

export function settingsDocId(entity: Entity): string {
  return `set-${entity}`;
}

export function periodDocId(entity: Entity, period: string): string {
  return `per-${entity}-${period}`;
}

export function counterDocId(entity: Entity, prefix: string, year: string): string {
  return `ctr-${entity}-${prefix}-${year}`;
}

// ---- Quyền ----

export const DEPT = {
  MH: 'PHONG_MUA_HANG_KHO',
  SX: 'KHOI_SAN_XUAT_MES',
  KT: 'PHONG_TAI_CHINH_KE_TOAN',
  KD: 'PHONG_KINH_DOANH',
  CN: 'KHOI_RD_CONG_NGHE',
  QA: 'PHONG_QA_QC',
} as const;

/**
 * Người giữ kho: ghi phiếu, sửa danh mục. P. Mua hàng – XNK, P. QLSX (khối sản xuất), P. TC-KT, Ban TGĐ.
 * MVN: P. KH-SX-KD (mã PHONG_KINH_DOANH) cũng "mua hàng & kiểm soát tồn kho" (ô H3 sheet Cấu trúc phòng ban).
 */
export function canKeepStock(w: Who, entity: unknown, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, entity)) return false;
  if (isBoard(w)) return true;
  return memberOf(w, DEPT.MH, nowMs) || memberOf(w, DEPT.SX, nowMs) || memberOf(w, DEPT.KT, nowMs) ||
    (entity === 'MVN' && memberOf(w, DEPT.KD, nowMs));
}

/** Kiểm kê điều chỉnh: Trưởng P. Mua hàng, Trưởng khối SX, P. TC-KT, Ban TGĐ. */
export function canAdjustStock(w: Who, entity: unknown, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, entity)) return false;
  return isBoard(w) || headOf(w, DEPT.MH, nowMs) || headOf(w, DEPT.SX, nowMs) || memberOf(w, DEPT.KT, nowMs) ||
    (entity === 'MVN' && headOf(w, DEPT.KD, nowMs));
}

/** Khóa sổ kỳ, đổi phương pháp tính giá xuất kho: P. TC-KT hoặc Ban TGĐ. */
export function canCloseStock(w: Who, entity: unknown, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, entity)) return false;
  return isBoard(w) || memberOf(w, DEPT.KT, nowMs);
}

/** Mở lại kỳ đã khóa: Trưởng P. TC-KT hoặc Ban TGĐ. */
export function canReopenStock(w: Who, entity: unknown, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, entity)) return false;
  return isBoard(w) || headOf(w, DEPT.KT, nowMs);
}

/** Đọc (giống rules match /erp_stock): phòng liên quan, đúng pháp nhân. */
export function canReadStock(w: Who, entity: unknown, nowMs: number): boolean {
  if (!isActive(w) || !entityOk(w, entity)) return false;
  return isBoard(w) || Object.values(DEPT).some((d) => memberOf(w, d, nowMs));
}

// ---- Cài đặt, kỳ ----

/**
 * Phương pháp tính giá xuất kho.
 * BQ_THANG (mặc định): bình quân gia quyền cả tháng. Trong tháng phiếu xuất ghi giá tạm (bình quân tại lúc xuất);
 * khi khóa sổ, máy chủ tính lại đơn giá bình quân của tháng và sửa giá trị mọi dòng xuất trong tháng.
 * BQ_TUC_THOI: bình quân sau mỗi lần nhập; giá lúc xuất là giá chính thức, khóa sổ chỉ chốt số.
 * Bình quân tính theo vật tư trên cả pháp nhân (không tách từng kho), nên điều chuyển giữa kho không đổi giá.
 */
export const COST_METHODS = {
  BQ_THANG: 'Bình quân gia quyền cả tháng',
  BQ_TUC_THOI: 'Bình quân sau mỗi lần nhập',
} as const;
export type CostMethod = keyof typeof COST_METHODS;
export const DEFAULT_COST_METHOD: CostMethod = 'BQ_THANG';

export function costMethodOf(settings: Doc | null): CostMethod {
  const m = settings ? settings.costMethod : undefined;
  return m === 'BQ_TUC_THOI' || m === 'BQ_THANG' ? m : DEFAULT_COST_METHOD;
}

export function dateIssue(date: string, now: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return 'Ngày chứng từ không hợp lệ.';
  // Giờ Việt Nam: cho ghi đến hết ngày hôm nay.
  const today = new Date(Date.parse(now) + 7 * 3600 * 1000).toISOString().slice(0, 10);
  if (date > today) return 'Không ghi phiếu cho ngày trong tương lai.';
  if (date < '2000-01-01') return 'Ngày chứng từ không hợp lệ.';
  return '';
}

export function nextPeriod(period: string): string {
  const [y, m] = period.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

export function prevPeriod(period: string): string {
  const [y, m] = period.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** Kỳ đã khóa thì không ghi phiếu ngày thuộc kỳ đó hoặc trước đó. */
export function periodLocked(settings: Doc | null, period: string): boolean {
  const last = text(settings?.lastClosedPeriod);
  return last !== '' && period <= last;
}

// ---- Danh mục: lưu vật tư, kho ----

export interface ItemSaveInput {
  entity: unknown;
  code: unknown;
  name: unknown;
  unit: unknown;
  group: unknown;
  account?: unknown;
  minQty?: unknown;
  note?: unknown;
  active?: unknown;
  /** updatedAt đang thấy; '' khi tạo mới. */
  ifMatch?: unknown;
}

export function saveItem(w: Who, input: ItemSaveInput, prev: Doc | null, now: string): StockResult {
  const entity = entityOf(input.entity);
  if (!entity) return bad('Chọn pháp nhân.');
  if (!canKeepStock(w, entity, Date.parse(now))) return deny('Chỉ P. Mua hàng, khối Sản xuất, P. TC-KT hoặc Ban TGĐ sửa danh mục vật tư.');
  const code = clip(input.code, 64);
  const codeIssue = itemCodeIssue(code);
  if (codeIssue) return bad(codeIssue);
  const name = clip(input.name, TEXT_MAX);
  if (!name) return bad('Nhập tên vật tư.');
  const unit = clip(input.unit, 20);
  if (!unit) return bad('Nhập đơn vị tính.');
  const group = text(input.group) as ItemGroup;
  if (!(group in ITEM_GROUPS)) return bad('Chọn nhóm vật tư.');
  const account = text(input.account) || ITEM_GROUPS[group].account;
  if (!(STOCK_ACCOUNTS as readonly string[]).includes(account)) return bad('Tài khoản kho phải là 152, 153, 155 hoặc 156.');
  const minQty = input.minQty === undefined || input.minQty === null || input.minQty === '' ? 0 : input.minQty;
  if (!num(minQty) || minQty < 0 || minQty > QTY_MAX) return bad('Mức tồn tối thiểu không hợp lệ.');
  if (str(input.ifMatch)) {
    if (input.ifMatch === '' && prev) return bad(`Mã vật tư ${code} đã có trong danh mục.`);
    if (input.ifMatch !== '' && (!prev || prev.updatedAt !== input.ifMatch)) return stale();
  }
  const id = itemDocId(entity, code);
  const qty = prev ? n0(prev.qty) : 0;
  if (prev && qty !== 0) {
    if (text(prev.unit) !== unit) return pre('Vật tư đang có tồn, không đổi đơn vị tính được. Xuất hết hoặc lập mã mới.');
    if (text(prev.account) !== account) return pre('Vật tư đang có tồn, không đổi tài khoản kho được.');
  }
  if (prev && input.active === false && (qty !== 0 || n0(prev.reservedQty) !== 0)) {
    return pre('Vật tư còn tồn hoặc đang giữ chỗ cho đơn, chưa ngừng dùng được.');
  }
  const by = whoName(w);
  return {
    ok: true,
    id,
    writes: [{
      id,
      data: {
        // Số tồn, giá trị, giữ chỗ chỉ do phiếu kho ghi: giữ nguyên.
        qty: 0,
        value: 0,
        reservedQty: 0,
        lastCost: 0,
        ...(prev || {}),
        kind: 'ITEM',
        id,
        entity,
        code: prev ? text(prev.code) : code,
        key: itemKey(code),
        name,
        unit,
        group,
        account,
        minQty: r3(minQty),
        note: clip(input.note, NOTE_MAX),
        active: input.active !== false,
        createdAt: prev ? text(prev.createdAt) : now,
        createdBy: prev ? text(prev.createdBy) : by,
        updatedAt: now,
        updatedBy: by,
        updatedByUid: w.uid,
      },
    }],
  };
}

export interface WarehouseSaveInput {
  entity: unknown;
  code: unknown;
  name: unknown;
  address?: unknown;
  bins?: unknown;
  active?: unknown;
  ifMatch?: unknown;
}

export function saveWarehouse(w: Who, input: WarehouseSaveInput, prev: Doc | null, now: string): StockResult {
  const entity = entityOf(input.entity);
  if (!entity) return bad('Chọn pháp nhân.');
  if (!canKeepStock(w, entity, Date.parse(now))) return deny('Chỉ P. Mua hàng, khối Sản xuất, P. TC-KT hoặc Ban TGĐ khai báo kho.');
  const code = text(input.code).trim().toUpperCase();
  const issue = warehouseCodeIssue(code);
  if (issue) return bad(issue);
  const name = clip(input.name, TEXT_MAX);
  if (!name) return bad('Nhập tên kho.');
  const rawBins = Array.isArray(input.bins) ? input.bins : [];
  if (rawBins.length > BINS_MAX) return bad(`Tối đa ${BINS_MAX} vị trí trong một kho.`);
  const bins = [...new Set(rawBins.map((b) => clip(b, 40)).filter(Boolean))];
  if (str(input.ifMatch)) {
    if (input.ifMatch === '' && prev) return bad(`Mã kho ${code} đã có.`);
    if (input.ifMatch !== '' && (!prev || prev.updatedAt !== input.ifMatch)) return stale();
  }
  const id = warehouseDocId(entity, code);
  const by = whoName(w);
  return {
    ok: true,
    id,
    writes: [{
      id,
      data: {
        ...(prev || {}),
        kind: 'WAREHOUSE',
        id,
        entity,
        code,
        name,
        address: clip(input.address, TEXT_MAX),
        bins,
        active: input.active !== false,
        createdAt: prev ? text(prev.createdAt) : now,
        createdBy: prev ? text(prev.createdBy) : by,
        updatedAt: now,
        updatedBy: by,
        updatedByUid: w.uid,
      },
    }],
  };
}

export function saveSettings(w: Who, input: { entity: unknown; costMethod: unknown }, prev: Doc | null, now: string): StockResult {
  const entity = entityOf(input.entity);
  if (!entity) return bad('Chọn pháp nhân.');
  if (!canCloseStock(w, entity, Date.parse(now))) return deny('Chỉ P. TC-KT hoặc Ban TGĐ đổi phương pháp tính giá xuất kho.');
  const method = text(input.costMethod);
  if (!(method in COST_METHODS)) return bad('Phương pháp tính giá không hợp lệ.');
  const id = settingsDocId(entity);
  const history = Array.isArray(prev?.history) ? (prev!.history as Doc[]) : [];
  return {
    ok: true,
    id,
    writes: [{
      id,
      data: {
        lastClosedPeriod: '',
        firstPeriod: '',
        ...(prev || {}),
        kind: 'SETTINGS',
        id,
        entity,
        costMethod: method,
        history: [...history, { at: now, byUid: w.uid, by: whoName(w), costMethod: method }].slice(-30),
        updatedAt: now,
        updatedByUid: w.uid,
      },
    }],
  };
}

// ---- Phiếu kho ----

export const VOUCHER_TYPES = {
  NHAP: { label: 'Phiếu nhập kho', prefix: 'PN' },
  XUAT: { label: 'Phiếu xuất kho', prefix: 'PX' },
  DIEU_CHUYEN: { label: 'Phiếu điều chuyển kho', prefix: 'DC' },
  KIEM_KE: { label: 'Biên bản kiểm kê', prefix: 'KK' },
} as const;
export type VoucherType = keyof typeof VOUCHER_TYPES;

/**
 * Mục đích phiếu và tài khoản đối ứng mặc định (Thông tư 200). Người ghi phiếu đổi được tài khoản đối ứng
 * trong danh sách COUNTER_ACCOUNTS. TON_DAU: số dư đầu kỳ khi bắt đầu dùng phần mềm, không hạch toán.
 */
export const PURPOSES: Record<'NHAP' | 'XUAT', Record<string, { label: string; counter: string }>> = {
  NHAP: {
    MUA_HANG: { label: 'Mua hàng', counter: '331' },
    SX_HOAN_THANH: { label: 'Thành phẩm sản xuất xong', counter: '154' },
    TRA_LAI_SX: { label: 'Sản xuất trả lại vật tư thừa', counter: '621' },
    TON_DAU: { label: 'Tồn đầu kỳ (bắt đầu dùng phần mềm)', counter: '' },
    KHAC: { label: 'Nhập khác', counter: '3381' },
  },
  XUAT: {
    // Theo đơn: bắt buộc hợp đồng đã chốt BOM (stockOrders.ts), dùng phần giữ chỗ của đơn.
    SX_DON: { label: 'Xuất sản xuất theo đơn', counter: '621' },
    SX_CHUNG: { label: 'Dùng chung cho sản xuất', counter: '627' },
    BAN_HANG: { label: 'Xuất bán', counter: '632' },
    QUAN_LY: { label: 'Dùng cho quản lý', counter: '642' },
    BAN_HANG_CP: { label: 'Dùng cho bán hàng', counter: '641' },
    KHAC: { label: 'Xuất khác', counter: '811' },
  },
};

export const COUNTER_ACCOUNTS = ['111', '112', '141', '154', '331', '3381', '1381', '621', '627', '632', '641', '642', '711', '811'] as const;

export interface VoucherLineInput {
  itemCode: unknown;
  qty?: unknown;
  countedQty?: unknown;
  unitCost?: unknown;
  bin?: unknown;
  note?: unknown;
}

export interface VoucherInput {
  entity: unknown;
  type: unknown;
  date: unknown;
  warehouseCode: unknown;
  toWarehouseCode?: unknown;
  purpose?: unknown;
  counterAccount?: unknown;
  reason?: unknown;
  refNo?: unknown;
  partner?: unknown;
  lines: unknown;
}

/** Tài liệu đọc trong giao dịch cho một phiếu. */
export interface VoucherLook {
  settings: Doc | null;
  warehouse: Doc | null;
  toWarehouse: Doc | null;
  /** Theo itemKey. */
  items: Record<string, Doc | null>;
  /** Theo id tài liệu tồn (balanceDocId). */
  balances: Record<string, Doc | null>;
  counter: Doc | null;
  /** Chỉ có khi phiếu xuất / điều chuyển / kiểm kê ghi lùi ngày: phát sinh sau ngày chứng từ (laterStock). */
  later?: Record<string, LaterStock>;
  /** Một kỳ có nhiều dòng thẻ kho hơn mức đọc được: không tính chắc được tồn tại ngày chứng từ. */
  laterCapped?: boolean;
}

/** Phiếu xuất, điều chuyển, kiểm kê ghi lùi tối đa bấy nhiêu tháng (mỗi tháng phải đọc thẻ kho một lần). */
export const BACKDATE_MONTHS_MAX = 24;

/** Phát sinh của một vật tư tại kho ghi phiếu, tính từ sau ngày chứng từ đến nay. */
export interface LaterStock {
  /** Nhập − xuất sau ngày chứng từ. Tồn cuối ngày chứng từ = tồn hiện tại − net. */
  net: number;
  /** Mức thấp nhất của tồn cuối ngày (kể từ ngày chứng từ) so với tồn hiện tại, luôn ≤ 0. */
  low: number;
}

/**
 * Phiếu ghi lùi ngày phải xét tồn tại ngày chứng từ, không xét tồn lúc bấm ghi: hàng nhập ngày 10 không xuất được
 * cho ngày 5, và số sổ của biên bản kiểm kê 31/12 không tính hàng nhập từ 01/01.
 */
export function laterStock(moves: Doc[], warehouseCode: string, date: string): Record<string, LaterStock> {
  const byItem: Record<string, Record<string, number>> = {};
  for (const m of moves) {
    const d = text(m.date);
    if (m.kind !== 'MOVE' || m.warehouseCode !== warehouseCode || d <= date) continue;
    const days = (byItem[text(m.itemKey)] ||= {});
    days[d] = r3((days[d] || 0) + (m.direction === 'IN' ? n0(m.qty) : -n0(m.qty)));
  }
  const out: Record<string, LaterStock> = {};
  for (const [key, days] of Object.entries(byItem)) {
    let after = 0;
    let low = 0;
    // Đi ngược từ ngày mới nhất: tồn cuối ngày D = tồn hiện tại − phát sinh sau ngày D.
    for (const d of Object.keys(days).sort().reverse()) {
      after = r3(after + days[d]);
      low = Math.min(low, -after);
    }
    out[key] = { net: after, low };
  }
  return out;
}

/** Các kỳ cần đọc phát sinh khi phiếu ghi lùi ngày; rỗng khi không cần (phiếu nhập, hoặc phiếu ngày hôm nay). */
export function laterPeriods(v: { type: VoucherType; date: string; period: string }, now: string): string[] {
  const today = new Date(Date.parse(now) + 7 * 3600 * 1000).toISOString().slice(0, 10);
  if (v.type === 'NHAP' || v.date >= today) return [];
  const out: string[] = [];
  for (let p = v.period; p <= today.slice(0, 7); p = nextPeriod(p)) out.push(p);
  return out;
}

/** Phần gắn thêm vào phiếu và dòng thẻ kho (đơn hàng, lô, PO...) do các bước sau truyền vào. */
export type VoucherLinks = Partial<Record<'contractId' | 'contractCode' | 'lotId' | 'lotCode' | 'poId' | 'poCode' | 'supplierId', string>>;

export interface CleanVoucher {
  entity: Entity;
  type: VoucherType;
  date: string;
  period: string;
  warehouseCode: string;
  toWarehouseCode: string;
  purpose: string;
  counterAccount: string;
  reason: string;
  refNo: string;
  partner: string;
  lines: Array<{ itemCode: string; key: string; qty: number; countedQty: number; unitCost: number | null; bin: string; note: string }>;
}

/** Kiểm tra dữ liệu phiếu (chưa đọc tài liệu). Trả lỗi tiếng Việt hoặc phiếu đã làm sạch. */
export function cleanVoucher(input: VoucherInput, now: string): CleanVoucher | string {
  const entity = entityOf(input.entity);
  if (!entity) return 'Chọn pháp nhân.';
  const type = text(input.type) as VoucherType;
  if (!(type in VOUCHER_TYPES)) return 'Loại phiếu không hợp lệ.';
  const date = text(input.date);
  const dIssue = dateIssue(date, now);
  if (dIssue) return dIssue;
  const warehouseCode = text(input.warehouseCode).trim().toUpperCase();
  if (warehouseCodeIssue(warehouseCode)) return 'Chọn kho.';
  const toWarehouseCode = type === 'DIEU_CHUYEN' ? text(input.toWarehouseCode).trim().toUpperCase() : '';
  if (type === 'DIEU_CHUYEN') {
    if (warehouseCodeIssue(toWarehouseCode)) return 'Chọn kho nhận.';
    if (toWarehouseCode === warehouseCode) return 'Kho nhận phải khác kho xuất.';
  }
  let purpose = '';
  let counterAccount = '';
  if (type === 'NHAP' || type === 'XUAT') {
    purpose = text(input.purpose);
    const def = PURPOSES[type][purpose];
    if (!def) return 'Chọn mục đích nhập / xuất.';
    counterAccount = text(input.counterAccount) || def.counter;
    if (purpose === 'TON_DAU') counterAccount = '';
    else if (!(COUNTER_ACCOUNTS as readonly string[]).includes(counterAccount)) return 'Tài khoản đối ứng không hợp lệ.';
  }
  const reason = clip(input.reason, NOTE_MAX);
  if (type === 'KIEM_KE' && reason.length < 5) return 'Ghi lý do / thành phần kiểm kê (ít nhất 5 ký tự).';
  if (!Array.isArray(input.lines) || input.lines.length === 0) return 'Phiếu chưa có dòng vật tư nào.';
  if (input.lines.length > LINES_MAX) return `Một phiếu tối đa ${LINES_MAX} dòng.`;
  const seen = new Set<string>();
  const lines: CleanVoucher['lines'] = [];
  for (let i = 0; i < input.lines.length; i += 1) {
    const r = (input.lines[i] && typeof input.lines[i] === 'object' ? input.lines[i] : {}) as VoucherLineInput;
    const itemCode = clip(r.itemCode, 64);
    if (itemCodeIssue(itemCode)) return `Dòng ${i + 1}: chọn vật tư.`;
    const key = itemKey(itemCode);
    if (seen.has(key)) return `Vật tư ${itemCode} bị lặp trên phiếu. Gộp thành một dòng.`;
    seen.add(key);
    let qty = 0;
    let countedQty = 0;
    if (type === 'KIEM_KE') {
      if (!num(r.countedQty) || r.countedQty < 0 || r.countedQty > QTY_MAX) return `Số đếm thực tế của ${itemCode} không hợp lệ.`;
      countedQty = r3(r.countedQty);
    } else {
      if (!num(r.qty) || r.qty <= 0 || r.qty > QTY_MAX) return `Số lượng của ${itemCode} phải lớn hơn 0.`;
      qty = r3(r.qty);
      if (qty <= 0) return `Số lượng của ${itemCode} phải lớn hơn 0.`;
    }
    let unitCost: number | null = null;
    if (r.unitCost !== undefined && r.unitCost !== null && r.unitCost !== '') {
      if (!num(r.unitCost) || r.unitCost < 0 || r.unitCost > COST_MAX) return `Đơn giá của ${itemCode} không hợp lệ.`;
      unitCost = r.unitCost;
    }
    if (type === 'NHAP' && unitCost === null) return `Nhập đơn giá của ${itemCode} (giá mua chưa thuế GTGT, gồm chi phí mua).`;
    lines.push({ itemCode, key, qty, countedQty, unitCost, bin: clip(r.bin, 40), note: clip(r.note, TEXT_MAX) });
  }
  return {
    entity,
    type,
    date,
    period: date.slice(0, 7),
    warehouseCode,
    toWarehouseCode,
    purpose,
    counterAccount,
    reason,
    refNo: clip(input.refNo, 100),
    partner: clip(input.partner, TEXT_MAX),
    lines,
  };
}

/** Mọi khóa tài liệu cần đọc cho phiếu (để lớp gọi đọc trước trong giao dịch). */
export function voucherReads(v: CleanVoucher): { items: string[]; balances: string[] } {
  const items = v.lines.map((l) => itemDocId(v.entity, l.itemCode));
  const balances = v.lines.flatMap((l) => {
    const ids = [balanceDocId(v.entity, v.warehouseCode, l.itemCode)];
    if (v.type === 'DIEU_CHUYEN') ids.push(balanceDocId(v.entity, v.toWarehouseCode, l.itemCode));
    return ids;
  });
  return { items, balances };
}

function emptyBalance(entity: Entity, warehouseCode: string, item: Doc): Doc {
  return {
    kind: 'BALANCE',
    id: balanceDocId(entity, warehouseCode, text(item.code)),
    entity,
    warehouseCode,
    itemKey: text(item.key),
    itemCode: text(item.code),
    qty: 0,
    value: 0,
    seq: 0,
  };
}

/** Giá bình quân hiện tại của vật tư trên cả pháp nhân (giá tạm lúc xuất). */
export function averageCost(item: Doc): number {
  const q = n0(item.qty);
  const v = n0(item.value);
  if (q > 0 && v >= 0) return v / q;
  return n0(item.lastCost);
}

export interface PostOptions {
  /** Người ghi đủ quyền đã được bước gọi xét (vd. nhập theo PO, xuất theo đơn). */
  skipPermission?: boolean;
  links?: VoucherLinks;
  /** Dòng theo chứng từ (PO): số theo chứng từ cho từng itemKey, để ghi thiếu/thừa. */
  docQty?: Record<string, number>;
  /** Mục đích ngoài PURPOSES (do bước gọi xét), vd. SX_DON. */
  extraPurpose?: { purpose: string; label: string; counter: string };
  /** Trừ giữ chỗ: lượng đang giữ cho chính đơn này theo itemKey (xuất được dùng phần này). */
  ownReserved?: Record<string, number>;
}

/**
 * Ghi một phiếu: tạo phiếu, dòng thẻ kho, cập nhật tồn từng kho và tổng vật tư. Chặn âm kho.
 * Trả danh sách ghi (set toàn tài liệu) để lớp gọi ghi trong cùng giao dịch.
 */
export function postVoucher(
  w: Who,
  v: CleanVoucher,
  look: VoucherLook,
  now: string,
  voucherId: string,
  opts: PostOptions = {}
): StockResult {
  const nowMs = Date.parse(now);
  if (!opts.skipPermission) {
    if (!canKeepStock(w, v.entity, nowMs)) return deny('Chỉ P. Mua hàng, khối Sản xuất, P. TC-KT hoặc Ban TGĐ ghi phiếu kho.');
    if (v.type === 'KIEM_KE' && !canAdjustStock(w, v.entity, nowMs)) {
      return deny('Kiểm kê điều chỉnh do Trưởng P. Mua hàng / Trưởng khối Sản xuất, P. TC-KT hoặc Ban TGĐ ghi.');
    }
  }
  if (look.laterCapped) {
    return pre('Kho có quá nhiều phát sinh từ ngày chứng từ đến nay để kiểm tra tồn lùi ngày. Chọn ngày gần hơn hoặc liên hệ quản trị.');
  }
  if (periodLocked(look.settings, v.period)) {
    return pre(`Kỳ ${v.period} đã khóa sổ kho. Chọn ngày sau kỳ đã khóa hoặc nhờ Kế toán trưởng mở lại kỳ.`);
  }
  const wh = look.warehouse;
  if (!wh || wh.entity !== v.entity) return missing(`Không tìm thấy kho ${v.warehouseCode}.`);
  if (wh.active === false) return pre(`Kho ${v.warehouseCode} đã ngừng dùng.`);
  if (v.type === 'DIEU_CHUYEN') {
    const to = look.toWarehouse;
    if (!to || to.entity !== v.entity) return missing(`Không tìm thấy kho nhận ${v.toWarehouseCode}.`);
    if (to.active === false) return pre(`Kho ${v.toWarehouseCode} đã ngừng dùng.`);
  }
  let purpose = v.purpose;
  let purposeLabel = v.type === 'NHAP' || v.type === 'XUAT' ? (PURPOSES[v.type][v.purpose]?.label || '') : '';
  let counterAccount = v.counterAccount;
  if (opts.extraPurpose) {
    purpose = opts.extraPurpose.purpose;
    purposeLabel = opts.extraPurpose.label;
    counterAccount = opts.extraPurpose.counter;
  }

  const by = whoName(w);
  const items: Record<string, Doc> = {};
  const balances: Record<string, Doc> = {};
  const moves: StockWrite[] = [];
  const outLines: Doc[] = [];
  let total = 0;

  const balanceOf = (whCode: string, item: Doc): Doc => {
    const id = balanceDocId(v.entity, whCode, text(item.code));
    if (!balances[id]) balances[id] = { ...(look.balances[id] || emptyBalance(v.entity, whCode, item)) };
    return balances[id];
  };

  const move = (i: number, suffix: string, item: Doc, bal: Doc, dir: 'IN' | 'OUT', qty: number, amount: number, leg: 'NORMAL' | 'TRANSFER', extra: Doc = {}) => {
    bal.seq = n0(bal.seq) + 1;
    const id = `mv-${voucherId}-${i + 1}${suffix}`;
    moves.push({
      id,
      data: {
        kind: 'MOVE',
        id,
        entity: v.entity,
        voucherId,
        voucherType: v.type,
        purpose,
        date: v.date,
        period: v.period,
        warehouseCode: text(bal.warehouseCode),
        itemKey: text(item.key),
        itemCode: text(item.code),
        itemName: text(item.name),
        unit: text(item.unit),
        account: text(item.account),
        counterAccount: leg === 'TRANSFER' ? text(item.account) : counterAccount,
        direction: dir,
        qty,
        unitCost: qty > 0 ? amount / qty : 0,
        amount,
        qtyAfter: n0(bal.qty),
        seq: bal.seq,
        leg,
        costFinal: false,
        contractId: opts.links?.contractId || '',
        contractCode: opts.links?.contractCode || '',
        lotId: opts.links?.lotId || '',
        lotCode: opts.links?.lotCode || '',
        poId: opts.links?.poId || '',
        createdAt: now,
        createdByUid: w.uid,
        ...extra,
      },
    });
  };

  for (let i = 0; i < v.lines.length; i += 1) {
    const line = v.lines[i];
    const found = look.items[line.key];
    if (!found || found.entity !== v.entity) return missing(`Vật tư ${line.itemCode} chưa có trong danh mục của ${v.entity}.`);
    if (found.active === false && v.type !== 'XUAT' && v.type !== 'KIEM_KE') return pre(`Vật tư ${line.itemCode} đã ngừng dùng.`);
    const item = (items[line.key] ||= { ...found });
    const bal = balanceOf(v.warehouseCode, item);
    const base = { itemKey: line.key, itemCode: text(item.code), name: text(item.name), unit: text(item.unit), account: text(item.account), bin: line.bin, note: line.note };

    if (v.type === 'NHAP') {
      const unitCost = line.unitCost ?? 0;
      const amount = money(line.qty * unitCost);
      bal.qty = r3(n0(bal.qty) + line.qty);
      bal.value = n0(bal.value) + amount;
      item.qty = r3(n0(item.qty) + line.qty);
      item.value = n0(item.value) + amount;
      if (line.qty > 0) item.lastCost = unitCost;
      const docQty = opts.docQty ? opts.docQty[line.key] : undefined;
      const diff = num(docQty) ? r3(line.qty - docQty) : 0;
      move(i, '', item, bal, 'IN', line.qty, amount, 'NORMAL');
      outLines.push({ ...base, qty: line.qty, unitCost, amount, ...(num(docQty) ? { docQty, diff } : {}) });
      total += amount;
      continue;
    }

    if (v.type === 'XUAT' || v.type === 'DIEU_CHUYEN') {
      const have = n0(bal.qty);
      if (line.qty > have + 1e-9) {
        return pre(`Không đủ tồn: ${line.itemCode} ở kho ${v.warehouseCode} còn ${have} ${text(item.unit)}, cần xuất ${line.qty}.`);
      }
      const onDate = r3(have + (look.later?.[line.key]?.low || 0));
      if (line.qty > onDate + 1e-9) {
        return pre(`${line.itemCode}: ghi lùi về ngày ${v.date.split('-').reverse().join('/')} thì kho ${v.warehouseCode} chỉ xuất được ${Math.max(0, onDate)} ${text(item.unit)} (hàng nhập sau ngày đó hoặc đã xuất trước). Chọn ngày sau ngày nhập hàng.`);
      }
      if (v.type === 'XUAT') {
        // Không xuất vào phần đang giữ chỗ cho đơn khác.
        const reservedOthers = Math.max(0, n0(item.reservedQty) - n0(opts.ownReserved?.[line.key]));
        const free = r3(n0(item.qty) - reservedOthers);
        if (line.qty > free + 1e-9) {
          return pre(`${line.itemCode}: ${r3(reservedOthers)} ${text(item.unit)} đang giữ chỗ cho đơn khác, chỉ xuất được ${Math.max(0, free)}.`);
        }
      }
      const emptying = Math.abs(n0(item.qty) - line.qty) < 1e-9;
      const amount = emptying ? n0(item.value) : money(line.qty * averageCost(item));
      bal.qty = r3(have - line.qty);
      bal.value = Math.abs(n0(bal.qty)) < 1e-9 ? 0 : n0(bal.value) - amount;
      if (v.type === 'XUAT') {
        item.qty = r3(n0(item.qty) - line.qty);
        item.value = Math.abs(n0(item.qty)) < 1e-9 ? 0 : n0(item.value) - amount;
        move(i, '', item, bal, 'OUT', line.qty, amount, 'NORMAL');
      } else {
        move(i, 'o', item, bal, 'OUT', line.qty, amount, 'TRANSFER', { transferWarehouseCode: v.toWarehouseCode });
        const dest = balanceOf(v.toWarehouseCode, item);
        dest.qty = r3(n0(dest.qty) + line.qty);
        dest.value = n0(dest.value) + amount;
        move(i, 'i', item, dest, 'IN', line.qty, amount, 'TRANSFER', { transferWarehouseCode: v.warehouseCode });
      }
      outLines.push({ ...base, qty: line.qty, unitCost: line.qty > 0 ? amount / line.qty : 0, amount });
      total += amount;
      continue;
    }

    // KIEM_KE: số sổ là tồn cuối ngày kiểm kê; phát sinh sau ngày đó (nếu ghi muộn) giữ nguyên.
    const later = look.later?.[line.key];
    const before = n0(bal.qty);
    const book = r3(before - (later?.net || 0));
    const diff = r3(line.countedQty - book);
    if (diff < 0 && -diff > r3(before + (later?.low || 0)) + 1e-9) {
      return pre(`${line.itemCode}: sau ngày kiểm kê đã xuất nhiều hơn số đếm được. Kiểm tra lại số đếm hoặc các phiếu xuất sau ngày ${v.date.split('-').reverse().join('/')}.`);
    }
    let amount = 0;
    if (diff > 0) {
      const cost = line.unitCost ?? averageCost(item);
      if (!(cost > 0) && line.unitCost === null) return bad(`Nhập đơn giá cho phần thừa của ${line.itemCode} (vật tư chưa có giá).`);
      amount = money(diff * cost);
      bal.qty = r3(before + diff);
      bal.value = n0(bal.value) + amount;
      item.qty = r3(n0(item.qty) + diff);
      item.value = n0(item.value) + amount;
      // atAverage: phần thừa không gõ đơn giá, lấy giá bình quân lúc ghi; đổi giá thành phẩm thì tính lại theo (stockFinishedCost.ts).
      move(i, '', item, bal, 'IN', diff, amount, 'NORMAL', { counterAccount: '3381', ...(line.unitCost === null ? { atAverage: true } : {}) });
    } else if (diff < 0) {
      const out = -diff;
      const emptying = Math.abs(n0(item.qty) - out) < 1e-9;
      amount = emptying ? n0(item.value) : money(out * averageCost(item));
      bal.qty = r3(before - out);
      bal.value = Math.abs(n0(bal.qty)) < 1e-9 ? 0 : n0(bal.value) - amount;
      item.qty = r3(n0(item.qty) - out);
      item.value = Math.abs(n0(item.qty)) < 1e-9 ? 0 : n0(item.value) - amount;
      move(i, '', item, bal, 'OUT', out, amount, 'NORMAL', { counterAccount: '1381' });
    }
    outLines.push({ ...base, bookQty: book, countedQty: line.countedQty, diff, amount: diff < 0 ? -amount : amount });
    total += diff < 0 ? -amount : amount;
  }

  // Số chứng từ theo năm, theo pháp nhân và loại phiếu.
  const prefix = VOUCHER_TYPES[v.type].prefix;
  const year = v.date.slice(0, 4);
  const counterId = counterDocId(v.entity, prefix, year);
  const seq = n0(look.counter?.seq) + 1;
  const code = `${prefix}-${year}-${String(seq).padStart(4, '0')}`;

  const settingsId = settingsDocId(v.entity);
  const settings: Doc = look.settings ? { ...look.settings } : { kind: 'SETTINGS', id: settingsId, entity: v.entity, costMethod: DEFAULT_COST_METHOD, lastClosedPeriod: '', firstPeriod: '', createdAt: now };
  if (!text(settings.firstPeriod) || v.period < text(settings.firstPeriod)) settings.firstPeriod = v.period;
  settings.updatedAt = now;

  for (const m of moves) m.data.voucherCode = code;
  const stamp = { updatedAt: now, lastMoveAt: now };
  const writes: StockWrite[] = [
    {
      id: voucherId,
      data: {
        kind: 'VOUCHER',
        id: voucherId,
        code,
        entity: v.entity,
        type: v.type,
        purpose,
        purposeLabel,
        date: v.date,
        period: v.period,
        warehouseCode: v.warehouseCode,
        warehouseName: text(wh.name),
        toWarehouseCode: v.toWarehouseCode,
        counterAccount,
        reason: v.reason,
        refNo: v.refNo,
        partner: v.partner,
        contractId: opts.links?.contractId || '',
        contractCode: opts.links?.contractCode || '',
        lotId: opts.links?.lotId || '',
        lotCode: opts.links?.lotCode || '',
        poId: opts.links?.poId || '',
        poCode: opts.links?.poCode || '',
        supplierId: opts.links?.supplierId || '',
        lines: outLines,
        totalAmount: total,
        status: 'POSTED',
        costFinal: false,
        createdAt: now,
        createdBy: by,
        createdByUid: w.uid,
      },
    },
    ...moves,
    ...Object.values(balances).map((b) => ({ id: text(b.id), data: { ...b, ...stamp } })),
    ...Object.values(items).map((it) => ({ id: text(it.id), data: { ...it, ...stamp } })),
    { id: counterId, data: { kind: 'COUNTER', id: counterId, entity: v.entity, prefix, year, seq, updatedAt: now } },
    { id: settingsId, data: settings },
  ];
  return { ok: true, id: voucherId, writes };
}

// ---- Khóa sổ kỳ, tính giá xuất kho ----

export interface PeriodLook {
  settings: Doc | null;
  /** Kỳ trước (đã khóa) để lấy tồn đầu kỳ. */
  previous: Doc | null;
  current: Doc | null;
  /** Mọi dòng thẻ kho của pháp nhân trong kỳ. */
  moves: Doc[];
  items: Doc[];
  balances: Doc[];
  /** Mọi phiếu của pháp nhân trong kỳ (sửa tổng tiền theo giá mới). */
  vouchers: Doc[];
}

interface ItemSum {
  key: string;
  code: string;
  name: string;
  unit: string;
  account: string;
  openQty: number;
  openValue: number;
  inQty: number;
  inValue: number;
  outQty: number;
  outValue: number;
  closeQty: number;
  closeValue: number;
  avgCost: number;
}

export interface MonthCost {
  inQty: number;
  inValue: number;
  outQty: number;
  outValue: number;
  closeQty: number;
  closeValue: number;
  avgCost: number;
  /** Tiền mới của từng dòng xuất và hai chân điều chuyển, theo id dòng thẻ kho. Dòng nhập giữ nguyên nên không có ở đây. */
  amounts: Record<string, number>;
}

/**
 * Giá xuất của một vật tư trong một tháng; `moves` là mọi dòng thẻ kho của vật tư trong tháng, xếp theo thứ tự ghi sổ.
 * Dùng chung cho khóa sổ (closePeriod) và cập nhật giá nhập kho thành phẩm (stockFinishedCost.ts), nên khóa lại kỳ
 * sau khi cập nhật vẫn ra đúng số cũ.
 */
export function costItemMonth(open: { qty: number; value: number }, moves: Doc[], method: CostMethod): MonthCost {
  let inQty = 0;
  let inValue = 0;
  let outQty = 0;
  for (const m of moves) {
    if (m.leg === 'TRANSFER') continue;
    if (m.direction === 'IN') {
      inQty = r3(inQty + n0(m.qty));
      inValue += n0(m.amount);
    } else {
      outQty = r3(outQty + n0(m.qty));
    }
  }
  const baseQty = r3(open.qty + inQty);
  const baseValue = open.value + inValue;
  const avgCost = baseQty > 0 ? baseValue / baseQty : 0;
  const closeQty = r3(baseQty - outQty);
  const amounts: Record<string, number> = {};
  const outs = moves.filter((m) => m.direction === 'OUT');
  const normalOuts = outs.filter((m) => m.leg !== 'TRANSFER');
  let outValue = 0;
  for (const m of outs) {
    const amt = method === 'BQ_THANG' && baseQty > 0 ? money(n0(m.qty) * avgCost) : n0(m.amount);
    amounts[text(m.id)] = amt;
    if (m.leg !== 'TRANSFER') outValue += amt;
  }
  // Tồn cuối bằng 0: dồn chênh lệch làm tròn vào dòng xuất cuối để giá trị tồn cuối về 0.
  if (method === 'BQ_THANG' && Math.abs(closeQty) < 1e-9 && normalOuts.length > 0) {
    const fix = baseValue - outValue;
    amounts[text(normalOuts[normalOuts.length - 1].id)] += fix;
    outValue += fix;
  }
  // Chân nhập của điều chuyển lấy đúng giá chân xuất.
  for (const m of moves) {
    if (m.leg !== 'TRANSFER' || m.direction !== 'IN') continue;
    const outId = text(m.id).replace(/i$/, 'o');
    amounts[text(m.id)] = outId in amounts ? amounts[outId] : n0(m.amount);
  }
  return { inQty, inValue, outQty, outValue, closeQty, closeValue: baseValue - outValue, avgCost, amounts };
}

/** Thứ tự ghi sổ của dòng thẻ kho. */
export function postingOrder(a: Doc, b: Doc): number {
  return text(a.createdAt).localeCompare(text(b.createdAt)) || text(a.id).localeCompare(text(b.id));
}

/**
 * Khóa sổ kho một kỳ (yyyy-mm). Kỳ phải là kỳ đầu tiên có phát sinh hoặc ngay sau kỳ đã khóa gần nhất.
 * BQ_THANG: đơn giá xuất = (giá trị tồn đầu + giá trị nhập trong kỳ) / (lượng tồn đầu + lượng nhập trong kỳ),
 * theo vật tư trên cả pháp nhân. Nhập gồm phiếu nhập và phần thừa kiểm kê; xuất gồm phiếu xuất và phần thiếu kiểm kê.
 * Điều chuyển hai chiều cùng giá bình quân. Chênh lệch làm tròn dồn vào dòng xuất cuối khi tồn cuối kỳ bằng 0.
 * Sửa giá trị dòng thẻ kho, phiếu, tồn từng kho, tổng vật tư; dòng đã khóa ghi costFinal = true.
 */
export function closePeriod(w: Who, input: { entity: unknown; period: unknown }, look: PeriodLook, now: string): StockResult {
  const entity = entityOf(input.entity);
  if (!entity) return bad('Chọn pháp nhân.');
  if (!canCloseStock(w, entity, Date.parse(now))) return deny('Chỉ P. TC-KT hoặc Ban TGĐ khóa sổ kho.');
  const period = text(input.period);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return bad('Kỳ không hợp lệ (năm-tháng).');
  const todayPeriod = new Date(Date.parse(now) + 7 * 3600 * 1000).toISOString().slice(0, 7);
  if (period >= todayPeriod) return pre('Chỉ khóa sổ kỳ đã qua (tháng trước trở về trước).');
  const settings = look.settings;
  const last = text(settings?.lastClosedPeriod);
  const first = text(settings?.firstPeriod);
  if (last) {
    if (period <= last) return pre(`Kỳ ${period} đã khóa.`);
    if (period !== nextPeriod(last)) return pre(`Khóa sổ lần lượt: kỳ tiếp theo cần khóa là ${nextPeriod(last)}.`);
  } else if (first && period !== first) {
    return pre(`Khóa sổ lần lượt từ kỳ đầu tiên có phát sinh (${first}).`);
  }
  if (look.moves.length >= PERIOD_MOVES_MAX) return pre(`Kỳ có quá ${PERIOD_MOVES_MAX} dòng thẻ kho, cần khóa sổ theo cách khác. Liên hệ quản trị.`);
  const method = costMethodOf(settings);
  const prevItems = ((look.previous && look.previous.items) || {}) as Record<string, Doc>;

  // Thứ tự ghi sổ trong kỳ.
  const moves = [...look.moves]
    .filter((m) => m.entity === entity && m.period === period)
    .sort(postingOrder);

  const sums: Record<string, ItemSum> = {};
  const itemByKey: Record<string, Doc> = {};
  for (const it of look.items) itemByKey[text(it.key)] = it;
  const sumOf = (key: string, m?: Doc): ItemSum => {
    if (!sums[key]) {
      const it = itemByKey[key] || {};
      const p = prevItems[key] || {};
      sums[key] = {
        key,
        code: text(it.code) || text(m?.itemCode) || key,
        name: text(it.name) || text(m?.itemName),
        unit: text(it.unit) || text(m?.unit),
        account: text(it.account) || text(m?.account),
        openQty: n0(p.closeQty),
        openValue: n0(p.closeValue),
        inQty: 0,
        inValue: 0,
        outQty: 0,
        outValue: 0,
        closeQty: 0,
        closeValue: 0,
        avgCost: 0,
      };
    }
    return sums[key];
  };
  for (const key of Object.keys(prevItems)) sumOf(key);
  for (const m of moves) {
    const s = sumOf(text(m.itemKey), m);
    if (m.leg === 'TRANSFER') continue;
    if (m.direction === 'IN') {
      s.inQty = r3(s.inQty + n0(m.qty));
      s.inValue += n0(m.amount);
    } else {
      s.outQty = r3(s.outQty + n0(m.qty));
    }
  }

  // Giá mới cho từng dòng xuất / điều chuyển.
  const newAmount: Record<string, number> = {};
  const movesOf: Record<string, Doc[]> = {};
  for (const m of moves) (movesOf[text(m.itemKey)] ||= []).push(m);
  for (const s of Object.values(sums)) {
    const cost = costItemMonth({ qty: s.openQty, value: s.openValue }, movesOf[s.key] || [], method);
    Object.assign(newAmount, cost.amounts);
    s.avgCost = cost.avgCost;
    s.outValue = cost.outValue;
    s.closeQty = cost.closeQty;
    s.closeValue = cost.closeValue;
  }

  const writes: StockWrite[] = [];
  const balDelta: Record<string, number> = {};
  const itemDelta: Record<string, number> = {};
  const voucherDelta: Record<string, Record<string, number>> = {};
  for (const m of moves) {
    const id = text(m.id);
    const amt = id in newAmount ? newAmount[id] : n0(m.amount);
    const d = amt - n0(m.amount);
    const balId = balanceDocId(entity, text(m.warehouseCode), text(m.itemCode));
    if (d !== 0) {
      const sign = m.direction === 'IN' ? 1 : -1;
      balDelta[balId] = (balDelta[balId] || 0) + sign * d;
      if (m.leg !== 'TRANSFER') itemDelta[text(m.itemKey)] = (itemDelta[text(m.itemKey)] || 0) + sign * d;
      if (m.leg !== 'TRANSFER' || m.direction === 'OUT') {
        const vd = (voucherDelta[text(m.voucherId)] ||= {});
        vd[text(m.itemKey)] = (vd[text(m.itemKey)] || 0) + d;
      }
    }
    writes.push({ id, data: { ...m, amount: amt, unitCost: n0(m.qty) > 0 ? amt / n0(m.qty) : 0, costFinal: true, closedAt: now } });
  }
  for (const b of look.balances) {
    const id = text(b.id);
    if (balDelta[id]) writes.push({ id, data: { ...b, value: n0(b.value) + balDelta[id], updatedAt: now } });
  }
  for (const it of look.items) {
    const key = text(it.key);
    if (itemDelta[key]) writes.push({ id: text(it.id), data: { ...it, value: n0(it.value) + itemDelta[key], updatedAt: now } });
  }
  for (const vch of look.vouchers) {
    if (vch.entity !== entity || vch.period !== period) continue;
    writes.push({ id: text(vch.id), data: applyVoucherDelta(vch, voucherDelta[text(vch.id)] || {}, now) });
  }

  const by = whoName(w);
  const pid = periodDocId(entity, period);
  const items: Record<string, ItemSum> = {};
  for (const s of Object.values(sums)) {
    if (s.openQty || s.inQty || s.outQty || s.closeQty || s.openValue || s.closeValue) items[s.key] = s;
  }
  writes.push({
    id: pid,
    data: {
      ...(look.current || {}),
      kind: 'PERIOD',
      id: pid,
      entity,
      period,
      status: 'CLOSED',
      costMethod: method,
      items,
      moveCount: moves.length,
      closedAt: now,
      closedBy: by,
      closedByUid: w.uid,
    },
  });
  const sid = settingsDocId(entity);
  writes.push({
    id: sid,
    data: {
      costMethod: method,
      firstPeriod: first || period,
      ...(settings || { kind: 'SETTINGS', id: sid, entity, createdAt: now }),
      lastClosedPeriod: period,
      updatedAt: now,
    },
  });
  return { ok: true, id: pid, writes };
}

/** Sửa tiền từng dòng và tổng tiền phiếu theo chênh lệch giá khi khóa sổ (delta theo itemKey). */
export function applyVoucherDelta(voucher: Doc, delta: Record<string, number>, now: string): Doc {
  const lines = Array.isArray(voucher.lines) ? (voucher.lines as Doc[]) : [];
  let total = 0;
  const next = lines.map((l) => {
    const d = delta[text(l.itemKey)] || 0;
    let amount = n0(l.amount);
    if (d) {
      // Kiểm kê thiếu lưu số âm trên dòng phiếu.
      amount = voucher.type === 'KIEM_KE' && n0(l.diff) < 0 ? amount - d : amount + d;
    }
    total += amount;
    const qty = n0(l.qty);
    return d ? { ...l, amount, ...(qty > 0 ? { unitCost: amount / qty } : {}) } : l;
  });
  return { ...voucher, lines: next, totalAmount: total, costFinal: true, updatedAt: now };
}

/** Mở lại kỳ khóa gần nhất (sửa sai). Khóa lại sẽ tính lại giá từ đầu kỳ. */
export function reopenPeriod(w: Who, input: { entity: unknown; period: unknown; reason: unknown }, look: { settings: Doc | null; current: Doc | null }, now: string): StockResult {
  const entity = entityOf(input.entity);
  if (!entity) return bad('Chọn pháp nhân.');
  if (!canReopenStock(w, entity, Date.parse(now))) return deny('Chỉ Kế toán trưởng (Trưởng P. TC-KT) hoặc Ban TGĐ mở lại kỳ đã khóa.');
  const period = text(input.period);
  const last = text(look.settings?.lastClosedPeriod);
  if (!last || period !== last) return pre(last ? `Chỉ mở lại được kỳ khóa gần nhất (${last}).` : 'Chưa có kỳ nào khóa.');
  const reason = clip(input.reason, NOTE_MAX);
  if (reason.length < 5) return bad('Ghi lý do mở lại kỳ (ít nhất 5 ký tự).');
  const pid = periodDocId(entity, period);
  const sid = settingsDocId(entity);
  const prevLast = prevPeriod(period);
  const first = text(look.settings?.firstPeriod);
  const history = Array.isArray(look.current?.history) ? (look.current!.history as Doc[]) : [];
  return {
    ok: true,
    id: pid,
    writes: [
      { id: pid, data: { ...(look.current || { kind: 'PERIOD', id: pid, entity, period }), status: 'OPEN', history: [...history, { at: now, byUid: w.uid, by: whoName(w), action: 'MO_LAI', reason }].slice(-30), reopenedAt: now } },
      { id: sid, data: { ...(look.settings || {}), lastClosedPeriod: first && prevLast < first ? '' : prevLast, updatedAt: now } },
    ],
  };
}
