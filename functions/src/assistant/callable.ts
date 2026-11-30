/**
 * Callable askMigAssistant({ roomId, question }): Trợ lý MIG trả lời bằng số liệu
 * thật của phần mềm, đúng quyền người hỏi và đúng quyền chung của phòng.
 * Xem docs/chat/HOP_DONG_CHUNG.md.
 *
 * Mô hình: OpenAI GPT (openai.ts). Bản Gemini (gemini.ts) giữ lại phần lời nhắc dùng chung.
 *
 * Chủ repo / người vận hành (agent không chạy):
 *   firebase functions:secrets:set OPENAI_API_KEY --project leafy-summer-428518-c1
 *   npm --prefix functions ci && npm --prefix functions run build
 *   firebase deploy --only functions:mig:askMigAssistant --project leafy-summer-428518-c1
 */
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { FieldValue, getFirestore, type DocumentData } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import {
  buildViewerScope,
  isInternalStaff,
  roomScopes,
  scopeSummary,
  subsystemDepartmentId,
  type Doc,
  type RoomType,
  type ViewerScope,
} from './scope';
import { type AiBlock, type DataSource } from './tools';
import { OpenAIError, openAIFetch, resilientOpenAI, runAssistantOpenAI } from './openai';
import { cleanQuestion, previewOf, rateDecision, ROOM_ID, vietnamToday, type RateState } from './guard';
import { assistantRoomDecision } from './roomAccess';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';
const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');

const ASSISTANT_UID = 'mig-assistant';
const ASSISTANT_NAME = 'Trợ lý MIG';
const RATE_COLLECTION = 'chat_ai_rate';
const PRIVATE_NOTE = 'Số liệu này chỉ gửi riêng cho bạn.';
const ROOM_TYPES = new Set(['DM', 'GROUP', 'DEPT', 'COMPANY', 'AI']);

function db() {
  return getFirestore(DATABASE_ID);
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Dựng ViewerScope cho danh sách uid từ Auth (email, claim) và erp_users (hoặc chỉ mục email). */
async function resolveScopes(uids: string[]): Promise<Map<string, ViewerScope | null>> {
  const result = new Map<string, ViewerScope | null>();
  const unique = Array.from(new Set(uids.filter((u) => typeof u === 'string' && u && u.length <= 128)));
  if (!unique.length) return result;

  const users = new Map<string, UserRecord>();
  for (const part of chunks(unique, 100)) {
    const found = await getAuth().getUsers(part.map((uid) => ({ uid })));
    for (const user of found.users) users.set(user.uid, user);
  }
  const firestore = db();
  const profiles = new Map<string, { id: string; data: DocumentData; linked: boolean }>();
  for (const part of chunks(unique, 300)) {
    const snaps = await firestore.getAll(...part.map((uid) => firestore.collection('erp_users').doc(uid)));
    snaps.forEach((snap) => {
      if (snap.exists) profiles.set(snap.id, { id: snap.id, data: snap.data() || {}, linked: false });
    });
  }
  // Không có erp_users/{uid}: thử chỉ mục email (như hasLinkedProfile trong rules).
  const needIndex = unique.filter((uid) => !profiles.has(uid) && users.get(uid)?.emailVerified && users.get(uid)?.email);
  for (const part of chunks(needIndex, 300)) {
    const indexSnaps = await firestore.getAll(...part.map((uid) =>
      firestore.collection('erp_user_by_email').doc(String(users.get(uid)?.email).trim().toLowerCase())));
    const pairs: Array<[string, string]> = [];
    indexSnaps.forEach((snap, i) => {
      const profileId = snap.exists ? snap.get('profileId') : '';
      if (typeof profileId === 'string' && profileId && profileId !== part[i]) pairs.push([part[i], profileId]);
    });
    if (!pairs.length) continue;
    const linkedSnaps = await firestore.getAll(...pairs.map(([, id]) => firestore.collection('erp_users').doc(id)));
    linkedSnaps.forEach((snap, i) => {
      if (snap.exists) profiles.set(pairs[i][0], { id: snap.id, data: snap.data() || {}, linked: true });
    });
  }
  const deptIds = Array.from(new Set(Array.from(profiles.values())
    .map((p) => subsystemDepartmentId(typeof p.data.departmentCode === 'string' ? p.data.departmentCode : ''))
    .filter(Boolean)));
  const deptAllowed = new Map<string, string[]>();
  if (deptIds.length) {
    const snaps = await firestore.getAll(...deptIds.map((id) => firestore.collection('erp_departments').doc(id)));
    snaps.forEach((snap) => {
      const list = snap.exists ? snap.get('allowedSubsystems') : [];
      deptAllowed.set(snap.id, Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
    });
  }
  for (const uid of unique) {
    const user = users.get(uid);
    const profile = profiles.get(uid);
    if (!user || user.disabled || !profile) {
      result.set(uid, null);
      continue;
    }
    const deptId = subsystemDepartmentId(typeof profile.data.departmentCode === 'string' ? profile.data.departmentCode : '');
    result.set(uid, buildViewerScope({
      uid,
      authEmail: user.email || '',
      emailVerified: user.emailVerified === true,
      claims: (user.customClaims || {}) as Record<string, unknown>,
      profileId: profile.id,
      linked: profile.linked,
      profile: profile.data,
      deptAllowed: deptAllowed.get(deptId) || [],
    }));
  }
  return result;
}

/** Đọc collection bằng Admin SDK, lưu đệm trong một lượt hỏi. Bộ lọc quyền nằm ở tools.ts. */
function firestoreSource(): DataSource {
  const cache = new Map<string, Promise<Doc[]>>();
  return {
    list(collection, limit) {
      const key = `${collection}:${limit}`;
      if (!cache.has(key)) {
        cache.set(key, db().collection(collection).limit(limit).get()
          .then((snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }))));
      }
      return cache.get(key)!;
    },
  };
}

