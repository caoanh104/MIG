// Tệp đính kèm nhắn tin: tải lên và mở qua URL ký sẵn do Cloud Function grantChatFile cấp.
// Storage rules chặn mọi đọc/ghi trực tiếp vào chat/**. Nguồn: docs/chat/HOP_DONG_CHUNG.md
import { firebaseApp } from '../lib/firebase';
import type { ChatAttachment } from './types';
import { callableErrorMessage } from './callableError';

export const CHAT_MAX_FILE_BYTES = 25 * 1024 * 1024;

type UploadGrant = {
  mode: 'upload';
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
  path: string;
  contentType: string;
  expiresAt: number;
};

type DownloadGrant = { mode: 'download'; url: string; path: string; expiresAt: number };

type GrantRequest =
  | { mode: 'upload'; roomId: string; messageId: string; name: string; size: number; contentType: string }
  | { mode: 'download'; roomId: string; messageId: string; path: string };

let emulatorConnected = false;

async function callGrant<T>(payload: GrantRequest): Promise<T> {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    emulatorConnected = true;
  }
  const call = httpsCallable<GrantRequest, T>(functions, 'grantChatFile');
  try {
    return (await call(payload)).data;
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    const message = callableErrorMessage(error);
    // Thông báo từ máy chủ đã là tiếng Việt; chỉ thay các lỗi chung.
    if (code.endsWith('unavailable') || code.endsWith('internal')) {
      throw new Error('Chưa kết nối được dịch vụ tệp nhắn tin. Thử lại sau.');
    }
    if (code.endsWith('unauthenticated')) throw new Error('Cần đăng nhập để gửi hoặc mở tệp.');
    throw new Error(message || 'Không cấp được quyền tệp.');
  }
}

/** Tách roomId, messageId từ `chat/{roomId}/{messageId}/{tên}`. */
function partsOf(path: string): { roomId: string; messageId: string } {
  const parts = path.split('/');
  if (parts.length !== 4 || parts[0] !== 'chat' || !parts[1] || !parts[2] || !parts[3]) {
    throw new Error('Đường dẫn tệp không hợp lệ.');
  }
  return { roomId: parts[1], messageId: parts[2] };
}

/**
 * Tải một tệp lên trước khi ghi tin nhắn. messageId là id tin sắp tạo
 * (ví dụ `doc(collection(db, 'chat_rooms', roomId, 'messages')).id`).
 * Trả về phần tử để đặt vào `attachments` của tin.
 */
export async function uploadChatFile(roomId: string, messageId: string, file: File): Promise<ChatAttachment> {
  if (file.size <= 0) throw new Error('Tệp đang trống.');
  if (file.size > CHAT_MAX_FILE_BYTES) throw new Error('Tệp vượt quá 25 MB.');
  const contentType = file.type || 'application/octet-stream';
  const grant = await callGrant<UploadGrant>({
    mode: 'upload',
    roomId,
    messageId,
    name: file.name,
    size: file.size,
    contentType,
  });
  let response: Response;
  try {
    response = await fetch(grant.url, { method: grant.method || 'PUT', headers: grant.headers, body: file });
  } catch {
    throw new Error('Không tải được tệp lên. Kiểm tra mạng hoặc cấu hình CORS của bucket.');
  }
  if (!response.ok) {
    throw new Error(response.status === 412
      ? 'Tệp trùng tên đã có trong tin này.'
      : `Không tải được tệp lên (mã ${response.status}).`);
  }
  return { path: grant.path, name: file.name, size: file.size, contentType: grant.contentType };
}

/**
 * Mở tệp đính kèm ở thẻ mới bằng URL ký 10 phút và trả URL đó.
 * Gọi trực tiếp trong sự kiện bấm: thẻ mới được mở ngay để trình duyệt không chặn cửa sổ bật lên.
 */
export async function openChatFile(path: string): Promise<string> {
  const { roomId, messageId } = partsOf(path);
  const win = typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null;
  try {
    const grant = await callGrant<DownloadGrant>({ mode: 'download', roomId, messageId, path });
    if (win) {
      win.opener = null;
      win.location.href = grant.url;
    } else if (typeof window !== 'undefined') {
      window.location.assign(grant.url);
    }
    return grant.url;
  } catch (error) {
    win?.close();
    throw error;
  }
}
