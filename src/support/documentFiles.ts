/** Tệp tài liệu của phiếu Góp ý: loại được nhận, dung lượng, cách mở. Không phụ thuộc Firebase. */

export const MAX_SUPPORT_DOCUMENT_BYTES = 20 * 1024 * 1024;
export const MAX_SUPPORT_MEDIA_BYTES = 100 * 1024 * 1024;

/** Phải khớp SUPPORT_DOCUMENT_TYPES trong functions/src/uploadGrant.ts và supportDocOk() trong storage.rules. */
export const SUPPORT_DOCUMENT_TYPES: Record<string, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
  csv: 'text/csv',
};

export const SUPPORT_DOCUMENT_ACCEPT = Object.keys(SUPPORT_DOCUMENT_TYPES).map((ext) => `.${ext}`).join(',');

export const SUPPORT_FILE_HINT = 'Chỉ nhận ảnh, video (mp4, webm, mov) và tài liệu Excel (xlsx, xls), Word (docx), PDF, csv.';

/** Chỉ những loại này được mở ngay trong trình duyệt. Còn lại luôn tải về máy. */
const INLINE_TYPES = new Set([
  'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif',
  'video/mp4', 'video/webm', 'video/quicktime',
]);

/** Không nhận dù trình duyệt báo là ảnh: trang web, tệp chạy được, tệp có macro. */
export const BLOCKED_SUPPORT_FILE = /\.(html|htm|xhtml|mht|mhtml|svg|xml|js|mjs|vbs|ps1|bat|cmd|sh|hta|lnk|exe|msi|com|scr|dll|jar|apk|xlsm|xlsb|xltm|xlam|docm|dotm|pptm)$/i;

export function fileExtension(name: string): string {
  const match = /\.([a-z0-9]+)$/i.exec((name || '').trim());
  return match ? match[1].toLowerCase() : '';
}

/**
 * Loại tài liệu xét theo đuôi tệp, không theo loại trình duyệt báo:
 * Windows hay báo tệp csv là Excel, máy cài WPS báo loại riêng.
 */
export function supportDocumentType(name: string): string | null {
  const ext = fileExtension(name);
  return Object.prototype.hasOwnProperty.call(SUPPORT_DOCUMENT_TYPES, ext) ? SUPPORT_DOCUMENT_TYPES[ext] : null;
}

/** null = đúng dung lượng. */
export function supportFileSizeIssue(file: { name: string; size: number }): string | null {
  if (file.size <= 0) return `Tệp đang trống: ${file.name}.`;
  if (supportDocumentType(file.name)) {
    return file.size > MAX_SUPPORT_DOCUMENT_BYTES ? `Mỗi tệp tài liệu tối đa 20 MB: ${file.name}.` : null;
  }
  return file.size >= MAX_SUPPORT_MEDIA_BYTES ? `Mỗi ảnh hoặc video tối đa 100 MB: ${file.name}.` : null;
}

export function opensInline(contentType: string): boolean {
  return INLINE_TYPES.has((contentType || '').toLowerCase().split(';')[0].trim());
}

const INLINE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'heic', 'heif', 'mp4', 'webm', 'mov']);

/**
 * Đoán trước khi tải để kịp mở thẻ mới. Phiếu cũ lưu nguyên loại trình duyệt báo (trống, image/jpg,
 * video/mov) nên xét cả đuôi tệp. Quyết định cuối vẫn theo loại thật của tệp tải về.
 */
export function likelyInline(contentType: string, storagePath: string): boolean {
  if (supportDocumentType(storagePath)) return false;
  return opensInline(contentType) || INLINE_EXTENSIONS.has(fileExtension(storagePath));
}

/**
 * Tên khi tải về: giữ tên gốc. Đuôi phải trùng đuôi đã được kho tệp kiểm,
 * để không ai đổi tên hiển thị trên phiếu thành tệp chạy được.
 */
export function supportDownloadName(name: string, storagePath: string): string {
  const clean = (name || '').replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e\u2066-\u2069]+/g, '_').trim() || 'tep-dinh-kem';
  const stored = fileExtension(storagePath);
  if (!stored || fileExtension(clean) === stored) return clean;
  return `${clean}.${stored}`;
}
