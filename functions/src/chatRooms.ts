/**
 * Phòng nhắn tin theo phòng ban và phòng toàn công ty (docs/chat/HOP_DONG_CHUNG.md).
 * Logic thuần, không gọi Firebase: hàm Cloud Function syncDeptChatRooms và
 * scripts/backfill-chat-rooms.ts dùng chung.
 */

export const CHAT_ROOMS = 'chat_rooms';
export const COMPANY_ROOM_ID = 'company';
export const COMPANY_ROOM_NAME = 'Toàn công ty';
export const SYSTEM_CREATOR = 'system';
export const MAX_ROOM_MEMBERS = 300;
const MAX_NAME = 120;

/** Tên tiếng Việt của 9 phòng ban phân quyền (src/types/erp.ts ERPDepartmentCode). */
export const DEPARTMENT_ROOM_NAMES: Readonly<Record<string, string>> = {
  BAN_TONG_GIAM_DOC: 'Ban Tổng Giám đốc',
  PHONG_KINH_DOANH: 'Phòng Kinh doanh',
  KHOI_RD_CONG_NGHE: 'Khối R&D – Công nghệ',
  PHONG_TAI_CHINH_KE_TOAN: 'Phòng Tài chính – Kế toán',
  KHOI_SAN_XUAT_MES: 'Khối Sản xuất',
  PHONG_MUA_HANG_KHO: 'Phòng Mua hàng & Kho',
  PHONG_QA_QC: 'Phòng Chất lượng (QA/QC)',
  PHONG_HANH_CHINH_NHAN_SU: 'Phòng Hành chính – Nhân sự',
  PHONG_CSKH_BAO_HANH: 'Phòng Bảo hành & CSKH',
};

const DEPT_CODE = /^[A-Z][A-Z0-9_]{1,63}$/;

export function deptRoomId(departmentCode: string): string {
  return 'dept_' + departmentCode;
}

