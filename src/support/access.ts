import type { ERPUserAccount } from '../types/erp';

const OPERATOR_EMAILS = new Set(['admin@mig.com.vn', 'caoanh104@gmail.com']);

export function isSupportOperator(user: ERPUserAccount | null | undefined, claims?: Record<string, unknown> | null): boolean {
  if (!user && !claims) return false;
  const email = (user?.email || '').trim().toLowerCase();
  if (OPERATOR_EMAILS.has(email)) return true;
  if (user?.role === 'SUPREME_ADMIN') return true;
  if (!claims) return false;
  return claims.support === true || claims.role === 'SUPPORT' || claims.admin === true;
}

export function isDepartmentHead(user: ERPUserAccount | null | undefined): boolean {
  return Boolean(user && user.role === 'DEPT_HEAD' && user.departmentCode && user.departmentCode !== 'BAN_TONG_GIAM_DOC');
}

export function isExecutive(user: ERPUserAccount | null | undefined): boolean {
  return Boolean(
    user &&
      (user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC')
  );
}
