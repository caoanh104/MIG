/**
 * Gọi thoại / gọi video trong phòng chat (Gói E). Chỉ logic thuần, không đụng
 * Firestore hay LiveKit, để test bằng tsx. Hàm có I/O nằm ở chatCallCallables.ts.
 * Hợp đồng dữ liệu: docs/chat/HOP_DONG_CHUNG.md, thiết kế: docs/chat/goi-dien.md.
 */

export const CALL_MAX_PARTICIPANTS = 20;
export const CALL_TOKEN_TTL_SEC = 2 * 60 * 60;
/** Cuộc gọi 1–1 không ai bắt máy sau chừng này thì thành MISSED. */
export const CALL_RING_TIMEOUT_MS = 45_000;
/** Người gọi có chừng này để vào phòng LiveKit trước khi cuộc gọi bị coi là bỏ dở. */
export const CALL_CONNECT_GRACE_MS = 60_000;
/** Không đọc được LiveKit thì cuộc gọi cũ hơn mốc này vẫn bị coi là bỏ dở. */
export const CALL_STALE_FALLBACK_MS = 12 * 60 * 60 * 1000;

export type CallKind = 'AUDIO' | 'VIDEO';
export type CallStatus = 'ONGOING' | 'ENDED' | 'MISSED';
export type CallCode =
  | 'unauthenticated'
  | 'invalid-argument'
  | 'permission-denied'
  | 'not-found'
  | 'failed-precondition'
  | 'resource-exhausted';

export type CallFail = { ok: false; code: CallCode; message: string };

function fail(code: CallCode, message: string): CallFail {
  return { ok: false, code, message };
}

const ROOM_ID_RE = /^[A-Za-z0-9_-]{1,160}$/;
const CALL_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function livekitRoomName(roomId: string): string {
  return 'mig_' + roomId;
}

export function parseTokenRequest(data: unknown):
  | { ok: true; roomId: string; kind: CallKind }
  | CallFail {
  const row = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const roomId = typeof row.roomId === 'string' ? row.roomId.trim() : '';
  if (!ROOM_ID_RE.test(roomId)) return fail('invalid-argument', 'Mã phòng chat không hợp lệ.');
  if (row.kind !== 'AUDIO' && row.kind !== 'VIDEO') {
    return fail('invalid-argument', 'Chọn gọi thoại hoặc gọi video.');
  }
  return { ok: true, roomId, kind: row.kind };
}

export function parseEndRequest(data: unknown):
  | { ok: true; roomId: string; callId: string; decline: boolean }
  | CallFail {
  const row = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const roomId = typeof row.roomId === 'string' ? row.roomId.trim() : '';
  const callId = typeof row.callId === 'string' ? row.callId.trim() : '';
  if (!ROOM_ID_RE.test(roomId)) return fail('invalid-argument', 'Mã phòng chat không hợp lệ.');
  if (!CALL_ID_RE.test(callId)) return fail('invalid-argument', 'Mã cuộc gọi không hợp lệ.');
  return { ok: true, roomId, callId, decline: row.decline === true };
}

/** Người gọi: nhân sự nội bộ ACTIVE, hồ sơ MIG gắn đúng email đã xác minh. */
export interface CallActor {
  signedIn: boolean;
  emailVerified: boolean;
  /** Email Auth trùng email trong hồ sơ erp_users tìm được. */
  emailBound: boolean;
  profileFound: boolean;
  accountKind: string;
  /** Hồ sơ thiếu status được coi là ACTIVE, như firestore.rules. */
  profileStatus: string;
  lockedClaim: boolean;
  passwordResetRequired: boolean;
  authDisabled: boolean;
}

export function decideCallActor(actor: CallActor): { ok: true } | CallFail {
  if (!actor.signedIn) return fail('unauthenticated', 'Cần đăng nhập trước khi gọi.');
  if (actor.authDisabled || actor.lockedClaim) {
    return fail('permission-denied', 'Tài khoản đang bị khóa, không gọi được.');
  }
  if (actor.passwordResetRequired) {
    return fail('permission-denied', 'Bạn cần đổi mật khẩu trước khi dùng gọi điện.');
  }
  if (!actor.emailVerified) return fail('permission-denied', 'Email đăng nhập chưa được xác minh.');
  if (!actor.profileFound || !actor.emailBound) {
    return fail('permission-denied', 'Không tìm thấy hồ sơ nhân sự MIG khớp với email đăng nhập.');
  }
  // Như firestore.rules (chatUser) và cấp quyền tệp: chỉ hồ sơ nhân sự ('' hoặc STAFF) dùng được chat,
  // nên đối tác, nhà cung cấp, khách hàng không được nhận vé gọi dù có tên trong phòng.
  if (actor.accountKind !== '' && actor.accountKind !== 'STAFF') {
    return fail('permission-denied', 'Gọi điện chỉ dành cho nhân sự nội bộ.');
  }
  const status = actor.profileStatus || 'ACTIVE';
  if (status !== 'ACTIVE') return fail('permission-denied', 'Hồ sơ nhân sự không còn hoạt động.');
  return { ok: true };
}

export interface CallRoomInfo {
  exists: boolean;
  type: string;
  memberUids: string[];
}

