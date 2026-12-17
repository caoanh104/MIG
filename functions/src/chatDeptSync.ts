/**
 * Đồng bộ thành viên phòng nhắn tin theo phòng ban (chat_rooms/dept_*), gồm cả người kiêm nhiệm.
 *
 * - syncDeptChatRooms (chatCallables.ts): khi erp_users đổi.
 * - syncDeptChatRoomsOnEmployee (ở đây): khi erp_employees đổi phần ảnh hưởng nhóm chat
 *   (profileId, email, mảng secondments).
 *
 * Cùng lượt đó ghi erp_users.extraDeptUntil (phòng kiêm nhiệm có quyền thao tác, extraDepartments.ts).
 *
 * Cả hai gọi syncProfileDeptRooms: tính lại TOÀN BỘ phòng dept_* của uid từ dữ liệu đang sống
 * (phòng chính + kiêm nhiệm đã xác nhận, đang hiệu lực theo ngày Việt Nam), thêm phòng thiếu,
 * gỡ khỏi phòng DEPT không còn lý do. Logic quyết định nằm ở chatRooms.ts và secondmentRooms.ts (có test).
 *
 * Hết hiệu lực theo NGÀY không tự gây ghi dữ liệu: người hết hạn chỉ bị gỡ khi hồ sơ (erp_users hoặc
 * erp_employees) của họ đổi, hoặc khi chạy scripts/backfill-chat-rooms.ts --apply --prune.
 */
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import {
  addMember,
  CHAT_ROOMS,
  claimAllowedInRoom,
  COMPANY_ROOM_ID,
  deptRoomClaimsOf,
  newCompanyRoom,
  newDeptRoom,
  pickLoginUid,
  planDeptRoomSync,
  readChatStaffProfile,
  removeMember,
  type ChatStaffProfile,
  type DeptRoomClaim,
} from './chatRooms';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import {
  employeeChatKey,
  employeeEmail,
  pickEmployeeProfileId,
  profileEmails,
  profileLinkable,
  readServerSecondments,
  vnToday,
  type ServerSecondment,
} from './secondmentRooms';
import { extraDeptMapsOf, extraDeptUpdate, type ExtraDeptMaps } from './extraDepartments';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';

function db() {
  return getFirestore(DATABASE_ID);
}

function authCode(error: unknown): string {
  return (error as { code?: string }).code || '';
}

/** uid đăng nhập của hồ sơ, theo pickLoginUid. Không thấy thì null. */
export async function loginUidOf(profileId: string, email: string): Promise<string | null> {
  const auth = getAuth();
  let profileIdIsAuthUser = false;
  try {
    await auth.getUser(profileId);
    profileIdIsAuthUser = true;
  } catch (error) {
    if (authCode(error) !== 'auth/user-not-found' && authCode(error) !== 'auth/invalid-uid') throw error;
  }
  if (profileIdIsAuthUser) return profileId;
  if (!email.includes('@')) return null;
  const index = await db().collection('erp_user_by_email').doc(email).get();
  const indexProfileId = index.exists && typeof index.get('profileId') === 'string' ? String(index.get('profileId')) : '';
  if (indexProfileId !== profileId) return null;
  let emailAuthUid = '';
  try {
    emailAuthUid = (await auth.getUserByEmail(email)).uid;
  } catch (error) {
    if (authCode(error) === 'auth/user-not-found') return null;
    throw error;
  }
  const uidDoc = await db().collection('erp_users').doc(emailAuthUid).get();
  return pickLoginUid({
    profileId,
    profileIdIsAuthUser,
    indexProfileId,
    emailAuthUid,
    emailAuthUidHasProfile: uidDoc.exists,
  });
}

export async function ensureCompanyRoom(): Promise<void> {
  const ref = db().collection(CHAT_ROOMS).doc(COMPANY_ROOM_ID);
  if ((await ref.get()).exists) return;
  try {
    // create() thất bại nếu phòng vừa được tạo song song: không ghi đè.
    await ref.create({ ...newCompanyRoom(), createdAt: FieldValue.serverTimestamp(), lastMessageAt: FieldValue.serverTimestamp() });
    logger.info('syncDeptChatRooms: đã tạo phòng company');
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    if (code !== 6 && code !== 'already-exists' && !String(error).includes('ALREADY_EXISTS')) throw error;
  }
}

