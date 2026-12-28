import type { ERPEmployee, ERPUserAccount } from '../types/erp';
import { assignableOrgUnits } from './orgStructure';
import { stripVietnameseDiacritics } from './vietnamese';

/**
 * Phòng Nhân sự (chị Phan Thị Bảy) đã chốt ngày 15/12/2026.
 * Sửa ở đây là đủ cho tiêu đề cột, loại hợp đồng, cách tính mốc 60 ngày và cách xuất phụ lục.
 */
export const LABOUR_BOOK_DEFAULTS = {
  /** Tiêu đề cột chị Bảy xác nhận. */
  insuranceSalaryColumn: 'Mức lương đóng BHXH',
  insuranceStartColumn: 'Tháng bắt đầu tham gia',
  /** "Mức đóng" là số tiền đồng/tháng, không phải phần trăm. */
  insuranceFeeIsAmount: true,
  contractTypes: [
    'Hợp đồng xác định thời hạn 12 tháng',
    'Hợp đồng xác định thời hạn 24 tháng',
    'Hợp đồng xác định thời hạn 36 tháng',
    'Hợp đồng không xác định thời hạn',
    'Hợp đồng bán thời gian (part-time)'
  ] as const,
  indefiniteContractType: 'Hợp đồng không xác định thời hạn',
  /** Lần 3 có cột riêng như lần 1 và lần 2, không ghi vào phụ lục. */
  thirdContractSlot: 'own-columns' as const,
  /** Mỗi phụ lục và mỗi lần nâng lương là một dòng. */
  rowExport: 'each-occurrence' as const,
  /**
   * Ô "trong 60 ngày" tính gộp cả nhóm 30 ngày (từ hôm nay đến đúng 60 ngày).
   * Chị Bảy xác nhận cách gộp này.
   */
  bucket60Includes30: true,
  defaultNationality: 'Việt Nam',
  /** Nhãn "Mới cập nhật" sau khi người lao động tự sửa. */
  recentSelfEditDays: 14
} as const;

export const GENDERS = ['Nam', 'Nữ', 'Khác'] as const;
export type Gender = (typeof GENDERS)[number];

export interface ContractSlot {
  no: string;
  signDate: string;
  expiryDate: string;
}

export interface LabourContract extends ContractSlot {
  type: string;
}

export interface LabourAnnex {
  no: string;
  signDate: string;
  content: string;
}

export interface LabourRaise {
  amount: number;
  decision: string;
}

export interface EmployeePrivate {
  id: string;
  employeeId: string;
  profileId: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  dateOfBirth: string;
  permanentAddress: string;
  currentAddress: string;
  cccdNo: string;
  cccdIssueDate: string;
  cccdIssuePlace: string;
  taxCode: string;
  taxRegDate: string;
  taxRegPlace: string;
  updatedAt: string;
  updatedByUid: string;
  selfLogId?: string;
}

export interface EmployeeHr {
  id: string;
  employeeId: string;
  profileId: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  serviceContract: ContractSlot;
  probation: ContractSlot;
  contract1: LabourContract;
  contract2: LabourContract;
  contract3: LabourContract;
  annexes: LabourAnnex[];
  baseSalary: number;
  insuranceSalary: number;
  insuranceCode: string;
  insuranceFee: number;
  insuranceStartMonth: string;
  raises: LabourRaise[];
  termination: { date: string; reason: string };
  updatedAt: string;
  updatedByUid: string;
}

export interface LabourColumn {
  key: string;
  title: string;
  group: string;
  width: number;
}

const D = LABOUR_BOOK_DEFAULTS;

