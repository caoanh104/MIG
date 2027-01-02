import { columnLabel, exportValue, hasColumnLabel, isInternalColumn } from './exportLabels';

export type ExportCell = string | number;
export type ExportRow = ExportCell[];

export interface ExportSection {
  title: string;
  items: ReadonlyArray<unknown>;
}

export interface ExportOptions {
  /** Pháp nhân đang chọn trên thanh tiêu đề; 'ALL' = không lọc */
  entity?: string;
  /** Giữ các cột giá vốn / chi phí / lợi nhuận */
  includeCost?: boolean;
  /** Giữ các cột hoa hồng */
  includeCommission?: boolean;
}

/** Không bao giờ xuất các trường bí mật hoặc dữ liệu chữ ký */
const SECRET_KEY_PATTERN = /token|password|passwordhash|secret|signature|signatureimage|otp/i;
const COST_KEY_PATTERN = /cost|giavon|margin|profit|loinhuan/i;
const COMMISSION_KEY_PATTERN = /commission|hoahong/i;

function isPrimitive(value: unknown): value is string | number | boolean {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

function toCell(value: unknown): ExportCell | undefined {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    // Ảnh nhúng (chữ ký, QR, con dấu) không có ý nghĩa trong bảng tính
    if (value.startsWith('data:')) return undefined;
    return exportValue(value);
  }
  if (Array.isArray(value)) {
    if (value.every(isPrimitive)) return value.map(String).join('; ');
    return `${value.length} mục`;
  }
  return undefined;
}

function keepKey(key: string, options: ExportOptions): boolean {
  if (SECRET_KEY_PATTERN.test(key) || isInternalColumn(key)) return false;
  if (!options.includeCost && COST_KEY_PATTERN.test(key)) return false;
  if (!options.includeCommission && COMMISSION_KEY_PATTERN.test(key)) return false;
  return true;
}

function filterByEntity(items: ReadonlyArray<unknown>, entity?: string): unknown[] {
  if (!entity || entity === 'ALL') return [...items];
  return items.filter((item) => {
    if (!item || typeof item !== 'object') return true;
    const value = (item as Record<string, unknown>).entity;
    return value === undefined || value === null || value === '' || value === 'ALL' || value === entity;
  });
}

/** Chuyển một danh sách bản ghi thành bảng: hàng tiêu đề + các hàng dữ liệu */
export function recordsToRows(items: ReadonlyArray<unknown>, options: ExportOptions = {}): ExportRow[] {
  const records = filterByEntity(items, options.entity).filter(
    (item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object'
  );
  if (records.length === 0) return [];

  const columns: string[] = [];
  const seen = new Set<string>();
  for (const record of records) {
    for (const [key, value] of Object.entries(record)) {
      if (seen.has(key) || !keepKey(key, options) || toCell(value) === undefined) continue;
      seen.add(key);
      columns.push(key);
    }
  }
  if (columns.length === 0) return [];

  // Cột đã có tên tiếng Việt đứng trước; cột chưa có tên vẫn giữ, xếp sau.
  const named = columns.filter(hasColumnLabel);
  columns.splice(0, columns.length, ...named, ...columns.filter((key) => !hasColumnLabel(key)));

  return [
    columns.map(columnLabel),
    ...records.map((record) => columns.map((key) => toCell(record[key]) ?? ''))
  ];
}

/**
 * Ghép nhiều bảng vào một file Excel: mỗi bảng có một dòng tiêu đề mục, cách nhau bằng một dòng trống.
 * Trả về [] nếu không có dữ liệu nào để xuất.
 */
export function buildExportRows(sections: ExportSection[], options: ExportOptions = {}): ExportRow[] {
  const out: ExportRow[] = [];
  for (const section of sections) {
    const rows = recordsToRows(section.items, options);
    if (rows.length === 0) continue;
    if (out.length > 0) out.push([]);
    out.push([`${section.title} (${rows.length - 1} bản ghi)`]);
    out.push(...rows);
  }
  return out;
}

/**
 * Chữ của một ô khi xuất Excel. Nhãn phụ chỉ để nhìn (ví dụ mã pháp nhân MIG cạnh tên người)
 * gắn `data-export-skip` thì bỏ ra, nếu không sẽ dính liền vào nội dung ô ("Nguyễn Văn AMIG").
 */
export function cellExportText(cell: Element): string {
  const clone = cell.cloneNode(true) as Element;
  clone.querySelectorAll('[data-export-skip]').forEach((node) => node.remove());
  return (clone.textContent || '').replace(/\s+/g, ' ').trim();
}

/** Đọc các bảng HTML đang hiển thị (dùng cho phân hệ có nội dung tĩnh, không gắn collection) */
export function sectionsFromDomTables(root: ParentNode | null): ExportRow[] {
  if (!root) return [];
  const out: ExportRow[] = [];
  root.querySelectorAll('table').forEach((table) => {
    const rows: ExportRow[] = [];
    table.querySelectorAll('tr').forEach((tr) => {
      const cells = Array.from(tr.querySelectorAll('th, td')).map((cell) => cellExportText(cell));
      if (cells.some(Boolean)) rows.push(cells);
    });
    if (rows.length > 1) {
      if (out.length > 0) out.push([]);
      out.push(...rows);
    }
  });
  return out;
}
