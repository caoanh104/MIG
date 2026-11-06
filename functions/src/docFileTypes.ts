/**
 * Loại tệp tài liệu kỹ thuật. Bản sao phía máy chủ của src/utils/docFileTypes.ts.
 * Dung lượng tối đa là cận trên không tính (size < max).
 */

export interface DocFileTypeRow {
  extensions: readonly string[];
  contentType: string;
  maxBytes: number;
}

export const DOC_FILE_TYPES: readonly DocFileTypeRow[] = [
  { extensions: ['pdf'], contentType: 'application/pdf', maxBytes: 50 * 1024 * 1024 },
  { extensions: ['png'], contentType: 'image/png', maxBytes: 20 * 1024 * 1024 },
  { extensions: ['jpg', 'jpeg'], contentType: 'image/jpeg', maxBytes: 20 * 1024 * 1024 },
  { extensions: ['webp'], contentType: 'image/webp', maxBytes: 20 * 1024 * 1024 },
  { extensions: ['xlsx'], contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', maxBytes: 30 * 1024 * 1024 },
  { extensions: ['docx'], contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', maxBytes: 30 * 1024 * 1024 },
  { extensions: ['zip'], contentType: 'application/zip', maxBytes: 100 * 1024 * 1024 },
  { extensions: ['csv'], contentType: 'text/csv', maxBytes: 10 * 1024 * 1024 },
  { extensions: ['step', 'stp'], contentType: 'model/step', maxBytes: 100 * 1024 * 1024 },
  { extensions: ['igs', 'iges'], contentType: 'model/iges', maxBytes: 100 * 1024 * 1024 },
  { extensions: ['bin', 'hex'], contentType: 'application/octet-stream', maxBytes: 32 * 1024 * 1024 },
];

export const DOC_MAX_FILES_PER_GRANT = 10;
export const DOC_MAX_FILES_PER_REVISION = 20;

const LEAF = /^[A-Za-z0-9_-]{8,120}\.(pdf|png|jpg|jpeg|webp|xlsx|docx|zip|csv|step|stp|igs|iges|bin|hex)$/;

export function docFileRowForLeaf(leaf: string): DocFileTypeRow | null {
  const match = leaf.toLowerCase().match(/\.([a-z0-9]+)$/);
  if (!match) return null;
  return DOC_FILE_TYPES.find((row) => row.extensions.includes(match[1])) || null;
}

export function docFileIntentIssue(file: { leaf: string; contentType: string; size: number }): string | null {
  if (!file || typeof file.leaf !== 'string' || !LEAF.test(file.leaf)) return 'Tên tệp không hợp lệ.';
  const row = docFileRowForLeaf(file.leaf);
  if (!row) return 'Định dạng tệp không được phép.';
  if (file.contentType !== row.contentType) return 'Loại tệp không khớp phần mở rộng.';
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size >= row.maxBytes) {
    const mb = Math.round(row.maxBytes / (1024 * 1024));
    return `Tệp vượt quá ${mb} MB hoặc đang trống.`;
  }
  return null;
}