/** Cột sổ đúng file Excel của Phòng Nhân sự, cộng cột hợp đồng lần 3. Email và nơi thường trú chỉ ở form. */
export const LABOUR_COLUMNS: LabourColumn[] = [
  { key: 'stt', title: 'STT', group: '', width: 6 },
  { key: 'fullName', title: 'Họ và Tên', group: '', width: 26 },
  { key: 'gender', title: 'Giới Tính', group: '', width: 12 },
  { key: 'dateOfBirth', title: 'Ngày tháng năm sinh', group: '', width: 18 },
  { key: 'nationality', title: 'Quốc Tịch', group: '', width: 14 },
  { key: 'phone', title: 'Số điện thoại', group: '', width: 16 },
  { key: 'currentAddress', title: 'Chỗ ở hiện nay', group: '', width: 32 },
  { key: 'cccdNo', title: 'Số', group: 'Căn Cước Công Dân', width: 16 },
  { key: 'cccdIssueDate', title: 'Ngày Cấp', group: 'Căn Cước Công Dân', width: 14 },
  { key: 'cccdIssuePlace', title: 'Nơi Cấp', group: 'Căn Cước Công Dân', width: 22 },
  { key: 'taxCode', title: 'Số', group: 'Mã Số Thuế TNCN', width: 16 },
  { key: 'taxRegDate', title: 'Ngày ĐK', group: 'Mã Số Thuế TNCN', width: 14 },
  { key: 'taxRegPlace', title: 'Nơi ĐK', group: 'Mã Số Thuế TNCN', width: 22 },
  { key: 'qualification', title: 'Trình độ chuyên môn kỹ thuật', group: '', width: 28 },
  { key: 'skillLevel', title: 'Bậc trình độ kỹ năng nghề', group: '', width: 22 },
  { key: 'position', title: 'Chức danh', group: '', width: 22 },
  { key: 'department', title: 'Bộ phận', group: '', width: 22 },
  { key: 'serviceNo', title: 'Số HĐDV', group: 'Hợp đồng dịch vụ', width: 16 },
  { key: 'serviceSign', title: 'Ngày Ký HĐ', group: 'Hợp đồng dịch vụ', width: 14 },
  { key: 'serviceExpiry', title: 'Ngày hết hạn HĐ', group: 'Hợp đồng dịch vụ', width: 16 },
  { key: 'probationNo', title: 'Số HĐTV', group: 'Thử Việc', width: 16 },
  { key: 'probationSign', title: 'Ngày Ký HĐ', group: 'Thử Việc', width: 14 },
  { key: 'probationExpiry', title: 'Ngày hết hạn HĐ', group: 'Thử Việc', width: 16 },
  { key: 'contract1Type', title: 'Loại HĐLĐ', group: 'Hợp đồng lao động ký lần đầu', width: 24 },
  { key: 'contract1No', title: 'Số HĐLĐ', group: 'Hợp đồng lao động ký lần đầu', width: 16 },
  { key: 'contract1Sign', title: 'Ngày Ký', group: 'Hợp đồng lao động ký lần đầu', width: 14 },
  { key: 'contract1Expiry', title: 'Ngày hết hạn HĐ', group: 'Hợp đồng lao động ký lần đầu', width: 16 },
  { key: 'contract2Type', title: 'Loại HĐLĐ', group: 'Hợp đồng lao động lần 2', width: 24 },
  { key: 'contract2No', title: 'Số HĐLĐ', group: 'Hợp đồng lao động lần 2', width: 16 },
  { key: 'contract2Sign', title: 'Ngày Ký', group: 'Hợp đồng lao động lần 2', width: 14 },
  { key: 'contract2Expiry', title: 'Ngày hết hạn HĐ', group: 'Hợp đồng lao động lần 2', width: 16 },
  { key: 'contract3Type', title: 'Loại HĐLĐ', group: 'Hợp đồng lao động lần 3', width: 36 },
  { key: 'contract3No', title: 'Số HĐLĐ', group: 'Hợp đồng lao động lần 3', width: 16 },
  { key: 'contract3Sign', title: 'Ngày Ký', group: 'Hợp đồng lao động lần 3', width: 14 },
  { key: 'contract3Expiry', title: 'Ngày hết hạn HĐ', group: 'Hợp đồng lao động lần 3', width: 16 },
  { key: 'annexNo', title: 'Số', group: 'Phụ Lục HĐLĐ', width: 16 },
  { key: 'annexSign', title: 'Ngày ký', group: 'Phụ Lục HĐLĐ', width: 14 },
  { key: 'annexContent', title: 'Nội dung', group: 'Phụ Lục HĐLĐ', width: 36 },
  { key: 'baseSalary', title: 'Mức lương chính', group: 'Tiền Lương', width: 16 },
  { key: 'insuranceSalary', title: D.insuranceSalaryColumn, group: 'Tiền Lương', width: 20 },
  { key: 'insuranceCode', title: 'Mã Số', group: 'Bảo hiểm bắt buộc', width: 16 },
  { key: 'insuranceFee', title: 'Mức đóng', group: 'Bảo hiểm bắt buộc', width: 14 },
  { key: 'insuranceStartMonth', title: D.insuranceStartColumn, group: 'Bảo hiểm bắt buộc', width: 18 },
  { key: 'raiseAmount', title: 'Mức nâng thêm', group: 'Nâng lương', width: 16 },
  { key: 'raiseDecision', title: 'Theo Quyết Định', group: 'Nâng lương', width: 22 },
  { key: 'terminationDate', title: 'Thời điểm', group: 'Chấm dứt HĐLĐ', width: 14 },
  { key: 'terminationReason', title: 'Lý Do', group: 'Chấm dứt HĐLĐ', width: 28 }
];

export function labourBookColumnTitles(): string[] {
  return LABOUR_COLUMNS.map((column) => column.title);
}

const EXECUTIVE_TITLE = /^(Tổng Giám đốc|Phó Tổng Giám đốc)\b/;

/** Ban Giám đốc và các phòng/ban nhân sự đang trực thuộc. Không gồm chức danh Phó Tổng. */
export function labourDepartments(entity: 'MIG' | 'MVN' | 'MSG' | 'ALL' = 'ALL'): string[] {
  const entities = entity === 'ALL' ? (['MIG', 'MVN', 'MSG'] as const) : [entity];
  const names = entities.flatMap((item) =>
    assignableOrgUnits(item)
      .filter((unit) => !EXECUTIVE_TITLE.test(unit.name))
      .map((unit) => (unit.name === 'Ban Tổng Giám đốc' ? 'Ban Giám đốc' : unit.name))
  );
  return [...new Set(names)];
}

const BOARD_DEPARTMENTS = new Set(['ban giám đốc', 'ban tổng giám đốc', 'ban tổng giám đốc & hội đồng cố vấn']);
const SALES_DEPARTMENTS = new Set(['kinh doanh', 'phòng kinh doanh', 'marketing & sales']);

/** "Ban Giám đốc" trên báo cáo cũng khớp tên cũ "Ban Tổng Giám đốc". */
function foldDepartment(value: string): string {
  return value.trim().toLowerCase().replace(/[-–—]/g, '-').replace(/\s+/g, ' ');
}

export function sameLabourDepartment(stored: string, selected: string): boolean {
  if (stored === selected) return true;
  const left = foldDepartment(stored);
  const right = foldDepartment(selected);
  if (left === right) return true;
  if (BOARD_DEPARTMENTS.has(left) && BOARD_DEPARTMENTS.has(right)) return true;
  return SALES_DEPARTMENTS.has(left) && SALES_DEPARTMENTS.has(right);
}

const LEGACY_CONTRACT_TYPES = ['Xác định thời hạn', 'Không xác định thời hạn'] as const;

export function isIndefiniteContract(type: string): boolean {
  const value = type.trim();
  return value === D.indefiniteContractType || value === 'Không xác định thời hạn';
}

export const PART_TIME_CONTRACT = 'Hợp đồng bán thời gian (part-time)';

