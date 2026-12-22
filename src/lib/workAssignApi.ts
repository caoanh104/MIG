/**
 * Giao việc (phân hệ 23): đọc erp_projects có assigned = true, ghi qua hàm máy chủ writeWorkAssign.
 * Thông báo đi theo cơ chế lịch họp đang có: mục Thông báo ở phân hệ 27 và tin chat riêng.
 */
import { collection, FieldPath, getDocs, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db, firebaseApp } from './firebase';
import { callableErrorMessage } from '../chat/callableError';
import { sendMeetingNotices } from './meetingNotifySend';
import { OFFICE_COLLECTION, type OfficeActor } from '../utils/officeAdmin';
import { assignQueries, normalizeTask, type Actor, type AssignedTask } from '../utils/workAssign';

export const ASSIGN_LIMIT = 500;
let emulatorConnected = false;

export function subscribeAssigned(
  me: Actor,
  open: boolean,
  onData: (rows: AssignedTask[], capped: boolean) => void,
  onError: (message: string) => void,
): () => void {
  const plans = assignQueries(me, open);
  const pages = plans.map(() => new Map<string, AssignedTask>());
  const ready = plans.map(() => false);
  const stops = plans.map((plan, i) => onSnapshot(
    query(collection(db, 'erp_projects'), ...plan.map((c) => where(new FieldPath(...c.path), '==', c.value)), limit(ASSIGN_LIMIT)),
    (snap) => {
      pages[i] = new Map(snap.docs.map((d) => [d.id, normalizeTask({ ...d.data(), id: d.id })]));
      ready[i] = true;
      if (!ready.every(Boolean)) return;
      const all = new Map<string, AssignedTask>();
      pages.forEach((page) => page.forEach((row, id) => all.set(id, row)));
      onData([...all.values()], pages.some((page) => page.size >= ASSIGN_LIMIT));
    },
    (error) => {
      console.warn('Giao việc: truy vấn bị từ chối', plan, error);
      onError('Không tải được danh sách việc. Thử tải lại trang.');
    },
  ));
  return () => stops.forEach((stop) => stop());
}

/** Tên các cuộc họp gần đây của mình, để gợi ý khi ghi nguồn việc. Không đọc được thì để trống. */
export async function recentMeetingNames(uid: string): Promise<string[]> {
  if (!uid) return [];
  const pages = await Promise.all([where('ownerUid', '==', uid), where('participantUids', 'array-contains', uid)].map((part) =>
    getDocs(query(collection(db, OFFICE_COLLECTION), part, orderBy('updatedAt', 'desc'), limit(40))).then((s) => s.docs.map((d) => d.data())).catch(() => [])));
  const names = pages.flat()
    .filter((d) => d.kind === 'MEETING' && d.status !== 'CANCELLED' && typeof d.title === 'string')
    .sort((a, b) => String(b.startsAt || '').localeCompare(String(a.startsAt || '')))
    .map((d) => `${d.title} (${String(d.startsAt || '').slice(0, 10).split('-').reverse().join('/')})`);
  return [...new Set(names)].slice(0, 20);
}

interface ServerNotice { uids: string[]; title: string; text: string }

async function call(payload: Record<string, unknown>): Promise<{ notices: ServerNotice[]; skipped: string[] }> {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    try {
      connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    } catch {
      // Đã nối emulator ở module khác.
    }
    emulatorConnected = true;
  }
  try {
    const result = await httpsCallable<Record<string, unknown>, { saved: number; notices: ServerNotice[]; skipped?: string[] }>(functions, 'writeWorkAssign')(payload);
    return { notices: result.data.notices || [], skipped: result.data.skipped || [] };
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    const known = ['permission-denied', 'invalid-argument', 'failed-precondition'].some((c) => code.endsWith(c));
    const message = callableErrorMessage(error);
    if (known && message) throw new Error(message);
    if (code.endsWith('not-found') && /việc|cuộc họp/.test(message)) throw new Error(message);
    throw new Error('Chưa kết nối được dịch vụ giao việc. Thử lại sau ít phút.');
  }
}

/** Gửi thao tác lên máy chủ, xong thì báo cho người liên quan. Lỗi gửi tin không làm hỏng việc đã lưu. */
export async function writeAssign(actor: OfficeActor, payload: Record<string, unknown>): Promise<string[]> {
  const { notices, skipped } = await call(payload);
  if (!notices.length) return skipped;
  const entity = actor.entity === 'MVN' || actor.entity === 'MSG' ? actor.entity : 'MIG';
  void sendMeetingNotices(actor, { id: String(payload.id || payload.meetingId || payload.batchId || 'giao-viec'), entity, startsAt: '', endsAt: '' },
    // confidential: chỉ người nhận, người gửi và Ban TGĐ đọc được bản ghi thông báo.
    notices.map((n) => ({ kind: 'INVITE' as const, uids: n.uids, title: n.title, body: n.text, chat: n.text, confidential: true })),
  ).catch((error) => console.warn('Không gửi được thông báo giao việc', error));
  return skipped;
}

/**
 * Sau khi lưu biên bản: đưa các kết luận vào danh sách Giao việc và báo người nhận. Biên bản đã lưu nên lỗi không ném ra.
 * Trả về câu nhắc khi chưa giao được hết, '' nếu mọi việc đã giao.
 */
export async function adoptMeetingTasks(actor: OfficeActor, meetingId: string, newTaskIds: string[]): Promise<string> {
  try {
    const skipped = await writeAssign(actor, { action: 'adoptMeeting', meetingId, newTaskIds });
    return skipped.length ? `Đã lưu biên bản. Chưa giao chính thức được cho: ${skipped.join(', ')}. Trưởng phòng của người nhận, chủ trì là trưởng phòng hoặc Ban Tổng Giám đốc vào Mục 23, thẻ Giao việc, bấm Giao chính thức.` : '';
  } catch (error) {
    console.warn('Chưa đưa được việc từ biên bản vào danh sách Giao việc', error);
    return 'Đã lưu biên bản, nhưng chưa giao chính thức và chưa báo được người nhận. Ít phút nữa mở lại biên bản và bấm lưu lần nữa.';
  }
}

/** Trưởng phòng, Ban TGĐ bấm giao ngay trên biên bản họp. Máy chủ từ chối thì ném lỗi có lý do. */
export async function formalizeMeetingTask(actor: OfficeActor, taskId: string): Promise<void> {
  await writeAssign(actor, { action: 'adopt', id: taskId });
}

// ---- Mở thẳng thẻ Giao việc từ màn hình khác ----
const INTENT_KEY = 'mig.giaoViec.mo';
export type AssignIntent = 'list' | 'new';

export function requestAssignTab(intent: AssignIntent): void {
  try { sessionStorage.setItem(INTENT_KEY, intent); } catch { /* trình duyệt chặn lưu: vẫn mở phân hệ */ }
}
export function peekAssignIntent(): AssignIntent | '' {
  try {
    const v = sessionStorage.getItem(INTENT_KEY);
    return v === 'new' || v === 'list' ? v : '';
  } catch { return ''; }
}
export function clearAssignIntent(): void {
  try { sessionStorage.removeItem(INTENT_KEY); } catch { /* bỏ qua */ }
}
