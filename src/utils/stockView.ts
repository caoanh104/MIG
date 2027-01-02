/**
 * Hiển thị kho (phân hệ 09): tồn khả dụng, cảnh báo dưới mức tối thiểu, thẻ kho theo thứ tự ghi sổ.
 * Số liệu do máy chủ ghi (functions/src/stock.ts); file này chỉ đọc và sắp xếp.
 */
import { canAdjustStock, canCloseStock, canKeepStock, canReopenStock, r3 } from '../../functions/src/stock';
import type { Who } from '../../functions/src/orderFlow';

type D = Record<string, unknown>;
const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const t = (v: unknown): string => (typeof v === 'string' ? v : '');

export interface StockRow {
  id: string;
  code: string;
  key: string;
  name: string;
  unit: string;
  group: string;
  account: string;
  qty: number;
  reserved: number;
  available: number;
  minQty: number;
  value: number;
  avgCost: number;
  low: boolean;
  active: boolean;
}

export function stockRows(items: D[]): StockRow[] {
  return items
    .map((it) => {
      const qty = n(it.qty);
      const reserved = n(it.reservedQty);
      const available = r3(qty - reserved);
      const minQty = n(it.minQty);
      return {
        id: t(it.id),
        code: t(it.code),
        key: t(it.key),
        name: t(it.name),
        unit: t(it.unit),
        group: t(it.group),
        account: t(it.account),
        qty,
        reserved,
        available,
        minQty,
        value: n(it.value),
        avgCost: qty > 0 ? n(it.value) / qty : n(it.lastCost),
        // Cảnh báo theo tồn khả dụng (đã trừ phần giữ chỗ cho đơn).
        low: it.active !== false && minQty > 0 && available < minQty,
        active: it.active !== false,
      };
    })
    .sort((a, b) => Number(b.low) - Number(a.low) || a.code.localeCompare(b.code, 'vi'));
}

/** Dòng thẻ kho của một vật tư: lọc theo kho (rỗng: mọi kho), xếp theo thứ tự ghi sổ. */
export function cardRows(moves: D[], warehouseCode = ''): D[] {
  return moves
    .filter((m) => !warehouseCode || m.warehouseCode === warehouseCode)
    .sort((a, b) => t(a.createdAt).localeCompare(t(b.createdAt)) || t(a.warehouseCode).localeCompare(t(b.warehouseCode)) || n(a.seq) - n(b.seq));
}

/** Tổng nhập / xuất / giá trị của các dòng thẻ kho (không tính hai chân điều chuyển khi xem mọi kho). */
export function cardTotals(rows: D[], allWarehouses: boolean): { inQty: number; outQty: number; inValue: number; outValue: number } {
  let inQty = 0;
  let outQty = 0;
  let inValue = 0;
  let outValue = 0;
  for (const m of rows) {
    if (allWarehouses && m.leg === 'TRANSFER') continue;
    if (m.direction === 'IN') {
      inQty += n(m.qty);
      inValue += n(m.amount);
    } else {
      outQty += n(m.qty);
      outValue += n(m.amount);
    }
  }
  return { inQty: r3(inQty), outQty: r3(outQty), inValue, outValue };
}

/** Người dùng giao diện → Who cho các hàm quyền dùng chung với máy chủ (chỉ để ẩn/hiện nút). */
type UserLike = object | null | undefined;

/**
 * `uid`: mã đăng nhập (Firebase Auth) của phiên. Máy chủ so mã này với người lập phiếu ("không tự duyệt đề nghị
 * do mình lập"); mã hồ sơ nhân sự có thể khác mã đăng nhập nên không dùng thay được. Bỏ trống thì lấy mã hồ sơ.
 */
export function whoOf(user: UserLike, uid?: string | null): Who {
  const u = (user || null) as D | null;
  return { uid: uid || t(u?.id), admin: u?.role === 'SUPREME_ADMIN', actor: u };
}

export function stockAbilities(user: UserLike, entity: string) {
  const w = whoOf(user);
  const now = Date.now();
  return {
    keep: canKeepStock(w, entity, now),
    adjust: canAdjustStock(w, entity, now),
    close: canCloseStock(w, entity, now),
    reopen: canReopenStock(w, entity, now),
  };
}

