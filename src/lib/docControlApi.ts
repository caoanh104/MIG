import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { getBlob, ref, uploadBytesResumable } from 'firebase/storage';
import { auth, db, firebaseApp } from './firebase';
import { blobFailureMessage } from './blobFetchError';
import { getSupportStorage } from './supportStorage';
import { messageForGrantError, type UploadFileIntent } from '../support/uploadGrantClient';
import {
  contentTypeForName,
  docFileIssue,
  docStorageLeaf,
  DOC_MAX_FILES_PER_REVISION,
} from '../utils/docFileTypes';
import type { DocFileRef, DocLinks, DocRevisionRecord } from '../utils/docControl';
import { buildLinkKeys } from '../utils/docControl';

let emulatorConnected = false;

export interface DocGrantResult {
  mode: 'upload' | 'read';
  entity: string;
  docId: string;
  revisionId: string;
  expiresAt: number;
  storagePrefix: string;
}

async function callDoc<T>(name: string, data: Record<string, unknown>): Promise<T> {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    emulatorConnected = true;
  }
  const call = httpsCallable<Record<string, unknown>, T>(functions, name);
  try {
    const response = await call(data);
    return response.data;
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    const message = error instanceof Error ? error.message : '';
    throw new Error(messageForGrantError(code, message));
  }
}

export function grantDocFile(revisionId: string, mode: 'upload' | 'read', files: UploadFileIntent[]) {
  return callDoc<DocGrantResult>('grantDocFile', { revisionId, mode, files });
}

export function submitDocRevision(revisionId: string, target: 'TRIAL' | 'RELEASED', effectiveFrom?: string) {
  return callDoc<{ approvalId: string; directTrial: boolean }>('submitDocRevision', { revisionId, target, effectiveFrom });
}

export function decideDocApproval(approvalId: string, decision: 'approve' | 'reject', reason?: string) {
  return callDoc<{ status: string; approvalState: string }>('decideDocApproval', { approvalId, decision, reason });
}

export function obsoleteDocRevision(revisionId: string, reason: string) {
  return callDoc<{ status: string }>('obsoleteDocRevision', { revisionId, reason });
}

async function refreshToken() {
  if (!auth.currentUser) throw new Error('Phiên đăng nhập chưa sẵn sàng. Hãy đăng nhập lại.');
  await auth.currentUser.getIdToken(true);
}

export async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function uploadDocFile(
  revision: Pick<DocRevisionRecord, 'id' | 'entity' | 'docId' | 'files'>,
  file: File,
  onProgress?: (ratio: number) => void
): Promise<DocFileRef> {
  const issue = docFileIssue(file.name, file.size);
  if (issue) throw new Error(issue);
  if (revision.files.length >= DOC_MAX_FILES_PER_REVISION) throw new Error('Mỗi phiên bản tối đa 20 tệp.');
  const uid = auth.currentUser?.uid || '';
  if (!uid) throw new Error('Phiên đăng nhập chưa sẵn sàng. Hãy đăng nhập lại.');
  const storage = getSupportStorage();
  if (!storage) throw new Error('Chưa cấu hình bucket lưu tệp.');
  const contentType = contentTypeForName(file.name);
  const leaf = docStorageLeaf(file.name);
  const sha = await sha256Hex(file);
  const grant = await grantDocFile(revision.id, 'upload', [{ leaf, contentType, size: file.size }]);
  await refreshToken();
  const storagePath = `${grant.storagePrefix}${leaf}`;
  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(ref(storage, storagePath), file, {
      contentType,
      customMetadata: {
        uploaderUid: uid,
        entity: revision.entity,
        docId: revision.docId,
        revisionId: revision.id,
      },
    });
    task.on('state_changed', (snap) => {
      if (snap.totalBytes > 0) onProgress?.(snap.bytesTransferred / snap.totalBytes);
    }, reject, () => resolve());
  });
  return {
    name: file.name.slice(0, 200),
    storagePath,
    contentType,
    size: file.size,
    sha256Client: sha,
    uploadedAt: new Date().toISOString(),
    uploaderUid: uid,
  };
}

export async function appendDocFile(revisionId: string, files: DocFileRef[]) {
  await updateDoc(doc(db, 'erp_doc_revisions', revisionId), {
    files,
    updatedAt: new Date().toISOString(),
    updatedByUid: auth.currentUser?.uid || '',
  });
}

export async function openDocFile(revisionId: string, storagePath: string, name: string, preview: boolean) {
  await grantDocFile(revisionId, 'read', []);
  await refreshToken();
  const storage = getSupportStorage();
  if (!storage) throw new Error('Chưa cấu hình bucket lưu tệp.');
  try {
    const blob = await getBlob(ref(storage, storagePath));
    const url = URL.createObjectURL(blob);
    if (preview) {
      window.open(url, '_blank', 'noopener');
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name || 'tai-lieu';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  } catch (error) {
    throw new Error(blobFailureMessage(error));
  }
}

export async function saveDocRevision(revision: DocRevisionRecord) {
  const payload: DocRevisionRecord = {
    ...revision,
    links: normalizeLinks(revision.links),
    linkKeys: buildLinkKeys(normalizeLinks(revision.links)),
    updatedAt: new Date().toISOString(),
    updatedByUid: auth.currentUser?.uid || revision.updatedByUid,
  };
  await setDoc(doc(db, 'erp_doc_revisions', revision.id), payload, { merge: true });
}

function normalizeLinks(links: DocLinks): DocLinks {
  const list = (value: string[]) => (value || []).map((item) => item.trim()).filter(Boolean).slice(0, 20);
  return {
    productCodes: list(links.productCodes),
    modelCodes: list(links.modelCodes),
    pcbRevs: list(links.pcbRevs),
    contractIds: list(links.contractIds),
    planIds: list(links.planIds),
    lotIds: list(links.lotIds),
  };
}
