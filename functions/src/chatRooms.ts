/**
 * Phòng nhắn tin theo phòng ban và phòng toàn công ty (docs/chat/HOP_DONG_CHUNG.md).
 * Logic thuần, không gọi Firebase: hàm Cloud Function syncDeptChatRooms, syncDeptChatRoomsOnEmployee
 * và scripts/backfill-chat-rooms.ts dùng chung.
 *
 * Một uid thuộc phòng chính (departmentCode) và các phòng nhận của mục kiêm nhiệm / biệt phái /
 * điều chuyển ĐÃ XÁC NHẬN, đang hiệu lực (secondmentRooms.ts). Chỉ quyết định thành viên nhóm chat,
 * không cấp quyền thao tác nào khác.
 */
import {
  serverHostDeptCodes,
  serverSecondmentActive,
  type ServerSecondment,
} from './secondmentRooms';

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
  TT_NC_PTSP: 'Trung tâm Nghiên cứu PTSP',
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

/** Một lý do để uid ở trong phòng dept_*: phòng chính và/hoặc kiêm nhiệm tại các pháp nhân. */
export interface DeptRoomClaim {
  roomId: string;
  departmentCode: string;
  uid: string;
  /** true: phòng chính theo departmentCode của tài khoản. */
  primary: boolean;
  /** Pháp nhân nơi kiêm nhiệm vào phòng này (rỗng nếu chỉ là phòng chính). */
  hostEntities: string[];
}

/**
 * Các phòng dept_* mà uid phải thuộc: phòng chính + phòng nhận của mục kiêm nhiệm ĐÃ XÁC NHẬN,
 * đang hiệu lực vào ngày `on`. Tài khoản khóa / không phải nhân sự nội bộ / chưa có uid: không phòng nào.
 * `secondments` phải là mục đã nối chắc chắn với hồ sơ này (theo profileId / email, không theo tên).
 */
export function deptRoomClaimsOf(
  profile: ChatStaffProfile | null,
  uid: string | null,
  secondments: readonly ServerSecondment[] = [],
  on = '',
): DeptRoomClaim[] {
  if (!uid || !profile || !isActiveInternalStaff(profile)) return [];
  const claims = new Map<string, DeptRoomClaim>();
  if (isValidDepartmentCode(profile.departmentCode)) {
    const roomId = deptRoomId(profile.departmentCode);
    claims.set(roomId, { roomId, departmentCode: profile.departmentCode, uid, primary: true, hostEntities: [] });
  }
  for (const s of secondments) {
    if (!s.confirmed || !on || !serverSecondmentActive(s, on)) continue;
    for (const code of serverHostDeptCodes(s)) {
      const roomId = deptRoomId(code);
      const claim = claims.get(roomId) || { roomId, departmentCode: code, uid, primary: false, hostEntities: [] };
      if (!claim.hostEntities.includes(s.hostEntity)) claim.hostEntities.push(s.hostEntity);
      claims.set(roomId, claim);
    }
  }
  return [...claims.values()].sort((a, b) => a.roomId.localeCompare(b.roomId));
}

/**
 * Phòng dept_* hiện dùng chung mọi pháp nhân (không có trường entity) nên nhận mọi kiêm nhiệm.
 * Phòng có `entity` (MIG/MVN/MSG) thì người kiêm nhiệm chỉ vào khi kiêm nhiệm đúng pháp nhân đó.
 * Phòng chính giữ như cũ (không xét pháp nhân).
 */
export function claimAllowedInRoom(claim: Pick<DeptRoomClaim, 'primary' | 'hostEntities'>, roomEntity: unknown): boolean {
  if (claim.primary) return true;
  const entity = typeof roomEntity === 'string' ? roomEntity.trim() : '';
  if (!entity || entity === 'ALL') return claim.hostEntities.length > 0;
  return claim.hostEntities.includes(entity);
}

/**
 * Đồng bộ một uid: bảo đảm các phòng trong `claims`, gỡ khỏi phòng DEPT đang có uid mà không còn lý do.
 * `currentDeptRoomIds`: các phòng type DEPT đang chứa uid.
 */
export function planDeptRoomSync(claims: readonly DeptRoomClaim[], currentDeptRoomIds: readonly string[]): {
  ensure: DeptRoomClaim[];
  remove: string[];
} {
  const wanted = new Set(claims.map((c) => c.roomId));
  return {
    ensure: [...claims],
    remove: Array.from(new Set(currentDeptRoomIds)).filter((id) => !wanted.has(id)).sort(),
  };
}

/**
 * Backfill: từ toàn bộ hồ sơ (đã có uid đăng nhập), tính memberUids mong muốn cho từng phòng.
 * Mỗi uid lấy theo MỘT hồ sơ: nếu hai hồ sơ cùng trỏ một uid thì giữ hồ sơ có id == uid.
 * uid đó vào phòng chính và các phòng kiêm nhiệm đã xác nhận, đang hiệu lực vào ngày `on`.
 * `roomEntityOf`: pháp nhân của phòng đang có (rỗng nếu phòng chưa có / không ghi pháp nhân).
 */
export function desiredDeptRooms(
  profiles: Array<{ profileId: string; uid: string | null; profile: ChatStaffProfile | null; secondments?: ServerSecondment[] }>,
  options: { on?: string; roomEntityOf?: (roomId: string) => unknown } = {},
): Map<string, { departmentCode: string; departmentName: string; entity: string; memberUids: string[] }> {
  const chosen = new Map<string, { profileId: string; claims: DeptRoomClaim[]; profile: ChatStaffProfile }>();
  for (const row of profiles) {
    const claims = deptRoomClaimsOf(row.profile, row.uid, row.secondments || [], options.on || '');
    if (!claims.length || !row.profile || !row.uid) continue;
    const previous = chosen.get(row.uid);
    if (previous && previous.profileId === row.uid) continue;
    chosen.set(row.uid, { profileId: row.profileId, claims, profile: row.profile });
  }
  const rooms = new Map<string, { departmentCode: string; departmentName: string; entity: string; memberUids: string[] }>();
  for (const { claims, profile } of chosen.values()) {
    for (const claim of claims) {
      if (!claimAllowedInRoom(claim, options.roomEntityOf ? options.roomEntityOf(claim.roomId) : '')) continue;
      const room = rooms.get(claim.roomId) || {
        departmentCode: claim.departmentCode,
        departmentName: '',
        entity: '',
        memberUids: [],
      };
      if (claim.primary && !room.departmentName) room.departmentName = profile.departmentName;
      room.memberUids.push(claim.uid);
      rooms.set(claim.roomId, room);
    }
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