export function partTimeType(months: number): string {
  return `${PART_TIME_CONTRACT} ${months} tháng`;
}

export function partTimeMonths(type: string): number | null {
  const match = type.trim().match(/^Hợp đồng bán thời gian \(part-time\) (\d+) tháng$/);
  return match ? Number(match[1]) : null;
}

export function isPartTimeContract(type: string): boolean {
  return type.trim() === PART_TIME_CONTRACT || partTimeMonths(type) !== null;
}

export function acceptedContractType(type: string): boolean {
  const value = type.trim();
  if (!value) return true;
  if (isPartTimeContract(value)) {
    const months = partTimeMonths(value);
    return months !== null && months >= 1 && months <= 60;
  }
  return (
    D.contractTypes.includes(value as (typeof D.contractTypes)[number]) ||
    LEGACY_CONTRACT_TYPES.includes(value as (typeof LEGACY_CONTRACT_TYPES)[number])
  );
}

export function contractTermMonths(type: string): number | null {
  const partTime = partTimeMonths(type);
  if (partTime) return partTime;
  if (type === 'Hợp đồng xác định thời hạn 12 tháng') return 12;
  if (type === 'Hợp đồng xác định thời hạn 24 tháng') return 24;
  if (type === 'Hợp đồng xác định thời hạn 36 tháng') return 36;
  return null;
}

/** Cộng đúng số tháng. Ngày không có trong tháng đích thì lấy ngày cuối tháng. */
export function addMonths(ymd: string, months: number): string {
  if (!isYmd(ymd) || !Number.isInteger(months)) return '';
  const [year, month, day] = ymd.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0)).getUTCDate();
  const result = new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)));
  const y = result.getUTCFullYear();
  const m = String(result.getUTCMonth() + 1).padStart(2, '0');
  const d = String(result.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function suggestContractExpiry(type: string, signDate: string): string {
  const months = contractTermMonths(type);
  if (!months) return '';
  return addMonths(signDate, months);
}

export const EXPIRY_EXPORT_COLUMNS = [
  'Nhân viên',
  'Công ty',
  'Đơn vị',
  'Chức danh',
  'Số hợp đồng',
  'Loại hợp đồng',
  'Ngày hết hạn',
  'Tình trạng'
] as const;

const SELF_FIELDS: Array<{ field: string; label: string }> = [
  { field: 'gender', label: 'Giới tính' },
  { field: 'nationality', label: 'Quốc tịch' },
  { field: 'phone', label: 'Số điện thoại' },
  { field: 'qualification', label: 'Trình độ chuyên môn kỹ thuật' },
  { field: 'skillLevel', label: 'Bậc trình độ kỹ năng nghề' },
  { field: 'dateOfBirth', label: 'Ngày tháng năm sinh' },
  { field: 'permanentAddress', label: 'Nơi thường trú' },
  { field: 'currentAddress', label: 'Chỗ ở hiện nay' },
  { field: 'cccdNo', label: 'Số CCCD' },
  { field: 'cccdIssueDate', label: 'Ngày cấp CCCD' },
  { field: 'cccdIssuePlace', label: 'Nơi cấp CCCD' },
  { field: 'taxCode', label: 'Mã số thuế' },
  { field: 'taxRegDate', label: 'Ngày đăng ký thuế' },
  { field: 'taxRegPlace', label: 'Nơi đăng ký thuế' }
];

export interface FieldChange {
  field: string;
  label: string;
  oldValue: string;
  newValue: string;
}

export function vietnamToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

export function vietnamYearMonth(now = new Date()): string {
  return vietnamToday(now).slice(0, 7);
}

export function isYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function isYearMonth(value: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(value)) return false;
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12;
}

/**
 * Ngày lịch Excel. ExcelJS ghi `getTime()` (UTC), nên nửa đêm theo giờ địa phương
 * ở Việt Nam thành ngày hôm trước. UTC midnight giữ đúng ngày đã nhập.
 */
export function excelDate(ymd: string): Date | null {
  if (!isYmd(ymd)) return null;
  const [year, month, day] = ymd.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatVnDate(ymd: string): string {
  if (!isYmd(ymd)) return ymd;
  const [year, month, day] = ymd.split('-');
  return `${day}/${month}/${year}`;
}

export function daysBetween(today: string, expiry: string): number {
  const start = Date.parse(`${today}T00:00:00Z`);
  const end = Date.parse(`${expiry}T00:00:00Z`);
  return Math.round((end - start) / 86400000);
}

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

export function splitEmails(value: string): string[] {
  return value
    .split(/[\s,;]+/)
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.includes('@'));
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function money(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number) || number < 0) return 0;
  return Math.min(Math.round(number), 1_000_000_000_000);
}

function entityOf(value: unknown): 'MIG' | 'MVN' | 'MSG' {
  return value === 'MVN' || value === 'MSG' || value === 'MIG' ? value : 'MIG';
}

function slot(value: unknown): ContractSlot {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return { no: text(record.no).slice(0, 64), signDate: text(record.signDate), expiryDate: text(record.expiryDate) };
}

function contract(value: unknown): LabourContract {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return { ...slot(record), type: text(record.type).slice(0, 64) };
}

export function emptySlot(): ContractSlot {
  return { no: '', signDate: '', expiryDate: '' };
}

export function emptyContract(): LabourContract {
  return { type: '', no: '', signDate: '', expiryDate: '' };
}

export function blankPrivate(employee: Pick<ERPEmployee, 'id' | 'entity' | 'profileId'>, actorUid: string): EmployeePrivate {
  return {
    id: employee.id,
    employeeId: employee.id,
    profileId: employee.profileId || '',
    entity: employee.entity,
    dateOfBirth: '',
    permanentAddress: '',
    currentAddress: '',
    cccdNo: '',
    cccdIssueDate: '',
    cccdIssuePlace: '',
    taxCode: '',
    taxRegDate: '',
    taxRegPlace: '',
    updatedAt: '',
    updatedByUid: actorUid
  };
}

