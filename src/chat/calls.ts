// Client gọi thoại / gọi video (Gói E): callable vùng asia-southeast1 và lắng nghe cuộc gọi.
import { collection, doc, onSnapshot, query, Timestamp, where, type DocumentSnapshot } from 'firebase/firestore';
import { db, firebaseApp } from '../lib/firebase';
import { callErrorMessage, type CallKind, type ChatCallDoc } from './callState';
import { callableErrorMessage } from './callableError';
import { CHAT_CALLS, CHAT_ROOMS, type ChatRoom, type ChatRoomType } from './types';

let emulatorConnected = false;

async function callFn<T>(name: string, data: Record<string, unknown>): Promise<T> {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    emulatorConnected = true;
  }
  try {
    const response = await httpsCallable<Record<string, unknown>, T>(functions, name)(data);
    return response.data;
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    throw new Error(callErrorMessage(code, callableErrorMessage(error)));
  }
}

export interface CallTokenResult {
  url: string;
  token: string;
  callId: string;
  /** Loại của cuộc gọi đang diễn ra (có thể khác loại người bấm chọn nếu nối vào cuộc gọi sẵn có). */
  kind: CallKind;
  /** true nếu chính lần gọi này tạo cuộc gọi mới. */
  created: boolean;
}

export function getCallToken(roomId: string, kind: CallKind): Promise<CallTokenResult> {
  return callFn<CallTokenResult>('getCallToken', { roomId, kind });
}

export function endCall(roomId: string, callId: string, decline = false): Promise<{ status: string; ended: boolean }> {
  return callFn('endCall', { roomId, callId, decline });
}

function ms(value: unknown): number | null {
  return value instanceof Timestamp ? value.toMillis() : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

export function toCallDoc(roomId: string, snap: DocumentSnapshot): ChatCallDoc | null {
  if (!snap.exists()) return null;
  const d = snap.data() as Record<string, unknown>;
  const status = d.status === 'ENDED' || d.status === 'MISSED' ? d.status : 'ONGOING';
  return {
    id: snap.id,
    roomId,
    startedBy: String(d.startedBy || ''),
    startedByName: typeof d.startedByName === 'string' ? d.startedByName : undefined,
    participantUids: strings(d.participantUids),
    activeUids: strings(d.activeUids),
    livekitRoom: String(d.livekitRoom || ''),
    kind: d.kind === 'VIDEO' ? 'VIDEO' : 'AUDIO',
    status,
    roomType: typeof d.roomType === 'string' ? (d.roomType as ChatRoomType) : undefined,
    messageId: typeof d.messageId === 'string' ? d.messageId : undefined,
    durationSec: typeof d.durationSec === 'number' ? d.durationSec : undefined,
    // serverTimestamp chưa về: coi như vừa bắt đầu.
    startedAtMs: ms(d.startedAt) ?? Date.now(),
    answeredAtMs: ms(d.answeredAt),
    endedAtMs: ms(d.endedAt),
  };
}

/** Một cuộc gọi cụ thể (để biết người kia đã từ chối / cuộc gọi đã kết thúc). */
export function watchCall(roomId: string, callId: string, onData: (call: ChatCallDoc | null) => void): () => void {
  return onSnapshot(
    doc(db, CHAT_ROOMS, roomId, CHAT_CALLS, callId),
    (snap) => onData(toCallDoc(roomId, snap)),
    () => onData(null),
  );
}

export type CallableRoom = Pick<ChatRoom, 'id' | 'type' | 'name'>;

/** Các phòng của tôi có thể gọi (DM, GROUP, DEPT). Truy vấn có array-contains như hợp đồng yêu cầu. */
export function watchMyCallableRooms(uid: string, onData: (rooms: CallableRoom[]) => void): () => void {
  return onSnapshot(
    query(collection(db, CHAT_ROOMS), where('memberUids', 'array-contains', uid)),
    (snap) => {
      onData(
        snap.docs
          .map((d) => ({ id: d.id, type: d.get('type') as ChatRoomType, name: String(d.get('name') || '') }))
          .filter((r) => r.type === 'DM' || r.type === 'GROUP' || r.type === 'DEPT'),
      );
    },
    () => onData([]),
  );
}

/** Cuộc gọi đang diễn ra trong một phòng. */
export function watchOngoingCalls(roomId: string, onData: (calls: ChatCallDoc[]) => void): () => void {
  return onSnapshot(
    query(collection(db, CHAT_ROOMS, roomId, CHAT_CALLS), where('status', '==', 'ONGOING')),
    (snap) => onData(snap.docs.map((d) => toCallDoc(roomId, d)).filter((c): c is ChatCallDoc => c !== null)),
    () => onData([]),
  );
}
