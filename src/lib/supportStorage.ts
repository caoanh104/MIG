import { getStorage, connectStorageEmulator, ref, uploadBytesResumable, getBlob, type FirebaseStorage } from 'firebase/storage';
import { auth, firebaseApp } from './firebase';
import { blobFailureMessage } from './blobFetchError';
import { buildSupportStoragePath } from '../support/attachmentAccess';
import { contentTypeForUpload, isAllowedSupportFile } from '../support/captureSupport';
import {
  MAX_SUPPORT_MEDIA_BYTES,
  opensInline,
  supportDocumentType,
  supportDownloadName,
  supportFileSizeIssue,
} from '../support/documentFiles';

const DEFAULT_SUPPORT_BUCKET = 'mig-enterprise-support';

export function supportStorageBucket(): string {
  const fromEnv = (import.meta.env.VITE_SUPPORT_STORAGE_BUCKET || '').trim();
  return fromEnv || DEFAULT_SUPPORT_BUCKET;
}

let cached: FirebaseStorage | null | undefined;

export function getSupportStorage(): FirebaseStorage | null {
  if (cached !== undefined) return cached;
  const bucket = supportStorageBucket();
  if (!bucket) {
    cached = null;
    return null;
  }
  const storage = getStorage(firebaseApp, `gs://${bucket}`);
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true') {
    connectStorageEmulator(storage, '127.0.0.1', 9199);
  }
  cached = storage;
  return storage;
}

export const MAX_ATTACHMENT_BYTES = MAX_SUPPORT_MEDIA_BYTES;
export const MAX_ATTACHMENTS = 10;

const COMPRESSIBLE_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

export function isAllowedAttachment(file: { name?: string; type?: string }): boolean {
  return isAllowedSupportFile(file);
}

export async function compressImageFile(file: File): Promise<File> {
  const type = (file.type || '').toLowerCase();
  if (!COMPRESSIBLE_TYPES.has(type) || file.size < 1_200_000) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const maxEdge = 1920;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), 'image/webp', 0.8);
  });
  if (!blob || blob.size >= file.size) return file;
  const base = file.name.replace(/\.[^.]+$/, '') || 'anh';
  return new File([blob], `${base}.webp`, { type: 'image/webp' });
}

export function storagePath(ticketId: string, uid: string, fileId: string, fileName: string): string {
  return buildSupportStoragePath(ticketId, uid, fileId, fileName);
}

export async function uploadSupportFile(params: {
  ticketId: string;
  fileId: string;
  file: File;
  uploaderUid: string;
  alreadyPrepared?: boolean;
  onProgress?: (ratio: number) => void;
}): Promise<{ storagePath: string; contentType: string; size: number; name: string }> {
  const storage = getSupportStorage();
  if (!storage) {
    throw new Error('Chưa cấu hình bucket lưu tệp. Phiếu vẫn gửi được, nhưng chưa đính kèm file.');
  }
  const uid = auth.currentUser?.uid || '';
  if (!uid || (params.uploaderUid && params.uploaderUid !== uid)) {
    throw new Error('Phiên đăng nhập chưa sẵn sàng. Hãy đăng nhập lại rồi gửi phiếu.');
  }
  const prepared = params.alreadyPrepared ? params.file : await compressImageFile(params.file);
  const sizeIssue = supportFileSizeIssue(prepared);
  if (sizeIssue) throw new Error(sizeIssue);
  const path = storagePath(params.ticketId, uid, params.fileId, prepared.name);
  const fileRef = ref(storage, path);
  const contentType = contentTypeForUpload(prepared);
  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(fileRef, prepared, {
      contentType,
      ...(supportDocumentType(prepared.name) ? { contentDisposition: 'attachment' } : {}),
      customMetadata: {
        uploaderUid: uid,
        ticketId: params.ticketId,
      },
    });
    task.on(
      'state_changed',
      (snap) => {
        if (snap.totalBytes > 0) params.onProgress?.(snap.bytesTransferred / snap.totalBytes);
      },
      reject,
      () => resolve()
    );
  });
  return { storagePath: path, contentType, size: prepared.size, name: prepared.name };
}

export { BLOB_CORS_ERROR, BLOB_DENIED_ERROR, blobFailureMessage } from './blobFetchError';

/** Tải qua SDK (rules còn hiệu lực). Không dùng getDownloadURL — link bearer không hết hạn. */
export async function blobUrlFor(path: string): Promise<string> {
  const storage = getSupportStorage();
  if (!storage) throw new Error('Chưa cấu hình bucket lưu tệp.');
  try {
    const blob = await getBlob(ref(storage, path));
    return URL.createObjectURL(blob);
  } catch (error) {
    throw new Error(blobFailureMessage(error));
  }
}

/**
 * Mở tệp của phiếu góp ý. Ảnh và video mở ở thẻ mới; mọi loại khác tải về máy,
 * không bao giờ hiển thị trong trang.
 */
export async function openSupportAttachment(file: { name: string; contentType: string; storagePath: string }): Promise<void> {
  const inline = opensInline(file.contentType || '') && !supportDocumentType(file.storagePath);
  // Mở thẻ ngay trong lượt bấm, nếu chờ tải xong trình duyệt sẽ chặn.
  const popup = inline ? window.open('', '_blank') : null;
  if (popup) popup.opener = null;
  try {
    const storage = getSupportStorage();
    if (!storage) throw new Error('Chưa cấu hình bucket lưu tệp.');
    const blob = await getBlob(ref(storage, file.storagePath)).catch((error: unknown) => {
      throw new Error(blobFailureMessage(error));
    });
    if (inline && opensInline(blob.type)) {
      const url = URL.createObjectURL(blob);
      if (popup) popup.location.href = url;
      else window.location.assign(url);
      window.setTimeout(() => URL.revokeObjectURL(url), 120000);
      return;
    }
    popup?.close();
    const url = URL.createObjectURL(new Blob([blob], { type: 'application/octet-stream' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = supportDownloadName(file.name, file.storagePath);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    popup?.close();
    throw error;
  }
}

export async function captureDisplayFrame(): Promise<File> {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  try {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();
    await new Promise((resolve) => window.setTimeout(resolve, 250));
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không tạo được ảnh chụp màn hình.');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((value) => resolve(value), 'image/png'));
    if (!blob) throw new Error('Không tạo được ảnh chụp màn hình.');
    return new File([blob], `chup-man-hinh-${Date.now()}.png`, { type: 'image/png' });
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}

export function startDisplayRecording(): Promise<{
  stop: () => Promise<File>;
  cancel: () => void;
}> {
  return navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }).then((stream) => {
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
      ? 'video/webm;codecs=vp8'
      : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType: mime });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.start(1000);
    const finish = (asFile: boolean) =>
      new Promise<File>((resolve, reject) => {
        recorder.onstop = () => {
          stream.getTracks().forEach((track) => track.stop());
          if (!asFile) {
            resolve(new File([], 'huy.webm', { type: 'video/webm' }));
            return;
          }
          const blob = new Blob(chunks, { type: 'video/webm' });
          resolve(new File([blob], `quay-man-hinh-${Date.now()}.webm`, { type: 'video/webm' }));
        };
        recorder.onerror = () => reject(new Error('Không quay được màn hình.'));
        if (recorder.state !== 'inactive') recorder.stop();
        else stream.getTracks().forEach((track) => track.stop());
      });
    return {
      stop: () => finish(true),
      cancel: () => {
        void finish(false);
      },
    };
  });
}
