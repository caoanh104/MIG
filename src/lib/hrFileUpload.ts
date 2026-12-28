import { collection, deleteDoc, doc, getDocs, limit, query, setDoc, where } from 'firebase/firestore';
import { ref, uploadBytesResumable } from 'firebase/storage';
import { auth, db, firebaseApp, sanitizeDocId } from './firebase';
import { blobFailureMessage } from './blobFetchError';
import { getSupportStorage } from './supportStorage';
import { messageForGrantError, type UploadFileIntent } from '../support/uploadGrantClient';
import {
  HR_FILE_COLLECTION,
  HR_FILE_MAX_PER_EMPLOYEE,
  coerceHrFile,
  hrFileContentType,
  hrFileIssue,
  hrStoragePathOk,
  type HrEmployeeFile,
  type HrFileKind,
} from '../utils/hrEmployeeFiles';

let emulatorConnected = false;

interface HrGrantResult {
  mode: 'upload' | 'read';
  employeeId: string;
  entity: string;
  expiresAt: number;
  storagePrefix: string;
}

async function callGrant(payload: {
  employeeId: string;
  mode: 'upload' | 'read';
  files: UploadFileIntent[];
}): Promise<HrGrantResult> {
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
  const call = httpsCallable<typeof payload, HrGrantResult>(functions, 'grantHrFile');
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
  const raw = `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.replace(/[^A-Za-z0-9_.-]/g, '');
  return raw.slice(0, 40);
}

export async function listHrEmployeeFiles(employeeId: string, entity: string): Promise<HrEmployeeFile[]> {
  const snap = await getDocs(
    query(
      collection(db, HR_FILE_COLLECTION),
      where('employeeId', '==', employeeId),
      where('entity', '==', entity),
      limit(HR_FILE_MAX_PER_EMPLOYEE)
    )
  );
  return snap.docs.map((item) => coerceHrFile({ id: item.id, ...item.data() })).filter((item): item is HrEmployeeFile => !!item);
}

export async function uploadHrEmployeeFiles(
  employeeId: string,
  entity: 'MIG' | 'MVN' | 'MSG',
  kind: HrFileKind,
  files: File[],
  already: number
): Promise<HrEmployeeFile[]> {
  const storage = getSupportStorage();
  if (!storage) throw new Error('Chưa cấu hình bucket lưu tệp.');
  const uid = auth.currentUser?.uid || '';
  if (!uid) throw new Error('Phiên đăng nhập chưa sẵn sàng. Hãy đăng nhập lại.');
  if (already + files.length > HR_FILE_MAX_PER_EMPLOYEE) {
    throw new Error(`Mỗi hồ sơ tối đa ${HR_FILE_MAX_PER_EMPLOYEE} tệp.`);
  }
  const planned: Array<{ file: File; leaf: string; contentType: string }> = [];
  for (const file of files) {
    const issue = hrFileIssue(file);
    if (issue) throw new Error(issue);
    planned.push({ file, leaf: leafFor(), contentType: hrFileContentType(file) });
  }
  const grant = await callGrant({
    employeeId,
    mode: 'upload',
    files: planned.map((item) => ({ leaf: item.leaf, contentType: item.contentType, size: item.file.size })),
  });
  const uploaded: HrEmployeeFile[] = [];
  const failed: string[] = [];
  for (const item of planned) {
    try {
      const storagePath = `${grant.storagePrefix}${item.leaf}`;
      if (!hrStoragePathOk(grant.entity, employeeId, storagePath)) {
        throw new Error('Đường dẫn lưu tệp không thuộc hồ sơ này.');
      }
      const fileRef = ref(storage, storagePath);
      await new Promise<void>((resolve, reject) => {
        const task = uploadBytesResumable(fileRef, item.file, {
          contentType: item.contentType,
          customMetadata: { uploaderUid: uid, entity: grant.entity, employeeId },
        });
        task.on('state_changed', () => undefined, reject, () => resolve());
      });
      const record: HrEmployeeFile = {
        id: sanitizeDocId(item.leaf),
        employeeId,
        entity,
        kind,
        name: item.file.name.slice(0, 200),
        storagePath,
        contentType: item.contentType,
        size: item.file.size,
        uploadedAt: new Date().toISOString(),
        uploadedByUid: uid,
      };
      await setDoc(doc(db, HR_FILE_COLLECTION, record.id), record);
      uploaded.push(record);
    } catch (error) {
      failed.push(item.file.name || item.leaf);
      if (uploaded.length === 0 && failed.length === planned.length && planned.length === 1) {
        throw error instanceof Error ? error : new Error('Không tải được tệp lên.');
      }
    }
  }
  if (failed.length > 0) {
    const saved = uploaded.length > 0 ? ` Đã lưu ${uploaded.length} tệp trước đó.` : '';
    throw new Error(`Không tải được: ${failed.join(', ')}.${saved}`);
  }
  return uploaded;
}

export async function hrFileObjectUrl(file: HrEmployeeFile): Promise<string> {
  if (!hrStoragePathOk(file.entity, file.employeeId, file.storagePath)) {
    throw new Error('Đường dẫn tệp không thuộc hồ sơ này.');
  }
  const storage = getSupportStorage();
  if (!storage) throw new Error('Chưa cấu hình bucket lưu tệp.');
  await callGrant({ employeeId: file.employeeId, mode: 'read', files: [] });
  try {
    const { getBlob } = await import('firebase/storage');
    const blob = await getBlob(ref(storage, file.storagePath));
    return URL.createObjectURL(blob);
  } catch (error) {
    throw new Error(blobFailureMessage(error));
  }
}

export async function removeHrEmployeeFile(file: HrEmployeeFile): Promise<void> {
  await deleteDoc(doc(db, HR_FILE_COLLECTION, sanitizeDocId(file.id)));
}
