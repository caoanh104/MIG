/**
 * Lưu đồ V10.03, bước II: Kinh doanh tìm nhà cung cấp, gửi thông tin, tổng hợp các báo giá đầu vào,
 * rồi tính giá bán. Báo giá đầu vào lưu trên cơ hội (erp_leads.inputQuotes); danh bạ NCC ở erp_suppliers.
 * Mỗi dòng giá vốn của tờ trình giá có thể lấy từ một báo giá đầu vào (supplierQuoteId), vẫn cho gõ tay.
 */
import type { ERPSupplier, ERPUserAccount, PriceCostLine, SupplierInputQuote } from '../types/erp';
import { isAccountActive, isExecutiveUser } from './dutyRoles';
import { isDeptMember } from './extraDepartments';

export const SUPPLIER_COLLECTION = 'erp_suppliers';
export const INPUT_QUOTES_MAX = 60;
export const SUPPLIER_NAME_MAX = 300;
export const SUPPLIER_TEXT_MAX = 500;
/** Như grantSupplierQuoteFile (functions/src/supplierQuoteFiles.ts). */
export const SUPPLIER_FILE_MAX_BYTES = 20 * 1024 * 1024;

type SourcingUser = (Pick<ERPUserAccount, 'role' | 'departmentCode' | 'entity' | 'status'> & { extraDeptUntil?: unknown }) | null | undefined;

/**
 * Ai sửa hồ sơ dự án, báo giá đầu vào và danh bạ NCC trên giao diện: Ban TGĐ / quản trị, Phòng Kinh doanh
 * và Mua hàng đúng pháp nhân. Rules cho mọi nhân sự nội bộ ghi cơ hội; đây chỉ là nút hiển thị.
 */
export function canEditSourcing(user: SourcingUser, entity: string | undefined): boolean {
  if (!user || !isAccountActive(user)) return false;
  if (isExecutiveUser(user)) return true;
  const legal = entity === 'MVN' || entity === 'MSG' ? entity : 'MIG';
  if (user.entity !== 'ALL' && user.entity !== legal) return false;
  return isDeptMember(user, 'PHONG_KINH_DOANH') || isDeptMember(user, 'PHONG_MUA_HANG_KHO');
}

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function supplierIssues(input: { name?: string; items?: string; contact?: string }): string[] {
  const issues: string[] = [];
  if (!clean(input.name, SUPPLIER_NAME_MAX)) issues.push('Nhập tên nhà cung cấp.');
  if (!clean(input.items, SUPPLIER_TEXT_MAX)) issues.push('Ghi mặt hàng nhà cung cấp bán.');
  if (!clean(input.contact, SUPPLIER_TEXT_MAX)) issues.push('Ghi người liên hệ hoặc số điện thoại.');
  return issues;
}

export function supplierIdFor(name: string, random: () => number = Math.random): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const tail = Math.floor(random() * 36 ** 4).toString(36).padStart(4, '0');
  return `sup-${slug || 'ncc'}-${tail}`;
}

export function buildSupplier(
  input: { id?: string; name: string; items: string; contact: string },
  entity: 'MIG' | 'MVN' | 'MSG',
  by: string,
  now: Date = new Date()
): ERPSupplier {
  const name = clean(input.name, SUPPLIER_NAME_MAX);
  return {
    id: input.id || supplierIdFor(name),
    name,
    items: clean(input.items, SUPPLIER_TEXT_MAX),
    contact: clean(input.contact, SUPPLIER_TEXT_MAX),
    entity,
    createdBy: by.slice(0, 120),
    updatedAt: now.toISOString()
  };
}

export function inputQuoteIssues(input: Partial<SupplierInputQuote>): string[] {
  const issues: string[] = [];
  if (!clean(input.supplierName, SUPPLIER_NAME_MAX)) issues.push('Chọn hoặc nhập nhà cung cấp.');
  if (!clean(input.item, SUPPLIER_TEXT_MAX)) issues.push('Ghi mặt hàng được báo giá.');
  if (!(Number(input.unitPriceVnd) > 0)) issues.push('Đơn giá phải lớn hơn 0.');
  if (!(Number(input.quantity) > 0)) issues.push('Số lượng báo giá phải lớn hơn 0.');
  const lead = Number(input.leadTimeDays);
  if (!Number.isFinite(lead) || lead < 0 || lead > 730) issues.push('Leadtime từ 0 đến 730 ngày.');
  return issues;
}

export function buildInputQuote(
  input: Partial<SupplierInputQuote> & { supplierName: string; item: string },
  by: string,
  now: Date = new Date(),
  random: () => number = Math.random
): SupplierInputQuote {
  const id = input.id || `iq-${now.getTime().toString(36)}${Math.floor(random() * 1e6).toString(36)}`;
  return {
    id,
    supplierId: input.supplierId || undefined,
    supplierName: clean(input.supplierName, SUPPLIER_NAME_MAX),
    item: clean(input.item, SUPPLIER_TEXT_MAX),
    quantity: Math.max(0, Number(input.quantity) || 0),
    unitPriceVnd: Math.max(0, Math.round(Number(input.unitPriceVnd) || 0)),
    leadTimeDays: Math.max(0, Math.round(Number(input.leadTimeDays) || 0)),
    validUntil: input.validUntil || undefined,
    note: clean(input.note, SUPPLIER_TEXT_MAX) || undefined,
    file: input.file ?? null,
    createdAt: input.createdAt || now.toISOString(),
    createdBy: input.createdBy || by.slice(0, 120)
  };
}

