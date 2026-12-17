/**
 * Phòng kiêm nhiệm có QUYỀN THAO TÁC (giao diện). Máy chủ ghi erp_users.extraDeptUntil = { mã phòng: hạn (ms) }
 * từ mục kiêm nhiệm đã xác nhận, đang hiệu lực, cùng pháp nhân với hồ sơ, không gồm Ban TGĐ
 * (functions/src/extraDepartments.ts). firestore.rules (deptIs) so hạn với giờ máy chủ.
 *
 * Chỉ là "thành viên phòng": quyền trưởng phòng (role DEPT_HEAD) vẫn chỉ theo phòng chính.
 * Ở đây chỉ để hiển thị đúng nút / mục; quyền thật nằm ở rules và hàm máy chủ.
 */
import type { ERPDepartmentPermission } from '../types/erp';

type WithExtra = { departmentCode?: unknown; extraDeptUntil?: unknown } | null | undefined;
type WithHead = { extraDeptHeadUntil?: unknown } | null | undefined;

const CODE_RE = /^[A-Z_]{2,64}$/;

/**
 * Phân hệ mà rules chỉ cho đọc theo phòng CHÍNH (hasSubsystemReadGrant / xnkShipmentCanReadDoc):
 * không mở qua kiêm nhiệm, kẻo màn hình báo lỗi quyền. Cần thì cấp riêng (customSubsystems).
 */
export const PRIMARY_DEPT_ONLY_SUBSYSTEMS: readonly string[] = ['KD08', '09_KHO_TRUY_XUAT', '08_MUA_HANG_GIA_CONG', '15_TAI_CHINH'];

function activeCodes(raw: unknown, nowMs: number): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  return Object.entries(raw as Record<string, unknown>)
    .filter(([code, until]) => CODE_RE.test(code) && typeof until === 'number' && until > nowMs)
    .map(([code]) => code)
    .sort();
}

/** Mã phòng kiêm nhiệm còn hạn lúc nowMs. */
export function activeExtraDepartments(user: WithExtra, nowMs: number = Date.now()): string[] {
  return activeCodes(user?.extraDeptUntil, nowMs);
}

/**
 * Trưởng phòng kiêm nhiệm còn hạn ở phòng `code` (erp_users.extraDeptHeadUntil, máy chủ ghi từ mục đã xác nhận
 * có chức danh trưởng phòng). Như nhánh thêm của activeDeptHead trong firestore.rules.
 */
export function isExtraDeptHead(user: WithHead, code: string, nowMs: number = Date.now()): boolean {
  return !!code && activeCodes(user?.extraDeptHeadUntil, nowMs).includes(code);
}

/** Thành viên phòng `code`: phòng chính hoặc phòng kiêm nhiệm còn hạn (như deptIs trong firestore.rules). */
export function isDeptMember(user: WithExtra, code: string, nowMs: number = Date.now()): boolean {
  if (!user || !code) return false;
  if (user.departmentCode === code) return true;
  return activeExtraDepartments(user, nowMs).includes(code);
}

/** Phân hệ mở thêm nhờ phòng kiêm nhiệm (theo ma trận quyền phòng ban), bỏ phân hệ chỉ theo phòng chính. */
export function extraDeptSubsystems(
  user: WithExtra,
  deptPermissions: ReadonlyArray<Pick<ERPDepartmentPermission, 'deptCode' | 'allowedSubsystems'>>,
  nowMs: number = Date.now(),
): string[] {
  const out = new Set<string>();
  for (const code of activeExtraDepartments(user, nowMs)) {
    const perm = deptPermissions.find((d) => d.deptCode === code);
    for (const sub of perm?.allowedSubsystems || []) {
      if (!PRIMARY_DEPT_ONLY_SUBSYSTEMS.includes(sub)) out.add(sub);
    }
  }
  return [...out].sort();
}
