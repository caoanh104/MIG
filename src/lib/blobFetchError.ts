export const BLOB_CORS_ERROR =
  'Không mở được tệp. Nếu trình duyệt chặn, bucket mig-enterprise-support cần CORS cho trang này.';

export const BLOB_DENIED_ERROR =
  'Bạn không có quyền mở tệp này hoặc quyền đã hết hạn. Hãy tải lại trang rồi thử lại.';

export function blobFailureMessage(error: unknown): string {
  const code = typeof error === 'object' && error && 'code' in error ? String((error as { code?: string }).code || '') : '';
  const message = error instanceof Error ? error.message : String(error || '');
  const name = error instanceof Error ? error.name : '';
  if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') return BLOB_DENIED_ERROR;
  const network = code === 'storage/retry-limit-exceeded' ||
    code === 'storage/unknown' ||
    name === 'TypeError' ||
    /cors|failed to fetch|network ?error/i.test(message);
  if (network) return BLOB_CORS_ERROR;
  return 'Không mở được tệp.';
}
