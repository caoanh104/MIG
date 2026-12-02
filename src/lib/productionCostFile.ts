import { ref, uploadBytesResumable } from 'firebase/storage';
import { auth, firebaseApp } from './firebase';
import { blobUrlFor, getSupportStorage } from './supportStorage';
import { messageForGrantError, type UploadFileIntent } from '../support/uploadGrantClient';
import {
  PCOST_XLSX_TYPE,
  productionCostExcel,
  productionCostFileIssue,
  productionCostFileName,
  productionCostLeaf,
  type ProductionCostAttachment,
} from '../utils/productionCostFile';

let emulatorConnected = false;

async function callGrant(payload: {
  recordId: string;
  mode: 'upload' | 'read';
  files: UploadFileIntent[];
}): Promise<{ recordId: string; entity: string; expiresAt: number; storagePrefix: string; mode: string }> {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    try {
      connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (!/already/i.test(message)) throw error;
    }
    emulatorConnected = true;
  }
  const call = httpsCallable<
    typeof payload,
    { recordId: string; entity: string; expiresAt: number; storagePrefix: string; mode: string }
  >(functions, 'grantProductionCostFile');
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

export function grantProductionCostRead(recordId: string) {
  return callGrant({ recordId, mode: 'read', files: [] });
}

export async function uploadProductionCostFile(recordId: string, file: File): Promise<ProductionCostAttachment> {
  const issue = productionCostFileIssue(file);
  if (issue) throw new Error(issue);
  const storage = getSupportStorage();
  if (!storage) throw new Error('Chưa cấu hình bucket lưu tệp.');
  const uid = auth.currentUser?.uid || '';
  if (!uid) throw new Error('Phiên đăng nhập chưa sẵn sàng. Hãy đăng nhập lại.');
  const leaf = productionCostLeaf();
  const contentType = PCOST_XLSX_TYPE;
  const grant = await callGrant({
    recordId,
    mode: 'upload',
    files: [{ leaf, contentType, size: file.size }],
  });
  const expectedPrefix = `mig-pcost/${grant.entity}/${recordId}/${uid}/`;
  if (grant.storagePrefix !== expectedPrefix) throw new Error('Đường dẫn tải tệp không hợp lệ.');
  const storagePath = `${grant.storagePrefix}${leaf}`;
  const fileRef = ref(storage, storagePath);
  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(fileRef, file, {
      contentType,
      customMetadata: { uploaderUid: uid, recordId, entity: grant.entity },
    });
    task.on('state_changed', () => undefined, reject, () => resolve());
  });
  return {
    name: productionCostFileName(file.name),
    storagePath,
    contentType,
    size: file.size,
    uploaderUid: uid,
  };
}

/** Xin claim đọc mỗi lần mở, rồi lấy blob. Không giữ URL dài hạn. */
export async function openProductionCostExcel(
  recordId: string,
  file: ProductionCostAttachment,
  download: boolean,
  popup: Window | null
): Promise<void> {
  const found = productionCostExcel({ id: recordId, attachments: [file] });
  if (!found) throw new Error('Đường dẫn tệp không hợp lệ.');
  await grantProductionCostRead(recordId);
  const url = await blobUrlFor(found.storagePath);
  if (download) {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = found.name;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } else if (popup) {
    popup.location.href = url;
  } else {
    window.location.assign(url);
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 120000);
}
