/**
 * Gọi thoại / gọi video qua LiveKit Cloud (Gói E nhắn tin).
 * Logic quyền và trạng thái: chatCalls.ts. Thiết kế: docs/chat/goi-dien.md.
 *
 * Secret (chủ repo/người vận hành đặt, agent không đọc giá trị):
 *   firebase functions:secrets:set LIVEKIT_URL --project leafy-summer-428518-c1
 *   firebase functions:secrets:set LIVEKIT_API_KEY --project leafy-summer-428518-c1
 *   firebase functions:secrets:set LIVEKIT_API_SECRET --project leafy-summer-428518-c1
 *
 * Triển khai chỉ hai hàm này, codebase mig:
 *   npm --prefix functions ci && npm --prefix functions run build
 *   firebase deploy --only functions:mig:getCallToken,functions:mig:endCall --project leafy-summer-428518-c1
 */
import { getAuth } from 'firebase-admin/auth';
import {
  FieldValue,
  getFirestore,
  Timestamp,
  type DocumentReference,
  type DocumentSnapshot,
  type Transaction,
} from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import {
  CALL_MAX_PARTICIPANTS,
  CALL_TOKEN_TTL_SEC,
  callLabel,
  decideCallActor,
  decideRoomAccess,
  endedPreview,
  livekitRoomName,
  parseEndRequest,
  parseTokenRequest,
  planJoin,
  planLeave,
  type CallEnd,
  type CallFail,
  type CallKind,
  type CallState,
  type CallStatus,
} from './chatCalls';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';
/** Khóa "phòng này đang có cuộc gọi nào". Chỉ Admin SDK đọc/ghi; rules mặc định chặn client. */
const CALL_LOCKS = 'chat_call_locks';

const LIVEKIT_URL = defineSecret('LIVEKIT_URL');
const LIVEKIT_API_KEY = defineSecret('LIVEKIT_API_KEY');
const LIVEKIT_API_SECRET = defineSecret('LIVEKIT_API_SECRET');

function db() {
  return getFirestore(DATABASE_ID);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function uidList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item !== '') : [];
}

function failWith(decision: CallFail): never {
  throw new HttpsError(decision.code, decision.message);
}

function livekitConfig() {
  const url = LIVEKIT_URL.value().trim();
  const apiKey = LIVEKIT_API_KEY.value().trim();
  const apiSecret = LIVEKIT_API_SECRET.value().trim();
  if (!url || !apiKey || !apiSecret) {
    throw new HttpsError('failed-precondition', 'Máy chủ gọi điện chưa được cấu hình. Báo quản trị viên.');
  }
  return { url, apiKey, apiSecret };
}

function roomService(cfg: ReturnType<typeof livekitConfig>) {
  return new RoomServiceClient(cfg.url, cfg.apiKey, cfg.apiSecret);
}

/** Identity đang ở trong phòng LiveKit; [] nếu phòng chưa có; null nếu không đọc được. */
async function livePeers(cfg: ReturnType<typeof livekitConfig>, room: string): Promise<string[] | null> {
  try {
    const list = await roomService(cfg).listParticipants(room);
    return [...new Set(list.map((p) => p.identity).filter(Boolean))];
  } catch (error) {
    const err = error as { status?: number; code?: string };
    if (err.status === 404 || err.code === 'not_found') return [];
    logger.warn('getCallToken: không đọc được LiveKit', { room, code: err.code, status: err.status });
    return null;
  }
}

interface ResolvedActor {
  uid: string;
  name: string;
}

/** Nhân sự nội bộ ACTIVE: hồ sơ theo uid, nếu không có thì theo chỉ mục email. */
async function resolveCaller(request: { auth?: { uid: string; token: Record<string, unknown> } }): Promise<ResolvedActor> {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập trước khi gọi.');
  const uid = request.auth.uid;
  const token = request.auth.token;
  const email = text(token.email).toLowerCase();
  const users = db().collection('erp_users');
  let profile: DocumentSnapshot = await users.doc(uid).get();
  if (!profile.exists && email.includes('@')) {
    const index = await db().collection('erp_user_by_email').doc(email).get();
    const profileId = index.exists ? text(index.get('profileId')) : '';
    if (profileId && profileId !== uid) profile = await users.doc(profileId).get();
  }
  const data = profile.exists ? profile.data() || {} : {};
  const user = await getAuth().getUser(uid);
  const liveEmail = text(user.email).toLowerCase();
  const decision = decideCallActor({
    signedIn: true,
    emailVerified: token.email_verified === true && user.emailVerified === true && liveEmail === email,
    emailBound: profile.exists && email !== '' && text(data.email).toLowerCase() === email,
    profileFound: profile.exists,
    accountKind: text(data.accountKind),
    profileStatus: text(data.status),
    lockedClaim: token.locked === true || user.customClaims?.locked === true,
    passwordResetRequired: token.passwordResetRequired === true ||
      user.customClaims?.passwordResetRequired === true || data.authPasswordResetRequired === true,
    authDisabled: user.disabled,
  });
  if (!decision.ok) failWith(decision);
  return { uid, name: (text(data.fullName) || text(user.displayName) || email || uid).slice(0, 120) };
}

