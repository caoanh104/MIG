// Lưu đồ bước II: danh bạ nhà cung cấp (erp_suppliers) và tệp báo giá nhà cung cấp gắn với cơ hội.
// Tệp nằm ở squote/{entity}/{leadId}/... trên bucket mig-enterprise-support; Storage rules chặn
// đọc/ghi trực tiếp, mọi lần tải lên và mở đều qua URL ký 10 phút do grantSupplierQuoteFile cấp.
import { auth, firebaseApp, saveErpDocument, subscribeErpCollection } from './firebase';
import { callableErrorMessage } from '../chat/callableError';
import type { ERPSupplier, SupplierQuoteFile } from '../types/erp';
import { SUPPLIER_COLLECTION, SUPPLIER_FILE_MAX_BYTES } from '../utils/supplierQuotes';

export function subscribeSuppliers(
  scope: string | null,
  onData: (items: ERPSupplier[]) => void,
  onError?: () => void
): () => void {
  return subscribeErpCollection<ERPSupplier>(
    SUPPLIER_COLLECTION,
    onData,
    500,
    onError,
    scope ? [{ field: 'entity', value: scope }] : []
  );
}

export async function saveSupplier(supplier: ERPSupplier): Promise<void> {
  await saveErpDocument(SUPPLIER_COLLECTION, supplier);
}

type UploadGrant = { mode: 'upload'; url: string; method: 'PUT'; headers: Record<string, string>; path: string; contentType: string };
type DownloadGrant = { mode: 'download'; url: string; path: string };
type GrantRequest =
  | { mode: 'upload'; leadId: string; nonce: string; name: string; size: number; contentType: string }
  | { mode: 'download'; leadId: string; path: string };

let emulatorConnected = false;

async function callGrant<T>(payload: GrantRequest): Promise<T> {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    emulatorConnected = true;
  }
  const call = httpsCallable<GrantRequest, T>(functions, 'grantSupplierQuoteFile');
  try {
    return (await call(payload)).data;
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    if (code.endsWith('unavailable') || code.endsWith('internal')) {
      throw new Error('Chưa kết nối được dịch vụ tệp báo giá. Thử lại sau, hoặc nhờ quản trị triển khai hàm grantSupplierQuoteFile.');
    }
    if (code.endsWith('unauthenticated')) throw new Error('Cần đăng nhập để mở hoặc tải tệp.');
    throw new Error(callableErrorMessage(error) || 'Không cấp được quyền tệp báo giá.');
  }
}

function nonce(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-z0-9]/g, '').slice(0, 24).padEnd(8, '0');
}

/** Tải tệp báo giá lên trước, rồi mới ghi vào dòng báo giá đầu vào của cơ hội. */
export async function uploadSupplierQuoteFile(leadId: string, file: File): Promise<SupplierQuoteFile> {
  if (file.size <= 0) throw new Error('Tệp đang trống.');
  if (file.size > SUPPLIER_FILE_MAX_BYTES) throw new Error('Tệp báo giá vượt quá 20 MB.');
  const grant = await callGrant<UploadGrant>({
    mode: 'upload',
    leadId,
    nonce: nonce(),
    name: file.name,
    size: file.size,
    contentType: file.type || 'application/octet-stream'
  });
  let response: Response;
  try {
    response = await fetch(grant.url, { method: grant.method || 'PUT', headers: grant.headers, body: file });
  } catch {
    throw new Error('Không tải được tệp lên. Kiểm tra mạng rồi thử lại.');
  }
  if (!response.ok) throw new Error(`Không tải được tệp lên (mã ${response.status}).`);
  return {
    path: grant.path,
    name: file.name.slice(0, 200),
    size: file.size,
    contentType: grant.contentType,
    uploadedAt: new Date().toISOString(),
    uploadedByUid: auth.currentUser?.uid || ''
  };
}

/** Mở tệp ở thẻ mới. Gọi ngay trong sự kiện bấm để trình duyệt không chặn cửa sổ bật lên. */
export async function openSupplierQuoteFile(leadId: string, path: string): Promise<void> {
  const win = typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null;
  try {
    const grant = await callGrant<DownloadGrant>({ mode: 'download', leadId, path });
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