async function consumeRate(uid: string): Promise<{ ok: boolean; retryAfterMs: number }> {
  const ref = db().collection(RATE_COLLECTION).doc(uid);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const state: RateState | null = snap.exists
      ? { windowStart: Number(snap.get('windowStart')) || 0, count: Number(snap.get('count')) || 0 }
      : null;
    const decision = rateDecision(state, Date.now());
    if (decision.ok) tx.set(ref, { ...decision.next, updatedAt: FieldValue.serverTimestamp() });
    return { ok: decision.ok, retryAfterMs: decision.retryAfterMs };
  });
}

async function ensurePrivateRoom(caller: ViewerScope): Promise<string> {
  const roomId = 'ai_' + caller.uid;
  const ref = db().collection('chat_rooms').doc(roomId);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) return;
    tx.create(ref, {
      type: 'AI',
      name: ASSISTANT_NAME,
      memberUids: [caller.uid],
      adminUids: [],
      entity: caller.entity ?? 'MIG',
      createdBy: caller.uid,
      createdAt: FieldValue.serverTimestamp(),
      lastMessageAt: FieldValue.serverTimestamp(),
    });
  });
  return roomId;
}

async function postAssistantMessage(roomId: string, text: string, blocks: AiBlock[]): Promise<string> {
  const room = db().collection('chat_rooms').doc(roomId);
  const message = room.collection('messages').doc();
  const batch = db().batch();
  batch.set(message, {
    senderUid: ASSISTANT_UID,
    senderName: ASSISTANT_NAME,
    kind: 'AI',
    text: text.slice(0, 4000),
    createdAt: FieldValue.serverTimestamp(),
    ai: { blocks },
  });
  batch.update(room, {
    lastMessageAt: FieldValue.serverTimestamp(),
    lastMessagePreview: previewOf(`${ASSISTANT_NAME}: ${text}`),
  });
  await batch.commit();
  return message.id;
}

function viewerLabel(s: ViewerScope): string {
  const role = s.role === 'SUPREME_ADMIN' ? 'quản trị cao nhất' : s.role === 'DEPT_HEAD' ? 'trưởng phòng' : 'nhân viên';
  return `${role}, phòng ${s.departmentCode || 'chưa rõ'}, pháp nhân ${s.entity ?? 'MIG'}`;
}

