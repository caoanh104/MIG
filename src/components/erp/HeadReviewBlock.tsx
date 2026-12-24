import React, { useState } from 'react';
import { auth } from '../../lib/firebase';
import { useERP } from '../../context/ERPContext';
import type { ERPApprovalRequest } from '../../types/erp';
import {
  HEAD_REVIEW_ROLE_LABELS,
  buildHeadReview,
  canRecordHeadReview,
  headReviewIssue,
  headReviewRequired,
  headReviewRoleOf,
  headReviewStatusText
} from '../../utils/rdHeadReview';

/**
 * Bước Trưởng phòng KD đánh giá khả thi/rủi ro trên phiếu duyệt nhận làm đơn R&D (lưu đồ V10.03, giai đoạn II).
 * Hiện trạng thái bước, và ô ghi ý kiến cho Trưởng phòng KD (hoặc Ban TGĐ ghi thay), kể cả khi họ là người trình.
 */
export function HeadReviewBlock({
  item,
  onSaved
}: {
  item: ERPApprovalRequest;
  onSaved?: (agree: boolean) => void;
}) {
  const { currentUser, upsertApproval, leads, upsertLead } = useERP();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!headReviewRequired(item)) return null;
  const review = item.headReview;
  const allowed = canRecordHeadReview(currentUser, item);
  const role = headReviewRoleOf(currentUser, item.entity);
  const tone = !review ? 'bg-amber-50 text-amber-800' : review.agree ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800';

  const save = async (agree: boolean) => {
    const issue = headReviewIssue(note);
    if (issue) {
      setError(issue);
      return;
    }
    const uid = auth.currentUser?.uid;
    if (!uid || !currentUser || !role) {
      setError('Phiên đăng nhập đã hết hoặc bạn không có quyền ghi bước này.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const headReview = buildHeadReview({ by: currentUser.fullName || '', byUid: uid, agree, note, role });
      await upsertApproval({ ...item, headReview, updatedAt: headReview.at });
      if (!agree && item.sourceType === 'erp_leads' && item.sourceId) {
        // Cơ hội hiện "trả lại" để Kinh doanh sửa. Phiếu đã ghi; lỗi ở đây không chặn bước đánh giá.
        const lead = leads.find((row) => row.id === item.sourceId);
        if (lead) {
          await upsertLead({
            ...lead,
            feasibilityStatus: 'REJECTED',
            feasibilityComment: `Trưởng phòng KD không đồng ý: ${headReview.note}`,
            updatedAt: headReview.at
          }).catch((err) => console.warn('Không cập nhật được cơ hội sau đánh giá của Trưởng phòng KD', err));
        }
      }
      setNote('');
      onSaved?.(agree);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được đánh giá.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`space-y-1 rounded px-2 py-1 ${tone}`}>
      <p className="font-semibold">
        {headReviewStatusText(item)}
        {review ? ` · ${new Date(review.at).toLocaleDateString('vi-VN')}` : ''}
      </p>
      {allowed && (
        <div className="space-y-1">
          <textarea
            aria-label="Nhận xét khả thi và rủi ro của Trưởng phòng KD"
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Nhận xét khả thi và rủi ro (kỹ thuật, tiến độ, chi phí, khách hàng...)"
            className="w-full rounded-lg border border-slate-300 bg-white p-1.5 text-slate-800"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => save(true)}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white disabled:opacity-60"
            >
              Đồng ý, chuyển Ban TGĐ
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => save(false)}
              className="rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white disabled:opacity-60"
            >
              Không đồng ý, trả Kinh doanh
            </button>
            {role && <span className="text-slate-500">Ghi với tư cách {HEAD_REVIEW_ROLE_LABELS[role]}.</span>}
            {error && <span className="text-rose-700">{error}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