/** Bảo đảm uid trong phòng của claim (tạo phòng nếu chưa có). Phòng có pháp nhân khác nơi kiêm nhiệm: gỡ. */
async function ensureDeptClaim(claim: DeptRoomClaim, departmentName: string): Promise<void> {
  const ref = db().collection(CHAT_ROOMS).doc(claim.roomId);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      tx.create(ref, {
        ...newDeptRoom(claim.departmentCode, [claim.uid], claim.primary ? departmentName : ''),
        createdAt: FieldValue.serverTimestamp(),
        lastMessageAt: FieldValue.serverTimestamp(),
      });
      return;
    }
    if (snap.get('type') !== 'DEPT') {
      logger.error('syncDeptChatRooms: phòng không phải DEPT, bỏ qua', { roomId: claim.roomId });
      return;
    }
    if (!claimAllowedInRoom(claim, snap.get('entity'))) {
      const out = removeMember(snap.get('memberUids'), claim.uid);
      if (out.action === 'write') tx.update(ref, { memberUids: out.memberUids });
      return;
    }
    const change = addMember(snap.get('memberUids'), claim.uid);
    if (change.action === 'full') {
      logger.warn('syncDeptChatRooms: phòng đã đủ 300 người', { roomId: claim.roomId, uid: claim.uid });
      return;
    }
    if (change.action === 'write') tx.update(ref, { memberUids: change.memberUids });
  });
}

export async function removeDeptMember(roomId: string, uid: string): Promise<void> {
  const ref = db().collection(CHAT_ROOMS).doc(roomId);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get('type') !== 'DEPT') return;
    const change = removeMember(snap.get('memberUids'), uid);
    if (change.action === 'write') tx.update(ref, { memberUids: change.memberUids });
  });
}

/** Các phòng type DEPT đang chứa uid (truy vấn array-contains, lọc type ở đây để khỏi cần chỉ mục ghép). */
async function currentDeptRoomIds(uid: string): Promise<string[]> {
  const snap = await db().collection(CHAT_ROOMS).where('memberUids', 'array-contains', uid).get();
  return snap.docs.filter((d) => d.get('type') === 'DEPT').map((d) => d.id);
}

/** Hồ sơ erp_users của một hồ sơ nhân sự (pickEmployeeProfileId), không khớp theo tên. */
export async function resolveEmployeeProfileId(emp: Record<string, unknown>): Promise<string | null> {
  const profileId = typeof emp.profileId === 'string' ? emp.profileId.trim() : '';
  let profileIdUsable = false;
  if (profileId && profileId.length <= 200 && !profileId.includes('/')) {
    const snap = await db().collection('erp_users').doc(profileId).get();
    profileIdUsable = snap.exists && profileLinkable(snap.data());
  }
  if (profileIdUsable) return profileId;
  const email = employeeEmail(emp);
  const matches: string[] = [];
  if (email) {
    const [byEmail, byAlt] = await Promise.all([
      db().collection('erp_users').where('email', '==', email).limit(3).get(),
      db().collection('erp_users').where('alternateEmails', 'array-contains', email).limit(3).get(),
    ]);
    for (const d of [...byEmail.docs, ...byAlt.docs]) if (profileLinkable(d.data())) matches.push(d.id);
  }
  return pickEmployeeProfileId({ profileId, profileIdUsable, emailMatches: matches });
}

/** Mục kiêm nhiệm trên mọi hồ sơ nhân sự nối chắc chắn với hồ sơ erp_users này. */
async function linkedSecondments(profileId: string, profileData: Record<string, unknown>): Promise<ServerSecondment[]> {
  const employees = db().collection('erp_employees');
  const emails = profileEmails(profileData).slice(0, 10);
  const [byProfile, byEmail] = await Promise.all([
    employees.where('profileId', '==', profileId).limit(20).get(),
    emails.length ? employees.where('email', 'in', emails).limit(20).get() : Promise.resolve(null),
  ]);
  const docs = new Map<string, Record<string, unknown>>();
  for (const d of [...byProfile.docs, ...(byEmail ? byEmail.docs : [])]) docs.set(d.id, d.data() as Record<string, unknown>);
  const out: ServerSecondment[] = [];
  for (const data of docs.values()) {
    const list = readServerSecondments(data.secondments);
    if (!list.length) continue;
    if ((await resolveEmployeeProfileId(data)) !== profileId) continue;
    out.push(...list);
  }
  return out;
}

/**
 * Ghi erp_users/{profileId}.extraDeptUntil (phòng kiêm nhiệm có quyền thao tác, extraDepartments.ts) khi khác
 * giá trị đang lưu. Đọc lại hồ sơ trong giao dịch, chỉ ghi đúng một trường. Hồ sơ đã xóa thì thôi.
 */
async function writeExtraDepartments(profileId: string, next: ExtraDeptMaps): Promise<boolean> {
  const ref = db().collection('erp_users').doc(profileId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const update = snap.exists ? extraDeptUpdate(snap.data(), next, FieldValue.delete()) : null;
    if (!update) return false;
    tx.update(ref, update as { [field: string]: unknown } as FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>);
    return true;
  });
}

