/**
 * Khi hồ sơ erp_users bị khóa, xóa, hoặc claim lệch hồ sơ đang sống,
 * gỡ claim phiên và thu hồi token. Không cấp admin. Không đụng customSubsystems.
 *
 * Service account mig-upload-grant cần roles/firebaseauth.admin
 * (getUser, getUserByEmail, setCustomUserClaims, updateUser, revokeRefreshTokens).
 */

export const PRIVILEGE_CLAIM_KEYS = [
  'admin',
  'role',
  'departmentCode',
  'support',
  'financeDuty',
  'canSignSeal',
  'canConfirmAccountingCash',
] as const;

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
  // GĐ1 document files (10-minute Auth grants) must be revoked on lock/demote.
  'migDocUp',
  'migDocUpExp',
  'migDocRd',
  'migDocRdExp',
  // Ảnh/PDF biên bản NCR, hết hạn 10 phút. Gỡ khi khóa hoặc hạ quyền.
  'migNcrUp',
  'migNcrUpExp',
  'migNcrRd',
  'migNcrRdExp',
  'migPcostUp',
  'migPcostUpEnt',
  'migPcostUpExp',
  'migPcostRd',
  'migPcostRdEnt',
  'migPcostRdExp',
  'migPcostRdScope',
  // Tệp hồ sơ nhân viên, hết hạn 10 phút. Gỡ khi khóa hoặc hạ quyền.
  'migHrUp',
  'migHrUpExp',
  'migHrRd',
  'migHrRdExp',
  // Tài liệu yêu cầu báo giá gửi sản xuất, hết hạn 10 phút. Gỡ khi khóa hoặc hạ quyền.
  'migRfqUp',
  'migRfqUpEnt',
  'migRfqUpExp',
  'migRfqRd',
  'migRfqRdEnt',
  'migRfqRdExp',
] as const;

export interface AccessProfile {
  status: string;
  role: string;
  departmentCode: string;
  entity: string;
  email: string;
  financeDuty: string;
  canSignSeal: boolean;
  canConfirmAccountingCash: boolean;
  support: boolean;
}

export type AccessSyncPlan =
  | { action: 'none' }
  | { action: 'lock'; disable: boolean; setLockedClaim: boolean }
  | { action: 'unlock'; stripPrivileges: boolean }
  | { action: 'demote' }
  | { action: 'sync' };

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
    financeDuty: text(data?.financeDuty),
    canSignSeal: data?.canSignSeal === true,
    canConfirmAccountingCash: data?.canConfirmAccountingCash === true,
    support: data?.support === true,
  };
}

export function isInactiveStatus(status: string): boolean {
  return status !== '' && status !== 'ACTIVE';
}

/** Quyết định theo hồ sơ đang sống (đọc lại). Before của event chỉ để nhận diện hạ quyền. */
export function planFromCurrent(current: AccessProfile | null): AccessSyncPlan {
  return planForLiveProfile(null, current);
}

export function planForLiveProfile(before: AccessProfile | null, current: AccessProfile | null): AccessSyncPlan {
  if (!current) return { action: 'lock', disable: true, setLockedClaim: true };
  if (isInactiveStatus(current.status)) {
    const locked = current.status === 'LOCKED' || current.status === 'DELETED';
    return { action: 'lock', disable: locked, setLockedClaim: locked };
  }
  // The ONLY authorization to re-enable a disabled Auth account is an
  // explicit state transition of this MIG profile from inactive to active.
  // An unrelated ACTIVE profile edit, promotion or demotion must not turn on
  // a previously disabled user in a Firebase Auth project shared by apps.
  if (before && isInactiveStatus(before.status)) {
    return { action: 'unlock', stripPrivileges: accessLowered(before, current) };
  }
  if (before && accessLowered(before, current)) return { action: 'demote' };
  return { action: 'sync' };
}

function roleRank(role: string): number {
  if (role === 'SUPREME_ADMIN') return 3;
  if (role === 'DEPT_HEAD') return 2;
  if (role === 'STAFF') return 1;
  return 0;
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

/**
 * Auth disabled is a separate live security control. Never overwrite it for
 * ordinary profile sync/demotion, including after a manual security freeze.
 * LOCKED/DELETED must disable; only an explicit inactive->active transition
 * can re-enable. All other states preserve the current Auth disabled flag.
 */
export function desiredAuthDisabled(plan: AccessSyncPlan, currentlyDisabled: boolean): boolean {
  if (plan.action === 'lock' && plan.disable) return true;
  if (plan.action === 'unlock') return false;
  return currentlyDisabled;
}

export function planAccessSync(before: AccessProfile | null, after: AccessProfile | null): AccessSyncPlan {
  if (!after) return { action: 'lock', disable: true, setLockedClaim: true };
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

/**
 * Email chỉ được dùng khi chỉ mục erp_user_by_email trỏ đúng hồ sơ này
 * và Auth uid không có erp_users/{uid}. Mở khóa không đụng user mà hồ sơ uid đang khóa.
 */
export function emailFallbackAllowed(input: {
  profileId: string;
  indexProfileId: string;
  authUidHasProfile: boolean;
  authUidStatus: string;
  unlocking: boolean;
}): boolean {
  if (!input.indexProfileId || input.indexProfileId !== input.profileId) return false;
  if (input.authUidHasProfile) {
    if (input.unlocking && isInactiveStatus(input.authUidStatus)) return false;
    return false;
  }
  return true;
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
  if (plan.action === 'none' || plan.action === 'sync') return next;
  if (plan.action === 'lock' || plan.action === 'demote' || (plan.action === 'unlock' && plan.stripPrivileges)) {
    stripPrivileges(next);
  }
  if (plan.action === 'lock' && plan.setLockedClaim) next.locked = true;
  else delete next.locked;
  if (plan.action === 'unlock') delete next.admin;
  return next;
}

function drop(claims: Record<string, unknown>, key: string): boolean {
  if (!(key in claims)) return false;
  delete claims[key];
  return true;
}

/** Gỡ claim có giá trị khác hồ sơ đang sống, kể cả khi thăng hoặc chuyển ngang. Không ghi claim mới. */
export function alignClaims(
  existing: Record<string, unknown> | null | undefined,
  profile: AccessProfile
): { claims: Record<string, unknown>; changed: boolean } {
  const next = { ...(existing || {}) };
  let changed = false;
  if (typeof next.role === 'string' && next.role !== profile.role) changed = drop(next, 'role') || changed;
  if (typeof next.departmentCode === 'string' && next.departmentCode !== profile.departmentCode) {
    changed = drop(next, 'departmentCode') || changed;
  }
  if (typeof next.financeDuty === 'string' && next.financeDuty !== profile.financeDuty) {
    changed = drop(next, 'financeDuty') || changed;
  }
  if (typeof next.canSignSeal === 'boolean' && next.canSignSeal !== profile.canSignSeal) {
    changed = drop(next, 'canSignSeal') || changed;
  }
  if (typeof next.canConfirmAccountingCash === 'boolean' && next.canConfirmAccountingCash !== profile.canConfirmAccountingCash) {
    changed = drop(next, 'canConfirmAccountingCash') || changed;
  }
  const supportExpected = profile.support || profile.role === 'SUPPORT';
  if (next.support === true && !supportExpected) changed = drop(next, 'support') || changed;
  if (next.admin === true && profile.role !== 'SUPREME_ADMIN') changed = drop(next, 'admin') || changed;
  if (changed) {
    for (const key of GRANT_CLAIM_KEYS) drop(next, key);
  }
  if ('locked' in next) {
    delete next.locked;
    changed = true;
  }
  return { claims: next, changed };
}
