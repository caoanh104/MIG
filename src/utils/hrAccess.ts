import type { ERPUserAccount } from '../types/erp';
import { isAccountActive } from './dutyRoles';

type AccessUser = Pick<ERPUserAccount, 'role' | 'departmentCode' | 'entity' | 'status'> | null | undefined;

/** Quản trị tối cao. Ban Tổng giám đốc không nằm trong nhóm này. */
export function isSupremeAdminUser(user: AccessUser): boolean {
  return isAccountActive(user) && !!user && user.role === 'SUPREME_ADMIN';
}

export function isHrDepartment(user: AccessUser): boolean {
  return isAccountActive(user) && !!user && user.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU';
}

export function isFinanceDepartment(user: AccessUser): boolean {
  return isAccountActive(user) && !!user && user.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN';
}

/**
 * Đọc sổ lao động nhạy cảm (erp_employee_private và erp_employee_hr):
 * Phòng HC-NS, quản trị tối cao, và Phòng Tài chính – Kế toán (chỉ xem).
 */
export function canReadEmployeeHrData(user: AccessUser): boolean {
  return isSupremeAdminUser(user) || isHrDepartment(user) || isFinanceDepartment(user);
}

/** Ghi hợp đồng, lương, bảo hiểm và giấy tờ: chỉ Phòng HC-NS và quản trị tối cao. */
export function canWriteEmployeeHrData(user: AccessUser): boolean {
  return isSupremeAdminUser(user) || isHrDepartment(user);
}

/** Xuất Excel sổ lao động và báo cáo hết hạn. Kế toán không xuất. */
export function canExportEmployeeHr(user: AccessUser): boolean {
  return canWriteEmployeeHrData(user);
}