export function decideRoomAccess(uid: string, room: CallRoomInfo): { ok: true } | CallFail {
  if (!room.exists) return fail('not-found', 'Không tìm thấy phòng chat.');
  if (room.type === 'COMPANY') {
    return fail('failed-precondition', 'Không thể gọi cả công ty. Hãy gọi trong nhóm hoặc phòng ban.');
  }
  if (room.type === 'AI') return fail('failed-precondition', 'Phòng trợ lý AI không hỗ trợ gọi.');
  if (room.type !== 'DM' && room.type !== 'GROUP' && room.type !== 'DEPT') {
    return fail('failed-precondition', 'Loại phòng này không hỗ trợ gọi.');
  }
  if (!room.memberUids.includes(uid)) {
    return fail('permission-denied', 'Bạn không phải thành viên phòng chat này.');
  }
  if (room.memberUids.length < 2) return fail('failed-precondition', 'Phòng chỉ có một mình bạn, chưa gọi được.');
  return { ok: true };
}

/** Bản ghi chat_rooms/{roomId}/calls/{callId} rút gọn cho logic. */
export interface CallState {
  callId: string;
  status: CallStatus;
  startedBy: string;
  startedAtMs: number;
  answeredAtMs: number | null;
  participantUids: string[];
  activeUids: string[];
  roomType: string;
}

/**
 * livePeers: identity đang ở trong phòng LiveKit, không tính người hỏi.
 * null khi không đọc được LiveKit (khi đó tin activeUids trong Firestore).
 */
export type JoinPlan =
  | { ok: true; action: 'create' }
  | { ok: true; action: 'join'; callId: string; answers: boolean }
  | { ok: true; action: 'replace'; stale: CallState; end: CallEnd };

export interface CallEnd {
  status: 'ENDED' | 'MISSED';
  durationSec: number;
}

export function finishCall(call: Pick<CallState, 'answeredAtMs'>, nowMs: number): CallEnd {
  // Không ai khác vào: cuộc gọi nhỡ (1–1 hay nhóm đều vậy).
  if (call.answeredAtMs == null) return { status: 'MISSED', durationSec: 0 };
  return { status: 'ENDED', durationSec: Math.max(0, Math.round((nowMs - call.answeredAtMs) / 1000)) };
}

export function isStaleCall(call: CallState, livePeers: string[] | null, nowMs: number): boolean {
  if (call.status !== 'ONGOING') return true;
  const age = nowMs - call.startedAtMs;
  if (livePeers == null) return age > CALL_STALE_FALLBACK_MS;
  // Phòng LiveKit trống: người gọi đã rời mà không báo (đóng tab, mất mạng).
  if (livePeers.length === 0 && age > CALL_CONNECT_GRACE_MS) return true;
  // Cuộc gọi 1–1 chưa ai bắt máy quá 45 giây.
  if (call.roomType === 'DM' && call.answeredAtMs == null && age > CALL_RING_TIMEOUT_MS) return true;
  return false;
}

export function planJoin(input: {
  uid: string;
  existing: CallState | null;
  livePeers: string[] | null;
  nowMs: number;
}): JoinPlan | CallFail {
  const { uid, existing, livePeers, nowMs } = input;
  if (!existing) return { ok: true, action: 'create' };
  if (isStaleCall(existing, livePeers, nowMs)) {
    return { ok: true, action: 'replace', stale: existing, end: finishCall(existing, nowMs) };
  }
  const others = new Set((livePeers ?? existing.activeUids).filter((id) => id !== uid));
  if (others.size >= CALL_MAX_PARTICIPANTS) {
    return fail('resource-exhausted', `Cuộc gọi đã đủ ${CALL_MAX_PARTICIPANTS} người, không vào thêm được.`);
  }
  const answers = existing.answeredAtMs == null && uid !== existing.startedBy;
  return { ok: true, action: 'join', callId: existing.callId, answers };
}

export type LeavePlan =
  | { action: 'noop' }
  | { action: 'leave'; activeUids: string[] }
  | { action: 'end'; end: CallEnd };

export function planLeave(input: {
  uid: string;
  call: CallState;
  livePeers: string[] | null;
  decline: boolean;
  nowMs: number;
}): LeavePlan {
  const { uid, call, livePeers, decline, nowMs } = input;
  if (call.status !== 'ONGOING') return { action: 'noop' };
  if (decline) {
    // Từ chối chỉ kết thúc cuộc gọi 1–1 chưa ai bắt máy. Nhóm: chỉ ẩn ở máy người từ chối.
    if (call.roomType === 'DM' && call.answeredAtMs == null && uid !== call.startedBy) {
      return { action: 'end', end: finishCall(call, nowMs) };
    }
    return { action: 'noop' };
  }
  const remaining = call.activeUids.filter((id) => id !== uid);
  const others = livePeers == null ? remaining : livePeers.filter((id) => id !== uid);
  if (others.length === 0) return { action: 'end', end: finishCall(call, nowMs) };
  return { action: 'leave', activeUids: remaining };
}

export function callLabel(kind: CallKind): string {
  return kind === 'VIDEO' ? 'Cuộc gọi video' : 'Cuộc gọi thoại';
}

export function endedPreview(kind: CallKind, end: CallEnd): string {
  if (end.status === 'MISSED') return kind === 'VIDEO' ? 'Cuộc gọi video nhỡ' : 'Cuộc gọi nhỡ';
  const m = Math.floor(end.durationSec / 60);
  const s = end.durationSec % 60;
  return `${callLabel(kind)} · ${m}:${String(s).padStart(2, '0')}`;
}