export function labourDraftIsStale(
  draft: { employeeAt?: string; privateAt?: string; payAt?: string },
  live: { employeeAt: string; privateExists: boolean; privateAt: string; payExists: boolean; payAt: string }
): boolean {
  if (live.employeeAt !== '' && live.employeeAt !== (draft.employeeAt || '')) return true;
  if (live.privateExists && live.privateAt !== (draft.privateAt || '')) return true;
  if (live.payExists && live.payAt !== (draft.payAt || '')) return true;
  return false;
}

export function hrDocument<T extends EmployeeHr & { payUpdatedAt?: string; payIssued?: boolean }>(
  hr: T
): Omit<T, 'baseSalary' | 'insuranceSalary' | 'insuranceFee' | 'raises' | 'payUpdatedAt' | 'payIssued'> {
  const { baseSalary: _base, insuranceSalary: _ins, insuranceFee: _fee, raises: _raises, payUpdatedAt: _stamp, payIssued: _issued, ...rest } = hr;
  return rest;
}

export function payDocument(hr: EmployeeHr, actorUid: string, now: string) {
  return {
    id: hr.id,
    employeeId: hr.employeeId || hr.id,
    profileId: hr.profileId || '',
    entity: hr.entity,
    baseSalary: money(hr.baseSalary),
    insuranceSalary: money(hr.insuranceSalary),
    insuranceFee: money(hr.insuranceFee),
    raises: (hr.raises || []).slice(0, 30).map((row) => ({
      amount: money(row.amount),
      decision: String(row.decision || '').slice(0, 200)
    })),
    issued: false,
    issuedAt: '',
    issuedBy: '',
    updatedAt: now,
    updatedByUid: actorUid
  };
}

export function withPay(hr: EmployeeHr, pay: unknown): EmployeeHr {
  if (!pay || typeof pay !== 'object') {
    return { ...hr, baseSalary: 0, insuranceSalary: 0, insuranceFee: 0, raises: [] };
  }
  const record = pay as Record<string, unknown>;
  const raises = Array.isArray(record.raises) ? record.raises : [];
  return {
    ...hr,
    baseSalary: money(record.baseSalary),
    insuranceSalary: money(record.insuranceSalary),
    insuranceFee: money(record.insuranceFee),
    raises: raises.slice(0, 30).map((item) => {
      const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      return { amount: money(row.amount), decision: text(row.decision).slice(0, 200) };
    }),
    payUpdatedAt: text(record.updatedAt),
    payIssued: record.issued == true
  } as EmployeeHr & { payUpdatedAt?: string; payIssued?: boolean };
}

export function blankHr(employee: Pick<ERPEmployee, 'id' | 'entity' | 'profileId'>, actorUid: string): EmployeeHr {
  return {
    id: employee.id,
    employeeId: employee.id,
    profileId: employee.profileId || '',
    entity: employee.entity,
    serviceContract: emptySlot(),
    probation: emptySlot(),
    contract1: emptyContract(),
    contract2: emptyContract(),
    contract3: emptyContract(),
    annexes: [],
    baseSalary: 0,
    insuranceSalary: 0,
    insuranceCode: '',
    insuranceFee: 0,
    insuranceStartMonth: '',
    raises: [],
    termination: { date: '', reason: '' },
    updatedAt: '',
    updatedByUid: actorUid
  };
}

export function coercePrivate(employee: Pick<ERPEmployee, 'id' | 'entity' | 'profileId'>, data: unknown, actorUid: string): EmployeePrivate {
  const base = blankPrivate(employee, actorUid);
  if (!data || typeof data !== 'object') return base;
  const record = data as Record<string, unknown>;
  return {
    ...base,
    profileId: text(record.profileId) || base.profileId,
    entity: entityOf(record.entity || employee.entity),
    dateOfBirth: text(record.dateOfBirth),
    permanentAddress: text(record.permanentAddress).slice(0, 500),
    currentAddress: text(record.currentAddress).slice(0, 500),
    cccdNo: digitsOnly(text(record.cccdNo)).slice(0, 12),
    cccdIssueDate: text(record.cccdIssueDate),
    cccdIssuePlace: text(record.cccdIssuePlace).slice(0, 200),
    taxCode: digitsOnly(text(record.taxCode)).slice(0, 14),
    taxRegDate: text(record.taxRegDate),
    taxRegPlace: text(record.taxRegPlace).slice(0, 200),
    updatedAt: text(record.updatedAt),
    updatedByUid: text(record.updatedByUid)
  };
}

export function coerceHr(employee: Pick<ERPEmployee, 'id' | 'entity' | 'profileId'>, data: unknown, actorUid: string): EmployeeHr {
  const base = blankHr(employee, actorUid);
  if (!data || typeof data !== 'object') return base;
  const record = data as Record<string, unknown>;
  const annexes = Array.isArray(record.annexes) ? record.annexes : [];
  const raises = Array.isArray(record.raises) ? record.raises : [];
  const termination = record.termination && typeof record.termination === 'object' ? (record.termination as Record<string, unknown>) : {};
  return {
    ...base,
    profileId: text(record.profileId) || base.profileId,
    entity: entityOf(record.entity || employee.entity),
    serviceContract: slot(record.serviceContract),
    probation: slot(record.probation),
    contract1: contract(record.contract1),
    contract2: contract(record.contract2),
    contract3: contract(record.contract3),
    annexes: annexes.slice(0, 30).map((item) => {
      const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      return { no: text(row.no).slice(0, 64), signDate: text(row.signDate), content: text(row.content).slice(0, 1000) };
    }),
    baseSalary: money(record.baseSalary),
    insuranceSalary: money(record.insuranceSalary),
    insuranceCode: text(record.insuranceCode).slice(0, 32),
    insuranceFee: money(record.insuranceFee),
    insuranceStartMonth: text(record.insuranceStartMonth),
    raises: raises.slice(0, 30).map((item) => {
      const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      return { amount: money(row.amount), decision: text(row.decision).slice(0, 200) };
    }),
    termination: { date: text(termination.date), reason: text(termination.reason).slice(0, 500) },
    updatedAt: text(record.updatedAt),
    updatedByUid: text(record.updatedByUid)
  };
}

