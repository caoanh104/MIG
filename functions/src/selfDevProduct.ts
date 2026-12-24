/**
 * Hợp đồng "Sản phẩm tự phát triển, phân phối" (contractModel SAN_PHAM_TU_PHAT_TRIEN).
 * Căn cứ: Quyết định chức năng Chi nhánh 1 (mục 2–4: kinh doanh, phân phối sản phẩm của Công ty qua đại lý, nhà phân phối,
 * sàn TMĐT, khách dự án; danh mục, giá, kênh do cấp có thẩm quyền ban hành) và Excel V10.03 (Phòng KD, Chi nhánh 1).
 *
 * - "Sản phẩm đã duyệt phân phối" = phiếu chuyển giao sản phẩm sang Chi nhánh 1 (erp_ecn, recordKind CN1_HANDOVER) đã được
 *   Trưởng Ban Công nghệ / Ban TGĐ chốt (status APPROVED, rules khóa hẳn), Chi nhánh 1 đã nhận (receivedAt), có mã sản phẩm
 *   (productCode) trùng mã thành phẩm trong kho và mã trên bảng giá KD04. Phiếu phải cùng pháp nhân ký hoặc thực hiện hợp đồng.
 * - Giá sàn của một sản phẩm: giá đại lý (hoặc giá bán lẻ nếu không có giá đại lý) trên kế hoạch kinh doanh Chi nhánh 1 đã được
 *   Ban TGĐ duyệt cho đúng phiếu chuyển giao; chưa có kế hoạch thì lấy giá niêm yết KD04 (erp_price_policies). Không có thì 0.
 * - Dòng hàng của hợp đồng: các đợt đặt hàng (callOffs.productCode) và dòng "Thiết bị phần cứng" có mã (items.itemCode).
 *
 * Lõi thuần, không phụ thuộc firebase-admin; giao diện (src/utils/selfDevCallOff.ts) dùng lại để hiển thị giống máy chủ.
 */

export type Doc = Record<string, unknown>;

export const SELF_DEV_MODEL = 'SAN_PHAM_TU_PHAT_TRIEN';
export const ECN_COLLECTION = 'erp_ecn';
export const PRICE_POLICY_COLLECTION = 'erp_price_policies';
export const HANDOVER_KIND = 'CN1_HANDOVER';
export const PLAN_KIND = 'CN1_BIZ_PLAN';
/** Loại dòng hàng trên hợp đồng là hàng hóa giao từ kho (QuoteLineItem.category). */
export const GOODS_CATEGORY = 'Thiết bị phần cứng';
/** Đọc tối đa bấy nhiêu phiếu chuyển giao / kế hoạch đã duyệt trong một lần xét. */
export const APPROVED_READ_MAX = 1000;

const str = (v: unknown): v is string => typeof v === 'string';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown): string => (str(v) ? v.trim() : '');
const positive = (v: unknown): number => (num(v) && v > 0 ? v : 0);

/** Khóa so sánh mã sản phẩm: chữ hoa, bỏ khoảng trắng hai đầu (khớp itemKey của kho). */
export function productKey(code: unknown): string {
  return text(code).toUpperCase();
}

export function productCodeIssue(code: unknown): string {
  const c = text(code);
  if (!c) return 'Nhập mã sản phẩm (trùng mã thành phẩm trong kho và bảng giá).';
  if (c.length > 64) return 'Mã sản phẩm tối đa 64 ký tự.';
  if (c.includes('/')) return 'Mã sản phẩm không được có dấu "/".';
  return '';
}

export function isSelfDevContract(contract: Doc | null | undefined): boolean {
  return Boolean(contract) && contract!.contractModel === SELF_DEV_MODEL;
}

/** Pháp nhân ký và pháp nhân thực hiện hợp đồng. */
export function contractEntities(contract: Doc | null | undefined): string[] {
  if (!contract) return [];
  const list = [contract.entity, ...(Array.isArray(contract.executingEntities) ? contract.executingEntities : [])];
  return [...new Set(list.filter((e): e is string => e === 'MIG' || e === 'MVN' || e === 'MSG'))];
}

