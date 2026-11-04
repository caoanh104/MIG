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

/** ALL hoặc giá trị lạ ghi thành MIG để list where('entity') vẫn thấy tờ trình mới. */
export function approvalEntity(value: string | undefined): 'MIG' | 'MVN' | 'MSG' {
  if (value === 'MVN' || value === 'MSG' || value === 'MIG') return value;
  return 'MIG';
}

export function buildApprovalRequest(params: {
  id: string;
  title: string;
  dept: string;
  requester: string;
  requesterUid?: string;
  entity?: string;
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
    entity: approvalEntity(params.entity),
    status: 'Chờ phê duyệt',
    createdAt: new Date().toLocaleDateString('vi-VN'),
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    moduleCode: params.moduleCode,
    updatedAt: new Date().toISOString()
  };
}
