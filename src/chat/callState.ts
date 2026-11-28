// Logic thuần cho gọi thoại / gọi video (Gói E). Không import Firebase hay LiveKit để test bằng tsx.
import type { ChatCall, ChatRoomType } from './types';

export type CallKind = 'AUDIO' | 'VIDEO';
export type CallDocStatus = 'ONGOING' | 'ENDED' | 'MISSED';

/** Cuộc gọi 1–1 không ai bắt máy sau chừng này thì người gọi tự gác máy (máy chủ ghi MISSED). */
export const CALL_RING_TIMEOUT_MS = 45_000;
/** Chuông báo cuộc gọi đến kêu tối đa chừng này. */
export const RINGTONE_MAX_MS = 30_000;
export const CALL_MAX_PARTICIPANTS = 20;

/** Bản ghi chat_rooms/{roomId}/calls/{callId} đầy đủ (Cloud Function ghi). */
export interface ChatCallDoc extends Omit<ChatCall, 'startedAt' | 'endedAt'> {
  roomId: string;
  status: CallDocStatus;
  startedByName?: string;
  startedAtMs: number;
  answeredAtMs: number | null;
  endedAtMs: number | null;
  activeUids: string[];
  roomType?: ChatRoomType;
  messageId?: string;
  durationSec?: number;
}

/** Phòng có nút Gọi: không gọi cả công ty, không gọi phòng trợ lý. */
export function canCallInRoom(roomType: ChatRoomType): boolean {
  return roomType === 'DM' || roomType === 'GROUP' || roomType === 'DEPT';
}

export function shouldShowIncoming(
  call: ChatCallDoc,
  ctx: { uid: string; nowMs: number; declined: ReadonlySet<string>; currentCallId: string | null },
): boolean {
  if (call.status !== 'ONGOING') return false;
  if (call.startedBy === ctx.uid) return false;
  if (call.activeUids.includes(ctx.uid)) return false;
  if (ctx.currentCallId === call.id) return false;
  if (ctx.declined.has(call.id)) return false;
  // 1–1 chưa ai bắt máy quá 45 giây: máy chủ sắp ghi MISSED, thôi không hiện nữa.
  if (call.roomType === 'DM' && call.answeredAtMs == null && ctx.nowMs - call.startedAtMs > CALL_RING_TIMEOUT_MS) {
    return false;
  }
  return true;
}

export function incomingText(call: Pick<ChatCallDoc, 'startedByName' | 'kind' | 'roomType'>, roomName?: string): string {
  const who = call.startedByName || 'Đồng nghiệp';
  const what = call.kind === 'VIDEO' ? 'gọi video' : 'gọi thoại';
  if (call.roomType === 'DM' || !roomName) return `${who} đang ${what}`;
  return `${who} đang ${what} trong "${roomName}"`;
}

export function formatDuration(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? h + ':' : ''}${mm}:${String(s).padStart(2, '0')}`;
}

export type MediaWhat = 'mic' | 'camera' | 'screen';

const WHAT_LABEL: Record<MediaWhat, string> = { mic: 'micro', camera: 'camera', screen: 'chia sẻ màn hình' };

/** Lỗi getUserMedia / getDisplayMedia → câu tiếng Việt dễ hiểu. null = người dùng tự huỷ, không cần báo. */
export function mediaErrorMessage(error: unknown, what: MediaWhat): string | null {
  const name = String((error as { name?: string } | null)?.name || '');
  const label = WHAT_LABEL[what];
  if (what === 'screen' && (name === 'NotAllowedError' || name === 'AbortError')) return null;
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return `Trình duyệt đang chặn ${label}. Bấm biểu tượng ổ khoá cạnh địa chỉ trang, chọn "Cho phép" ${label}, rồi bấm lại nút ${label}.`;
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return `Không tìm thấy ${label} trên máy. Kiểm tra đã cắm ${label} chưa.`;
    case 'NotReadableError':
    case 'TrackStartError':
      return `${label[0].toUpperCase()}${label.slice(1)} đang bị ứng dụng khác dùng (Zoom, Teams...). Tắt ứng dụng đó rồi thử lại.`;
    case 'NotSupportedError':
      return what === 'screen'
        ? 'Thiết bị này không hỗ trợ chia sẻ màn hình. Hãy dùng máy tính.'
        : `Trình duyệt không hỗ trợ ${label}. Hãy dùng Chrome, Edge hoặc Safari bản mới.`;
    default:
      return `Không bật được ${label}. Thử lại hoặc tải lại trang.`;
  }
}

/** Mã lỗi callable (functions/xxx) → câu tiếng Việt. Máy chủ đã gửi câu tiếng Việt thì dùng luôn. */
export function callErrorMessage(code: string, serverMessage: string): string {
  const key = code.replace(/^functions\//, '');
  const vietnamese = /[ăâđêôơưáàảãạéèẻẽẹíìỉĩịóòỏõọúùủũụýỳỷỹỵ]/i.test(serverMessage);
  if (vietnamese && key !== 'internal' && key !== 'unavailable') return serverMessage;
  switch (key) {
    case 'unauthenticated':
      return 'Phiên đăng nhập đã hết. Hãy đăng nhập lại rồi gọi.';
    case 'permission-denied':
      return 'Bạn không có quyền gọi trong phòng này.';
    case 'resource-exhausted':
      return `Cuộc gọi đã đủ ${CALL_MAX_PARTICIPANTS} người.`;
    case 'not-found':
      return 'Không tìm thấy phòng chat hoặc cuộc gọi.';
    case 'unavailable':
    case 'deadline-exceeded':
      return 'Mất kết nối tới máy chủ. Kiểm tra mạng rồi thử lại.';
    default:
      return 'Chưa gọi được. Thử lại sau ít phút.';
  }
}

export const CALL_CONNECT_FAILED = 'Không kết nối được máy chủ gọi điện. Kiểm tra mạng (Wi-Fi/4G) rồi thử lại.';

/**
 * Lý do mất kết nối LiveKit (DisconnectReason dạng số) → thông báo. null = tự rời, không báo.
 * `connecting`: chưa từng vào được cuộc gọi, lỗi mạng thì báo "không kết nối được" thay vì "mất kết nối".
 */
export function disconnectMessage(reason: number | undefined, names: Record<string, number>, connecting = false): string | null {
  if (reason === undefined || reason === names.CLIENT_INITIATED) return null;
  if (reason === names.DUPLICATE_IDENTITY) return 'Bạn đã vào cuộc gọi này ở thiết bị hoặc tab khác.';
  if (reason === names.PARTICIPANT_REMOVED || reason === names.ROOM_DELETED || reason === names.ROOM_CLOSED) {
    return 'Cuộc gọi đã kết thúc.';
  }
  if (reason === names.JOIN_FAILURE || reason === names.SIGNAL_CLOSE || reason === names.STATE_MISMATCH) {
    if (connecting) return CALL_CONNECT_FAILED;
    return 'Mất kết nối cuộc gọi. Kiểm tra mạng (Wi-Fi/4G) rồi bấm Gọi lại.';
  }
  return 'Cuộc gọi bị ngắt. Kiểm tra mạng rồi bấm Gọi lại.';
}

/** Số cột lưới video theo số ô. */
export function gridColumns(tiles: number): number {
  if (tiles <= 1) return 1;
  if (tiles <= 4) return 2;
  if (tiles <= 9) return 3;
  return 4;
}