export interface ApprovedProduct {
  key: string;
  code: string;
  name: string;
  version: string;
  handoverId: string;
  handoverCode: string;
  entity: string;
  /** Lúc chốt (để chọn bản mới nhất khi một mã có nhiều lần chuyển giao). */
  approvedAt: string;
}

function approvedAtOf(record: Doc): string {
  const history = Array.isArray(record.history) ? (record.history as Doc[]) : [];
  const last = [...history].reverse().find((e) => e && e.to === 'APPROVED');
  return text(last?.at) || text(record.approvedAt) || text(record.updatedAt);
}

/**
 * Sản phẩm đã duyệt phân phối, theo khóa mã sản phẩm. entities rỗng: mọi pháp nhân.
 * Một mã chuyển giao nhiều lần (phiên bản mới) thì giữ lần chốt sau cùng.
 */
export function approvedProducts(records: readonly unknown[], entities: readonly string[] = []): Map<string, ApprovedProduct> {
  const out = new Map<string, ApprovedProduct>();
  for (const raw of records) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Doc;
    if (r.recordKind !== HANDOVER_KIND || r.status !== 'APPROVED') continue;
    if (!text(r.receivedAt)) continue;
    if (productCodeIssue(r.productCode)) continue;
    const entity = text(r.entity);
    if (entities.length > 0 && !entities.includes(entity)) continue;
    const item: ApprovedProduct = {
      key: productKey(r.productCode),
      code: text(r.productCode),
      name: text(r.productName) || text(r.title),
      version: text(r.version),
      handoverId: text(r.id),
      handoverCode: text(r.code),
      entity,
      approvedAt: approvedAtOf(r),
    };
    const prev = out.get(item.key);
    if (!prev || item.approvedAt > prev.approvedAt) out.set(item.key, item);
  }
  return out;
}

export interface GoodsLine {
  key: string;
  code: string;
  label: string;
  source: 'DOT' | 'DONG_HANG';
}

/** Dòng hàng của hợp đồng: đợt đặt hàng có mã sản phẩm và dòng "Thiết bị phần cứng" có mã. */
export function contractGoodsLines(contract: Doc | null | undefined): GoodsLine[] {
  if (!contract) return [];
  const out: GoodsLine[] = [];
  for (const raw of Array.isArray(contract.callOffs) ? (contract.callOffs as unknown[]) : []) {
    if (!raw || typeof raw !== 'object') continue;
    const c = raw as Doc;
    const code = text(c.productCode);
    if (code) out.push({ key: productKey(code), code, label: `đợt ${text(c.poCode) || text(c.id)}`, source: 'DOT' });
  }
  for (const raw of Array.isArray(contract.items) ? (contract.items as unknown[]) : []) {
    if (!raw || typeof raw !== 'object') continue;
    const i = raw as Doc;
    if (i.category !== GOODS_CATEGORY) continue;
    const code = text(i.itemCode);
    out.push({ key: productKey(code), code, label: text(i.description) || code || 'dòng hàng chưa có mã', source: 'DONG_HANG' });
  }
  return out;
}

/** Dòng hàng không thuộc sản phẩm đã duyệt phân phối (mã trống cũng tính). */
export function unapprovedGoods(contract: Doc | null | undefined, approved: Map<string, ApprovedProduct>): GoodsLine[] {
  return contractGoodsLines(contract).filter((line) => !line.key || !approved.has(line.key));
}

export type Gate = { ok: true } | { ok: false; message: string };

const codeOf = (contract: Doc) => (text(contract.code) ? ` ${text(contract.code)}` : '');

function listLabels(lines: GoodsLine[]): string {
  const names = [...new Set(lines.map((l) => l.code || l.label))];
  return names.slice(0, 5).join(', ') + (names.length > 5 ? ` và ${names.length - 5} dòng khác` : '');
}

