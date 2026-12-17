/**
 * Dựng phòng nhắn tin theo phòng ban (chat_rooms/dept_*) và phòng toàn công ty (chat_rooms/company)
 * cho nhân sự hiện có. Sau này hàm syncDeptChatRooms (erp_users) và syncDeptChatRoomsOnEmployee
 * (erp_employees) tự giữ đúng khi hồ sơ thay đổi.
 *
 * Thành viên = phòng chính (departmentCode) + phòng nhận của mục kiêm nhiệm / biệt phái / điều chuyển
 * ĐÃ XÁC NHẬN, đang hiệu lực hôm nay (giờ Việt Nam) trên erp_employees.secondments, nối với tài khoản
 * theo profileId / email (không theo tên). Mục hết hạn theo ngày chỉ bị gỡ khi chạy với --prune.
 *
 * Cùng lượt đó ghi erp_users.extraDeptUntil (phòng kiêm nhiệm có QUYỀN THAO TÁC) và extraDeptHeadUntil (chức danh trưởng
 * phòng ở phòng kiêm nhiệm có quyền trưởng phòng), functions/src/extraDepartments.ts:
 * chỉ kiêm nhiệm đã xác nhận, đang hiệu lực, cùng pháp nhân với hồ sơ, không gồm Ban TGĐ. Mục hết hạn bị bỏ
 * (rules tự so hạn nên quyền đã mất đúng ngày; ghi lại chỉ để dữ liệu gọn). Mục bắt đầu từ hôm nay trở về trước
 * mà chưa có quyền (ví dụ ngày bắt đầu trong tương lai lúc nhập) được bật khi chạy script này.
 *
 * Chỉ chuẩn bị script. Không tự chạy trên production.
 * Mặc định là xem trước. Thêm --apply mới ghi dữ liệu.
 * Mặc định chỉ THÊM người còn thiếu; thêm --prune để gỡ cả uid không còn thuộc phòng.
 *
 *   export GOOGLE_APPLICATION_CREDENTIALS=/đường/dẫn/service-account.json   # hoặc Cloud Shell
 *   npx tsx scripts/backfill-chat-rooms.ts
 *   npx tsx scripts/backfill-chat-rooms.ts --apply
 *   npx tsx scripts/backfill-chat-rooms.ts --apply --prune
 *
 * uid đăng nhập của hồ sơ xác định giống syncErpUserAccess / syncDeptChatRooms:
 * id hồ sơ là Auth uid, hoặc erp_user_by_email trỏ đúng hồ sơ và Auth uid của email không có hồ sơ riêng.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import {
  employeeEmail,
  pickEmployeeProfileId,
  profileEmails,
  profileLinkable,
  readServerSecondments,
  vnToday,
  type ServerSecondment,
} from '../functions/src/secondmentRooms';
import {
  CHAT_ROOMS,
  COMPANY_ROOM_ID,
  desiredDeptRooms,
  diffMembers,
  MAX_ROOM_MEMBERS,
  newCompanyRoom,
  newDeptRoom,
  pickLoginUid,
  readChatStaffProfile,
  type ChatStaffProfile,
} from '../functions/src/chatRooms';
import { extraDeptMapsOf, extraDeptUpdate } from '../functions/src/extraDepartments';

const apply = process.argv.includes('--apply');
const prune = process.argv.includes('--prune');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const applet = JSON.parse(readFileSync(join(root, 'firebase-applet-config.json'), 'utf8')) as {
  projectId: string;
  firestoreDatabaseId: string;
};
const projectId = process.env.GCLOUD_PROJECT || applet.projectId;
const databaseId = process.env.FIRESTORE_DATABASE_ID || applet.firestoreDatabaseId;
initializeApp(process.env.FIREBASE_AUTH_EMULATOR_HOST ? { projectId } : { credential: applicationDefault(), projectId });
const auth = getAuth();
const db = getFirestore(databaseId);

async function main() {
  const users = await db.collection('erp_users').get();
  const profileIds = new Set(users.docs.map((d) => d.id));
  const indexSnap = await db.collection('erp_user_by_email').get();
  const indexByEmail = new Map<string, string>();
  for (const d of indexSnap.docs) {
    const profileId = d.get('profileId');
    if (typeof profileId === 'string') indexByEmail.set(d.id, profileId);
  }

  // Tra Auth theo lô 100 (getUsers) cho cả id hồ sơ và email.
  const authUids = new Set<string>();
  const authByEmail = new Map<string, string>();
  const ids = users.docs.map((d) => d.id).filter((id) => id.length > 0 && id.length <= 128);
  for (let i = 0; i < ids.length; i += 100) {
    const result = await auth.getUsers(ids.slice(i, i + 100).map((uid) => ({ uid })));
    for (const user of result.users) authUids.add(user.uid);
  }
  const emails = Array.from(new Set(users.docs
    .map((d) => (typeof d.get('email') === 'string' ? String(d.get('email')).trim().toLowerCase() : ''))
    .filter((e) => e.includes('@'))));
  for (let i = 0; i < emails.length; i += 100) {
    const result = await auth.getUsers(emails.slice(i, i + 100).map((email) => ({ email })));
    for (const user of result.users) if (user.email) authByEmail.set(user.email.toLowerCase(), user.uid);
  }

  // Mục kiêm nhiệm trên erp_employees, nối với hồ sơ erp_users theo profileId / email (như máy chủ).
  const userData = new Map(users.docs.map((d) => [d.id, d.data() as Record<string, unknown>]));
  const profilesByEmail = new Map<string, string[]>();
  for (const [id, data] of userData) {
    if (!profileLinkable(data)) continue;
    for (const e of profileEmails(data)) profilesByEmail.set(e, [...(profilesByEmail.get(e) || []), id]);
  }
  const secondmentsByProfile = new Map<string, ServerSecondment[]>();
  let unlinkedConfirmed = 0;
  const employeesSnap = await db.collection('erp_employees').get();
  for (const d of employeesSnap.docs) {
    const data = d.data() as Record<string, unknown>;
    const list = readServerSecondments(data.secondments);
    if (!list.length) continue;
    const linkedId = typeof data.profileId === 'string' ? data.profileId.trim() : '';
    const profileId = pickEmployeeProfileId({
      profileId: linkedId,
      profileIdUsable: !!linkedId && profileLinkable(userData.get(linkedId)),
      emailMatches: profilesByEmail.get(employeeEmail(data)) || [],
    });
    if (!profileId) {
      if (list.some((s) => s.confirmed)) unlinkedConfirmed += 1;
      continue;
    }
    secondmentsByProfile.set(profileId, [...(secondmentsByProfile.get(profileId) || []), ...list]);
  }

  const rows: Array<{ profileId: string; uid: string | null; profile: ChatStaffProfile | null; secondments?: ServerSecondment[] }> = [];
  let noLogin = 0;
  for (const d of users.docs) {
    const profile = readChatStaffProfile(d.data());
    const email = profile?.email || '';
    const emailAuthUid = authByEmail.get(email) || '';
    const uid = pickLoginUid({
      profileId: d.id,
      profileIdIsAuthUser: authUids.has(d.id),
      indexProfileId: indexByEmail.get(email) || '',
      emailAuthUid,
      emailAuthUidHasProfile: emailAuthUid !== '' && profileIds.has(emailAuthUid),
    });
    if (!uid && profile?.status !== 'DELETED' && profile?.accountKind !== 'CUSTOMER') noLogin += 1;
    rows.push({ profileId: d.id, uid, profile, secondments: secondmentsByProfile.get(d.id) || [] });
  }

  // Phòng dept_* hiện có mà không còn ai: chỉ gỡ khi --prune.
  const existing = await db.collection(CHAT_ROOMS).where('type', '==', 'DEPT').get();
  const roomEntity = new Map(existing.docs.map((d) => [d.id, d.get('entity') as unknown]));
  const desired = desiredDeptRooms(rows, { on: vnToday(), roomEntityOf: (roomId) => roomEntity.get(roomId) || '' });
  let writes = 0;

  const companyRef = db.collection(CHAT_ROOMS).doc(COMPANY_ROOM_ID);
  if (!(await companyRef.get()).exists) {
    writes += 1;
    console.log(`${apply ? 'Tạo' : 'Sẽ tạo'} ${CHAT_ROOMS}/${COMPANY_ROOM_ID} (Toàn công ty)`);
    if (apply) await companyRef.create({ ...newCompanyRoom(), createdAt: FieldValue.serverTimestamp(), lastMessageAt: FieldValue.serverTimestamp() });
  }

  const roomIds = new Set<string>([...desired.keys(), ...existing.docs.map((d) => d.id)]);

  for (const roomId of Array.from(roomIds).sort()) {
    const want = desired.get(roomId);
    const ref = db.collection(CHAT_ROOMS).doc(roomId);
    const snap = await ref.get();
    if (!snap.exists) {
      if (!want) continue;
      if (want.memberUids.length > MAX_ROOM_MEMBERS) {
        console.warn(`Cảnh báo: ${roomId} có ${want.memberUids.length} người, chỉ ghi ${MAX_ROOM_MEMBERS} người đầu.`);
      }
      writes += 1;
      console.log(`${apply ? 'Tạo' : 'Sẽ tạo'} ${CHAT_ROOMS}/${roomId} với ${want.memberUids.length} thành viên`);
      if (apply) {
        await ref.create({
          ...newDeptRoom(want.departmentCode, want.memberUids, want.departmentName),
          createdAt: FieldValue.serverTimestamp(),
          lastMessageAt: FieldValue.serverTimestamp(),
        });
      }
      continue;
    }
    if (snap.get('type') !== 'DEPT') {
      console.warn(`Bỏ qua ${roomId}: đã có nhưng type = ${String(snap.get('type'))}.`);
      continue;
    }
    const diff = diffMembers(snap.get('memberUids'), want?.memberUids || []);
    const remove = prune ? diff.remove : [];
    if (diff.add.length === 0 && remove.length === 0) {
      if (diff.remove.length > 0) console.log(`${roomId}: ${diff.remove.length} uid không còn thuộc phòng (thêm --prune để gỡ).`);
      continue;
    }
    const current = Array.isArray(snap.get('memberUids')) ? (snap.get('memberUids') as string[]) : [];
    const next = [...current.filter((uid) => !remove.includes(uid)), ...diff.add].slice(0, MAX_ROOM_MEMBERS);
    writes += 1;
    console.log(`${apply ? 'Cập nhật' : 'Sẽ cập nhật'} ${roomId}: +${diff.add.length} -${remove.length}`);
    if (apply) await ref.update({ memberUids: next });
  }

  // Phòng kiêm nhiệm có quyền thao tác trên erp_users (không cần uid đăng nhập).
  const today = vnToday();
  let extraWrites = 0;
  for (const d of users.docs) {
    const data = d.data() as Record<string, unknown>;
    const next = extraDeptMapsOf(data, secondmentsByProfile.get(d.id) || [], today);
    const update = extraDeptUpdate(data, next, FieldValue.delete());
    if (!update) continue;
    extraWrites += 1;
    const extra = Object.keys(next.extra);
    const head = Object.keys(next.head);
    console.log(`${apply ? 'Ghi' : 'Sẽ ghi'} erp_users/${d.id}: kiêm nhiệm ${extra.length ? extra.join(', ') : '(không)'}; trưởng phòng kiêm nhiệm ${head.length ? head.join(', ') : '(không)'}`);
    if (apply) await d.ref.update(update);
  }

  console.log(`Hồ sơ nhân sự chưa có đăng nhập (bỏ qua): ${noLogin}.`);
  console.log(`Hồ sơ nhân sự (erp_employees) có mục kiêm nhiệm đã xác nhận nhưng không nối được tài khoản (bỏ qua): ${unlinkedConfirmed}.`);
  console.log(apply
    ? `Đã ghi ${writes} phòng, ${extraWrites} hồ sơ phòng kiêm nhiệm.`
    : `Xem trước xong, ${writes} phòng và ${extraWrites} hồ sơ phòng kiêm nhiệm sẽ được ghi. Chạy lại với --apply khi đã kiểm tra.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