export function isValidDepartmentCode(code: string): boolean {
  return DEPT_CODE.test(code);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Hồ sơ erp_users rút gọn cho việc đồng bộ phòng. */
export interface ChatStaffProfile {
  status: string;
  accountKind: string;
  departmentCode: string;
  departmentName: string;
  entity: string;
  email: string;
  passwordResetRequired: boolean;
}

export function readChatStaffProfile(data: Record<string, unknown> | undefined | null): ChatStaffProfile | null {
  if (!data) return null;
  return {
    status: text(data.status),
    accountKind: text(data.accountKind),
    departmentCode: text(data.departmentCode),
    departmentName: text(data.departmentName),
    entity: text(data.entity),
    email: text(data.email).toLowerCase(),
    passwordResetRequired: data.authPasswordResetRequired === true,
  };
}

/**
 * Nhân sự nội bộ đang hoạt động, giống profileIsActive trong firestore.rules
 * (thiếu status coi là ACTIVE). Khách, đối tác, nhà cung cấp không vào phòng ban.
 */
export function isActiveInternalStaff(profile: ChatStaffProfile | null): boolean {
  if (!profile) return false;
  const kind = profile.accountKind;
  if (kind !== '' && kind !== 'STAFF') return false;
  if (profile.status !== '' && profile.status !== 'ACTIVE') return false;
  if (profile.passwordResetRequired) return false;
  return true;
}

/** Phòng ban mà hồ sơ (với uid đăng nhập đã xác định) phải thuộc về, hoặc null. */
export function deptMembershipOf(profile: ChatStaffProfile | null, uid: string | null): { roomId: string; departmentCode: string; uid: string } | null {
  if (!uid || !isActiveInternalStaff(profile) || !profile) return null;
  if (!isValidDepartmentCode(profile.departmentCode)) return null;
  return { roomId: deptRoomId(profile.departmentCode), departmentCode: profile.departmentCode, uid };
}

export interface DeptMembershipPlan {
  /** Bảo đảm uid có trong memberUids (tạo phòng nếu chưa có). */
  ensure: { roomId: string; departmentCode: string; uid: string } | null;
  /** Gỡ uid khỏi phòng cũ. */
  remove: { roomId: string; uid: string } | null;
}

/**
 * So hồ sơ trước và sau một lần ghi erp_users.
 * - Sau còn hợp lệ: luôn bảo đảm thành viên (idempotent, tự sửa nếu phòng bị lệch).
 * - Trước hợp lệ mà sau đổi phòng, đổi uid, bị khoá hoặc bị xoá: gỡ khỏi phòng cũ.
 */
export function planDeptMembership(
  before: ChatStaffProfile | null,
  beforeUid: string | null,
  after: ChatStaffProfile | null,
  afterUid: string | null,
): DeptMembershipPlan {
  const was = deptMembershipOf(before, beforeUid);
  const now = deptMembershipOf(after, afterUid);
  const remove = was && !(now && now.roomId === was.roomId && now.uid === was.uid)
    ? { roomId: was.roomId, uid: was.uid }
    : null;
  return { ensure: now, remove };
}

export function deptRoomName(departmentCode: string, departmentName = ''): string {
  const name = DEPARTMENT_ROOM_NAMES[departmentCode] || departmentName.trim() || departmentCode;
  return name.slice(0, MAX_NAME);
}

/** Dữ liệu tạo phòng DEPT (chưa gồm createdAt, hàm gọi đặt serverTimestamp). */
export function newDeptRoom(departmentCode: string, memberUids: string[], departmentName = '', entity = '') {
  const room: Record<string, unknown> = {
    type: 'DEPT',
    name: deptRoomName(departmentCode, departmentName),
    departmentCode,
    memberUids: uniqueSorted(memberUids).slice(0, MAX_ROOM_MEMBERS),
    adminUids: [],
    createdBy: SYSTEM_CREATOR,
  };
  if (entity) room.entity = entity;
  return room;
}

export function newCompanyRoom() {
  return {
    type: 'COMPANY',
    name: COMPANY_ROOM_NAME,
    adminUids: [],
    createdBy: SYSTEM_CREATOR,
  };
}

function uniqueSorted(list: string[]): string[] {
  return Array.from(new Set(list.filter((uid) => typeof uid === 'string' && uid !== ''))).sort();
}

export type MemberChange =
  | { action: 'none'; memberUids: string[] }
  | { action: 'write'; memberUids: string[] }
  | { action: 'full'; memberUids: string[] };

/** Thêm một uid vào danh sách hiện có. Đầy 300 người thì không thêm. */
export function addMember(current: unknown, uid: string): MemberChange {
  const list = Array.isArray(current) ? current.filter((v): v is string => typeof v === 'string') : [];
  if (list.includes(uid)) return { action: 'none', memberUids: list };
  if (list.length >= MAX_ROOM_MEMBERS) return { action: 'full', memberUids: list };
  return { action: 'write', memberUids: [...list, uid] };
}

export function removeMember(current: unknown, uid: string): MemberChange {
  const list = Array.isArray(current) ? current.filter((v): v is string => typeof v === 'string') : [];
  if (!list.includes(uid)) return { action: 'none', memberUids: list };
  return { action: 'write', memberUids: list.filter((v) => v !== uid) };
}

/**
 * Backfill: từ toàn bộ hồ sơ (đã có uid đăng nhập), tính memberUids mong muốn cho từng phòng.
 * Một uid chỉ thuộc một phòng: nếu hai hồ sơ cùng trỏ một uid mà khác phòng thì giữ hồ sơ có id == uid.
 */
export function desiredDeptRooms(
  profiles: Array<{ profileId: string; uid: string | null; profile: ChatStaffProfile | null }>,
): Map<string, { departmentCode: string; departmentName: string; entity: string; memberUids: string[] }> {
  const chosen = new Map<string, { profileId: string; membership: NonNullable<ReturnType<typeof deptMembershipOf>>; profile: ChatStaffProfile }>();
  for (const row of profiles) {
    const membership = deptMembershipOf(row.profile, row.uid);
    if (!membership || !row.profile) continue;
    const previous = chosen.get(membership.uid);
    if (previous && previous.profileId === membership.uid) continue;
    chosen.set(membership.uid, { profileId: row.profileId, membership, profile: row.profile });
  }
  const rooms = new Map<string, { departmentCode: string; departmentName: string; entity: string; memberUids: string[] }>();
  for (const { membership, profile } of chosen.values()) {
    const room = rooms.get(membership.roomId) || {
      departmentCode: membership.departmentCode,
      departmentName: profile.departmentName,
      entity: '',
      memberUids: [],
    };
    room.memberUids.push(membership.uid);
    rooms.set(membership.roomId, room);
  }
  for (const room of rooms.values()) room.memberUids = uniqueSorted(room.memberUids);
  return rooms;
}

/** So danh sách hiện có với mong muốn (backfill có thể gỡ người thừa). */
export function diffMembers(current: unknown, desired: string[]): { add: string[]; remove: string[] } {
  const list = Array.isArray(current) ? current.filter((v): v is string => typeof v === 'string') : [];
  const want = new Set(desired);
  const have = new Set(list);
  return {
    add: desired.filter((uid) => !have.has(uid)),
    remove: list.filter((uid) => !want.has(uid)),
  };
}

/**
 * uid đăng nhập thật của một hồ sơ, giống findAuthUser trong functions/src/index.ts:
 * - id hồ sơ là một Auth uid thì dùng luôn;
 * - nếu không, theo email: erp_user_by_email phải trỏ đúng hồ sơ này và Auth uid
 *   của email đó không có hồ sơ erp_users riêng (tránh gắn nhầm người).
 */
export function pickLoginUid(input: {
  profileId: string;
  profileIdIsAuthUser: boolean;
  indexProfileId: string;
  emailAuthUid: string;
  emailAuthUidHasProfile: boolean;
}): string | null {
  if (input.profileIdIsAuthUser) return input.profileId;
  if (!input.emailAuthUid) return null;
  if (!input.indexProfileId || input.indexProfileId !== input.profileId) return null;
  if (input.emailAuthUidHasProfile) return null;
  return input.emailAuthUid;
}
