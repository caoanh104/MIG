/** Ảnh gốc lớn hơn mức này thì từ chối trước khi giải mã. */
export const PRODUCT_IMAGE_SOURCE_MAX_BYTES = 8 * 1024 * 1024;
/** Dung lượng nhị phân mục tiêu sau khi thu nhỏ, trước khi ghi Firestore. */
export const PRODUCT_IMAGE_TARGET_BYTES = 350 * 1024;
/** `sanitizeErpPayload` cắt chuỗi `data:image` ở mốc này. */
export const PRODUCT_IMAGE_DATA_URL_MAX_CHARS = 500_000;
export const PRODUCT_IMAGE_MAX_BYTES = PRODUCT_IMAGE_SOURCE_MAX_BYTES;
export const CSV_IMPORT_MAX_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function productImageIssue(file: { size: number; type: string; name?: string }): string | null {
  const type = file.type.toLowerCase();
  const name = (file.name || '').toLowerCase();
  const allowed =
    IMAGE_TYPES.has(type) || /\.(png|jpe?g|webp)$/.test(name);
  if (!allowed) return 'Chỉ nhận ảnh PNG, JPEG hoặc WEBP.';
  if (file.size > PRODUCT_IMAGE_SOURCE_MAX_BYTES) return 'Ảnh gốc tối đa 8 MB. Ảnh lớn sẽ được thu nhỏ còn khoảng 350 KB trước khi lưu.';
  return null;
}

export function csvImportIssue(file: { size: number; name: string; type?: string }): string | null {
  const name = file.name.toLowerCase();
  if (!name.endsWith('.csv')) return 'Chỉ nhận tệp CSV (UTF-8).';
  if (file.size > CSV_IMPORT_MAX_BYTES) return 'Tệp CSV tối đa 2 MB.';
  if (file.size <= 0) return 'Tệp CSV đang trống.';
  return null;
}
