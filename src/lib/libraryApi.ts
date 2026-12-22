// Thư viện tài liệu chung (Văn thư & Lưu trữ, đợt 1): đọc danh sách và tải lên / mở tệp.
// Tệp nằm ở library/** trên bucket mig-enterprise-support; Storage rules chặn đọc/ghi trực tiếp,
// mọi lần tải lên và mở đều qua URL ký 10 phút do Cloud Function grantLibraryFile cấp.
import { collection, doc, limit, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { db, firebaseApp } from './firebase';
import { callableErrorMessage } from '../chat/callableError';
import { LIBRARY_COLLECTION, LIBRARY_MAX_BYTES, libraryQueries, type LibraryFile, type LibraryUser } from '../utils/library';

/** Theo dõi mọi tài liệu người dùng được xem: gộp các truy vấn mà rules chứng minh được. */
export function subscribeLibrary(
  user: LibraryUser | null | undefined,
  uid: string,
  onData: (files: LibraryFile[]) => void,
  onError: (message: string) => void,
): () => void {
  const plans = libraryQueries(user, uid);
  if (!plans.length) {
    onData([]);
    return () => undefined;
  }
  const buckets: Array<Map<string, LibraryFile>> = plans.map(() => new Map());
  const emit = () => {
    const merged = new Map<string, LibraryFile>();
    buckets.forEach((b) => b.forEach((v, k) => merged.set(k, v)));
    onData(Array.from(merged.values()));
  };
  const stops = plans.map((plan, i) => {
    const q = query(
      collection(db, LIBRARY_COLLECTION),
      ...plan.equals.map((c) => where(c.field, '==', c.value)),
      ...(plan.arrayContains ? [where(plan.arrayContains.field, 'array-contains', plan.arrayContains.value)] : []),
      limit(500),
    );
    return onSnapshot(q, (snap) => {
      const next = new Map<string, LibraryFile>();
      snap.forEach((d) => next.set(d.id, d.data() as LibraryFile));
      buckets[i] = next;
      emit();
    }, (error) => {
      console.warn('Thư viện tài liệu: truy vấn bị từ chối', plan, error);
      onError('Không tải được một phần thư viện tài liệu. Thử tải lại trang.');
    });
  });
  return () => stops.forEach((stop) => stop());
}

export async function saveLibraryFile(file: LibraryFile): Promise<void> {
  await setDoc(doc(db, LIBRARY_COLLECTION, file.id), file);
}

type UploadGrant = { mode: 'upload'; url: string; method: 'PUT'; headers: Record<string, string>; path: string; contentType: string };
type DownloadGrant = { mode: 'download'; url: string; path: string };
type GrantRequest =
  | { mode: 'upload'; fileId: string; entity: string; ownerDept: string; rev: number; name: string; size: number; contentType: string }
  | { mode: 'download'; fileId: string; path: string; capabilityId?: string };

let emulatorConnected = false;

async function callGrant<T>(payload: GrantRequest): Promise<T> {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    emulatorConnected = true;
  }
  const call = httpsCallable<GrantRequest, T>(functions, 'grantLibraryFile');
  try {
    return (await call(payload)).data;
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    if (code.endsWith('unavailable') || code.endsWith('internal')) {
      throw new Error('Chưa kết nối được dịch vụ tệp của thư viện. Thử lại sau.');
    }
    if (code.endsWith('unauthenticated')) throw new Error('Cần đăng nhập để mở hoặc tải tệp.');
    throw new Error(callableErrorMessage(error) || 'Không cấp được quyền tệp.');
  }
}

/** Tải tệp lên trước, rồi mới ghi hồ sơ. Trả đường dẫn và loại tệp để ghi vào phiên bản. */
export async function uploadLibraryFile(
  target: { fileId: string; entity: string; ownerDept: string; rev: number },
  file: File,
): Promise<{ path: string; contentType: string }> {
  if (file.size <= 0) throw new Error('Tệp đang trống.');
  if (file.size > LIBRARY_MAX_BYTES) throw new Error('Tệp vượt quá 25 MB.');
  const grant = await callGrant<UploadGrant>({
    mode: 'upload',
    ...target,
    name: file.name,
    size: file.size,
    contentType: file.type || 'application/octet-stream',
  });
  let response: Response;
  try {
    response = await fetch(grant.url, { method: grant.method || 'PUT', headers: grant.headers, body: file });
  } catch {
    throw new Error('Không tải được tệp lên. Kiểm tra mạng rồi thử lại.');
  }
  if (!response.ok) {
    throw new Error(response.status === 412
      ? 'Phiên bản này đã có tệp. Tải lại trang rồi thử lại.'
      : `Không tải được tệp lên (mã ${response.status}).`);
  }
  return { path: grant.path, contentType: grant.contentType };
}

/**
 * Mở tệp ở thẻ mới. Gọi ngay trong sự kiện bấm để trình duyệt không chặn cửa sổ bật lên.
 * capabilityId: mở bản scan từ hồ sơ năng lực (phân hệ 18), máy chủ xét thêm người kiêm nhiệm Văn phòng.
 */
export async function openLibraryFile(fileId: string, path: string, capabilityId?: string): Promise<void> {
  const win = typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null;
  try {
    const grant = await callGrant<DownloadGrant>({ mode: 'download', fileId, path, ...(capabilityId ? { capabilityId } : {}) });
    if (win) {
      win.opener = null;
      win.location.href = grant.url;
    } else if (typeof window !== 'undefined') {
      window.location.assign(grant.url);
    }
  } catch (error) {
    win?.close();
    throw error;
  }
}
