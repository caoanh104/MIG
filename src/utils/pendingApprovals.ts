import type { ERPApprovalRequest } from '../types/erp';

/** Tờ trình thật đang chờ duyệt. Trang tổng quan và thẻ "Hồ sơ chờ duyệt" dùng chung nguồn này để luôn khớp số. */
export function selectPendingApprovals<T extends Pick<ERPApprovalRequest, 'status'>>(approvals: T[]): T[] {
  return approvals.filter((item) => item.status === 'Chờ phê duyệt');
}
