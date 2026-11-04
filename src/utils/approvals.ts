import { ERPApprovalRequest } from '../types/erp';

/** Tờ trình demo cũ, không gắn hồ sơ thật. Không dùng id này cho tờ trình mới. */
export const SEED_APPROVAL_IDS = ['APR-2026-108', 'APR-2026-109', 'APR-2026-105'] as const;

export function isUnlinkedSeedApproval(item: {
  id: string;
  sourceId?: string;
  sourceType?: string;
}): boolean {
  return (
    (SEED_APPROVAL_IDS as readonly string[]).includes(item.id) &&
    !item.sourceId &&
    !item.sourceType
  );
}

export function buildApprovalRequest(params: {
  id: string;
  title: string;
  dept: string;
  requester: string;
  requesterUid?: string;
  sourceType: string;
  sourceId: string;
  moduleCode: string;
}): ERPApprovalRequest {
  return {
    id: params.id,
    title: params.title,
    dept: params.dept,
    requester: params.requester,
    requesterUid: params.requesterUid,
    status: 'Chờ phê duyệt',
    createdAt: new Date().toLocaleDateString('vi-VN'),
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    moduleCode: params.moduleCode,
    updatedAt: new Date().toISOString()
  };
}
