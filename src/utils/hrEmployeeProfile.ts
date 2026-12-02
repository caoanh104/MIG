import { ERPEmployee } from '../types/erp';

/** Tờ trình hồ sơ nhân sự: mã apr-hr-*, nguồn erp_employees, hoặc phân hệ 16. */
export function isHrEmployeeApproval(item: {
  id?: string;
  sourceType?: string;
  moduleCode?: string;
}): boolean {
  const id = item.id || '';
  return item.sourceType === 'erp_employees' || item.moduleCode === '16_NHAN_SU' || id.startsWith('apr-hr-');
}

/** Id nhân sự gắn với tờ trình. Không suy diễn khi không có mã. */
export function hrEmployeeIdFromApproval(item: {
  id?: string;
  sourceId?: string;
  sourceType?: string;
}): string {
  const sourceId = (item.sourceId || '').trim();
  if (item.sourceType === 'erp_employees' && sourceId) return sourceId;
  if (sourceId.startsWith('emp-')) return sourceId;
  const id = (item.id || '').trim();
  if (id.startsWith('apr-hr-')) {
    const rest = id.slice('apr-hr-'.length).trim();
    if (rest) return rest;
  }
  return '';
}

const STATUS_LABELS: Record<string, string> = {
  PENDING_APPROVAL: 'Chờ duyệt',
  ACTIVE: 'Đang làm',
  REJECTED: 'Từ chối',
  ON_LEAVE: 'Nghỉ phép'
};

export function employeeStatusLabel(status: string | undefined | null): string {
  if (!status) return '';
  return STATUS_LABELS[status] || status;
}

export function employeeStatusClass(status: string | undefined | null): string {
  switch (status) {
    case 'PENDING_APPROVAL':
      return 'bg-amber-100 text-amber-800';
    case 'ACTIVE':
      return 'bg-emerald-100 text-emerald-800';
    case 'REJECTED':
      return 'bg-red-100 text-red-800';
    case 'ON_LEAVE':
      return 'bg-slate-200 text-slate-700';
    default:
      return 'bg-slate-100 text-slate-700';
  }
}

export interface EmployeeProfileRow {
  label: string;
  value: string;
}

const PROFILE_FIELDS: Array<{ key: keyof ERPEmployee; label: string }> = [
  { key: 'fullName', label: 'Họ tên' },
  { key: 'code', label: 'Mã nhân sự' },
  { key: 'degree', label: 'Học vị' },
  { key: 'position', label: 'Chức danh' },
  { key: 'department', label: 'Phòng ban' },
  { key: 'entity', label: 'Pháp nhân' },
  { key: 'phone', label: 'Điện thoại' },
  { key: 'email', label: 'Email' },
  { key: 'joinDate', label: 'Ngày vào làm' }
];

/** Trường hồ sơ có thể có thêm trên bản ghi, ngoài các cột đang hiện ở bảng. */
const EXTRA_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'gender', label: 'Giới tính' },
  { key: 'dateOfBirth', label: 'Ngày sinh' },
  { key: 'dob', label: 'Ngày sinh' },
  { key: 'birthDate', label: 'Ngày sinh' },
  { key: 'address', label: 'Địa chỉ' },
  { key: 'identityNo', label: 'Số định danh' },
  { key: 'citizenId', label: 'Số định danh' },
  { key: 'cccd', label: 'Số định danh' },
  { key: 'note', label: 'Ghi chú' },
  { key: 'notes', label: 'Ghi chú' }
];

function textOf(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function skillText(value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .map((item) => textOf(item))
      .filter(Boolean)
      .join(', ');
  }
  return textOf(value);
}

function formatStoredTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('vi-VN');
}

/** Chỉ các trường đang có trên bản ghi. Không điền dữ liệu thiếu. */
export function employeeProfileRows(employee: object): EmployeeProfileRow[] {
  const record = employee as Record<string, unknown>;
  const rows: EmployeeProfileRow[] = [];
  const seen = new Set<string>();
  const push = (label: string, value: string) => {
    const text = value.trim();
    if (!text || seen.has(label)) return;
    seen.add(label);
    rows.push({ label, value: text });
  };

  for (const field of PROFILE_FIELDS) {
    push(field.label, textOf(record[field.key]));
  }
  const status = textOf(record.status);
  if (status) push('Trạng thái', employeeStatusLabel(status));
  push('Chuyên môn', skillText(record.skills));

  for (const field of EXTRA_FIELDS) {
    push(field.label, textOf(record[field.key]));
  }

  const updated = textOf(record.updatedAt);
  if (updated) push('Cập nhật', formatStoredTime(updated));
  return rows;
}
