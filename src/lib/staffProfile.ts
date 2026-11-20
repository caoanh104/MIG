/**
 * Ánh xạ hồ sơ erp_users (kể cả bản nhập dùng `name` thay cho `fullName`).
 * Không import Firebase để test chạy được ngoài app.
 *
 * PR #15 dùng claim `passwordResetRequired` và Cloud Function `clearPasswordReset`,
 * không dùng trường Firestore. Cờ ở đây là `mustChangePassword`.
 */
import { DEPARTMENT_DIRECTORY } from '../data/rbacSeedData';
import { orgUnitLabel } from '../utils/orgStructure';
import type { ERPDepartmentCode, ERPUserAccount, ERPUserRole } from '../types/erp';

export const BLOCKED_STAFF_MESSAGE =
  'Tài khoản này đã bị tạm khóa hoặc ngừng sử dụng. Liên hệ quản trị viên MIG để được mở lại.';

export function messageForDisabledAuth(code: string): string | null {
  return code.includes('user-disabled') ? BLOCKED_STAFF_MESSAGE : null;
}

export const UNREADABLE_STAFF_MESSAGE =
  'Không đọc được hồ sơ nhân sự. Email đăng nhập phải đã xác minh thì hệ thống mới đối chiếu được hồ sơ. Nếu tài khoản đã bị khóa, liên hệ quản trị viên MIG.';

const ROLES: readonly ERPUserRole[] = ['SUPREME_ADMIN', 'DEPT_HEAD', 'STAFF'];
const ENTITIES = ['ALL', 'MIG', 'MVN', 'MSG'] as const;

export type StaffProfileResolution =
  | { kind: 'active'; profile: ERPUserAccount }
  | { kind: 'blocked'; status: 'LOCKED' | 'DELETED' }
  | { kind: 'missing' }
  | { kind: 'unreadable' }
  | { kind: 'skip' };

export function passwordChangeIssue(
  currentPassword: string,
  nextPassword: string,
  confirmPassword: string
): string | null {
  if (nextPassword.length < 8) return 'Mật khẩu mới phải có ít nhất 8 ký tự.';
  if (nextPassword === currentPassword) return 'Mật khẩu mới phải khác mật khẩu hiện tại.';
  if (nextPassword !== confirmPassword) return 'Mật khẩu nhập lại chưa khớp.';
  return null;
}

export function staffAccountFromProfile(id: string, data: Record<string, unknown>): ERPUserAccount | null {
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  if (!email.includes('@')) return null;
  const roleRaw = typeof data.role === 'string' ? data.role : 'STAFF';
  const role: ERPUserRole = ROLES.includes(roleRaw as ERPUserRole) ? (roleRaw as ERPUserRole) : 'STAFF';
  const departmentCode = (
    typeof data.departmentCode === 'string' && data.departmentCode
      ? data.departmentCode
      : 'PHONG_KINH_DOANH'
  ) as ERPDepartmentCode;
  const entityRaw = data.entity;
  const entity = ENTITIES.includes(entityRaw as (typeof ENTITIES)[number])
    ? (entityRaw as ERPUserAccount['entity'])
    : 'MIG';
  const statusRaw = data.status;
  const status: ERPUserAccount['status'] =
    statusRaw === 'LOCKED' || statusRaw === 'DELETED' || statusRaw === 'PENDING' || statusRaw === 'ACTIVE'
      ? statusRaw
      : 'ACTIVE';
  const fullName =
    (typeof data.fullName === 'string' && data.fullName.trim()) ||
    (typeof data.name === 'string' && data.name.trim()) ||
    email;
  const knownDept = DEPARTMENT_DIRECTORY[departmentCode];
  // Tên phòng hiển thị theo cơ cấu hiện hành của pháp nhân: tên cũ đã lưu được quy về
  // đơn vị tương ứng (ví dụ "Phòng Kinh Doanh & Dự Án B2B" -> "Kinh doanh").
  const departmentName =
    orgUnitLabel({
      entity,
      departmentCode,
      departmentName: typeof data.departmentName === 'string' ? data.departmentName.trim() : ''
    }) ||
    knownDept?.name ||
    departmentCode;
  const financeDuty =
    data.financeDuty === 'KE_TOAN_TRUONG' || data.financeDuty === 'KE_TOAN_VIEN' ? data.financeDuty : undefined;
  // Quyền phân hệ cấp riêng cho người dùng. Thiếu trường này thì hồ sơ vừa đăng nhập khác với
  // hồ sơ trong danh sách erp_users, làm quyền bật tắt liên tục và form đang nhập bị xóa.
  const customSubsystems = Array.isArray(data.customSubsystems)
    ? data.customSubsystems.filter((code): code is string => typeof code === 'string' && code.trim() !== '')
    : undefined;

  return {
    id,
    email,
    username: typeof data.username === 'string' && data.username.trim() ? data.username.trim().toLowerCase() : email.split('@')[0],
    fullName,
    title: typeof data.title === 'string' ? data.title : '',
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    departmentCode,
    departmentName,
    role,
    financeDuty,
    ...(customSubsystems ? { customSubsystems } : {}),
    entity,
    status,
    mustChangePassword: data.mustChangePassword === true,
    accountKind: 'STAFF',
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    lastLoginAt: typeof data.lastLoginAt === 'string' ? data.lastLoginAt : undefined,
    loginCount: typeof data.loginCount === 'number' ? data.loginCount : undefined,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString()
  };
}

export function classifyStaffDocument(id: string, data: Record<string, unknown>): StaffProfileResolution {
  if (data.accountKind === 'CUSTOMER') return { kind: 'skip' };
  if (data.status === 'LOCKED' || data.status === 'DELETED') {
    return { kind: 'blocked', status: data.status };
  }
  const profile = staffAccountFromProfile(id, data);
  if (!profile) return { kind: 'skip' };
  return { kind: 'active', profile };
}
