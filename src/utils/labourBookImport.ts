import {
  LABOUR_BOOK_DEFAULTS,
  LABOUR_COLUMNS,
  PART_TIME_CONTRACT,
  acceptedContractType,
  labourDepartments,
  partTimeType,
  sameLabourDepartment
} from './labourBook';

/** Nhãn bộ phận đúng như file Excel của Phòng Nhân sự. Không thêm vào danh sách chọn. */
export const HR_FILE_DEPARTMENTS = [
  'Ban Giám đốc',
  'Công nghệ',
  'Chi nhánh số 1',
  'Marketing & Sales',
  'Kỹ thuật',
  'Tài chính - Kế toán',
  'Hành chính - Tổng hợp'
] as const;

export function matchingLabourDepartment(label: string): string | null {
  const found = labourDepartments('ALL').find((name) => sameLabourDepartment(name, label));
  return found || null;
}

const FILE_CONTRACT_TYPES: Record<string, { type: string; warning?: string }> = {
  'HĐLĐ 1 năm': { type: 'Hợp đồng xác định thời hạn 12 tháng' },
  'HĐLĐ 3 năm': { type: 'Hợp đồng xác định thời hạn 36 tháng' },
  'HĐLĐ không XĐTH': { type: LABOUR_BOOK_DEFAULTS.indefiniteContractType },
  'HĐLĐ part time 3 năm': { type: partTimeType(36) },
  'Tự động gia hạn HĐLĐ không XĐTH': {
    type: LABOUR_BOOK_DEFAULTS.indefiniteContractType,
    warning: 'Tự động gia hạn HĐLĐ không XĐTH chưa có lựa chọn riêng; xem trước thành hợp đồng không xác định thời hạn.'
  }
};

export function mapFileContractType(raw: string): { type: string; warning?: string } {
  const value = raw.trim();
  if (!value) return { type: '' };
  const known = FILE_CONTRACT_TYPES[value];
  if (known) return known;
  if (value === PART_TIME_CONTRACT) {
    return { type: value, warning: 'Hợp đồng bán thời gian cần số tháng.' };
  }
  if (acceptedContractType(value)) return { type: value };
  return { type: value, warning: `Loại hợp đồng "${value}" không có trong danh sách.` };
}

export interface LabourImportRow {
  sheetRow: number;
  fullName: string;
  gender: string;
  department: string;
  departmentMatch: string;
  contract1Type: string;
  mappedContract1: string;
  contract2Type: string;
  mappedContract2: string;
  contract3Type: string;
  mappedContract3: string;
  warnings: string[];
}

export interface LabourImportSheet {
  sheetName: string;
  headerFound: boolean;
  missingColumns: string[];
  rows: LabourImportRow[];
}

function cellText(value: unknown): string {
  if (value == null) return '';
  if (value instanceof Date) {
    const day = String(value.getDate()).padStart(2, '0');
    const month = String(value.getMonth() + 1).padStart(2, '0');
    return `${day}/${month}/${value.getFullYear()}`;
  }
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'object') {
    const record = value as { text?: unknown; result?: unknown; richText?: Array<{ text?: string }> };
    if (Array.isArray(record.richText)) return record.richText.map((part) => part.text || '').join('').trim();
    if (typeof record.text === 'string') return record.text.trim();
    if ('result' in record) return cellText(record.result);
  }
  return String(value).trim();
}

function columnIndex(sheet: import('exceljs').Worksheet, titleRow: number): Map<string, number> {
  const found = new Map<string, number>();
  let carried = '';
  const last = Math.max(sheet.columnCount, LABOUR_COLUMNS.length);
  for (let column = 1; column <= last; column += 1) {
    const title = cellText(sheet.getCell(titleRow, column).value);
    if (!title) continue;
    const rawGroup = cellText(sheet.getCell(titleRow - 1, column).value);
    let group = '';
    if (!rawGroup || rawGroup === title) {
      group = rawGroup === title ? '' : carried;
      if (rawGroup === title) carried = '';
    } else {
      group = rawGroup;
      carried = rawGroup;
    }
    const match = LABOUR_COLUMNS.find((item) => item.title === title && item.group === group);
    if (match && !found.has(match.key)) found.set(match.key, column);
  }
  return found;
}

function rowHas(sheet: import('exceljs').Worksheet, row: number, text: string): boolean {
  const width = Math.max(sheet.columnCount, LABOUR_COLUMNS.length);
  for (let column = 1; column <= width; column += 1) {
    if (cellText(sheet.getCell(row, column).value) === text) return true;
  }
  return false;
}

function findTitleRow(sheet: import('exceljs').Worksheet): number {
  const last = Math.min(Math.max(sheet.rowCount, 1), 20);
  let named = 0;
  for (let row = 1; row <= last; row += 1) {
    if (rowHas(sheet, row, 'Số HĐDV')) return row;
    if (rowHas(sheet, row, 'Họ và Tên')) named = row;
  }
  return named;
}

function readSheet(sheet: import('exceljs').Worksheet): LabourImportSheet {
  const titleRow = findTitleRow(sheet);
  if (!titleRow) return { sheetName: sheet.name, headerFound: false, missingColumns: [], rows: [] };
  const index = columnIndex(sheet, titleRow);
  const missingColumns = LABOUR_COLUMNS.filter((column) => !index.has(column.key)).map((column) =>
    column.group ? `${column.group} / ${column.title}` : column.title
  );
  const rows: LabourImportRow[] = [];
  const read = (row: number, key: string) => {
    const column = index.get(key);
    return column ? cellText(sheet.getCell(row, column).value) : '';
  };
  let blanks = 0;
  for (let row = titleRow + 1; row <= Math.max(sheet.rowCount, titleRow + 1); row += 1) {
    const fullName = read(row, 'fullName');
    if (!fullName) {
      blanks += 1;
      if (blanks >= 2) break;
      continue;
    }
    blanks = 0;
    const department = read(row, 'department');
    const departmentMatch = department ? matchingLabourDepartment(department) || '' : '';
    const contract1 = mapFileContractType(read(row, 'contract1Type'));
    const contract2 = mapFileContractType(read(row, 'contract2Type'));
    const contract3 = mapFileContractType(read(row, 'contract3Type'));
    const warnings = [contract1.warning, contract2.warning, contract3.warning].filter((item): item is string => Boolean(item));
    if (department && !departmentMatch) warnings.push(`Bộ phận "${department}" không có trong danh sách.`);
    rows.push({
      sheetRow: row,
      fullName,
      gender: read(row, 'gender'),
      department,
      departmentMatch,
      contract1Type: read(row, 'contract1Type'),
      mappedContract1: contract1.type,
      contract2Type: read(row, 'contract2Type'),
      mappedContract2: contract2.type,
      contract3Type: read(row, 'contract3Type'),
      mappedContract3: contract3.type,
      warnings
    });
    if (rows.length >= 500) break;
  }
  return { sheetName: sheet.name, headerFound: true, missingColumns, rows };
}

/** Đọc file đúng mẫu sổ và trả về bản xem trước. Không ghi Firestore. */
export async function previewLabourBookFile(data: ArrayBuffer): Promise<LabourImportSheet[]> {
  const ExcelJS = await import('exceljs');
  const Factory = ExcelJS.Workbook || ExcelJS.default?.Workbook;
  const book = new Factory();
  await book.xlsx.load(data);
  const sheets = book.worksheets.map((sheet) => readSheet(sheet)).filter((sheet) => sheet.headerFound || book.worksheets.length === 1);
  return sheets.length > 0 ? sheets : [{ sheetName: '', headerFound: false, missingColumns: [], rows: [] }];
}