/** Chỉ tính lại extraDeptUntil (không đụng nhóm chat). Dùng khi lần ghi erp_users chỉ đổi trường này. */
export async function syncProfileExtraDepartments(
  profileId: string,
): Promise<{ extraDepartments: string[]; headDepartments: string[]; wrote: boolean }> {
  const current = await db().collection('erp_users').doc(profileId).get();
  if (!current.exists) return { extraDepartments: [], headDepartments: [], wrote: false };
  const data = current.data() as Record<string, unknown>;
  const next = extraDeptMapsOf(data, await linkedSecondments(profileId, data), vnToday());
  return {
    extraDepartments: Object.keys(next.extra),
    headDepartments: Object.keys(next.head),
    wrote: await writeExtraDepartments(profileId, next),
  };
}

/**
 * Tính lại phòng dept_* cho uid của hồ sơ `profileId` từ dữ liệu đang sống.
 * `before`: hồ sơ trước lần ghi erp_users (nếu có), để gỡ uid cũ khi hồ sơ đổi sang uid khác / bị xóa.
 */
export async function syncProfileDeptRooms(
  profileId: string,
  before: ChatStaffProfile | null = null,
): Promise<{ uid: string | null; ensure: string[]; remove: string[]; extraDepartments: string[] }> {
  // Đọc lại hồ sơ đang sống: các lần ghi dồn dập có thể tới không theo thứ tự.
  const current = await db().collection('erp_users').doc(profileId).get();
  const data = current.exists ? (current.data() as Record<string, unknown>) : null;
  const after = readChatStaffProfile(data);

  const beforeUid = before ? await loginUidOf(profileId, before.email) : null;
  const afterUid = after
    ? (after.email === before?.email && beforeUid ? beforeUid : await loginUidOf(profileId, after.email))
    : null;

  // Phòng kiêm nhiệm có quyền thao tác: tính theo hồ sơ (không cần uid đăng nhập), ghi khi khác.
  const secondments = data ? await linkedSecondments(profileId, data) : [];
  const maps = data ? extraDeptMapsOf(data, secondments, vnToday()) : { extra: {}, head: {} };
  if (data) await writeExtraDepartments(profileId, maps);
  const extraDepartments = [...Object.keys(maps.extra), ...Object.keys(maps.head).map((c) => `${c}:TRUONG_PHONG`)];

  // Hồ sơ không còn trỏ uid cũ (đổi email, bị xóa): uid cũ ra khỏi mọi phòng dept_*.
  const removed: string[] = [];
  if (beforeUid && beforeUid !== afterUid) {
    for (const roomId of await currentDeptRoomIds(beforeUid)) {
      await removeDeptMember(roomId, beforeUid);
      removed.push(roomId);
    }
  }
  if (!afterUid || !after || !data) return { uid: afterUid, ensure: [], remove: removed, extraDepartments };

  const claims = deptRoomClaimsOf(after, afterUid, secondments, vnToday());
  const plan = planDeptRoomSync(claims, await currentDeptRoomIds(afterUid));
  for (const roomId of plan.remove) await removeDeptMember(roomId, afterUid);
  for (const claim of plan.ensure) await ensureDeptClaim(claim, after.departmentName);
  return { uid: afterUid, ensure: plan.ensure.map((c) => c.roomId), remove: [...removed, ...plan.remove], extraDepartments };
}

/**
 * Hồ sơ nhân sự đổi profileId / email / mục kiêm nhiệm: đồng bộ lại phòng của người trước và sau thay đổi.
 * Đổi trường khác (lương, địa chỉ...) thì bỏ qua.
 */
export const syncDeptChatRoomsOnEmployee = onDocumentWritten({
  document: 'erp_employees/{employeeId}',
  database: DATABASE_ID,
  region: REGION,
  serviceAccount: CHAT_SERVICE_ACCOUNT,
}, async (event) => {
  const employeeId = String(event.params.employeeId || '');
  if (!employeeId) return;
  const beforeSnap = event.data?.before;
  const afterSnap = event.data?.after;
  const beforeData = beforeSnap?.exists ? (beforeSnap.data() as Record<string, unknown>) : null;
  const afterData = afterSnap?.exists ? (afterSnap.data() as Record<string, unknown>) : null;
  if (employeeChatKey(beforeData) === employeeChatKey(afterData)) return;

  const live = await db().collection('erp_employees').doc(employeeId).get();
  const liveData = live.exists ? (live.data() as Record<string, unknown>) : null;
  const profileIds = new Set<string>();
  for (const d of [beforeData, liveData]) {
    if (!d) continue;
    const id = await resolveEmployeeProfileId(d);
    if (id) profileIds.add(id);
  }
  for (const profileId of profileIds) {
    const result = await syncProfileDeptRooms(profileId);
    logger.info('syncDeptChatRoomsOnEmployee', { employeeId, profileId, ...result });
  }
});
