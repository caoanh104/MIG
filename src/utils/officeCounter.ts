// Bộ đếm mã tài sản văn phòng (erp_asset_office/ctr-<pháp nhân>): đọc trạng thái và dựng bản ghi gửi hàm writeAssetOffice.
import { compactOfficeDoc, type OfficeEntity } from './officeAssets';

/**
 * Trạng thái bộ đếm trình duyệt thấy được.
 * 'unreadable': rules từ chối get. Rules đọc erp_asset_office cần resource != null, nên bộ đếm CHƯA CÓ (lần nhận hàng
 * đầu tiên của pháp nhân) cũng bị từ chối y như khi không có quyền. Coi như chưa có và gửi ifMatch '' : hàm máy chủ
 * đọc lại trong giao dịch, nếu bộ đếm đã có thì báo 'aborted', nếu người gọi không có quyền thì báo 'permission-denied'.
 */
export type CounterSeen =
  | { state: 'present'; rev: number; updatedAt?: string }
  | { state: 'missing' }
  | { state: 'unreadable' };

export interface CounterWrite {
  id: string;
  data: Record<string, unknown>;
  merge: boolean;
  ifMatch?: string;
}

export function officeCounterId(entity: OfficeEntity): string {
  return `ctr-${entity}`;
}

export function isPermissionDenied(error: unknown): boolean {
  return String((error as { code?: string })?.code || '').endsWith('permission-denied');
}

export function counterRev(seen: CounterSeen): number {
  return seen.state === 'present' ? seen.rev : 0;
}

/** Bản ghi giữ mã tới số `next`. Bộ đếm đã thấy thì chỉ tăng rev; chưa thấy thì tạo mới và đòi tài liệu phải chưa có. */
export function counterWrite(entity: OfficeEntity, seen: CounterSeen, next: number, now: string): CounterWrite {
  const id = officeCounterId(entity);
  if (seen.state === 'present') {
    return { id, data: { rev: next, updatedAt: now }, merge: true, ifMatch: seen.updatedAt || undefined };
  }
  const data = compactOfficeDoc({
    id,
    kind: 'COUNTER',
    entity,
    ownerUid: 'office-codes',
    ownerName: 'Mã tài sản',
    departmentCode: '',
    departmentName: '',
    title: 'Bộ đếm mã',
    status: 'ACTIVE',
    rev: next,
    createdAt: now,
    updatedAt: now,
  });
  return { id, data: data as unknown as Record<string, unknown>, merge: false, ifMatch: '' };
}

/**
 * Lỗi cuối cùng khi giữ mã thất bại. Nếu bộ đếm không đọc được mà máy chủ vẫn báo đã có (aborted) sau mọi lần thử,
 * người gọi không có quyền đọc bộ đếm của pháp nhân này: báo thiếu quyền thay vì "có người vừa cập nhật".
 */
export function counterFailure(seen: CounterSeen, error: unknown): unknown {
  if (seen.state !== 'unreadable' || isPermissionDenied(error)) return error;
  return Object.assign(new Error('Không có quyền thực hiện thao tác này.'), { code: 'permission-denied' });
}
