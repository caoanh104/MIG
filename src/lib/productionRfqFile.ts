import { ref, uploadBytesResumable } from 'firebase/storage';
import { auth, firebaseApp } from './firebase';
import { blobUrlFor, getSupportStorage } from './supportStorage';
import { messageForGrantError, type UploadFileIntent } from '../support/uploadGrantClient';
import {
  productionRfqContentType,
  productionRfqFileIssue,
  productionRfqFileName,
  productionRfqFiles,
  productionRfqLeaf,
  productionRfqOpensInline,
  RFQ_MAX_FILES,
  type ProductionRfqAttachment,
} from '../utils/productionRfqFile';

let emulatorConnected = false;

async function callGrant(payload: {
  leadId: string;
  mode: 'upload' | 'read';
  files: UploadFileIntent[];
}): Promise<{ leadId: string; entity: string; expiresAt: number; storagePrefix: string; mode: string }> {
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
    { leadId: string; entity: string; expiresAt: number; storagePrefix: string; mode: string }
  >(functions, 'grantProductionRfqFile');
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

export async function uploadProductionRfqFiles(
  leadId: string,
  files: File[],
  already: number
): Promise<ProductionRfqAttachment[]> {
  const storage = getSupportStorage();
  if (!storage) throw new Error('Chưa cấu hình bucket lưu tệp.');
  const uid = auth.currentUser?.uid || '';
  if (!uid) throw new Error('Phiên đăng nhập chưa sẵn sàng. Hãy đăng nhập lại.');
  if (already + files.length > RFQ_MAX_FILES) {
    throw new Error(`Mỗi yêu cầu tối đa ${RFQ_MAX_FILES} tệp.`);
  }
  const planned: Array<{ file: File; leaf: string; contentType: string }> = [];
  for (const file of files) {
    const issue = productionRfqFileIssue(file);
    if (issue) throw new Error(issue);
    planned.push({ file, leaf: productionRfqLeaf(file.name), contentType: productionRfqContentType(file.name) });
  }
  const grant = await callGrant({
    leadId,
    mode: 'upload',
    files: planned.map((item) => ({ leaf: item.leaf, contentType: item.contentType, size: item.file.size })),
  });
  const expectedPrefix = `mig-rfq/${grant.entity}/${leadId}/${uid}/`;
  if (grant.storagePrefix !== expectedPrefix) throw new Error('Đường dẫn tải tệp không hợp lệ.');
  const uploaded: ProductionRfqAttachment[] = [];
  for (const item of planned) {
    const storagePath = `${grant.storagePrefix}${item.leaf}`;
    const fileRef = ref(storage, storagePath);
    await new Promise<void>((resolve, reject) => {
      const task = uploadBytesResumable(fileRef, item.file, {
        contentType: item.contentType,
        customMetadata: { uploaderUid: uid, leadId, entity: grant.entity },
      });
      task.on('state_changed', () => undefined, reject, () => resolve());
    });
    uploaded.push({
      name: productionRfqFileName(item.file.name),
      storagePath,
      contentType: item.contentType,
      size: item.file.size,
      uploaderUid: uid,
    });
  }
  return uploaded;
}

export async function openProductionRfqFile(
  leadId: string,
  file: ProductionRfqAttachment,
  download: boolean,
  popup: Window | null
): Promise<void> {
  const found = productionRfqFiles({ id: leadId, productionRfqFiles: [file] })[0];
  if (!found) throw new Error('Đường dẫn tệp không hợp lệ.');
  await callGrant({ leadId, mode: 'read', files: [] });
  const url = await blobUrlFor(found.storagePath);
  if (download || !productionRfqOpensInline(found.contentType)) {
    popup?.close();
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
