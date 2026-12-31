/**
 * Quyền hiển thị tài liệu yêu cầu báo giá gửi sản xuất.
 * Quyền thật nằm ở firestore.rules và grantProductionRfqFile.
 */
import { isAccountActive, isExecutiveUser } from './dutyRoles';
import { isDeptMember } from './extraDepartments';

type Actor = (Parameters<typeof isExecutiveUser>[0] & { entity?: string; extraDeptUntil?: unknown }) | null | undefined;

const legalOf = (entity: string | undefined) => (entity === 'MVN' || entity === 'MSG' ? entity : 'MIG');

function covers(user: Actor, entity: string | undefined): boolean {
  const actor = user as { entity?: string };
  return actor.entity === 'ALL' || actor.entity === legalOf(entity);
}

/** Kinh doanh đúng pháp nhân, hoặc Ban TGĐ: đính và gỡ tài liệu trên cơ hội. */
export function canAttachProductionRfq(user: Actor, entity: string | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  if (isExecutiveUser(user)) return true;
  return isDeptMember(user, 'PHONG_KINH_DOANH') && covers(user, entity);
}

/** Kinh doanh, Quản lý sản xuất cùng pháp nhân, hoặc Ban TGĐ: xem và tải. */
export function canViewProductionRfq(user: Actor, entity: string | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  if (isExecutiveUser(user)) return true;
  if (!covers(user, entity)) return false;
  return isDeptMember(user, 'PHONG_KINH_DOANH') || isDeptMember(user, 'KHOI_SAN_XUAT_MES');
}
