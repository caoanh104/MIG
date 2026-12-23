/**
 * Liên kết ký gửi khách đọc bản chụp hợp đồng. Hàm máy chủ refreshSigningSnapshot (functions/src/signingSnapshot.ts)
 * chép nội dung mới nhất vào mọi liên kết còn hiệu lực, kể cả liên kết đã gửi trước đó.
 * Trình duyệt chỉ gửi mã hợp đồng. Máy chủ chưa có hàm này thì chạy như trước: tự lưu bản chụp cho liên kết của phiên này.
 */
import type { ERPContract } from '../types/erp';
import { firebaseApp, saveSigningCapabilityToken } from './firebase';

interface RefreshResult {
  updated: number;
  /** Liên kết còn hiệu lực nhưng máy chủ không xác nhận được nguồn nên không chép. */
  skipped: number;
}

let emulatorConnected = false;

/** null: chưa làm mới được (máy chủ chưa có hàm, mất mạng, không có quyền). */
async function refreshSigningSnapshot(contractId: string): Promise<RefreshResult | null> {
  try {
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
    const call = httpsCallable<{ contractId: string }, RefreshResult>(functions, 'refreshSigningSnapshot', { timeout: 15000 });
    return (await call({ contractId })).data;
  } catch (error) {
    console.warn('Could not refresh signing links:', error);
    return null;
  }
}

const saveOwnLink = (token: string, contract: ERPContract) =>
  saveSigningCapabilityToken({ token, docId: contract.id, docType: 'contract', payload: contract });

/**
 * Sau khi lưu hợp đồng. Chỉ lập liên kết mới khi hợp đồng chưa có liên kết nào làm mới được,
 * vì lập mới sẽ thay mã ký và liên kết đã gửi khách không ký được nữa.
 * Trả false khi khách mở liên kết có thể chưa thấy nội dung vừa lưu.
 */
export async function refreshContractLinks(token: string, contract: ERPContract): Promise<boolean> {
  const result = await refreshSigningSnapshot(contract.id);
  if (result && result.updated > 0) return result.skipped === 0;
  const saved = await saveOwnLink(token, contract);
  return saved && !result?.skipped;
}

const shared = new Map<string, string>();

/** Khi lấy liên kết gửi khách: lưu liên kết của phiên này rồi làm mới. Trang ký gọi mỗi lần vẽ lại nên chỉ làm mới khi hợp đồng đổi. */
export async function shareContractLink(token: string, contract: ERPContract): Promise<void> {
  await saveOwnLink(token, contract);
  const version = String(contract.updatedAt || '');
  if (shared.get(contract.id) === version) return;
  shared.set(contract.id, version);
  // Chưa làm mới được thì lần lấy liên kết sau 30 giây sẽ thử lại.
  if (!(await refreshSigningSnapshot(contract.id))) setTimeout(() => shared.delete(contract.id), 30000);
}