/**
 * Lập lô sản xuất cho hợp đồng sản phẩm tự phát triển: phải có ít nhất một dòng hàng và mọi dòng hàng
 * là sản phẩm đã duyệt phân phối. Loại hình khác: không xét.
 */
export function selfDevLotGate(contract: Doc | null | undefined, approved: Map<string, ApprovedProduct>): Gate {
  if (!contract || !isSelfDevContract(contract)) return { ok: true };
  const goods = contractGoodsLines(contract);
  if (goods.length === 0) {
    return {
      ok: false,
      message: `Hợp đồng${codeOf(contract)} chưa có sản phẩm nào. Thêm đợt đặt hàng với sản phẩm đã duyệt phân phối rồi mới lập lô.`,
    };
  }
  const bad = goods.filter((line) => !line.key || !approved.has(line.key));
  if (bad.length > 0) {
    return {
      ok: false,
      message: `Hợp đồng${codeOf(contract)} có sản phẩm chưa được duyệt phân phối: ${listLabels(bad)}. Chi nhánh 1 phải nhận chuyển giao sản phẩm và được chốt trước.`,
    };
  }
  return { ok: true };
}

export interface PriceFloor {
  floorVnd: number;
  /** Nơi lấy giá, để hiện cho người dùng. Rỗng khi chưa có giá duyệt. */
  source: string;
}

/**
 * Giá sàn của sản phẩm: kế hoạch kinh doanh Chi nhánh 1 đã duyệt cho đúng phiếu chuyển giao (giá đại lý, không có thì giá bán lẻ),
 * chưa có thì giá niêm yết KD04 cùng pháp nhân (listPrice, không có thì basePrice). Không có gì: 0.
 */
export function priceFloor(
  product: Pick<ApprovedProduct, 'key' | 'handoverId'> | null | undefined,
  plans: readonly unknown[],
  policies: readonly unknown[],
  entities: readonly string[] = []
): PriceFloor {
  if (!product) return { floorVnd: 0, source: '' };
  let best: Doc | null = null;
  for (const raw of plans) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as Doc;
    if (p.recordKind !== PLAN_KIND || p.status !== 'APPROVED') continue;
    if (!product.handoverId || text(p.handoverId) !== product.handoverId) continue;
    if (entities.length > 0 && !entities.includes(text(p.entity))) continue;
    if (!positive(p.retailPriceVnd) && !positive(p.dealerPriceVnd)) continue;
    if (!best || approvedAtOf(p) > approvedAtOf(best)) best = p;
  }
  if (best) {
    const dealer = positive(best.dealerPriceVnd);
    const value = dealer || positive(best.retailPriceVnd);
    return { floorVnd: Math.round(value), source: `${dealer ? 'Giá đại lý' : 'Giá bán lẻ'} theo kế hoạch ${text(best.code)} đã duyệt` };
  }
  let list = 0;
  let listCode = '';
  for (const raw of policies) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as Doc;
    if (productKey(p.productCode) !== product.key) continue;
    if (entities.length > 0 && p.entity !== undefined && !entities.includes(text(p.entity))) continue;
    if (p.approvalStatus === 'EXPIRED' || p.status === 'EXPIRED' || p.status === 'INACTIVE') continue;
    const value = positive(p.listPrice) || positive(p.basePrice);
    if (value > list) {
      list = value;
      listCode = text(p.code);
    }
  }
  if (list > 0) return { floorVnd: Math.round(list), source: `Giá niêm yết bảng giá KD04${listCode ? ` ${listCode}` : ''}` };
  return { floorVnd: 0, source: '' };
}