function dateIssue(label: string, value: string, today: string, notFuture: boolean): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!isYmd(trimmed)) return `${label} phải là ngày hợp lệ.`;
  if (notFuture && trimmed > today) return `${label} không được ở tương lai.`;
  return null;
}

export function personalFieldIssues(
  employee: Pick<ERPEmployee, 'gender' | 'nationality' | 'phone' | 'qualification' | 'skillLevel'>,
  priv: EmployeePrivate,
  today = vietnamToday()
): string[] {
  const issues: string[] = [];
  if (employee.gender && !GENDERS.includes(employee.gender)) issues.push('Giới tính chỉ nhận Nam, Nữ hoặc Khác.');
  if ((employee.nationality || '').length > 64) issues.push('Quốc tịch tối đa 64 ký tự.');
  if ((employee.phone || '').length > 32) issues.push('Số điện thoại tối đa 32 ký tự.');
  if ((employee.qualification || '').length > 300) issues.push('Trình độ chuyên môn tối đa 300 ký tự.');
  if ((employee.skillLevel || '').length > 64) issues.push('Bậc kỹ năng nghề tối đa 64 ký tự.');
  const cccd = digitsOnly(priv.cccdNo);
  if (cccd && (cccd.length < 9 || cccd.length > 12)) issues.push('Số CCCD phải từ 9 đến 12 chữ số.');
  const tax = digitsOnly(priv.taxCode);
  // MST cá nhân cũ 10 số, MST phụ thuộc 13 số, và từ 01/07/2025 mã số thuế cá nhân là số CCCD 12 số.
  if (tax && tax.length !== 10 && tax.length !== 12 && tax.length !== 13) {
    issues.push('Mã số thuế phải có 10, 12 hoặc 13 chữ số.');
  }
  for (const issue of [
    dateIssue('Ngày sinh', priv.dateOfBirth, today, true),
    dateIssue('Ngày cấp CCCD', priv.cccdIssueDate, today, true),
    dateIssue('Ngày đăng ký thuế', priv.taxRegDate, today, true)
  ]) {
    if (issue) issues.push(issue);
  }
  if (priv.permanentAddress.length > 500 || priv.currentAddress.length > 500) issues.push('Địa chỉ tối đa 500 ký tự.');
  if (priv.cccdIssuePlace.length > 200 || priv.taxRegPlace.length > 200) issues.push('Nơi cấp / nơi đăng ký tối đa 200 ký tự.');
  return issues;
}

function slotIssues(label: string, slotValue: ContractSlot): string[] {
  const issues: string[] = [];
  if (slotValue.no.length > 64) issues.push(`${label}: số hợp đồng tối đa 64 ký tự.`);
  if (slotValue.signDate && !isYmd(slotValue.signDate)) issues.push(`${label}: ngày ký không hợp lệ.`);
  if (slotValue.expiryDate && !isYmd(slotValue.expiryDate)) issues.push(`${label}: ngày hết hạn không hợp lệ.`);
  return issues;
}

export function hrFieldIssues(hr: EmployeeHr): string[] {
  const issues = [
    ...slotIssues('Hợp đồng dịch vụ', hr.serviceContract || emptySlot()),
    ...slotIssues('Thử việc', hr.probation || emptySlot()),
    ...slotIssues('Hợp đồng lần đầu', hr.contract1 || emptyContract()),
    ...slotIssues('Hợp đồng lần 2', hr.contract2 || emptyContract()),
    ...slotIssues('Hợp đồng lần 3', hr.contract3 || emptyContract())
  ];
  for (const typed of [hr.contract1, hr.contract2, hr.contract3]) {
    if (typed?.type && !acceptedContractType(typed.type)) {
      issues.push('Loại hợp đồng phải chọn trong danh sách Phòng Nhân sự đã chốt.');
    }
  }
  if ((hr.annexes || []).length > 30) issues.push('Phụ lục tối đa 30 dòng.');
  if ((hr.raises || []).length > 30) issues.push('Nâng lương tối đa 30 dòng.');
  (hr.annexes || []).forEach((annex, index) => {
    if (annex.signDate && !isYmd(annex.signDate)) issues.push(`Phụ lục dòng ${index + 1}: ngày ký không hợp lệ.`);
    if (annex.content.length > 1000) issues.push(`Phụ lục dòng ${index + 1}: nội dung tối đa 1000 ký tự.`);
  });
  (hr.raises || []).forEach((raise, index) => {
    if (raise.amount < 0) issues.push(`Nâng lương dòng ${index + 1}: số tiền không được âm.`);
    if (raise.decision.length > 200) issues.push(`Nâng lương dòng ${index + 1}: quyết định tối đa 200 ký tự.`);
  });
  if (hr.insuranceStartMonth && !isYearMonth(hr.insuranceStartMonth)) issues.push('Tháng bắt đầu đóng bảo hiểm phải là YYYY-MM.');
  if (hr.termination.date && !isYmd(hr.termination.date)) issues.push('Ngày chấm dứt hợp đồng không hợp lệ.');
  if (hr.termination.reason.length > 500) issues.push('Lý do chấm dứt tối đa 500 ký tự.');
  if (hr.insuranceCode.length > 32) issues.push('Mã số bảo hiểm tối đa 32 ký tự.');
  for (const [label, value] of [
    ['Mức lương chính', hr.baseSalary],
    [D.insuranceSalaryColumn, hr.insuranceSalary],
    ['Mức đóng', hr.insuranceFee]
  ] as const) {
    if (!Number.isFinite(value) || value < 0) issues.push(`${label} phải là số tiền không âm.`);
  }
  return issues;
}