export interface VoucherDraftLine {
  itemCode: string;
  qty: string;
  unitCost: string;
}

/**
 * Lỗi nhập trên form lập phiếu kho, xét trước khi gửi máy chủ ('' khi gửi được). Phiếu đã ghi không sửa được, nên:
 * - Có từ hai kho trở lên thì phải chọn kho, không tự lấy kho đầu danh sách.
 * - Ô số lượng / số đếm bỏ trống không được hiểu là 0: kiểm kê ghi 0 sẽ xóa hết tồn của vật tư đó.
 */
export function voucherDraftIssue(input: {
  type: string;
  warehouseCode: string;
  activeWarehouseCodes: readonly string[];
  lines: readonly VoucherDraftLine[];
}): string {
  if (!input.warehouseCode && input.activeWarehouseCodes.length !== 1) {
    return input.activeWarehouseCodes.length ? 'Chọn kho.' : 'Chưa có kho đang dùng. Vào tab Danh mục để khai báo kho.';
  }
  const lines = input.lines.filter((l) => l.itemCode);
  if (lines.length === 0) return 'Phiếu chưa có dòng vật tư nào.';
  for (const l of lines) {
    if (l.qty.trim() !== '') continue;
    return input.type === 'KIEM_KE'
      ? `Nhập số đếm thực tế của ${l.itemCode}. Đếm không còn thì ghi 0.`
      : `Nhập số lượng của ${l.itemCode}.`;
  }
  return '';
}

export interface SendAttempt {
  key: string;
  body: string;
}

/**
 * Khóa lần gửi phiếu kho. Gửi lỗi (mất mạng) rồi bấm lại với đúng nội dung cũ thì dùng lại khóa, máy chủ nhận ra phiếu
 * đã ghi và không ghi lần hai. Nội dung đổi thì là phiếu khác, sinh khóa mới. Ghi xong thì giao diện bỏ khóa.
 */
export function sendAttempt(previous: SendAttempt | null, payload: unknown, newKey: () => string): SendAttempt {
  const body = JSON.stringify(payload);
  return previous && previous.body === body ? previous : { key: newKey(), body };
}

/** Kho ghi phiếu: kho đã chọn, hoặc kho duy nhất đang dùng. */
export function voucherWarehouse(picked: string, activeWarehouseCodes: readonly string[]): string {
  return picked || (activeWarehouseCodes.length === 1 ? activeWarehouseCodes[0] : '');
}

/** Tháng hiện tại theo giờ Việt Nam, dạng yyyy-mm. */
export function vnPeriod(now: Date = new Date()): string {
  return new Date(now.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 7);
}

export function vnToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Số nhận gợi ý theo PO: cộng phần còn phải giao của mọi dòng cùng mã (một mã có thể gom từ nhiều đề nghị mua). */
export function receiveDefaults(poLines: D[]): Record<string, string> {
  const sum: Record<string, number> = {};
  for (const l of poLines) {
    const key = t(l.itemKey);
    sum[key] = r3((sum[key] || 0) + Math.max(0, n(l.qty) - n(l.receivedQty)));
  }
  return Object.fromEntries(Object.entries(sum).map(([key, qty]) => [key, String(qty)]));
}

export interface ReserveRow {
  key: string;
  itemCode: string;
  name: string;
  unit: string;
  need: number;
  issued: number;
  reserved: number;
  /** Còn thiếu so với BOM: số BOM − đã xuất − đang giữ. */
  short: number;
}

/** Dòng giữ chỗ của một đơn, thiếu lên đầu. */
export function reserveRows(reservation: D): ReserveRow[] {
  const lines = (reservation.lines && typeof reservation.lines === 'object' ? reservation.lines : {}) as Record<string, D>;
  return Object.entries(lines)
    .map(([key, l]) => {
      const need = n(l.need);
      const issued = n(l.issued);
      const reserved = n(l.reserved);
      return { key, itemCode: t(l.itemCode) || key, name: t(l.name), unit: t(l.unit), need, issued, reserved, short: Math.max(0, r3(need - issued - reserved)) };
    })
    .sort((a, b) => Number(b.short > 0) - Number(a.short > 0) || a.itemCode.localeCompare(b.itemCode));
}
