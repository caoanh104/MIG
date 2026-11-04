export interface UploadFileIntent {
  leaf: string;
  contentType: string;
  size: number;
}

export const GRANT_SERVICE_MISSING =
  'Chưa bật dịch vụ cấp quyền tải tệp. Phiếu vẫn được lưu, nhưng chưa đính kèm được file. Hãy báo đội ngũ triển khai MIG.';

export function messageForGrantError(code: string, message: string): string {
  if (code === 'functions/not-found' || code === 'functions/unavailable' || code === 'functions/deadline-exceeded') {
    return GRANT_SERVICE_MISSING;
  }
  const clean = message.replace(/^FirebaseError:\s*/i, '').replace(/^Firebase:\s*/i, '').trim();
  if (clean && !/^internal\b/i.test(clean) && !clean.startsWith('INTERNAL')) return clean;
  return 'Không cấp được quyền tải tệp. Hãy thử lại.';
}