export function selfEditChanges(
  beforeEmployee: Pick<ERPEmployee, 'gender' | 'nationality' | 'phone' | 'qualification' | 'skillLevel'>,
  afterEmployee: Pick<ERPEmployee, 'gender' | 'nationality' | 'phone' | 'qualification' | 'skillLevel'>,
  beforePrivate: EmployeePrivate,
  afterPrivate: EmployeePrivate
): FieldChange[] {
  const before: Record<string, string> = {
    gender: beforeEmployee.gender || '',
    nationality: beforeEmployee.nationality || '',
    phone: beforeEmployee.phone || '',
    qualification: beforeEmployee.qualification || '',
    skillLevel: beforeEmployee.skillLevel || '',
    dateOfBirth: beforePrivate.dateOfBirth,
    permanentAddress: beforePrivate.permanentAddress,
    currentAddress: beforePrivate.currentAddress,
    cccdNo: beforePrivate.cccdNo,
    cccdIssueDate: beforePrivate.cccdIssueDate,
    cccdIssuePlace: beforePrivate.cccdIssuePlace,
    taxCode: beforePrivate.taxCode,
    taxRegDate: beforePrivate.taxRegDate,
    taxRegPlace: beforePrivate.taxRegPlace
  };
  const after: Record<string, string> = {
    ...before,
    gender: afterEmployee.gender || '',
    nationality: afterEmployee.nationality || '',
    phone: afterEmployee.phone || '',
    qualification: afterEmployee.qualification || '',
    skillLevel: afterEmployee.skillLevel || '',
    dateOfBirth: afterPrivate.dateOfBirth,
    permanentAddress: afterPrivate.permanentAddress,
    currentAddress: afterPrivate.currentAddress,
    cccdNo: afterPrivate.cccdNo,
    cccdIssueDate: afterPrivate.cccdIssueDate,
    cccdIssuePlace: afterPrivate.cccdIssuePlace,
    taxCode: afterPrivate.taxCode,
    taxRegDate: afterPrivate.taxRegDate,
    taxRegPlace: afterPrivate.taxRegPlace
  };
  return SELF_FIELDS.filter((item) => before[item.field] !== after[item.field]).map((item) => ({
    field: item.field,
    label: item.label,
    oldValue: before[item.field],
    newValue: after[item.field]
  }));
}

type SlotKey = 'contract3' | 'contract2' | 'contract1' | 'probation' | 'serviceContract';

function filledSlot(slotValue: ContractSlot | LabourContract | undefined): boolean {
  if (!slotValue) return false;
  return Boolean((slotValue.no || '').trim() || (slotValue.signDate || '').trim() || (slotValue.expiryDate || '').trim());
}

export function currentContract(hr: EmployeeHr | null): { key: SlotKey; slot: ContractSlot | LabourContract } | null {
  if (!hr) return null;
  const order: SlotKey[] = ['contract3', 'contract2', 'contract1', 'probation', 'serviceContract'];
  for (const key of order) {
    const slot = hr[key];
    if (filledSlot(slot)) return { key, slot };
  }
  return null;
}

function kindLabel(key: SlotKey, slotValue: ContractSlot | LabourContract): string {
  if (key === 'probation') return 'Thử việc';
  if (key === 'serviceContract') return 'Hợp đồng dịch vụ';
  const type = 'type' in slotValue ? slotValue.type.trim() : '';
  if (type) return type;
  if (key === 'contract3') return 'Hợp đồng lao động lần 3';
  if (key === 'contract2') return 'Hợp đồng lao động lần 2';
  return 'Hợp đồng lao động lần đầu';
}

function inSixty(days: number): boolean {
  if (days < 0 || days > 60) return false;
  if (D.bucket60Includes30) return true;
  return days >= 31;
}

export type ContractState = 'TERMINATED' | 'NONE' | 'INDEFINITE' | 'MISSING_DATE' | 'EXPIRED' | 'ACTIVE';

export interface ContractAssessment {
  employeeId: string;
  fullName: string;
  entity: string;
  department: string;
  position: string;
  contractNo: string;
  contractKind: string;
  expiryDate: string;
  state: ContractState;
  days: number | null;
  within30: boolean;
  within60: boolean;
  activeContract: boolean;
  statusLabel: string;
}

