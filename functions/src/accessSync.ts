/**
 * Khi hồ sơ erp_users bị khóa hoặc bị hạ quyền, gỡ claim phiên và thu hồi token.
 * Không cấp admin. Không đụng customSubsystems.
 *
 * Service account mig-upload-grant cần roles/firebaseauth.admin
 * (getUser, getUserByEmail, setCustomUserClaims, updateUser, revokeRefreshTokens).
 */

export const PRIVILEGE_CLAIM_KEYS = ['admin', 'role', 'departmentCode'] as const;

export const GRANT_CLAIM_KEYS = [
  'migUploadTicket',
  'migUploadExp',
  'migUploadOrder',
  'migUploadOrderEntity',
  'migUploadOrderCollection',
  'migUploadOrderExp',
  'migOrderReadEntity',
  'migOrderReadRecord',
  'migOrderReadCollection',
  'migOrderReadExp',
  'migOrderEntity',
] as const;

export interface AccessProfile {
  status: string;
  role: string;
  departmentCode: string;
  entity: string;
  email: string;
}

export type AccessSyncPlan =
  | { action: 'none' }
  | { action: 'lock'; disable: boolean; setLockedClaim: boolean }
  | { action: 'unlock'; stripPrivileges: boolean }
  | { action: 'demote' };

const ROLE_RANK: Record<string, number> = {
  SUPREME_ADMIN: 3,
  DEPT_HEAD: 2,
  STAFF: 1,
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function readAccessProfile(data: Record<string, unknown> | undefined): AccessProfile {
  return {
    status: text(data?.status),
    role: text(data?.role),
    departmentCode: text(data?.departmentCode),
    entity: text(data?.entity),
    email: text(data?.email).toLowerCase(),
  };
}

export function isInactiveStatus(status: string): boolean {
  return status !== '' && status !== 'ACTIVE';
}

function roleRank(role: string): number {
  return ROLE_RANK[role] ?? 0;
}

function departmentRank(departmentCode: string): number {
  if (departmentCode === 'BAN_TONG_GIAM_DOC') return 2;
  return departmentCode ? 1 : 0;
}

function entityRank(entity: string): number {
  if (entity === 'ALL') return 2;
  if (entity === 'MIG' || entity === 'MVN' || entity === 'MSG') return 1;
  return 0;
}

/** Hạ role, đổi phòng không phải thăng Ban TGĐ, hoặc thu hẹp pháp nhân. */
export function accessLowered(before: AccessProfile, after: AccessProfile): boolean {
  if (roleRank(after.role) < roleRank(before.role)) return true;
  if (before.departmentCode !== after.departmentCode && departmentRank(after.departmentCode) <= departmentRank(before.departmentCode)) {
    return true;
  }
  if (before.entity !== after.entity && entityRank(after.entity) <= entityRank(before.entity)) return true;
  return false;
}

export function planAccessSync(before: AccessProfile | null, after: AccessProfile | null): AccessSyncPlan {
  if (!after) return { action: 'none' };
  if (isInactiveStatus(after.status)) {
    const locked = after.status === 'LOCKED' || after.status === 'DELETED';
    return { action: 'lock', disable: locked, setLockedClaim: locked };
  }
  if (before && isInactiveStatus(before.status)) {
    return { action: 'unlock', stripPrivileges: accessLowered(before, after) };
  }
  if (before && accessLowered(before, after)) return { action: 'demote' };
  return { action: 'none' };
}

function stripPrivileges(claims: Record<string, unknown>): void {
  for (const key of PRIVILEGE_CLAIM_KEYS) delete claims[key];
  for (const key of GRANT_CLAIM_KEYS) delete claims[key];
}

/** Giữ claim không liên quan. Không bao giờ ghi admin=true. */
export function syncClaims(
  existing: Record<string, unknown> | null | undefined,
  plan: AccessSyncPlan
): Record<string, unknown> {
  const next = { ...(existing || {}) };
  if (plan.action === 'none') return next;
  if (plan.action === 'lock' || plan.action === 'demote' || (plan.action === 'unlock' && plan.stripPrivileges)) {
    stripPrivileges(next);
  }
  if (plan.action === 'lock' && plan.setLockedClaim) next.locked = true;
  else delete next.locked;
  if (plan.action === 'unlock') delete next.admin;
  return next;
}
