/**
 * Cloud Functions nhắn tin, Gói C (docs/chat/HOP_DONG_CHUNG.md):
 * - syncDeptChatRooms: giữ memberUids phòng dept_* theo hồ sơ erp_users ACTIVE (phòng chính + kiêm nhiệm
 *   đã xác nhận, xem chatDeptSync.ts), tạo phòng company.
 * - grantChatFile: URL ký sẵn v4 (10 phút) để tải lên / mở tệp chat/{roomId}/{messageId}/{tên}.
 * Logic quyết định nằm ở chatRooms.ts và chatFiles.ts (có test).
 * Cả hai chạy bằng tài khoản dịch vụ CHAT_SERVICE_ACCOUNT; quyền IAM ghi ở functions/src/index.ts.
 */
import { randomBytes } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { CHAT_ROOMS, readChatStaffProfile } from './chatRooms';
import { ensureCompanyRoom, syncProfileDeptRooms, syncProfileExtraDepartments } from './chatDeptSync';
import { onlyExtraDeptChanged } from './extraDepartments';
import {
  CHAT_FILE_BUCKET,
  CHAT_SERVICE_ACCOUNT,
  decideChatFileGrant,
  dispositionFor,
  type ChatFileActor,
  type ChatFileMessage,
  type ChatFileRoom,
} from './chatFiles';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';

function db() {
  return getFirestore(DATABASE_ID);
}

export const syncDeptChatRooms = onDocumentWritten({
  document: 'erp_users/{userId}',
  database: DATABASE_ID,
  region: REGION,
  serviceAccount: CHAT_SERVICE_ACCOUNT,
}, async (event) => {
  const profileId = String(event.params.userId || '');
  if (!profileId) return;
  const beforeSnap = event.data?.before;
  const before = beforeSnap?.exists ? readChatStaffProfile(beforeSnap.data() as Record<string, unknown>) : null;
  const afterSnap = event.data?.after;
  // Lần ghi chỉ đổi extraDeptUntil (máy chủ tự ghi): không đồng bộ nhóm chat, chỉ kiểm lại giá trị.
  // Ghi khi khác giá trị tính được nên lượt kiểm này không ghi nữa: không lặp.
  if (onlyExtraDeptChanged(
    beforeSnap?.exists ? (beforeSnap.data() as Record<string, unknown>) : null,
    afterSnap?.exists ? (afterSnap.data() as Record<string, unknown>) : null,
  )) {
    const extra = await syncProfileExtraDepartments(profileId);
    logger.info('syncDeptChatRooms: chỉ phòng kiêm nhiệm', { profileId, ...extra });
    return;
  }
  await ensureCompanyRoom();
  // Phòng chính + phòng kiêm nhiệm đã xác nhận (chatDeptSync.ts); gỡ phòng không còn lý do.
  const result = await syncProfileDeptRooms(profileId, before);
  logger.info('syncDeptChatRooms', { profileId, ensure: result.ensure, remove: result.remove, extraDepartments: result.extraDepartments });
});

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Hồ sơ người gọi: erp_users/{uid} trước (không rơi sang email), rồi hồ sơ gắn qua erp_user_by_email. */
async function chatActor(uid: string, email: string): Promise<ChatFileActor | null> {
  const toActor = (data: Record<string, unknown>): ChatFileActor => ({
    accountKind: text(data.accountKind),
    status: text(data.status),
    role: text(data.role),
    departmentCode: text(data.departmentCode),
    passwordResetRequired: data.authPasswordResetRequired === true,
  });
  const uidSnap = await db().collection('erp_users').doc(uid).get();
  if (uidSnap.exists) return toActor(uidSnap.data() as Record<string, unknown>);
  if (!email.includes('@')) return null;
  const index = await db().collection('erp_user_by_email').doc(email).get();
  const profileId = index.exists ? text(index.get('profileId')) : '';
  if (!profileId || profileId === uid) return null;
  const linked = await db().collection('erp_users').doc(profileId).get();
  if (!linked.exists) return null;
  const data = linked.data() as Record<string, unknown>;
  if (text(data.email).toLowerCase() !== email) return null;
  return toActor(data);
}

async function readRoom(roomId: string): Promise<ChatFileRoom> {
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(roomId)) return { exists: false, type: '', memberUids: [] };
  const snap = await db().collection(CHAT_ROOMS).doc(roomId).get();
  if (!snap.exists) return { exists: false, type: '', memberUids: [] };
  const members = snap.get('memberUids');
  return {
    exists: true,
    type: text(snap.get('type')),
    memberUids: Array.isArray(members) ? members.filter((v): v is string => typeof v === 'string') : [],
  };
}