export function assessContract(
  employee: Pick<ERPEmployee, 'id' | 'fullName' | 'entity' | 'department' | 'position'>,
  hr: EmployeeHr | null,
  today = vietnamToday()
): ContractAssessment {
  const base = {
    employeeId: employee.id,
    fullName: employee.fullName,
    entity: employee.entity,
    department: employee.department,
    position: employee.position,
    contractNo: '',
    contractKind: '',
    expiryDate: '',
    days: null as number | null,
    within30: false,
    within60: false,
    activeContract: false
  };
  if (hr?.termination?.date && isYmd(hr.termination.date) && hr.termination.date <= today) {
    return { ...base, state: 'TERMINATED', statusLabel: 'Đã chấm dứt' };
  }
  const current = currentContract(hr);
  if (!current) return { ...base, state: 'NONE', statusLabel: 'Chưa có hợp đồng' };
  const kind = kindLabel(current.key, current.slot);
  const indefinite =
    (current.key === 'contract1' || current.key === 'contract2' || current.key === 'contract3') &&
    'type' in current.slot &&
    isIndefiniteContract(current.slot.type);
  if (indefinite) {
    return {
      ...base,
      contractNo: current.slot.no,
      contractKind: kind,
      state: 'INDEFINITE',
      activeContract: true,
      statusLabel: 'Không xác định thời hạn'
    };
  }
  if (!isYmd(current.slot.expiryDate)) {
    return {
      ...base,
      contractNo: current.slot.no,
      contractKind: kind,
      state: 'MISSING_DATE',
      statusLabel: 'Thiếu ngày hết hạn'
    };
  }
  const days = daysBetween(today, current.slot.expiryDate);
  if (days < 0) {
    return {
      ...base,
      contractNo: current.slot.no,
      contractKind: kind,
      expiryDate: current.slot.expiryDate,
      state: 'EXPIRED',
      days,
      statusLabel: `Đã hết hạn ${-days} ngày`
    };
  }
  return {
    ...base,
    contractNo: current.slot.no,
    contractKind: kind,
    expiryDate: current.slot.expiryDate,
    state: 'ACTIVE',
    days,
    within30: days <= 30,
    within60: inSixty(days),
    activeContract: true,
    statusLabel: days === 0 ? 'Hết hạn hôm nay' : `Còn ${days} ngày`
  };
}

export interface ExpirySummary {
  expired: number;
  within30: number;
  within60: number;
  active: number;
}

export function summarizeAssessments(rows: ContractAssessment[]): ExpirySummary {
  return rows.reduce(
    (summary, row) => {
      if (row.state === 'TERMINATED' || row.state === 'NONE') return summary;
      if (row.state === 'EXPIRED') summary.expired += 1;
      if (row.within30) summary.within30 += 1;
      if (row.within60) summary.within60 += 1;
      if (row.activeContract) summary.active += 1;
      return summary;
    },
    { expired: 0, within30: 0, within60: 0, active: 0 }
  );
}

export type ExpiryStatusFilter = 'ALL' | 'EXPIRED' | 'WITHIN_30' | 'WITHIN_60' | 'MISSING_DATE';

export function matchesExpiryStatus(row: ContractAssessment, status: ExpiryStatusFilter): boolean {
  if (status === 'ALL') return row.state === 'EXPIRED' || row.state === 'ACTIVE' || row.state === 'MISSING_DATE';
  if (status === 'EXPIRED') return row.state === 'EXPIRED';
  if (status === 'WITHIN_30') return row.within30;
  if (status === 'WITHIN_60') return row.within60;
  return row.state === 'MISSING_DATE';
}

export function inCalendarMonth(ymd: string, yearMonth: string): boolean {
  return isYmd(ymd) && isYearMonth(yearMonth) && ymd.slice(0, 7) === yearMonth;
}

export function sortByNearestExpiry(rows: ContractAssessment[]): ContractAssessment[] {
  return [...rows].sort((left, right) => {
    if (!left.expiryDate && !right.expiryDate) return left.fullName.localeCompare(right.fullName, 'vi');
    if (!left.expiryDate) return 1;
    if (!right.expiryDate) return -1;
    return left.expiryDate.localeCompare(right.expiryDate) || left.fullName.localeCompare(right.fullName, 'vi');
  });
}

export function isTerminated(hr: EmployeeHr | null, today = vietnamToday()): boolean {
  return !!hr?.termination?.date && isYmd(hr.termination.date) && hr.termination.date <= today;
}

/** Danh sách lương: không lọc chỉ khi quản trị tối cao hoặc hồ sơ entity ALL. Ban TGĐ một pháp nhân vẫn lọc. */
export function salaryListEntity(user: { role?: string; entity?: string } | null | undefined): 'MIG' | 'MVN' | 'MSG' | null {
  if (!user) return 'MIG';
  if (user.role === 'SUPREME_ADMIN' || user.entity === 'ALL') return null;
  if (user.entity === 'MVN' || user.entity === 'MSG' || user.entity === 'MIG') return user.entity;
  return 'MIG';
}

export function isRecentSelfEdit(
  priv: Pick<EmployeePrivate, 'updatedAt' | 'updatedByUid' | 'profileId' | 'selfLogId'> | null,
  now = new Date()
): boolean {
  const ownLog = !!priv?.selfLogId && priv.selfLogId.length > 8;
  if (!priv?.updatedAt || !priv.updatedByUid || (!ownLog && priv.updatedByUid !== priv.profileId)) return false;
  const time = Date.parse(priv.updatedAt);
  if (Number.isNaN(time)) return false;
  const days = (now.getTime() - time) / 86_400_000;
  return days >= 0 && days <= D.recentSelfEditDays;
}

/** Dòng mới nhất: ưu tiên ngày ký lớn nhất, không có ngày thì lấy dòng cuối danh sách. */
export function latestDatedRow<T extends { signDate: string }>(rows: T[]): T | null {
  const filled = rows.filter((row) => row.signDate || ('no' in row && text((row as { no?: string }).no)) || ('content' in row && text((row as { content?: string }).content)));
  if (filled.length === 0) return null;
  const dated = filled.filter((row) => isYmd(row.signDate));
  if (dated.length === 0) return filled[filled.length - 1];
  return dated.reduce((best, row) => (row.signDate > best.signDate ? row : best));
}

export function latestRaise(rows: LabourRaise[]): LabourRaise | null {
  const filled = filledRaises(rows);
  return filled.length ? filled[filled.length - 1] : null;
}

function filledAnnexes(rows: LabourAnnex[] | undefined): LabourAnnex[] {
  return (rows || []).filter((row) => row.no.trim() || row.signDate.trim() || row.content.trim());
}

function filledRaises(rows: LabourRaise[] | undefined): LabourRaise[] {
  return (rows || []).filter((row) => row.amount > 0 || row.decision.trim());
}

