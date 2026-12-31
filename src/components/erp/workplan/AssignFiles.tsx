import React, { useRef, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import { ASSIGN_FILES_PER_SEND, fileIssue, openAssignFile, type AssignFile } from '../../../lib/workAssignFiles';
import { btnGhost, fmtTime } from './parts';

export const sizeText = (bytes: number): string =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Chọn tệp gửi kèm khi báo hoàn thành, cập nhật tiến độ, trao đổi. */
export const FilePick: React.FC<{ label: string; files: File[]; disabled: boolean; onChange: (files: File[]) => void; onIssue: (message: string) => void }> = ({ label, files, disabled, onChange, onIssue }) => {
  const input = useRef<HTMLInputElement>(null);
  const add = (list: FileList | null) => {
    const picked = [...(list || [])];
    const issues = picked.map(fileIssue).filter(Boolean);
    const same = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
    const good = picked.filter((f) => !fileIssue(f) && !files.some((x) => same(x, f)));
    const next = [...files, ...good];
    if (next.length > ASSIGN_FILES_PER_SEND) issues.push(`Mỗi lần gửi tối đa ${ASSIGN_FILES_PER_SEND} tệp.`);
    onChange(next.slice(0, ASSIGN_FILES_PER_SEND));
    onIssue(issues.join(' '));
    if (input.current) input.current.value = '';
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-700">{label}</span>
        <button type="button" className={btnGhost} disabled={disabled || files.length >= ASSIGN_FILES_PER_SEND} onClick={() => input.current?.click()}><Paperclip className="h-3.5 w-3.5" />Chọn tệp</button>
        <span className="text-[11px] text-slate-500">Tối đa {ASSIGN_FILES_PER_SEND} tệp, mỗi tệp 25 MB</span>
        <input ref={input} type="file" multiple className="hidden" aria-label={label} onClick={(e) => e.stopPropagation()} onChange={(e) => { e.stopPropagation(); add(e.target.files); }} />
      </div>
      {files.length > 0 && (
        <ul className="mt-1 space-y-1">
          {files.map((f, i) => (
            <li key={`${f.name}-${f.lastModified}-${f.size}`} className="flex items-center gap-2 rounded bg-white px-2 py-1">
              <span className="min-w-0 flex-1 truncate text-slate-800">{f.name}</span><span className="shrink-0 text-slate-500">{sizeText(f.size)}</span>
              <button type="button" aria-label={`Bỏ ${f.name}`} disabled={disabled} className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-slate-100" onClick={() => onChange(files.filter((_, k) => k !== i))}><X className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** Tệp đã gửi của việc: bấm để mở; người được phép thì bỏ được. */
export const TaskFiles: React.FC<{ taskId: string; files: AssignFile[]; busy: boolean; canRemove: (file: AssignFile) => boolean; onRemove: (file: AssignFile) => void }> = ({ taskId, files, busy, canRemove, onRemove }) => {
  const [error, setError] = useState('');
  const [asking, setAsking] = useState('');
  if (!files.length) return null;
  const open = (path: string) => {
    setError('');
    openAssignFile(taskId, path).catch((err) => setError(err instanceof Error ? err.message : 'Không mở được tệp.'));
  };
  return (
    <div>
      <h4 className="mb-1 font-semibold text-slate-700">Tệp đính kèm ({files.length})</h4>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {[...files].reverse().map((f) => (
          <li key={f.path} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
            <button type="button" className="min-w-0 max-w-full truncate text-left font-semibold text-indigo-700 hover:underline" onClick={() => open(f.path)}>{f.name}</button>
            <span className="text-[11px] text-slate-500">{[sizeText(f.size), f.by, fmtTime(f.at), f.act].filter(Boolean).join(' · ')}</span>
            {canRemove(f) && (asking === f.path ? (
              <span className="ml-auto inline-flex gap-2">
                <button type="button" className="font-semibold text-red-700 hover:underline" disabled={busy} onClick={() => { setAsking(''); onRemove(f); }}>Bỏ tệp này</button>
                <button type="button" className="text-slate-600 hover:underline" onClick={() => setAsking('')}>Giữ lại</button>
              </span>
            ) : <button type="button" className="ml-auto text-slate-500 hover:underline" disabled={busy} onClick={() => setAsking(f.path)}>Bỏ</button>)}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-1 rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</p>}
    </div>
  );
};