/** Số đã giao của một đợt: cộng số trên các phiếu xuất bán gắn đúng hợp đồng và đợt. */
export function deliveredQty(vouchers: readonly unknown[], contractId: string, callOffId: string, key = ''): number {
  let sum = 0;
  for (const raw of vouchers) {
    if (!raw || typeof raw !== 'object') continue;
    const v = raw as Doc;
    if (v.kind !== undefined && v.kind !== 'VOUCHER') continue;
    if (v.type !== 'XUAT' || v.purpose !== 'BAN_HANG') continue;
    if (v.status !== undefined && v.status !== 'POSTED') continue;
    if (text(v.contractId) !== contractId || text(v.callOffId) !== callOffId) continue;
    for (const line of Array.isArray(v.lines) ? (v.lines as Doc[]) : []) {
      if (key && productKey(line?.itemCode) !== key) continue;
      sum += num(line?.qty) ? line.qty : 0;
    }
  }
  return Math.round(sum * 1000) / 1000;
}

export interface DeliveryCheck {
  contract: Doc;
  callOffId: string;
  lines: Array<{ itemCode: string; qty: number }>;
  approved: Map<string, ApprovedProduct>;
  /** Đã giao trước phiếu này cho đúng đợt. */
  delivered: number;
  floor: PriceFloor;
}

/**
 * Xuất kho giao một đợt của hợp đồng sản phẩm tự phát triển:
 * - đợt phải có trên hợp đồng, sản phẩm của đợt đã duyệt phân phối, phiếu chỉ có đúng sản phẩm đó;
 * - không giao quá số lượng của đợt;
 * - đơn giá của đợt thấp hơn giá sàn: phải có lý do và hợp đồng đang ở trạng thái Ban TGĐ đã duyệt.
 */
export function selfDevDeliveryGate(input: DeliveryCheck): Gate {
  const { contract } = input;
  const code = codeOf(contract);
  const callOffs = Array.isArray(contract.callOffs) ? (contract.callOffs as Doc[]) : [];
  const callOff = callOffs.find((c) => c && text(c.id) === input.callOffId);
  if (!callOff) return { ok: false, message: `Không tìm thấy đợt đặt hàng trên hợp đồng${code}.` };
  const key = productKey(callOff.productCode);
  const poCode = text(callOff.poCode) || input.callOffId;
  if (!key) return { ok: false, message: `Đợt ${poCode} chưa chọn sản phẩm trong danh mục đã duyệt phân phối.` };
  if (!input.approved.has(key)) {
    return { ok: false, message: `Sản phẩm ${text(callOff.productCode)} của đợt ${poCode} chưa được duyệt phân phối.` };
  }
  const wrong = input.lines.filter((l) => productKey(l.itemCode) !== key);
  if (wrong.length > 0) {
    return { ok: false, message: `Đợt ${poCode} chỉ giao sản phẩm ${text(callOff.productCode)}. Bỏ dòng ${wrong.map((l) => l.itemCode).join(', ')}.` };
  }
  const qty = input.lines.reduce((s, l) => s + l.qty, 0);
  const ordered = num(callOff.quantity) ? callOff.quantity : 0;
  const left = Math.round((ordered - input.delivered) * 1000) / 1000;
  if (qty > left + 1e-9) {
    return { ok: false, message: `Đợt ${poCode} còn ${Math.max(0, left)} chưa giao, không xuất ${qty} được.` };
  }
  const price = num(callOff.unitPriceVnd) ? callOff.unitPriceVnd : 0;
  if (input.floor.floorVnd > 0 && price < input.floor.floorVnd) {
    if (!text(callOff.priceReason)) {
      return { ok: false, message: `Đợt ${poCode} có đơn giá thấp hơn giá duyệt mà chưa ghi lý do. Kinh doanh ghi lý do và trình Ban TGĐ duyệt lại hợp đồng.` };
    }
    if (contract.approvalStatus !== 'APPROVED') {
      return { ok: false, message: `Đợt ${poCode} có đơn giá thấp hơn giá duyệt. Chờ Ban TGĐ duyệt lại hợp đồng${code} rồi mới giao.` };
    }
  }
  return { ok: true };
}
