// Lớp dữ liệu nhắn tin: đọc/ghi Firestore đúng điều kiện trong docs/chat/HOP_DONG_CHUNG.md.
// Rules từ chối CẢ truy vấn nếu thiếu điều kiện, nên mọi truy vấn danh sách phòng đều có
// where('memberUids', 'array-contains', uid). Phòng `company` đọc riêng theo id.
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteField,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
  type DocumentSnapshot,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  CHAT_MESSAGES,
  CHAT_READS,
  CHAT_ROOMS,
  COMPANY_ROOM_ID,
  LIMITS,
  dmKeyOf,
  dmRoomId,
  type ChatMessage,
  type ChatRead,
  type ChatRecordRef,
  type ChatRoom,
} from './types';
import { buildMessageData, clip, messagePreview, type NewMessageInput } from './messageRules';
import { isPermissionError } from './records';

export const MESSAGE_PAGE_SIZE = 50;

const roomsCol = () => collection(db, CHAT_ROOMS);
const messagesCol = (roomId: string) => collection(db, CHAT_ROOMS, roomId, CHAT_MESSAGES);
const readDoc = (roomId: string, uid: string) => doc(db, CHAT_ROOMS, roomId, CHAT_READS, uid);

function toRoom(snap: DocumentSnapshot<DocumentData>): ChatRoom {
  return { ...(snap.data({ serverTimestamps: 'estimate' }) as Omit<ChatRoom, 'id'>), id: snap.id };
}

function toMessage(snap: QueryDocumentSnapshot<DocumentData> | DocumentSnapshot<DocumentData>): ChatMessage {
  return { ...(snap.data({ serverTimestamps: 'estimate' }) as Omit<ChatMessage, 'id'>), id: snap.id };
}

type OnError = (err: unknown) => void;
const warn = (what: string) => (err: unknown) =>
  console.warn(`Nhắn tin: không tải được ${what}`, err instanceof Error ? err.message : err);

/** Các phòng mình là thành viên (DM, GROUP, DEPT, AI), mới nhất trước. */
export function watchMyRooms(uid: string, onData: (rooms: ChatRoom[]) => void, onError: OnError = warn('danh sách phòng')) {
  const q = query(
    roomsCol(),
    where('memberUids', 'array-contains', uid),
    orderBy('lastMessageAt', 'desc'),
    limit(200)
  );
  return onSnapshot(q, (snap) => onData(snap.docs.map(toRoom)), onError);
}

/** Phòng `company`: đọc riêng theo id. Chưa có phòng (Cloud Function chưa tạo) thì trả null. */
export function watchCompanyRoom(onData: (room: ChatRoom | null) => void, onError: OnError = warn('kênh toàn công ty')) {
  return onSnapshot(
    doc(db, CHAT_ROOMS, COMPANY_ROOM_ID),
    (snap) => onData(snap.exists() ? toRoom(snap) : null),
    (err) => {
      onData(null);
      onError(err);
    }
  );
}

/** Trạng thái đọc của chính mình trong một phòng. */
export function watchMyRead(roomId: string, uid: string, onData: (read: ChatRead | null) => void) {
  // Phòng vừa tạo hiện trong danh sách trước khi máy chủ ghi xong (ghi tạm ở máy), nên lần nghe đầu có thể
  // bị rules từ chối. Listener lỗi là dừng hẳn, nên thử lại vài lần thay vì mất trạng thái đọc của phòng đó.
  let off: () => void = () => undefined;
  let stopped = false;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const start = () => {
    off = onSnapshot(
      readDoc(roomId, uid),
      (snap) => {
        tries = 0;
        onData(snap.exists() ? (snap.data({ serverTimestamps: 'estimate' }) as ChatRead) : null);
      },
      (err) => {
        if (stopped) return;
        if (tries >= 3) {
          warn('trạng thái đã đọc')(err);
          return;
        }
        tries += 1;
        timer = setTimeout(() => {
          if (!stopped) start();
        }, 1000 * tries);
      }
    );
  };
  start();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    off();
  };
}

/** Trạng thái đọc của mọi thành viên (để hiện "đã xem"). Chỉ dùng cho DM/GROUP, phòng lớn thì bỏ qua. */
export function watchRoomReads(roomId: string, onData: (reads: Record<string, ChatRead>) => void) {
  return onSnapshot(
    collection(db, CHAT_ROOMS, roomId, CHAT_READS),
    (snap) => {
      const out: Record<string, ChatRead> = {};
      snap.docs.forEach((d) => {
        out[d.id] = d.data({ serverTimestamps: 'estimate' }) as ChatRead;
      });
      onData(out);
    },
    warn('danh sách đã xem')
  );
}

/** Đếm tin mới sau `lastReadAt` (tối đa 100, giao diện hiện "99+"). */
export async function countMessagesAfter(roomId: string, lastReadAt: ChatRead['lastReadAt'] | null): Promise<number> {
  const base = messagesCol(roomId);
  const q = lastReadAt
    ? query(base, where('createdAt', '>', lastReadAt), limit(100))
    : query(base, limit(100));
  const snap = await getCountFromServer(q);
  return snap.data().count;
}