function msOf(value: unknown): number | null {
  return value instanceof Timestamp ? value.toMillis() : null;
}

function callState(snap: DocumentSnapshot, roomType: string): CallState | null {
  if (!snap.exists) return null;
  const status = text(snap.get('status'));
  return {
    callId: snap.id,
    status: (status === 'ENDED' || status === 'MISSED' ? status : 'ONGOING') as CallStatus,
    startedBy: text(snap.get('startedBy')),
    startedAtMs: msOf(snap.get('startedAt')) ?? 0,
    answeredAtMs: msOf(snap.get('answeredAt')),
    participantUids: uidList(snap.get('participantUids')),
    activeUids: uidList(snap.get('activeUids')),
    roomType: text(snap.get('roomType')) || roomType,
  };
}

async function readRoom(roomId: string, uid: string) {
  const ref = db().collection('chat_rooms').doc(roomId);
  const snap = await ref.get();
  const room = {
    exists: snap.exists,
    type: snap.exists ? text(snap.get('type')) : '',
    memberUids: snap.exists ? uidList(snap.get('memberUids')) : [],
  };
  const access = decideRoomAccess(uid, room);
  if (!access.ok) failWith(access);
  return { ref, type: room.type };
}

/** Ghi kết thúc cuộc gọi: bản ghi call, tin CALL, gỡ khóa nếu đang trỏ tới cuộc gọi này. */
function writeEnd(
  tx: Transaction,
  roomRef: DocumentReference,
  callSnap: DocumentSnapshot,
  end: CallEnd,
  lockRef: DocumentReference,
  lockCallId: string,
) {
  tx.update(callSnap.ref, {
    status: end.status,
    endedAt: FieldValue.serverTimestamp(),
    durationSec: end.durationSec,
    activeUids: [],
  });
  const messageId = text(callSnap.get('messageId'));
  if (messageId) {
    tx.update(roomRef.collection('messages').doc(messageId), {
      'call.status': end.status,
      'call.durationSec': end.durationSec,
    });
  }
  if (end.status === 'MISSED') {
    const kind: CallKind = callSnap.get('kind') === 'VIDEO' ? 'VIDEO' : 'AUDIO';
    tx.update(roomRef, { lastMessagePreview: endedPreview(kind, end) });
  }
  if (lockCallId === callSnap.id) tx.delete(lockRef);
}