export const askMigAssistant = onCall({
  region: REGION,
  secrets: [OPENAI_API_KEY],
  timeoutSeconds: 180,
  memory: '512MiB',
}, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập.');
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  if (token.locked === true || token.passwordResetRequired === true) {
    throw new HttpsError('permission-denied', 'Tài khoản đang bị khóa hoặc cần đổi mật khẩu.');
  }
  const roomId = String(request.data?.roomId || '').trim();
  if (!ROOM_ID.test(roomId)) throw new HttpsError('invalid-argument', 'Phòng không hợp lệ.');
  const question = cleanQuestion(request.data?.question);
  if (!question) throw new HttpsError('invalid-argument', 'Câu hỏi trống hoặc dài quá 1000 ký tự.');

  // 1. Người hỏi: nhân sự nội bộ ACTIVE (đọc lại Auth và erp_users, không tin token).
  const callerScope = (await resolveScopes([uid])).get(uid) || null;
  if (!callerScope || !isInternalStaff(callerScope)) {
    throw new HttpsError('permission-denied', 'Chỉ nhân sự nội bộ đang làm việc được dùng Trợ lý MIG.');
  }

  // 2. Thành viên phòng.
  // Phòng riêng ai_<uid> của chính người hỏi: tạo khi hỏi lần đầu.
  if (roomId === 'ai_' + uid) await ensurePrivateRoom(callerScope);
  const roomSnap = await db().collection('chat_rooms').doc(roomId).get();
  if (!roomSnap.exists) throw new HttpsError('not-found', 'Không tìm thấy phòng.');
  const type = String(roomSnap.get('type') || '') as RoomType;
  if (!ROOM_TYPES.has(type)) throw new HttpsError('failed-precondition', 'Loại phòng không hợp lệ.');
  const memberUids: string[] = Array.isArray(roomSnap.get('memberUids'))
    ? (roomSnap.get('memberUids') as unknown[]).filter((x): x is string => typeof x === 'string')
    : [];
  const access = assistantRoomDecision({
    uid, roomId, type, memberUids, role: callerScope.role, departmentCode: callerScope.departmentCode,
  });
  if (!access.ok) throw new HttpsError('permission-denied', access.message);

  // 3. Giới hạn tần suất.
  const rate = await consumeRate(uid);
  if (!rate.ok) {
    const minutes = Math.max(1, Math.ceil(rate.retryAfterMs / 60000));
    throw new HttpsError('resource-exhausted', `Bạn đã hỏi quá 20 câu trong 1 giờ. Thử lại sau khoảng ${minutes} phút.`);
  }

  // Trong phòng riêng AI, client không được ghi tin: máy chủ ghi lại câu hỏi để người hỏi thấy cuộc trò chuyện.
  if (type === 'AI') {
    const room = db().collection('chat_rooms').doc(roomId);
    await room.collection('messages').add({
      senderUid: uid,
      senderName: String(token.name || token.email || 'Tôi').slice(0, 120),
      kind: 'TEXT',
      text: question,
      createdAt: FieldValue.serverTimestamp(),
    });
  }

  // 4. Quyền chung của phòng = giao quyền mọi thành viên.
  const others = type === 'DM' || type === 'GROUP' || type === 'DEPT' ? memberUids.filter((m) => m !== uid) : [];
  const resolved = await resolveScopes(others);
  const room = roomScopes(type, callerScope, others.map((m) => resolved.get(m) || null));

  const nowMs = Date.now();
  const post = resilientOpenAI(openAIFetch(OPENAI_API_KEY.value().trim()), {
    onRetry: (info) => logger.warn('askMigAssistant: OpenAI thử lại', info),
  });
  let answer;
  try {
    answer = await runAssistantOpenAI({
      post,
      ctx: { caller: callerScope, room, roomMemberUids: type === 'COMPANY' ? [] : memberUids, data: firestoreSource(), today: vietnamToday(nowMs) },
      question,
      viewer: viewerLabel(callerScope),
    });
  } catch (error) {
    logger.error('askMigAssistant: OpenAI lỗi', {
      uid, roomId, code: error instanceof OpenAIError ? error.status : (error as Error)?.name, detail: String((error as Error)?.message || '').slice(0, 300),
    });
    throw new HttpsError('unavailable', 'Trợ lý MIG đang bận. Thử lại sau ít phút.');
  }

  // 5. Ghi câu trả lời. Phòng riêng AI của chính người hỏi luôn nhận đủ.
  const privateNeeded = answer.audience === 'PRIVATE' && type !== 'AI';
  const blocks: AiBlock[] = [{ type: 'text', text: answer.text }, ...answer.blocks];
  let targetRoomId = roomId;
  let messageId: string;
  if (privateNeeded) {
    targetRoomId = await ensurePrivateRoom(callerScope);
    const roomName = String(roomSnap.get('name') || '') || (type === 'COMPANY' ? 'Toàn công ty' : 'phòng chung');
    const header: AiBlock = { type: 'text', text: `Câu hỏi trong "${roomName.slice(0, 80)}": ${question.slice(0, 300)}` };
    messageId = await postAssistantMessage(targetRoomId, answer.text, [header, ...blocks]);
    await postAssistantMessage(roomId, PRIVATE_NOTE, [{ type: 'text', text: PRIVATE_NOTE }]);
  } else {
    messageId = await postAssistantMessage(roomId, answer.text, blocks);
  }

  // 6. Nhật ký: không ghi số liệu.
  await db().collection('chat_ai_logs').add({
    uid,
    roomId,
    question,
    toolsCalled: answer.toolsCalled,
    scope: privateNeeded ? 'PRIVATE' : 'ROOM',
    viewer: scopeSummary(callerScope),
    model: post.chosenModel() || 'openai',
    tokens: answer.usage,
    createdAt: FieldValue.serverTimestamp(),
  });

  return { roomId: targetRoomId, messageId, private: privateNeeded };
});
