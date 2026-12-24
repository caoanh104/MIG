// Văn thư & Lưu trữ: ghi trường folder khi chuyển tài liệu hoặc đổi tên thư mục.
// Chỉ đổi folder, updatedBy, updatedAt; rules (libWriter) kiểm tra quyền trên từng tài liệu.
// Ghi theo lô: mỗi lô hoặc thành công cả lô, hoặc không ghi gì. Lô lỗi thì dừng và báo tài liệu chưa chuyển.
import { doc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { LIBRARY_COLLECTION, normalizeFolder } from '../utils/library';
import { chunkChanges, FOLDER_BATCH_SIZE, type FolderChange } from '../utils/libraryFolders';

function writeError(error: unknown): string {
  const code = String((error as { code?: string })?.code || '');
  if (code.endsWith('permission-denied')) return 'Không có quyền sửa một hoặc nhiều tài liệu.';
  if (code.endsWith('unavailable')) return 'Mất kết nối, chưa lưu được. Kiểm tra mạng rồi thử lại.';
  return error instanceof Error && error.message ? error.message : 'Không lưu được.';
}

/** Chuyển một tài liệu sang thư mục khác. */
export async function moveLibraryFile(fileId: string, target: string, actor: string): Promise<void> {
  try {
    await updateDoc(doc(db, LIBRARY_COLLECTION, fileId), {
      folder: normalizeFolder(target),
      updatedBy: actor,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    throw new Error(writeError(error));
  }
}

export interface FolderApplyResult {
  done: FolderChange[];
  failed: FolderChange[];
  error: string;
}

/** Ghi các thay đổi thư mục theo lô. Lô đầu tiên lỗi thì dừng; mọi tài liệu từ lô đó trở đi là "chưa chuyển". */
export async function applyFolderChanges(changes: FolderChange[], actor: string, size = FOLDER_BATCH_SIZE): Promise<FolderApplyResult> {
  const lots = chunkChanges(changes, size);
  const done: FolderChange[] = [];
  const nowIso = new Date().toISOString();
  for (let i = 0; i < lots.length; i += 1) {
    const batch = writeBatch(db);
    for (const change of lots[i]) {
      batch.update(doc(db, LIBRARY_COLLECTION, change.id), { folder: change.to, updatedBy: actor, updatedAt: nowIso });
    }
    try {
      await batch.commit();
      done.push(...lots[i]);
    } catch (error) {
      return { done, failed: lots.slice(i).flat(), error: writeError(error) };
    }
  }
  return { done, failed: [], error: '' };
}
