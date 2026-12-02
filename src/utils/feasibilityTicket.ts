import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db, sanitizeDocId } from '../lib/firebase';
import type { ERPApprovalRequest } from '../types/erp';

export type FeasibilityRead =
  | { kind: 'missing' }
  | { kind: 'unreadable' }
  | { kind: 'found'; approval: ERPApprovalRequest };

function permissionDenied(error: unknown): boolean {
  const code = (error as { code?: string }).code || '';
  return code === 'permission-denied' || code.includes('permission-denied');
}

/** Đọc đúng một phiếu. Không có tài liệu mới là thiếu. Bị từ chối đọc thì coi như phiếu vẫn còn. */
export async function readFeasibilityApproval(id: string): Promise<FeasibilityRead> {
  try {
    const snap = await getDoc(doc(db, 'erp_approvals', sanitizeDocId(id)));
    if (!snap.exists()) return { kind: 'missing' };
    return { kind: 'found', approval: { ...(snap.data() as ERPApprovalRequest), id: snap.id } };
  } catch (error) {
    console.warn('Không đọc được phiếu duyệt nhận làm đơn', id, error);
    if (permissionDenied(error)) return { kind: 'unreadable' };
    return { kind: 'unreadable' };
  }
}

/** Theo dõi một phiếu. Mỗi lần đổi trạng thái gọi lại; hủy bằng hàm trả về. */
export function watchFeasibilityApproval(id: string, onChange: (read: FeasibilityRead) => void): () => void {
  return onSnapshot(
    doc(db, 'erp_approvals', sanitizeDocId(id)),
    (snap) => {
      if (!snap.exists()) {
        onChange({ kind: 'missing' });
        return;
      }
      onChange({ kind: 'found', approval: { ...(snap.data() as ERPApprovalRequest), id: snap.id } });
    },
    (error) => {
      console.warn('Không đọc được phiếu duyệt nhận làm đơn', id, error);
      onChange({ kind: 'unreadable' });
    }
  );
}

export function feasibilityApprovalIdOf(lead: { id: string; feasibilityApprovalId?: string }): string {
  return lead.feasibilityApprovalId || `apr-feas-${lead.id}`;
}

/** Giá trị truyền vào quotationGate: null = phiếu không còn, undefined = chưa biết hoặc không đọc được. */
export function gateApprovalFromRead(
  read: FeasibilityRead
): { status?: string } | null | undefined {
  if (read.kind === 'missing') return null;
  if (read.kind === 'unreadable') return undefined;
  return read.approval;
}
