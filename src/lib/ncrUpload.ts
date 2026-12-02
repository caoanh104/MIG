import { ref, uploadBytesResumable } from 'firebase/storage';
import { auth, firebaseApp } from './firebase';
import { blobFailureMessage } from './blobFetchError';
import { getSupportStorage } from './supportStorage';
import { messageForGrantError, type UploadFileIntent } from '../support/uploadGrantClient';
import {
  ncrAttachmentIssue,
  ncrContentType,
  ncrFileKind,
  ncrStoragePathOk,
  type NcrDefectFile,
  type NcrFileKind
} from '../utils/ncrSupplement';

let emulatorConnected = false;

interface NcrGrantResult {
  mode: 'upload' | 'read';
  ncrId: string;
  entity: string;
  expiresAt: number;
  storagePrefix: string;
}

async function callGrant(payload: {
  ncrId: string;
  mode: 'upload' | 'read';
  files: UploadFileIntent[];
}): Promise<NcrGrantResult> {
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
  const call = httpsCallable<typeof payload, NcrGrantResult>(functions, 'grantNcrFile');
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

function leafFor(): string {
  const raw = `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.replace(/[^A-Za-z0-9_.-]/g, '');
  return raw.slice(0, 40);
}

export async function uploadNcrFiles(
  ncrId: string,
  files: File[],
  already: Array<{ kind?: string; contentType?: string }> = []
): Promise<NcrDefectFile[]> {
  const storage = getSupportStorage();
  if (!storage) throw new Error('Chưa cấu hình bucket lưu tệp.');
  const uid = auth.currentUser?.uid || '';
  if (!uid) throw new Error('Phiên đăng nhập chưa sẵn sàng. Hãy đăng nhập lại.');
  const counts = {
    images: already.filter((file) => (file.kind || ncrFileKind(file.contentType || '')) === 'image').length,
    pdfs: already.filter((file) => (file.kind || ncrFileKind(file.contentType || '')) === 'pdf').length
  };
  const planned: Array<{ file: File; leaf: string; contentType: string; kind: NcrFileKind }> = [];
  for (const file of files) {
    const issue = ncrAttachmentIssue(file, counts);
    if (issue) throw new Error(issue);
    const contentType = ncrContentType(file);
    const kind = ncrFileKind(contentType);
    if (!kind) throw new Error('Chỉ nhận ảnh (png, jpg, webp, heic) và PDF.');
    if (kind === 'image') counts.images += 1;
    else counts.pdfs += 1;
    planned.push({ file, leaf: leafFor(), contentType, kind });
  }
  const grant = await callGrant({
    ncrId,
    mode: 'upload',
    files: planned.map((item) => ({ leaf: item.leaf, contentType: item.contentType, size: item.file.size }))
  });
  const uploaded: NcrDefectFile[] = [];
  for (const item of planned) {
    const storagePath = `${grant.storagePrefix}${item.leaf}`;
    if (!ncrStoragePathOk(grant.entity, ncrId, storagePath)) {
      throw new Error('Đường dẫn lưu tệp không thuộc biên bản này.');
    }
    const fileRef = ref(storage, storagePath);
    await new Promise<void>((resolve, reject) => {
      const task = uploadBytesResumable(fileRef, item.file, {
        contentType: item.contentType,
        customMetadata: { uploaderUid: uid, entity: grant.entity, ncrId }
      });
      task.on('state_changed', () => undefined, reject, () => resolve());
    });
    uploaded.push({
      id: item.leaf,
      name: item.file.name,
      storagePath,
      contentType: item.contentType,
      size: item.file.size,
      kind: item.kind,
      uploadedAt: new Date().toISOString()
    });
  }
  return uploaded;
}

export async function ncrFileObjectUrl(
  entity: string,
  ncrId: string,
  storagePath: string
): Promise<string> {
  if (!ncrStoragePathOk(entity, ncrId, storagePath)) {
    throw new Error('Đường dẫn tệp không thuộc biên bản này.');
  }
  const storage = getSupportStorage();
  if (!storage) throw new Error('Chưa cấu hình bucket lưu tệp.');
  await callGrant({ ncrId, mode: 'read', files: [] });
  try {
    const { getBlob } = await import('firebase/storage');
    const blob = await getBlob(ref(storage, storagePath));
    return URL.createObjectURL(blob);
  } catch (error) {
    throw new Error(blobFailureMessage(error));
  }
}