export const getCallToken = onCall({
  region: REGION,
  secrets: [LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET],
}, async (request) => {
  const parsed = parseTokenRequest(request.data);
  if (!parsed.ok) failWith(parsed);
  const actor = await resolveCaller(request);
  const { roomId } = parsed;
  const room = await readRoom(roomId, actor.uid);
  const cfg = livekitConfig();
  const livekitRoom = livekitRoomName(roomId);
  const peers = await livePeers(cfg, livekitRoom);
  const lockRef = db().collection(CALL_LOCKS).doc(roomId);
  const calls = room.ref.collection('calls');

  const outcome = await db().runTransaction(async (tx) => {
    const lock = await tx.get(lockRef);
    const lockCallId = lock.exists ? text(lock.get('callId')) : '';
    const existingSnap = lockCallId ? await tx.get(calls.doc(lockCallId)) : null;
    const existing = existingSnap ? callState(existingSnap, room.type) : null;
    const nowMs = Date.now();
    const plan = planJoin({ uid: actor.uid, existing, livePeers: peers, nowMs });
    if (!plan.ok) failWith(plan);

    if (plan.action === 'join' && existingSnap) {
      const update: Record<string, FieldValue> = {
        participantUids: FieldValue.arrayUnion(actor.uid),
        activeUids: FieldValue.arrayUnion(actor.uid),
      };
      if (plan.answers) update.answeredAt = FieldValue.serverTimestamp();
      tx.update(existingSnap.ref, update);
      const kind: CallKind = existingSnap.get('kind') === 'VIDEO' ? 'VIDEO' : 'AUDIO';
      return { callId: plan.callId, kind, created: false };
    }

    if (plan.action === 'replace' && existingSnap) {
      writeEnd(tx, room.ref, existingSnap, plan.end, lockRef, '');
    }

    const callRef = calls.doc();
    const messageRef = room.ref.collection('messages').doc();
    const label = callLabel(parsed.kind);
    tx.set(callRef, {
      startedBy: actor.uid,
      startedByName: actor.name,
      startedAt: FieldValue.serverTimestamp(),
      participantUids: [actor.uid],
      activeUids: [actor.uid],
      livekitRoom,
      kind: parsed.kind,
      status: 'ONGOING',
      roomType: room.type,
      messageId: messageRef.id,
    });
    tx.set(messageRef, {
      senderUid: actor.uid,
      senderName: actor.name,
      kind: 'CALL',
      text: label,
      createdAt: FieldValue.serverTimestamp(),
      call: { callId: callRef.id, status: 'ONGOING', durationSec: 0 },
    });
    tx.update(room.ref, {
      lastMessageAt: FieldValue.serverTimestamp(),
      lastMessagePreview: `${actor.name}: ${label}`.slice(0, 140),
    });
    tx.set(lockRef, { callId: callRef.id, roomId, updatedAt: FieldValue.serverTimestamp() });
    return { callId: callRef.id, kind: parsed.kind, created: true };
  });

  if (outcome.created) {
    try {
      // Tạo sẵn phòng để đặt giới hạn 20 người; phòng đã có thì LiveKit trả lại phòng cũ.
      await roomService(cfg).createRoom({
        name: livekitRoom,
        maxParticipants: CALL_MAX_PARTICIPANTS,
        emptyTimeout: 60,
        departureTimeout: 20,
      });
    } catch (error) {
      logger.warn('getCallToken: không tạo trước được phòng LiveKit', { livekitRoom, message: (error as Error).message });
    }
  }

  const at = new AccessToken(cfg.apiKey, cfg.apiSecret, {
    identity: actor.uid,
    name: actor.name,
    ttl: CALL_TOKEN_TTL_SEC,
  });
  at.addGrant({
    roomJoin: true,
    room: livekitRoom,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    canPublishSources: [
      TrackSource.MICROPHONE,
      TrackSource.CAMERA,
      TrackSource.SCREEN_SHARE,
      TrackSource.SCREEN_SHARE_AUDIO,
    ],
  });
  const token = await at.toJwt();
  logger.info('getCallToken', { roomId, callId: outcome.callId, uid: actor.uid, created: outcome.created });
  return { url: cfg.url, token, callId: outcome.callId, kind: outcome.kind, created: outcome.created };
});

export const endCall = onCall({
  region: REGION,
  secrets: [LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET],
}, async (request) => {
  const parsed = parseEndRequest(request.data);
  if (!parsed.ok) failWith(parsed);
  const actor = await resolveCaller(request);
  const room = await readRoom(parsed.roomId, actor.uid);
  const cfg = livekitConfig();
  const livekitRoom = livekitRoomName(parsed.roomId);
  const peers = await livePeers(cfg, livekitRoom);
  const lockRef = db().collection(CALL_LOCKS).doc(parsed.roomId);
  const callRef = room.ref.collection('calls').doc(parsed.callId);

  const result = await db().runTransaction(async (tx) => {
    const lock = await tx.get(lockRef);
    const snap = await tx.get(callRef);
    const call = callState(snap, room.type);
    if (!call) throw new HttpsError('not-found', 'Không tìm thấy cuộc gọi.');
    const plan = planLeave({ uid: actor.uid, call, livePeers: peers, decline: parsed.decline, nowMs: Date.now() });
    if (plan.action === 'noop') return { status: call.status, ended: false };
    if (plan.action === 'leave') {
      tx.update(callRef, { activeUids: plan.activeUids });
      return { status: call.status, ended: false };
    }
    writeEnd(tx, room.ref, snap, plan.end, lockRef, lock.exists ? text(lock.get('callId')) : '');
    return { status: plan.end.status, ended: true, durationSec: plan.end.durationSec };
  });

  if (result.ended) {
    try {
      await roomService(cfg).deleteRoom(livekitRoom);
    } catch (error) {
      const err = error as { status?: number; code?: string };
      if (err.status !== 404 && err.code !== 'not_found') {
        logger.warn('endCall: không xóa được phòng LiveKit', { livekitRoom, code: err.code });
      }
    }
  }
  logger.info('endCall', { roomId: parsed.roomId, callId: parsed.callId, uid: actor.uid, status: result.status });
  return result;
});
