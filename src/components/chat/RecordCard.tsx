// Thẻ hồ sơ trong tin nhắn: tên + nút "Mở". Kiểm tra quyền khi mở, không tải trước.
import React, { useState } from 'react';
import { FileText, Lock, X } from 'lucide-react';
import type { ChatRecordRef } from '../../chat/types';
import { checkRecordAccess } from '../../chat/chatStore';
import { FIELD_LABELS, recordKindLabel, recordSummaryFields } from '../../chat/records';
import { Modal } from '../common/Modal';

export const RECORD_DENIED_TEXT = 'Hồ sơ không thuộc quyền xem của bạn';

interface Props {
  record: ChatRecordRef;
  /** Nếu có: sau khi kiểm tra quyền xong thì giao cho nơi gọi mở màn hình hồ sơ thật. */
  onOpenRecord?: (record: ChatRecordRef) => void;
}

export function RecordCard({ record, onOpenRecord }: Props) {
  const [state, setState] = useState<'idle' | 'checking' | 'denied' | 'missing' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<[string, string][] | null>(null);

  const open = async () => {
    setState('checking');
    const result = await checkRecordAccess(record);
    if (result.status === 'ok') {
      setState('idle');
      if (onOpenRecord) onOpenRecord(record);
      else setPreview(recordSummaryFields(result.data));
    } else if (result.status === 'denied') {
      setState('denied');
    } else if (result.status === 'missing') {
      setState('missing');
    } else {
      setState('error');
      setMessage(result.message);
    }
  };

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 min-w-[220px] max-w-sm">
      <div className="flex items-start gap-2.5">
        <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
          <FileText className="w-5 h-5" aria-hidden />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wide text-blue-700">{recordKindLabel(record.collection)}</div>
          <div className="text-sm font-semibold text-slate-900 break-words">{record.label || record.id}</div>
        </div>
        <button
          type="button"
          onClick={open}
          disabled={state === 'checking'}
          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shrink-0 disabled:opacity-60"
        >
          {state === 'checking' ? 'Đang mở…' : 'Mở'}
        </button>
      </div>
      {state === 'denied' && (
        <div className="mt-2 flex items-center gap-1.5 text-sm text-amber-800">
          <Lock className="w-4 h-4" aria-hidden /> {RECORD_DENIED_TEXT}
        </div>
      )}
      {state === 'missing' && <div className="mt-2 text-sm text-slate-600">Hồ sơ này không còn trên hệ thống.</div>}
      {state === 'error' && <div className="mt-2 text-sm text-red-700">Không mở được hồ sơ: {message}</div>}

      {preview && (
        <Modal open onClose={() => setPreview(null)} closeOnBackdrop className="fixed inset-0 z-[70] bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
              <div>
                <div className="text-xs font-bold uppercase text-blue-700">{recordKindLabel(record.collection)}</div>
                <div className="text-base font-bold text-slate-900">{record.label || record.id}</div>
              </div>
              <button type="button" onClick={() => setPreview(null)} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Đóng">
                <X className="w-5 h-5" />
              </button>
            </div>
            <dl className="px-5 py-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
              {preview.length === 0 && <div className="col-span-2 text-slate-500">Không có thông tin để hiện nhanh.</div>}
              {preview.map(([k, v]) => (
                <React.Fragment key={k}>
                  <dt className="text-xs font-semibold text-slate-500 pt-0.5">{FIELD_LABELS[k] || k}</dt>
                  <dd className="text-slate-900 break-words">{v}</dd>
                </React.Fragment>
              ))}
            </dl>
          </div>
        </Modal>
      )}
    </div>
  );
}
