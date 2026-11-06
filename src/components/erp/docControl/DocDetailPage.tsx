import React, { useState } from 'react';
import { useERP } from '../../../context/ERPContext';
import { viLabel } from '../../../lib/viLabels';
import { obsoleteDocRevision, openDocFile, submitDocRevision } from '../../../lib/docControlApi';
import { RejectReasonDialog } from '../RejectReasonDialog';
import {
  docButtons,
  formatViDate,
  hoChiMinhToday,
  isPendingEffective,
  ownerDisplay,
  revisionDisplayStatus,
  roleDisplay,
  type DocControlSettings,
  type DocRegisterRecord,
  type DocRevisionRecord,
} from '../../../utils/docControl';
import { DocRevisionForm } from './DocRevisionForm';

export function DocDetailPage({
  register,
  revisions,
  settings,
  onBack,
  onShowToast,
  onOpenCode,
}: {
  register: DocRegisterRecord;
  revisions: DocRevisionRecord[];
  settings: DocControlSettings | null;
  onBack: () => void;
  onShowToast?: (message: string, type?: 'success' | 'info' | 'error') => void;
  onOpenCode: (code: string) => void;
}) {
  const { currentUser } = useERP();
  const [editing, setEditing] = useState<DocRevisionRecord | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [withdraw, setWithdraw] = useState<DocRevisionRecord | null>(null);
  const today = hoChiMinhToday();
  const otherOpen = revisions.some((rev) => rev.status === 'DRAFT' || (rev.status === 'TRIAL' && rev.approvalState === 'PENDING'));
  const buttons = docButtons({ user: currentUser, settings, register, revision: null, otherOpen });
  const sorted = [...revisions].sort((a, b) => b.label.localeCompare(a.label));

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      onShowToast?.(error instanceof Error ? error.message : 'Không thực hiện được.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <DocRevisionForm
        register={register}
        revisions={revisions}
        settings={settings}
        editing={editing === 'new' ? null : editing}
        onClose={() => setEditing(null)}
        onShowToast={onShowToast}
      />
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <button type="button" onClick={onBack} className="text-sm text-teal-800">← Danh mục</button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-slate-500">{register.folderCode} · {viLabel(register.lifecycleClass)}{register.proposed ? ' · Đề xuất bổ sung' : ''}</p>
          <h3 className="text-lg font-bold text-slate-900">{register.code} — {register.title}</h3>
          <p className="text-sm text-slate-600">Người phụ trách: {ownerDisplay(settings, register.originalOwnerKey) || 'Chưa gán vai trò'}</p>
        </div>
        {buttons.canCreate && (
          <button type="button" disabled={busy} onClick={() => setEditing('new')} className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white">
            Tạo phiên bản mới
          </button>
        )}
      </div>
      {buttons.reason && <p className="text-sm text-amber-800">{buttons.reason}</p>}
      <section className="grid gap-3 text-sm md:grid-cols-2">
        <Info title="Mục đích" body={register.purpose} />
        <Info title="Nội dung bắt buộc" body={register.requiredContent} />
        <Info title="Ghi chú kiểm soát" body={register.controlNotes} />
        <Info title="Định dạng / chu kỳ / phạm vi" body={[register.formatHint, register.cycleHint, register.scope].filter(Boolean).join('\n')} />
      </section>
      <section>
        <h4 className="mb-1 text-sm font-bold">RACI</h4>
        <div className="flex flex-wrap gap-2 text-xs">
          {Object.entries(register.raci || {}).map(([key, mark]) => (
            <span key={key} className="rounded-full border border-slate-200 px-2 py-1">{roleDisplay(settings, key)}: {mark}</span>
          ))}
        </div>
      </section>
      {register.inputCodes.length > 0 && (
        <p className="text-sm">
          Đầu vào:{' '}
          {register.inputCodes.map((code) => (
            <button key={code} type="button" className="mr-2 font-mono text-teal-800 underline" onClick={() => onOpenCode(code)}>{code}</button>
          ))}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="text-xs uppercase text-slate-500">
            <tr>
              {['Phiên bản', 'Trạng thái', 'Duyệt', 'Hiệu lực', 'Người lập', 'Người duyệt', 'Ngày duyệt', 'Nội dung thay đổi', 'Tệp'].map((head) => (
                <th key={head} className="px-2 py-2">{head}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((rev) => {
              const rowButtons = docButtons({ user: currentUser, settings, register, revision: rev, otherOpen: false });
              const shown = revisionDisplayStatus(rev, today);
              return (
                <tr key={rev.id} className="border-t border-slate-100 align-top">
                  <td className="px-2 py-2 font-mono font-bold">{rev.label}</td>
                  <td className="px-2 py-2">
                    {shown === 'PENDING_EFFECTIVE' ? `Ban hành – chờ hiệu lực từ ${formatViDate(rev.effectiveFrom)}` : viLabel(shown)}
                    {rev.id === register.currentRevisionId ? ' · hiện hành' : ''}
                  </td>
                  <td className="px-2 py-2">{rev.approvalState === 'NONE' ? 'Chưa trình' : viLabel(rev.approvalState === 'APPROVED' ? 'APPROVED' : rev.approvalState === 'REJECTED' ? 'REJECTED' : 'PENDING')}</td>
                  <td className="px-2 py-2">{formatViDate(rev.effectiveFrom) || '—'}</td>
                  <td className="px-2 py-2">{rev.authorName}</td>
                  <td className="px-2 py-2">{rev.decidedByName || '—'}</td>
                  <td className="px-2 py-2">{rev.decidedAt ? new Date(rev.decidedAt).toLocaleString('vi-VN') : '—'}</td>
                  <td className="px-2 py-2 max-w-xs">{rev.changeSummary}</td>
                  <td className="px-2 py-2 space-y-1">
                    {rev.files.map((file) => (
                      <div key={file.storagePath} className="flex flex-wrap items-center gap-2">
                        <span>{file.name}</span>
                        <span className="text-[11px] text-slate-500">SHA-256 (chưa xác minh): {file.sha256Client.slice(0, 12)}…</span>
                        {(file.contentType === 'application/pdf' || file.contentType.startsWith('image/')) && (
                          <button type="button" className="text-teal-800 underline" onClick={() => run(() => openDocFile(rev.id, file.storagePath, file.name, true))}>Mở</button>
                        )}
                        <button type="button" className="text-teal-800 underline" onClick={() => run(() => openDocFile(rev.id, file.storagePath, file.name, false))}>Tải</button>
                      </div>
                    ))}
                    {rev.externalRef && <p className="text-xs text-slate-500">Nơi lưu: {rev.externalRef}</p>}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {rowButtons.canEdit && <button type="button" className="text-xs underline" onClick={() => setEditing(rev)}>Sửa</button>}
                      {rowButtons.canSubmitTrial && settings?.trialApproverMode !== 'NONE' && (
                        <button type="button" disabled={busy} className="text-xs underline" onClick={() => run(async () => { await submitDocRevision(rev.id, 'TRIAL'); onShowToast?.('Đã gửi thử nghiệm.', 'success'); })}>Gửi thử nghiệm</button>
                      )}
                      {rowButtons.canSubmitTrial && settings?.trialApproverMode === 'NONE' && (
                        <button type="button" disabled={busy} className="text-xs underline" onClick={() => run(async () => { await submitDocRevision(rev.id, 'TRIAL'); onShowToast?.('Đã chuyển thử nghiệm.', 'success'); })}>Gửi thử nghiệm</button>
                      )}
                      {rowButtons.canSubmitRelease && (
                        <button type="button" disabled={busy} className="text-xs underline" onClick={() => run(async () => { await submitDocRevision(rev.id, 'RELEASED', rev.effectiveFrom); onShowToast?.('Đã gửi ban hành.', 'success'); })}>Gửi ban hành</button>
                      )}
                      {rowButtons.canObsolete && <button type="button" className="text-xs text-rose-700 underline" onClick={() => setWithdraw(rev)}>Thu hồi (hết hiệu lực)</button>}
                    </div>
                    {rev.rejectReason && <p className="text-xs text-rose-700">Lý do trả lại: {rev.rejectReason}</p>}
                    <ol className="mt-1 list-decimal pl-4 text-[11px] text-slate-500">
                      {(rev.history || []).map((item, index) => (
                        <li key={`${item.at}-${index}`}>{new Date(item.at).toLocaleString('vi-VN')} · {item.by}: {item.from} → {item.to}. {item.comment}</li>
                      ))}
                    </ol>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {sorted.length === 0 && <p className="text-sm text-slate-500">Chưa có phiên bản.</p>}
      </div>
      {isPendingEffective({ status: 'RELEASED', effectiveFrom: sorted.find((rev) => rev.status === 'RELEASED' && rev.effectiveFrom > today)?.effectiveFrom || '' }, today) && (
        <p className="text-xs text-amber-800">Có phiên bản ban hành chờ tới ngày hiệu lực. Bản hiện hành vẫn là phiên bản đang dùng trên line.</p>
      )}
      <RejectReasonDialog
        open={Boolean(withdraw)}
        title="Thu hồi phiên bản"
        message="Bản này sẽ chuyển sang hết hiệu lực. Hãy ghi lý do."
        confirmLabel="Thu hồi"
        fieldLabel="Lý do thu hồi"
        busy={busy}
        onClose={() => setWithdraw(null)}
        onConfirm={(reason) => {
          if (!withdraw) return;
          void run(async () => {
            await obsoleteDocRevision(withdraw.id, reason);
            setWithdraw(null);
            onShowToast?.('Đã thu hồi phiên bản.', 'success');
          });
        }}
      />
    </div>
  );
}

function Info({ title, body }: { title: string; body: string }) {
  if (!body) return null;
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <h4 className="text-xs font-bold uppercase text-slate-500">{title}</h4>
      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{body}</p>
    </div>
  );
}