/** 50 tin mới nhất, cập nhật trực tiếp. Trả về tin xếp cũ → mới và con trỏ để tải trang cũ hơn. */
export function watchLatestMessages(
  roomId: string,
  onData: (messages: ChatMessage[], oldestCursor: QueryDocumentSnapshot<DocumentData> | null, hasMore: boolean) => void,
  onError: OnError = warn('tin nhắn')
) {
  const q = query(messagesCol(roomId), orderBy('createdAt', 'desc'), limit(MESSAGE_PAGE_SIZE));
  return onSnapshot(
    q,
    (snap) => {
      const docs = snap.docs;
      onData(docs.map(toMessage).reverse(), docs[docs.length - 1] ?? null, docs.length >= MESSAGE_PAGE_SIZE);
    },
    onError
  );
}

/** Trang tin cũ hơn con trỏ. */
export async function loadOlderMessages(roomId: string, cursor: QueryDocumentSnapshot<DocumentData>) {
  const q = query(messagesCol(roomId), orderBy('createdAt', 'desc'), startAfter(cursor), limit(MESSAGE_PAGE_SIZE));
  const snap = await getDocs(q);
  const docs = snap.docs;
  return {
    messages: docs.map(toMessage).reverse(),
    cursor: docs[docs.length - 1] ?? null,
    hasMore: docs.length >= MESSAGE_PAGE_SIZE,
  };
}

/** Đọc một tin theo id (tin được ghim / được trả lời nằm ngoài trang đang tải). */
export async function getMessage(roomId: string, messageId: string): Promise<ChatMessage | null> {
  try {
    const snap = await getDoc(doc(messagesCol(roomId), messageId));
    return snap.exists() ? toMessage(snap) : null;
  } catch {
    return null;
  }
}

/** Id tin nhắn tạo trước, để Gói C biết đường dẫn `chat/{roomId}/{messageId}/...` trước khi tải tệp lên. */
export function newMessageId(roomId: string): string {
  return doc(messagesCol(roomId)).id;
}

/**
 * Gửi tin (TEXT, RECORD, FILE). Ghi tin trước; cập nhật `lastMessageAt`/`lastMessagePreview` của phòng
 * và `reads/{uid}` sau, lỗi ở bước sau không làm mất tin đã gửi.
 */
export async function sendMessage(
  roomId: string,
  input: NewMessageInput,
  options: { messageId?: string; muted?: boolean } = {}
): Promise<string> {
  const built = buildMessageData(input);
  if (!built.ok) throw new Error(built.error);
  const ref = options.messageId ? doc(messagesCol(roomId), options.messageId) : doc(messagesCol(roomId));
  await setDoc(ref, { ...built.data, createdAt: serverTimestamp() });

  const preview = messagePreview({ ...built.data }, true);
  // Tuần tự: mốc đã đọc ghi sau lastMessageAt, để tin của chính mình không bị đếm là chưa đọc.
  try {
    await updateDoc(doc(db, CHAT_ROOMS, roomId), { lastMessageAt: serverTimestamp(), lastMessagePreview: preview });
  } catch (err) {
    warn('cập nhật phòng sau khi gửi')(err);
  }
  try {
    await markRead(roomId, input.senderUid, options.muted ?? false);
  } catch (err) {
    warn('trạng thái đã đọc sau khi gửi')(err);
  }
  return ref.id;
}

export function sendText(
  roomId: string,
  sender: { uid: string; name: string },
  text: string,
  extra: { mentions?: string[]; replyTo?: string } = {}
) {
  return sendMessage(roomId, { kind: 'TEXT', senderUid: sender.uid, senderName: sender.name, text, ...extra });
}

export function sendRecord(
  roomId: string,
  sender: { uid: string; name: string },
  record: ChatRecordRef,
  extra: { text?: string; replyTo?: string } = {}
) {
  return sendMessage(roomId, { kind: 'RECORD', senderUid: sender.uid, senderName: sender.name, record, ...extra });
}

/** Thu hồi trong 15 phút: đặt `recalledAt`, xoá `text` và `attachments`. */
export async function recallMessage(roomId: string, messageId: string): Promise<void> {
  const ref = doc(messagesCol(roomId), messageId);
  const before = await getMessage(roomId, messageId);
  await updateDoc(ref, {
    recalledAt: serverTimestamp(),
    text: deleteField(),
    attachments: deleteField(),
  });
  if (!before) return;
  try {
    await hideRecalledPreview(roomId, before);
  } catch (err) {
    warn('cập nhật dòng xem trước sau khi thu hồi')(err);
  }
}

/**
 * Danh sách phòng chép sẵn nội dung tin cuối, nên thu hồi tin cuối thì phải thay luôn dòng đó.
 * Đọc phòng TRƯỚC rồi mới hỏi tin mới nhất: có ai gửi tin xen giữa thì hoặc tin mới nhất đã khác,
 * hoặc `lastMessageAt` đã đổi khi giao dịch đọc lại, và dòng của tin mới được giữ nguyên.
 */