/** Mỗi phụ lục và mỗi lần nâng lương là một dòng. Không có dòng nào thì vẫn một dòng người. */
export function labourBookOccurrenceCount(hr: EmployeeHr | null): number {
  if (!hr) return 1;
  return Math.max(1, filledAnnexes(hr.annexes).length, filledRaises(hr.raises).length);
}

export type LabourCell = string | number | Date | null;

export function labourBookCells(
  index: number,
  employee: ERPEmployee,
  priv: EmployeePrivate | null,
  hr: EmployeeHr | null,
  occurrence = 0
): LabourCell[] {
  const personal = priv || blankPrivate(employee, '');
  const book = hr || blankHr(employee, '');
  const service = book.serviceContract || emptySlot();
  const probation = book.probation || emptySlot();
  const contract1 = book.contract1 || emptyContract();
  const contract2 = book.contract2 || emptyContract();
  const contract3 = book.contract3 || emptyContract();
  const termination = book.termination || { date: '', reason: '' };
  const annex = filledAnnexes(book.annexes)[occurrence];
  const raise = filledRaises(book.raises)[occurrence];
  const date = (value: string) => excelDate(value);
  return [
    index,
    employee.fullName,
    employee.gender || '',
    date(personal.dateOfBirth),
    employee.nationality || '',
    employee.phone || '',
    personal.currentAddress,
    personal.cccdNo,
    date(personal.cccdIssueDate),
    personal.cccdIssuePlace,
    personal.taxCode,
    date(personal.taxRegDate),
    personal.taxRegPlace,
    employee.qualification || '',
    employee.skillLevel || '',
    employee.position,
    employee.department,
    service.no,
    date(service.signDate),
    date(service.expiryDate),
    probation.no,
    date(probation.signDate),
    date(probation.expiryDate),
    contract1.type,
    contract1.no,
    date(contract1.signDate),
    date(contract1.expiryDate),
    contract2.type,
    contract2.no,
    date(contract2.signDate),
    date(contract2.expiryDate),
    contract3.type,
    contract3.no,
    date(contract3.signDate),
    date(contract3.expiryDate),
    annex?.no || '',
    annex ? date(annex.signDate) : null,
    annex?.content || '',
    book.baseSalary,
    book.insuranceSalary,
    book.insuranceCode,
    book.insuranceFee,
    book.insuranceStartMonth,
    raise ? raise.amount : null,
    raise?.decision || '',
    date(termination.date),
    termination.reason || ''
  ];
}

export interface AccountSuggestion {
  user: Pick<ERPUserAccount, 'id' | 'fullName' | 'email' | 'alternateEmails' | 'title' | 'phone'>;
  confidence: 'email' | 'name';
}

export function suggestAccountLink(
  employee: Pick<ERPEmployee, 'fullName' | 'email'>,
  users: Array<Pick<ERPUserAccount, 'id' | 'fullName' | 'email' | 'alternateEmails' | 'title' | 'phone' | 'accountKind' | 'status'>>
): AccountSuggestion | null {
  const emails = new Set(splitEmails(employee.email));
  const active = users.filter((user) => user.accountKind !== 'CUSTOMER' && user.status !== 'LOCKED' && user.status !== 'DELETED');
  const emailHit = active.find((user) => {
    const candidates = [user.email, ...(user.alternateEmails || [])].flatMap((value) => splitEmails(value || ''));
    return candidates.some((email) => emails.has(email));
  });
  if (emailHit) return { user: emailHit, confidence: 'email' };
  const folded = stripVietnameseDiacritics(employee.fullName).toLowerCase().replace(/\s+/g, ' ').trim();
  if (!folded) return null;
  const nameHit = active.find(
    (user) => stripVietnameseDiacritics(user.fullName).toLowerCase().replace(/\s+/g, ' ').trim() === folded
  );
  return nameHit ? { user: nameHit, confidence: 'name' } : null;
}

export interface SureLinkPlan {
  links: Array<{
    employee: Pick<ERPEmployee, 'id' | 'fullName' | 'code' | 'email' | 'profileId'>;
    user: Pick<ERPUserAccount, 'id' | 'fullName' | 'email'>;
  }>;
  skippedNames: string[];
}

/** Một tài khoản chỉ gắn một hồ sơ. Hồ sơ sau trùng email bị bỏ qua. */
export function planSureLinks(
  employees: Array<Pick<ERPEmployee, 'id' | 'fullName' | 'code' | 'email' | 'profileId'>>,
  users: Array<Pick<ERPUserAccount, 'id' | 'fullName' | 'email' | 'alternateEmails' | 'title' | 'phone' | 'accountKind' | 'status'>>
): SureLinkPlan {
  const used = new Set(employees.map((employee) => (employee.profileId || '').trim()).filter(Boolean));
  const links: SureLinkPlan['links'] = [];
  const skippedNames: string[] = [];
  for (const employee of employees) {
    if ((employee.profileId || '').trim()) continue;
    const suggestion = suggestAccountLink(employee, users);
    if (!suggestion || suggestion.confidence !== 'email') continue;
    if (used.has(suggestion.user.id)) {
      skippedNames.push(employee.fullName);
      continue;
    }
    used.add(suggestion.user.id);
    links.push({ employee, user: suggestion.user });
  }
  return { links, skippedNames };
}

export function profileIdTaken(
  employees: Array<Pick<ERPEmployee, 'id' | 'profileId' | 'fullName' | 'code'>>,
  profileId: string,
  exceptEmployeeId: string
): { id: string; fullName: string; code: string } | null {
  const wanted = profileId.trim();
  if (!wanted) return null;
  const hit = employees.find((employee) => employee.id !== exceptEmployeeId && (employee.profileId || '') === wanted);
  return hit ? { id: hit.id, fullName: hit.fullName, code: hit.code } : null;
}

export function formatVnd(value: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(value || 0))} đ`;
}
