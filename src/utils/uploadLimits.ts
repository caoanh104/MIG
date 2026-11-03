export const PRODUCT_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const CSV_IMPORT_MAX_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function productImageIssue(file: { size: number; type: string; name?: string }): string | null {
  const type = file.type.toLowerCase();
  const name = (file.name || '').toLowerCase();
  const allowed =
    IMAGE_TYPES.has(type) || /\.(png|jpe?g|webp)$/.test(name);
  if (!allowed) return 'Chỉ nhận ảnh PNG, JPEG hoặc WEBP.';
  if (file.size > PRODUCT_IMAGE_MAX_BYTES) return 'Ảnh sản phẩm tối đa 2 MB.';
  return null;
}

export function csvImportIssue(file: { size: number; name: string; type?: string }): string | null {
  const name = file.name.toLowerCase();
  if (!name.endsWith('.csv')) return 'Chỉ nhận tệp CSV (UTF-8).';
  if (file.size > CSV_IMPORT_MAX_BYTES) return 'Tệp CSV tối đa 2 MB.';
  if (file.size <= 0) return 'Tệp CSV đang trống.';
  return null;
}