async function hideRecalledPreview(roomId: string, recalled: ChatMessage): Promise<void> {
  const roomRef = doc(db, CHAT_ROOMS, roomId);
  const seenAt = (await getDoc(roomRef)).data()?.lastMessageAt?.toMillis?.();
  const newest = await getDocs(query(messagesCol(roomId), orderBy('createdAt', 'desc'), limit(1)));
  if (newest.docs[0]?.id !== recalled.id) return;
  const oldPreview = messagePreview(recalled, true);
  await runTransaction(db, async (tx) => {
    const room = (await tx.get(roomRef)).data();
    if (!room || room.lastMessagePreview !== oldPreview || room.lastMessageAt?.toMillis?.() !== seenAt) return;
    tx.update(roomRef, { lastMessagePreview: messagePreview({ ...recalled, recalledAt: Timestamp.now() }, true) });
  });
}

/** Ghim / bỏ ghim (tối đa 20, kiểm tra ở giao diện bằng togglePin). */
export async function setPinned(roomId: string, messageId: string, pinned: boolean): Promise<void> {
  await updateDoc(doc(db, CHAT_ROOMS, roomId), {
    pinnedMessageIds: pinned ? arrayUnion(messageId) : arrayRemove(messageId),
  });
}

/** Đánh dấu đã đọc tới bây giờ. Chỉ chính mình ghi `reads/{uid}`. */
export async function markRead(roomId: string, uid: string, muted: boolean): Promise<void> {
  await setDoc(readDoc(roomId, uid), { lastReadAt: serverTimestamp(), muted });
}

/** Bật/tắt thông báo phòng. Ghi đủ hai trường như hợp đồng, nên cũng đánh dấu đã đọc tới bây giờ. */
export async function setMuted(roomId: string, uid: string, muted: boolean): Promise<void> {
  await setDoc(readDoc(roomId, uid), { lastReadAt: serverTimestamp(), muted });
}

function entityOf(entity: string | undefined): string {
  return entity === 'MVN' || entity === 'MSG' ? entity : 'MIG';
}

/**
 * Mở (hoặc tạo) phòng nhắn riêng. Id cố định `dm_` + hai uid sắp xếp, nên hai người mở cùng lúc vẫn ra một phòng.
 * Đọc phòng chưa tồn tại bị rules từ chối (chưa có memberUids), nên lỗi quyền khi đọc cũng thử tạo.
 */
export async function openDirectRoom(myUid: string, otherUid: string, entity?: string): Promise<string> {
  if (!otherUid || otherUid === myUid) throw new Error('Hãy chọn một người khác để nhắn riêng.');
  const roomId = dmRoomId(myUid, otherUid);
  const ref = doc(db, CHAT_ROOMS, roomId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) return roomId;
  } catch (err) {
    if (!isPermissionError(err)) throw err;
  }
  try {
    await setDoc(ref, {
      type: 'DM',
      name: '',
      memberUids: [myUid, otherUid].sort(),
      dmKey: dmKeyOf(myUid, otherUid),
      entity: entityOf(entity),
      createdBy: myUid,
      createdAt: serverTimestamp(),
      lastMessageAt: serverTimestamp(),
      lastMessagePreview: '',
    });
  } catch (err) {
    // Người kia vừa tạo cùng lúc: phòng đã tồn tại, ghi đè bị từ chối. Đọc lại để chắc.
    const again = await getDoc(ref).catch(() => null);
    if (!again?.exists()) throw err;
  }
  return roomId;
}

/** Tạo nhóm. Người tạo là thành viên và quản trị nhóm. */
export async function createGroupRoom(params: {
  myUid: string;
  name: string;
  memberUids: string[];
  entity?: string;
}): Promise<string> {
  const name = clip(params.name.trim(), LIMITS.name);
  if (!name) throw new Error('Hãy đặt tên nhóm.');
  const members = [...new Set([params.myUid, ...params.memberUids.filter(Boolean)])];
  if (members.length < 2) throw new Error('Nhóm cần ít nhất một người khác ngoài bạn.');
  if (members.length > LIMITS.members) throw new Error(`Nhóm tối đa ${LIMITS.members} người.`);
  const ref = doc(roomsCol());
  await setDoc(ref, {
    type: 'GROUP',
    name,
    memberUids: members,
    adminUids: [params.myUid],
    entity: entityOf(params.entity),
    createdBy: params.myUid,
    createdAt: serverTimestamp(),
    lastMessageAt: serverTimestamp(),
    lastMessagePreview: '',
  });
  return ref.id;
}

export type RecordAccess =
  | { status: 'ok'; data: Record<string, unknown> }
  | { status: 'denied' }
  | { status: 'missing' }
  | { status: 'error'; message: string };

/** Kiểm tra người xem có đọc được hồ sơ không. Rules chỉ kiểm tra hình dạng thẻ, nên quyền thật ở đây. */
export async function checkRecordAccess(record: ChatRecordRef): Promise<RecordAccess> {
  try {
    const snap = await getDoc(doc(db, record.collection, record.id));
    if (!snap.exists()) return { status: 'missing' };
    return { status: 'ok', data: snap.data() as Record<string, unknown> };
  } catch (err) {
    if (isPermissionError(err)) return { status: 'denied' };
    return { status: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}
