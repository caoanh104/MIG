/**
 * Loại tệp tài liệu kỹ thuật. Bản sao giao diện của functions/src/docFileTypes.ts.
 * Trình duyệt thường để contentType rỗng hoặc application/x-zip-compressed; luôn map theo phần mở rộng.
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

const ACCEPT = DOC_FILE_TYPES.flatMap((row) => row.extensions.map((ext) => `.${ext}`)).join(',');

export function docFileAcceptAttribute(): string {
  return ACCEPT;
}

export function extensionOf(name: string): string {
  const match = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : '';
}

export function docFileRowForName(name: string): DocFileTypeRow | null {
  const ext = extensionOf(name);
  return DOC_FILE_TYPES.find((row) => row.extensions.includes(ext)) || null;
}

export function docFileIssue(name: string, size: number): string | null {
  const row = docFileRowForName(name);
  if (!row) return 'Định dạng tệp không được phép. Nhận PDF, ảnh, Excel, Word, ZIP, CSV, STEP, IGES, BIN, HEX.';
  if (!Number.isFinite(size) || size <= 0 || size >= row.maxBytes) {
    const mb = Math.round(row.maxBytes / (1024 * 1024));
    return `Tệp vượt quá ${mb} MB hoặc đang trống.`;
  }
  return null;
}

export function contentTypeForName(name: string): string {
  return docFileRowForName(name)?.contentType || '';
}

/** Tên lưu trên bucket: đoạn ngẫu nhiên và đúng phần mở rộng, chữ thường. */
export function docStorageLeaf(name: string): string {
  const ext = extensionOf(name);
  const raw = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.replace(/[^a-z0-9]/g, '');
  const base = raw.padEnd(8, 'x').slice(0, 40);
  return `${base}.${ext}`;
}
