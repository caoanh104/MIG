/**
 * Tệp kết quả của việc được giao: tải lên và mở qua URL ký 10 phút do hàm grantAssignFile cấp.
 */
import { firebaseApp } from './firebase';
import { callableErrorMessage } from '../chat/callableError';
import { assignFileIssue } from '../../functions/src/workAssignFiles';

export { ASSIGN_FILES_PER_SEND, ASSIGN_FILES_PER_TASK, assignFileIssue, type AssignFile } from '../../functions/src/workAssignFiles';

export interface SentFile { path: string; name: string }
interface UploadGrant { url: string; method: string; headers: Record<string, string>; path: string }

let emulatorConnected = false;

async function grant<T>(payload: Record<string, unknown>): Promise<T> {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    try { connectFunctionsEmulator(functions, '127.0.0.1', 5001); } catch { /* đã nối ở module khác */ }
    emulatorConnected = true;
  }
  try {
    return (await httpsCallable<Record<string, unknown>, T>(functions, 'grantAssignFile')(payload)).data;
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    const message = callableErrorMessage(error);
    const known = ['permission-denied', 'invalid-argument', 'failed-precondition'].some((c) => code.endsWith(c)) || (code.endsWith('not-found') && /[Vv]iệc|[Tt]ệp/.test(message));
    throw new Error(known && message ? message : 'Chưa kết nối được dịch vụ tệp. Thử lại sau ít phút.');
  }
}

/** Trình duyệt không đoán được loại một số tệp (dwg, step, zip): để loại chung. */
const typeOf = (file: File) => file.type || 'application/octet-stream';

export function fileIssue(file: File): string {
  const issue = assignFileIssue(file.name, file.size, typeOf(file));
  return issue ? `${file.name}: ${issue}` : '';
}

export async function uploadAssignFile(taskId: string, file: File): Promise<SentFile> {
  const g = await grant<UploadGrant>({ mode: 'upload', id: taskId, name: file.name, size: file.size, contentType: typeOf(file) });
  const response = await fetch(g.url, { method: g.method || 'PUT', headers: g.headers, body: file })
    .catch(() => { throw new Error(`Không tải được "${file.name}" lên. Kiểm tra mạng rồi bấm gửi lại.`); });
  if (!response.ok) throw new Error(`Không tải được "${file.name}" lên (mã ${response.status}). Bấm gửi lại.`);
  return { path: g.path, name: file.name };
}

/** Mở tệp ở thẻ mới. Gọi ngay trong sự kiện bấm để trình duyệt không chặn cửa sổ. */
export async function openAssignFile(taskId: string, path: string): Promise<void> {
  const win = window.open('about:blank', '_blank');
  try {
    const g = await grant<{ url: string }>({ mode: 'download', id: taskId, path });
    if (win) { win.opener = null; win.location.href = g.url; } else window.location.assign(g.url);
  } catch (error) {
    win?.close();
    throw error;
  }
}
