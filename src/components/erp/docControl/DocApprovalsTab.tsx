import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useERP } from '../../../context/ERPContext';
import { auth, db } from '../../../lib/firebase';
import { decideDocApproval } from '../../../lib/docControlApi';
import { RejectReasonDialog } from '../RejectReasonDialog';
import { viLabel } from '../../../lib/viLabels';
import type { DocRevisionRecord } from '../../../utils/docControl';
import type { ERPApprovalRequest } from '../../../types/erp';

export function DocApprovalsTab({
  entity,
  revisions,
  onShowToast,
}: {
  entity: string;
  revisions: DocRevisionRecord[];
  onShowToast?: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { currentUser } = useERP();
  const [items, setItems] = useState<ERPApprovalRequest[]>([]);
  const [rejectId, setRejectId] = useState('');
  const [busy, setBusy] = useState(false);
  const uid = auth.currentUser?.uid || currentUser?.id || '';

  useEffect(() => {
    if (!uid) return undefined;
    const rows = query(
      collection(db, 'erp_approvals'),
      where('approverUids', 'array-contains', uid),
      where('status', '==', 'Chờ phê duyệt'),
      limit(100)
    );
    return onSnapshot(rows, (snap) => {
      const next: ERPApprovalRequest[] = [];
      snap.forEach((item) => next.push(item.data() as ERPApprovalRequest));
      setItems(next.filter((row) => !row.entity || row.entity === entity));
    });
  }, [uid, entity]);

  const act = async (id: string, decision: 'approve' | 'reject', reason?: string) => {
    setBusy(true);
    try {
      await decideDocApproval(id, decision, reason);
      onShowToast?.(decision === 'approve' ? 'Đã phê duyệt.' : 'Đã trả lại.', 'success');
      setRejectId('');
    } catch (error) {
      onShowToast?.(error instanceof Error ? error.message : 'Không duyệt được.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const mine = items.filter((item) => (item.approverUids || []).includes(uid) || currentUser?.role === 'SUPREME_ADMIN' || currentUser?.departmentCode === 'BAN_TONG_GIAM_DOC');

  return (
    <div className="space-y-3">
      {mine.length === 0 && <p className="text-sm text-slate-600">Không có phiên bản nào đang chờ bạn duyệt.</p>}
      {mine.map((item) => {
        const revision = revisions.find((rev) => rev.id === item.sourceId);
        const released = revisions.find((rev) => rev.docId === revision?.docId && rev.status === 'RELEASED' && rev.id !== revision?.id);
        return (
          <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
            <h3 className="font-bold">{item.title}</h3>
            <p className="text-xs text-slate-500">Người trình: {item.requester} · Đích: {viLabel((revision?.targetStatus || 'RELEASED'))}</p>
            {revision && (
              <div className="mt-2 grid gap-2 md:grid-cols-2">
                <p><span className="font-semibold">Nội dung thay đổi:</span> {revision.changeSummary}</p>
                <p><span className="font-semibold">Tệp mới:</span> {revision.files.map((file) => file.name).join(', ') || revision.externalRef || '—'}</p>
                <p><span className="font-semibold">Bản ban hành đang dùng:</span> {released ? `Rev ${released.label}` : 'Chưa có'}</p>
                <p><span className="font-semibold">Tệp bản đang dùng:</span> {released ? released.files.map((file) => file.name).join(', ') || '—' : '—'}</p>
              </div>
            )}
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={busy} onClick={() => act(item.id, 'approve')} className="rounded-lg bg-teal-700 px-3 py-1.5 text-white">Phê duyệt</button>
              <button type="button" disabled={busy} onClick={() => setRejectId(item.id)} className="rounded-lg border border-rose-300 px-3 py-1.5 text-rose-800">Từ chối</button>
            </div>
          </article>
        );
      })}
      <RejectReasonDialog
        open={Boolean(rejectId)}
        title="Từ chối phiên bản"
        message="Phiên bản giữ nguyên trạng thái hiện tại và được trả lại cho người lập."
        busy={busy}
        onClose={() => setRejectId('')}
        onConfirm={(reason) => act(rejectId, 'reject', reason)}
      />
    </div>
  );
}
