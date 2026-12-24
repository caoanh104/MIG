/**
 * Ghi erp_attendance qua hàm máy chủ writeAttendance (Mục 24). Rules không cho trình duyệt ghi trực tiếp nữa,
 * vì tổng rules sau biên dịch vượt giới hạn 256.000 byte của Google. Quyền xét ở functions/src/attendanceWrite.ts.
 */
import { firebaseApp, sanitizeDocId, sanitizeErpPayload } from './firebase';
import { callableErrorMessage } from '../chat/callableError';

export interface AttendanceWriteItem {
  doc: { id: string } & Record<string, unknown>;
  /** true như saveErpDocument (gộp), false như tx.set (ghi đè). */
  merge: boolean;
  /** updatedAt của bản đã đọc; '' nghĩa là lúc đọc tài liệu chưa có. Lệch thì máy chủ từ chối (aborted). */
  ifMatch?: string;
  /** true: làm sạch và đóng dấu updatedAt như saveErpDocument. false: gửi nguyên (như tx.set). */
  stamp?: boolean;
}

const CHUNK = 400;
let emulatorConnected = false;

function prepare(item: AttendanceWriteItem, nowIso: string) {
  const id = sanitizeDocId(item.doc.id);
  const body = item.stamp === false
    ? { ...item.doc, id }
    : { ...(sanitizeErpPayload({ ...item.doc, id }) as Record<string, unknown>), id, updatedAt: nowIso };
  const data = JSON.parse(JSON.stringify(body)) as Record<string, unknown>;
  return { id, data, merge: item.merge, ...(item.ifMatch !== undefined ? { ifMatch: item.ifMatch } : {}) };
}

/** Ghi một lô (≤ 400 thì nguyên tử). Lỗi giữ mã (permission-denied, aborted) để attendanceError dịch. */
export async function writeAttendanceDocs(items: AttendanceWriteItem[]): Promise<void> {
  if (!items.length) return;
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
  const call = httpsCallable<{ writes: ReturnType<typeof prepare>[] }, { saved: number }>(functions, 'writeAttendance');
  const nowIso = new Date().toISOString();
  for (let i = 0; i < items.length; i += CHUNK) {
    const writes = items.slice(i, i + CHUNK).map((item) => prepare(item, nowIso));
    try {
      await call({ writes });
    } catch (error) {
      const code = String((error as { code?: string }).code || '');
      if (code.endsWith('unavailable') || code.endsWith('internal') || code.endsWith('not-found')) {
        throw new Error('Chưa kết nối được dịch vụ chấm công. Thử lại sau.');
      }
      if (code.endsWith('permission-denied') || code.endsWith('aborted')) throw error;
      throw new Error(callableErrorMessage(error) || 'Không lưu được. Thử lại sau.');
    }
  }
}

export function isConflict(error: unknown): boolean {
  return String((error as { code?: string })?.code || '').endsWith('aborted');
}
