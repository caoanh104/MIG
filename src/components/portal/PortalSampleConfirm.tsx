import React, { useState } from 'react';
import { confirmPortalSample } from '../../lib/portalSampleApi';
import { customerDecisionIssue } from '../../utils/sampleConfirm';

/**
 * Khách tự xác nhận hàng mẫu trên cổng khách hàng (lưu đồ V10.03 bước VI–VII).
 * Chỉ hiện khi mẫu đã qua QA/KCS và Ban TGĐ đã duyệt chất lượng. Gửi một lần, máy chủ kiểm lại mọi điều kiện.
 */
export function PortalSampleConfirm({
  contractId,
  sampleId,
  onDone
}: {
  contractId: string;
  sampleId: string;
  onDone: () => void;
}) {
  const [decision, setDecision] = useState<'APPROVED' | 'REJECTED' | ''>('');
  const [note, setNote] = useState('');
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const issue = decision ? customerDecisionIssue(decision, note) : 'Chọn đồng ý hoặc không đồng ý.';

  const send = async () => {
    if (!decision || issue) return;
    setBusy(true);
    setError('');
    try {
      await confirmPortalSample({ contractId, sampleId, decision, note: note.trim() });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không gửi được xác nhận hàng mẫu.');
      setChecking(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-2 rounded-lg border border-blue-200 bg-white p-3">
      <h5 className="font-bold text-slate-900">Xác nhận hàng mẫu</h5>
      <p className="text-slate-600">
        Mẫu đã qua kiểm tra chất lượng và được Ban Tổng Giám đốc duyệt. Anh/chị xem mẫu rồi cho ý kiến. Chỉ gửi được một lần.
      </p>
      <fieldset className="flex flex-wrap gap-4" disabled={busy || checking}>
        <legend className="sr-only">Ý kiến về hàng mẫu</legend>
        <label className="flex items-center gap-1">
          <input type="radio" name={`sample-${sampleId}`} checked={decision === 'APPROVED'} onChange={() => setDecision('APPROVED')} />
          Đồng ý mẫu
        </label>
        <label className="flex items-center gap-1">
          <input type="radio" name={`sample-${sampleId}`} checked={decision === 'REJECTED'} onChange={() => setDecision('REJECTED')} />
          Không đồng ý
        </label>
      </fieldset>
      <label className="block">
        {decision === 'REJECTED' ? 'Lý do không đồng ý' : 'Ý kiến (không bắt buộc)'}
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          disabled={busy || checking}
          rows={2}
          maxLength={2000}
          className="mt-1 w-full rounded-lg border border-slate-300 p-2"
        />
      </label>
      {error && <p className="rounded-lg bg-amber-50 p-2 text-amber-900">{error}</p>}
      {!checking ? (
        <button
          type="button"
          disabled={busy || Boolean(issue)}
          onClick={() => setChecking(true)}
          className="rounded-lg bg-blue-700 px-3 py-1.5 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          Gửi ý kiến
        </button>
      ) : (
        <div className="space-y-2 rounded-lg bg-slate-50 p-2">
          <p className="font-semibold text-slate-800">
            {decision === 'APPROVED' ? 'Anh/chị đồng ý mẫu.' : 'Anh/chị không đồng ý mẫu, bên sản xuất sẽ làm lại.'} Gửi xong không sửa được.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void send()} className="rounded-lg bg-blue-700 px-3 py-1.5 font-bold text-white disabled:opacity-50">
              {busy ? 'Đang gửi…' : 'Gửi xác nhận'}
            </button>
            <button type="button" disabled={busy} onClick={() => setChecking(false)} className="rounded-lg bg-slate-200 px-3 py-1.5 font-bold text-slate-700">
              Quay lại sửa
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