type AttachmentInfo = { path: string; name: string; contentType: string };

async function readMessage(roomId: string, messageId: string): Promise<{ message: ChatFileMessage; attachments: AttachmentInfo[] }> {
  const empty = { message: { exists: false, senderUid: '', recalled: false, attachmentPaths: [] }, attachments: [] };
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(roomId) || !/^[A-Za-z0-9_-]{6,64}$/.test(messageId)) return empty;
  const snap = await db().collection(CHAT_ROOMS).doc(roomId).collection('messages').doc(messageId).get();
  if (!snap.exists) return empty;
  const raw = snap.get('attachments');
  const attachments: AttachmentInfo[] = (Array.isArray(raw) ? raw : [])
    .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object')
    .map((a) => ({ path: text(a.path), name: text(a.name), contentType: text(a.contentType) }))
    .filter((a) => a.path !== '');
  return {
    message: {
      exists: true,
      senderUid: text(snap.get('senderUid')),
      recalled: snap.get('recalledAt') != null,
      attachmentPaths: attachments.map((a) => a.path),
    },
    attachments,
  };
}

export const grantChatFile = onCall({
  region: REGION,
  serviceAccount: CHAT_SERVICE_ACCOUNT,
}, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập để gửi hoặc mở tệp.');
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  const data = (request.data && typeof request.data === 'object' ? request.data : {}) as Record<string, unknown>;
  const mode = data.mode === 'download' ? 'download' : data.mode === 'upload' ? 'upload' : ('' as 'upload');
  const path = text(data.path);
  // Tải xuống chỉ cần path; roomId / messageId lấy từ path nếu thiếu.
  const parts = path.split('/');
  const roomId = text(data.roomId) || (mode === 'download' ? parts[1] || '' : '');
  const messageId = text(data.messageId) || (mode === 'download' ? parts[2] || '' : '');

  // Auth dùng chung nhiều ứng dụng: kiểm tra trạng thái sống, không chỉ tin token.
  const user = await getAuth().getUser(uid);
  if (user.disabled || user.emailVerified !== true ||
      (user.email || '').trim().toLowerCase() !== email ||
      user.customClaims?.locked === true ||
      user.customClaims?.passwordResetRequired === true) {
    throw new HttpsError('permission-denied', 'Tài khoản Auth không còn hợp lệ.');
  }

  const [actor, room, { message, attachments }] = await Promise.all([
    chatActor(uid, email),
    readRoom(roomId),
    readMessage(roomId, messageId),
  ]);
  const decision = decideChatFileGrant({
    signedIn: true,
    uid,
    emailVerified: token.email_verified === true,
    lockedClaim: token.locked === true,
    actor,
    mode,
    roomId,
    messageId,
    name: typeof data.name === 'string' ? data.name : '',
    size: typeof data.size === 'number' ? data.size : Number.NaN,
    contentType: typeof data.contentType === 'string' ? data.contentType : '',
    path,
    nonce: randomBytes(5).toString('hex'),
    room,
    message,
    nowMs: Date.now(),
  });
  if (!decision.ok) throw new HttpsError(decision.code, decision.message);

  const file = getStorage().bucket(CHAT_FILE_BUCKET).file(decision.path);
  if (decision.mode === 'upload') {
    // Client phải gửi đúng các header này khi PUT, nếu không chữ ký không khớp.
    const headers: Record<string, string> = {
      'x-goog-content-length-range': `${decision.size},${decision.size}`,
      'x-goog-if-generation-match': '0',
      'x-goog-meta-uploaderuid': uid,
    };
    const [url] = await file.getSignedUrl({
      version: 'v4',
      action: 'write',
      expires: decision.expiresAt,
      contentType: decision.contentType,
      extensionHeaders: headers,
    });
    return {
      mode: 'upload',
      url,
      method: 'PUT',
      headers: { ...headers, 'Content-Type': decision.contentType },
      path: decision.path,
      contentType: decision.contentType,
      expiresAt: decision.expiresAt,
    };
  }
  const hit = attachments.find((a) => a.path === decision.path);
  const meta = { name: hit?.name || decision.path.split('/').pop() || 'tep', contentType: hit?.contentType || '' };
  const [url] = await file.getSignedUrl({
    version: 'v4',
    action: 'read',
    expires: decision.expiresAt,
    responseDisposition: dispositionFor(meta.contentType, meta.name),
  });
  return { mode: 'download', url, path: decision.path, expiresAt: decision.expiresAt };
});
