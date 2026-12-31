import React, { useMemo, useRef, useState } from 'react';
import type { ERPUserAccount } from '../../../types/erp';
import {
  candidates,
  canDelegate,
  canFormalize,
  canManageTask,
  canWorkOn,
  daysLate,
  dueState,
  formalizerNames,
  isInformal,
  mayAssign,
  PRIORITY_TEXT,
  SOURCE_TEXT,
  statusText,
  type Actor,
  type AssignedTask,
} from '../../../utils/workAssign';
import { uploadAssignFile, type SentFile } from '../../../lib/workAssignFiles';
import { FilePick, TaskFiles } from './AssignFiles';
import { btnGhost, btnPrimary, field, fmtDate, fmtTime } from './parts';

type Mode = '' | 'progress' | 'complete' | 'return' | 'reassign' | 'cancel' | 'note';

interface Props {
  me: Actor;
  task: AssignedTask;
  accounts: ERPUserAccount[];
  today: string;
  busy: boolean;
  error: string;
  onAct: (payload: Record<string, unknown>, done: string) => void;
  onEdit: () => void;
}

const label = 'block text-xs font-semibold text-slate-700';

export const AssignDetail: React.FC<Props> = ({ me, task, accounts, today, busy: saving, error, onAct, onEdit }) => {
  const [mode, setMode] = useState<Mode>('');
  const [note, setNote] = useState('');
  const [late, setLate] = useState('');
  const [progress, setProgress] = useState(Math.min(task.progress, 99));
  const [toUid, setToUid] = useState('');
  const [localError, setLocalError] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState('');
  // Tệp đã lên rồi thì lần bấm gửi lại không tải lại.
  const sent = useRef(new Map<File, SentFile>());
  const busy = saving || !!uploading;

  const t = task as unknown as Record<string, unknown>;
  const informal = isInformal(task);
  // Việc họp do trình duyệt ghi đã xong thì chưa tính là đóng: giao chính thức thì máy chủ đưa về đang làm.
  const closed = (task.status === 'DONE' && !informal) || !!task.cancelledAt;
  const review = task.status === 'REVIEW';
  const formalize = canFormalize(me, task);
  const manage = !informal && canManageTask(me, t);
  const work = !informal && canWorkOn(me, t);
  const delegate = !informal && canDelegate(me, t);
  const overdue = dueState(task, today) === 'overdue';
  const needLate = overdue && !(task.lateReason && task.lateFor === task.dueIso);
  const people = useMemo(() => candidates(me, accounts).filter((p) => p.id !== task.assigneeUid), [me, accounts, task.assigneeUid]);
  const open = (next: Mode) => { setMode(next); setNote(''); setLate(''); setLocalError(''); setFiles([]); setProgress(Math.min(task.progress, 99)); };

  const withFiles = mode === 'progress' || mode === 'complete' || mode === 'note';
  const send = async () => {
    const need = mode === 'return' && !note.trim() ? 'Ghi rõ cần làm lại phần nào.'
      : mode === 'cancel' && !note.trim() ? 'Ghi lý do hủy việc.'
        : mode === 'note' && !note.trim() && !files.length ? 'Nhập nội dung trao đổi hoặc chọn tệp.'
          : mode === 'reassign' && !toUid ? 'Chọn người nhận việc.'
            : (mode === 'progress' || mode === 'complete') && needLate && !late.trim() ? 'Việc đã quá hạn. Ghi lý do chậm.' : '';
    setLocalError(need);
    if (need || !mode) return;
    const done = {
      progress: 'Đã cập nhật tiến độ.', complete: 'Đã báo hoàn thành.', return: 'Đã trả lại việc.',
      reassign: 'Đã phân lại việc.', cancel: 'Đã hủy việc.', note: 'Đã gửi trao đổi.',
    }[mode];
    const attached: SentFile[] = [];
    try {
      for (const [i, file] of (withFiles ? files : []).entries()) {
        setUploading(`Đang tải tệp ${i + 1}/${files.length}…`);
        const up = sent.current.get(file) || await uploadAssignFile(task.id, file);
        sent.current.set(file, up);
        attached.push(up);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Không tải được tệp lên.');
      return;
    } finally {
      setUploading('');
    }
    onAct({
      action: mode, id: task.id, note: note.trim(),
      ...(mode === 'progress' ? { progress } : {}),
      ...(mode === 'progress' || mode === 'complete' ? { lateReason: late.trim() } : {}),
      ...(mode === 'reassign' ? { toUid } : {}),
      ...(attached.length ? { files: attached } : {}),
    }, done);
  };

  const info: Array<[string, string]> = [
    ['Người phụ trách', [task.assignee, task.targetKind === 'DEPT' ? `việc giao cho ${task.department}` : task.department].filter(Boolean).join(', ')],
    ...(task.viaName ? [['Người phân lại', task.viaName] as [string, string]] : []),
    ['Người phối hợp', task.coordNames.join(', ') || 'Không có'],
    ['Người giao', task.giverName || '—'],
    ['Nguồn', task.sourceKind === 'MEETING' ? task.sourceText || SOURCE_TEXT.MEETING : task.sourceKind === 'DIRECTIVE' ? `Kết luận của ${task.sourceText}` : task.sourceText || SOURCE_TEXT.OTHER],
    ...(task.workProject ? [['Dự án', task.workProject] as [string, string]] : []),
    ['Hạn hoàn thành', task.dueIso ? `${fmtDate(task.dueIso)}${overdue ? ` (quá hạn ${daysLate(task.dueIso, today)} ngày)` : ''}` : 'Chưa đặt hạn'],
    ['Mức ưu tiên', PRIORITY_TEXT[task.priority]],
    ['Trạng thái', `${statusText(task)}${closed ? '' : `, ${task.progress}%`}`],
  ];
  const submitText: Record<Exclude<Mode, ''>, string> = {
    progress: 'Lưu tiến độ', complete: 'Báo hoàn thành', return: 'Trả lại', reassign: 'Phân lại', cancel: 'Hủy việc', note: 'Gửi trao đổi',
  };

  return (
    <div className="space-y-3 text-xs">
      {task.content && <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-slate-700">{task.content}</p>}
      <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {info.map(([k, v]) => (
          <div key={k} className="flex gap-2">
            <dt className="w-28 shrink-0 text-slate-500">{k}</dt>
            <dd className={`font-medium ${k === 'Hạn hoàn thành' && overdue ? 'text-red-700' : 'text-slate-800'}`}>{v}</dd>
          </div>
        ))}
      </dl>
      {task.returnReason && !closed && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">Bị trả lại: {task.returnReason}</p>}
      {task.lateReason && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">Lý do chậm: {task.lateReason}</p>}
      {task.doneNote && (review || task.status === 'DONE') && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-900">Kết quả: {task.doneNote}</p>}
      {task.cancelReason && <p className="rounded-lg bg-slate-100 px-3 py-2 text-slate-700">Lý do hủy: {task.cancelReason}</p>}

      {informal && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
          Việc ghi trong biên bản họp, chưa giao chính thức. {formalize ? 'Bấm Giao chính thức để giao và theo dõi việc này.' : `Người giao chính thức được: ${formalizerNames(task, accounts)}.`}
        </p>
      )}
      {!mode && (
        <div className="flex flex-wrap gap-2">
          {formalize && <button type="button" className={btnPrimary} disabled={busy} onClick={() => onAct({ action: 'adopt', id: task.id }, 'Đã giao chính thức.')}>Giao chính thức</button>}
          {!closed && review && manage && (
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => onAct({ action: 'confirm', id: task.id }, 'Đã xác nhận hoàn thành.')}>Xác nhận hoàn thành</button>
          )}
          {!closed && review && (manage || (delegate && !me.ids.includes(task.assigneeUid))) && (
            <button type="button" className={btnGhost} disabled={busy} onClick={() => open('return')}>Trả lại</button>
          )}
          {!closed && !review && work && (
            <>
              <button type="button" className={btnPrimary} disabled={busy} onClick={() => open('complete')}>Báo hoàn thành</button>
              <button type="button" className={btnGhost} disabled={busy} onClick={() => open('progress')}>Cập nhật tiến độ</button>
            </>
          )}
          {!closed && !review && (delegate || (manage && mayAssign(me))) && <button type="button" className={btnGhost} disabled={busy} onClick={() => open('reassign')}>{delegate ? 'Phân lại cho nhân viên' : 'Chuyển người khác'}</button>}
          {!closed && manage && <button type="button" className={btnGhost} disabled={busy} onClick={onEdit}>Sửa việc</button>}
          {!closed && manage && <button type="button" className={btnGhost} disabled={busy} onClick={() => open('cancel')}>Hủy việc</button>}
          {!informal && <button type="button" className={btnGhost} disabled={busy} onClick={() => open('note')}>Trao đổi, gửi tệp</button>}
        </div>
      )}
      {mode && (
        <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3" onChange={() => setLocalError('')}>
          {mode === 'progress' && (
            <label className={label}>Tiến độ: {progress}%
              <input type="range" min={0} max={99} step={1} className="mt-1 w-full" value={progress} onChange={(e) => setProgress(Number(e.target.value))} />
            </label>
          )}
          {mode === 'reassign' && (
            <label className={label}>Người nhận việc
              <select className={`${field} mt-1 font-normal`} value={toUid} onChange={(e) => setToUid(e.target.value)}>
                <option value="">Chọn người</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.title ? ` (${p.title})` : ''}{me.board ? `, ${p.departmentName}` : ''}</option>)}
              </select>
            </label>
          )}
          {(mode === 'progress' || mode === 'complete') && overdue && (
            <label className={label}>Lý do chậm{needLate ? '' : ' (đã ghi, sửa nếu cần)'}
              <textarea className={`${field} mt-1 font-normal`} rows={2} maxLength={1000} value={late} onChange={(e) => setLate(e.target.value)} />
            </label>
          )}
          <label className={label}>
            {{ progress: 'Đã làm được gì (không bắt buộc)', complete: 'Kết quả công việc (không bắt buộc)', return: 'Cần làm lại phần nào', reassign: 'Dặn thêm (không bắt buộc)', cancel: 'Lý do hủy', note: 'Nội dung trao đổi (bỏ trống được nếu gửi tệp)' }[mode]}
            <textarea className={`${field} mt-1 font-normal`} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {withFiles && <FilePick label={mode === 'note' ? 'Tệp gửi kèm' : 'Tệp kết quả'} files={files} disabled={busy} onChange={(next) => { setFiles(next); setLocalError(''); }} onIssue={setLocalError} />}
          <div className="flex gap-2">
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => void send()}>{uploading || (saving ? 'Đang lưu…' : submitText[mode])}</button>
            <button type="button" className={btnGhost} disabled={busy} onClick={() => open('')}>Quay lại</button>
          </div>
        </div>
      )}
      {(localError || error) && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{localError || error}</p>}

      <TaskFiles taskId={task.id} files={task.files} busy={busy}
        canRemove={(f) => !closed && !informal && (manage || (me.ids.includes(f.byUid) && !review))}
        onRemove={(f) => onAct({ action: 'removeFile', id: task.id, path: f.path }, 'Đã bỏ tệp.')} />

      {task.log.length > 0 && (
        <div>
          <h4 className="mb-1 font-semibold text-slate-700">Quá trình</h4>
          <ol className="space-y-1 border-l-2 border-slate-200 pl-3">
            {[...task.log].reverse().map((row, i) => (
              <li key={`${row.at}-${i}`} className="text-slate-600">
                <span className="text-slate-400">{fmtTime(row.at)}</span> <b className="font-semibold text-slate-800">{row.by}</b>: {row.act}{row.text ? `. ${row.text}` : ''}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
};
