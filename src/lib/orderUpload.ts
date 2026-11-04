import { ref, uploadBytesResumable } from 'firebase/storage';
import { auth, firebaseApp } from './firebase';
import { getSupportStorage } from './supportStorage';
import { ORDER_ATTACHMENT_TYPES, ORDER_MAX_ATTACHMENT_BYTES, type OrderAttachment } from '../utils/orderFulfillment';
import { messageForGrantError, type UploadFileIntent } from '../support/uploadGrantClient';

let emulatorConnected = false;

type OrderCollection = 'erp_order_acceptance' | 'erp_order_lots' | 'erp_order_shipments';

async function callOrderGrant(payload: {
  recordId: string;
  collectionName: OrderCollection;
  mode: 'upload' | 'read';
  files: UploadFileIntent[];
}): Promise<{ recordId: string; entity: string; expiresAt: number; storagePrefix: string; collectionName: string }> {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    emulatorConnected = true;
  }
  const call = httpsCallable<
    { recordId: string; collectionName: string; mode: 'upload' | 'read'; files: UploadFileIntent[] },
    { recordId: string; entity: string; expiresAt: number; storagePrefix: string; collectionName: string }
  >(functions, 'grantOrderUpload');
  try {
    const response = await call(payload);
    if (!auth.currentUser) throw new Error('Phiên đăng nhập chưa sẵn sàng. Hãy đăng nhập lại.');
    await auth.currentUser.getIdToken(true);
    return response.data;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Phiên đăng nhập')) throw error;
    const code = String((error as { code?: string }).code || '');
    const message = error instanceof Error ? error.message : '';
    throw new Error(messageForGrantError(code, message));
  }
}

export function grantOrderUpload(
  recordId: string,
  collectionName: OrderCollection,
  files: UploadFileIntent[]
) {
  return callOrderGrant({ recordId, collectionName, mode: 'upload', files });
}

export function grantOrderRead(recordId: string, collectionName: OrderCollection) {
  return callOrderGrant({ recordId, collectionName, mode: 'read', files: [] });
}

function leafFor(file: File): string {
  const raw = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.replace(/[^A-Za-z0-9_.-]/g, '');
  return raw.padEnd(8, 'x').slice(0, 40);
}

export async function uploadOrderFile(
  recordId: string,
  collectionName: 'erp_order_acceptance' | 'erp_order_lots' | 'erp_order_shipments',
  file: File
): Promise<OrderAttachment> {
  const storage = getSupportStorage();
  if (!storage) throw new Error('Chưa cấu hình bucket lưu tệp.');
  const uid = auth.currentUser?.uid || '';
  if (!uid) throw new Error('Phiên đăng nhập chưa sẵn sàng. Hãy đăng nhập lại.');
  const contentType = file.type || '';
  if (!ORDER_ATTACHMENT_TYPES.includes(contentType as (typeof ORDER_ATTACHMENT_TYPES)[number])) {
    throw new Error('Chỉ nhận ảnh, PDF, Word hoặc Excel.');
  }
  if (file.size <= 0 || file.size >= ORDER_MAX_ATTACHMENT_BYTES) throw new Error('Tệp trống hoặc vượt quá 30 MB.');
  const leaf = leafFor(file);
  const grant = await grantOrderUpload(recordId, collectionName, [{ leaf, contentType, size: file.size }]);
  const storagePath = `${grant.storagePrefix}${leaf}`;
  const fileRef = ref(storage, storagePath);
  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(fileRef, file, {
      contentType,
      customMetadata: { uploaderUid: uid, recordId, entity: grant.entity, collection: collectionName }
    });
    task.on('state_changed', () => undefined, reject, () => resolve());
  });
  return { name: file.name, storagePath, contentType, size: file.size };
}