/** Thêm hoặc thay một dòng (theo id). Giữ tối đa INPUT_QUOTES_MAX dòng. */
export function upsertInputQuote(list: SupplierInputQuote[] | undefined, row: SupplierInputQuote): SupplierInputQuote[] {
  const current = list || [];
  const exists = current.some((item) => item.id === row.id);
  const next = exists ? current.map((item) => (item.id === row.id ? row : item)) : [...current, row];
  return next.slice(-INPUT_QUOTES_MAX);
}

export function removeInputQuote(list: SupplierInputQuote[] | undefined, id: string): SupplierInputQuote[] {
  return (list || []).filter((item) => item.id !== id);
}

function itemKey(item: string): string {
  return item
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * So sánh báo giá đầu vào theo mặt hàng: báo giá rẻ nhất của từng mặt hàng (cùng giá thì leadtime ngắn hơn).
 * Trả về tập id được đánh dấu "rẻ nhất".
 */
export function cheapestQuoteIds(list: SupplierInputQuote[] | undefined): Set<string> {
  const best = new Map<string, SupplierInputQuote>();
  for (const row of list || []) {
    const key = itemKey(row.item);
    const current = best.get(key);
    if (
      !current ||
      row.unitPriceVnd < current.unitPriceVnd ||
      (row.unitPriceVnd === current.unitPriceVnd && row.leadTimeDays < current.leadTimeDays)
    ) {
      best.set(key, row);
    }
  }
  return new Set(Array.from(best.values()).map((row) => row.id));
}

/** Số báo giá cho từng mặt hàng (để biết mặt hàng nào mới có một NCC). */
export function quoteCountByItem(list: SupplierInputQuote[] | undefined): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of list || []) {
    const key = itemKey(row.item);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

/** Leadtime dài nhất của các báo giá đang được dùng cho giá vốn (gợi ý thời gian thực hiện). */
export function longestLeadTime(lines: PriceCostLine[], list: SupplierInputQuote[] | undefined): number {
  const used = new Set(lines.map((line) => line.supplierQuoteId).filter(Boolean));
  return (list || []).filter((row) => used.has(row.id)).reduce((max, row) => Math.max(max, row.leadTimeDays), 0);
}

/** Chọn NCC cho một dòng giá vốn: giá vốn lấy đơn giá báo giá. Bỏ chọn (undefined): giữ giá, xóa nguồn. */
export function applySupplierQuote(line: PriceCostLine, quote: SupplierInputQuote | undefined): PriceCostLine {
  if (!quote) {
    const { supplierQuoteId: _id, supplierName: _name, ...rest } = line;
    return rest;
  }
  return { ...line, costUnit: quote.unitPriceVnd, supplierQuoteId: quote.id, supplierName: quote.supplierName };
}

export type CostSource =
  | { kind: 'MANUAL' }
  | { kind: 'SUPPLIER'; supplierName: string; edited: boolean; leadTimeDays?: number }
  | { kind: 'MISSING'; supplierName: string };

/** Nguồn giá vốn của một dòng: gõ tay, theo báo giá NCC, hoặc đã sửa khác báo giá. */
export function costSourceOf(line: PriceCostLine, list: SupplierInputQuote[] | undefined): CostSource {
  if (!line.supplierQuoteId) return { kind: 'MANUAL' };
  const quote = (list || []).find((row) => row.id === line.supplierQuoteId);
  if (!quote) return { kind: 'MISSING', supplierName: line.supplierName || '' };
  return {
    kind: 'SUPPLIER',
    supplierName: quote.supplierName,
    edited: Number(line.costUnit) !== quote.unitPriceVnd,
    leadTimeDays: quote.leadTimeDays
  };
}

export function costSourceLabel(line: PriceCostLine, list?: SupplierInputQuote[]): string {
  if (!list) return line.supplierQuoteId ? `NCC ${line.supplierName || ''}`.trim() : 'Gõ tay';
  const source = costSourceOf(line, list);
  if (source.kind === 'MANUAL') return 'Gõ tay';
  if (source.kind === 'MISSING') return `NCC ${source.supplierName} (báo giá đã xóa)`;
  return source.edited ? `NCC ${source.supplierName}, đã sửa tay` : `NCC ${source.supplierName}`;
}

/** Danh bạ gợi ý: NCC đã lưu, cộng tên NCC chỉ mới xuất hiện trong báo giá đầu vào. */
export function supplierChoices(
  suppliers: Array<Pick<ERPSupplier, 'id' | 'name'>>,
  list: SupplierInputQuote[] | undefined
): Array<{ id?: string; name: string }> {
  const seen = new Set<string>();
  const out: Array<{ id?: string; name: string }> = [];
  for (const supplier of suppliers) {
    const key = itemKey(supplier.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ id: supplier.id, name: supplier.name });
  }
  for (const row of list || []) {
    const key = itemKey(row.supplierName);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ name: row.supplierName });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}
