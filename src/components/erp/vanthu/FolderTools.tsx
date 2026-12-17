import React, { useMemo, useState } from 'react';
import { AlertTriangle, Folder, FolderInput, PenLine, X } from 'lucide-react';
import { folderTree, normalizeFolder, type LibraryFile } from '../../../utils/library';
import {
  findLookalikeFolder,
  folderInputIssue,
  inFolderBranch,
  moveFileIssue,
  planFolderRename,
  renameResultMessage,
} from '../../../utils/libraryFolders';
import { applyFolderChanges, moveLibraryFile } from '../../../lib/libraryFolderApi';

type Toast = (message: string, type?: 'success' | 'info' | 'error') => void;
type Audit = (file: LibraryFile, action: string, summary: string) => void;

const inputCls = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';

/** Cảnh báo khi đường dẫn gõ vào gần giống một thư mục đã có (khác hoa/thường, dấu, khoảng trắng). */
export function FolderLookalikeHint({ value, folders, onUse }: { value: string; folders: string[]; onUse: (path: string) => void }) {
  const { suggestion, lookalikes } = useMemo(() => findLookalikeFolder(value, folders), [value, folders]);
  if (!lookalikes.length) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 rounded-lg bg-amber-100 p-2 text-[11px] text-amber-900" role="status">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      <span>
        Đã có thư mục gần giống: {lookalikes.map((l) => `"${l.existing}"`).join(', ')}. Gõ khác đi sẽ tạo thư mục mới.
      </span>
      <button type="button" onClick={() => onUse(suggestion)} className="rounded bg-amber-600 px-2 py-0.5 font-bold text-white">
        Dùng thư mục có sẵn
      </button>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-4 text-xs shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h4 className="text-sm font-bold text-slate-900">{title}</h4>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Ô chọn thư mục: bấm chọn trên cây có sẵn hoặc gõ đường dẫn mới (có gợi ý và cảnh báo gần giống). */
function FolderPicker({ value, onChange, folders, exclude = '' }: { value: string; onChange: (v: string) => void; folders: string[]; exclude?: string }) {
  const tree = useMemo(() => folderTree(folders), [folders]);
  const picked = normalizeFolder(value);
  return (
    <div className="space-y-2">
      <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-1">
        {tree.map((t) => (
          <button key={t.path} type="button" disabled={!!exclude && t.path === exclude} onClick={() => onChange(t.path)}
            style={{ paddingLeft: 8 + t.depth * 14 }}
            className={`flex w-full items-center gap-1.5 rounded py-1 pr-2 text-left disabled:opacity-40 ${picked === t.path ? 'bg-amber-100 font-bold text-amber-900' : 'text-slate-700 hover:bg-white'}`}>
            <Folder className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{t.name}</span>
          </button>
        ))}
      </div>
      <label className="block">Hoặc gõ đường dẫn (phân cấp bằng dấu /, tối đa 5 cấp)
        <input aria-label="Thư mục đích" list="lib-folder-tools" value={value} onChange={(e) => onChange(e.target.value)} className={inputCls} />
        <datalist id="lib-folder-tools">{tree.map((t) => <option key={t.path} value={t.path} />)}</datalist>
      </label>
      <FolderLookalikeHint value={value} folders={folders} onUse={onChange} />
    </div>
  );
}

/** Nút "Chuyển thư mục" trên một tài liệu. Chỉ hiện cho người sửa được tài liệu đó. */
export function MoveToFolderButton({ file, folders, root = '', actor, onShowToast, onAudit, onMoved }: {
  file: LibraryFile; folders: string[]; root?: string; actor: string;
  onShowToast: Toast; onAudit: Audit; onMoved?: (folder: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(file.folder);
  const [busy, setBusy] = useState(false);
  const issue = moveFileIssue(file, target, root);
  const isNew = !issue && !folderTree(folders).some((t) => t.path === normalizeFolder(target));
  const submit = async () => {
    if (issue) { onShowToast(issue, 'error'); return; }
    const to = normalizeFolder(target);
    setBusy(true);
    try {
      await moveLibraryFile(file.id, to, actor);
      onAudit(file, 'CHUYEN_THU_MUC', `${file.title}: ${file.folder} → ${to}`);
      onShowToast(`Đã chuyển "${file.title}" sang ${to}`, 'success');
      setOpen(false);
      onMoved?.(to);
    } catch (e) {
      onShowToast(e instanceof Error ? e.message : 'Không chuyển được.', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" onClick={() => { setTarget(file.folder); setOpen(true); }} className="flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1.5">
        <FolderInput className="h-3.5 w-3.5" /> Chuyển thư mục
      </button>
      {open && (
        <Modal title={`Chuyển "${file.title}" sang thư mục khác`} onClose={() => setOpen(false)}>
          <p className="mb-2 text-slate-500">Đang ở: <b>{file.folder}</b></p>
          <FolderPicker value={target} onChange={setTarget} folders={folders} />
          {issue && target && <p className="mt-2 text-rose-700">{issue}</p>}
          {isNew && <p className="mt-2 text-slate-600">Thư mục này chưa có, sẽ được tạo mới.</p>}
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={busy || !!issue} onClick={submit} className="rounded-lg bg-amber-600 px-3 py-2 font-bold text-white disabled:opacity-50">
              {busy ? 'Đang chuyển...' : 'Chuyển'}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 px-3 py-2">Hủy</button>
          </div>
        </Modal>
      )}
    </>
  );
}

/**
 * Nút "Đổi tên thư mục" cho thư mục đang chọn. Đổi cả nhánh: mọi tài liệu trong thư mục và thư mục con.
 * Kiểm tra quyền trên từng tài liệu trước; có tài liệu không sửa được thì không ghi gì.
 */
export function RenameFolderButton({ folder, files, folders, root = '', canWrite, actor, onShowToast, onAudit, onRenamed }: {
  folder: string; files: LibraryFile[]; folders: string[]; root?: string;
  canWrite: (file: LibraryFile) => boolean; actor: string;
  onShowToast: Toast; onAudit: Audit; onRenamed?: (folder: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(folder);
  const [busy, setBusy] = useState(false);
  const plan = useMemo(() => planFolderRename(files, folder, target, canWrite, root), [files, folder, target, canWrite, root]);
  const archivedCount = plan.changes.filter((c) => files.find((f) => f.id === c.id)?.status === 'ARCHIVED').length;
  if (!folder) return null;
  const submit = async () => {
    if (plan.issue) { onShowToast(plan.issue, 'error'); return; }
    setBusy(true);
    try {
      const result = await applyFolderChanges(plan.changes, actor);
      for (const c of result.done) {
        const f = files.find((x) => x.id === c.id);
        if (f) onAudit(f, 'DOI_TEN_THU_MUC', `${f.title}: ${c.from} → ${c.to} (đổi tên thư mục ${plan.from} → ${plan.to})`);
      }
      const message = renameResultMessage(result.done.length, result.failed.map((c) => c.title));
      if (result.failed.length) {
        onShowToast(`${message}${result.error ? ` Lý do: ${result.error}` : ''}`, 'error');
      } else {
        onShowToast(message, 'success');
        setOpen(false);
        onRenamed?.(plan.to);
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" onClick={() => { setTarget(folder); setOpen(true); }} className="mt-1 flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left font-semibold text-amber-800 hover:bg-amber-50">
        <PenLine className="h-3.5 w-3.5" /> Đổi tên / chuyển thư mục này
      </button>
      {open && (
        <Modal title="Đổi tên hoặc chuyển cả thư mục" onClose={() => setOpen(false)}>
          <p className="mb-2 text-slate-600">
            Thư mục: <b>{folder}</b>. Mọi tài liệu trong thư mục này và các thư mục con sẽ đi theo, thư mục con giữ nguyên tên.
            Muốn đổi tên thì sửa phần cuối; muốn chuyển cả thư mục vào chỗ khác thì sửa phần đầu đường dẫn.
          </p>
          <FolderPicker value={target} onChange={setTarget} folders={folders} exclude={normalizeFolder(folder)} />
          <div className="mt-2 space-y-1">
            {!folderInputIssue(target) && plan.changes.length > 0 && !plan.issue && (
              <p className="text-slate-700">
                Sẽ chuyển <b>{plan.changes.length}</b> tài liệu{archivedCount ? ` (kể cả ${archivedCount} tài liệu đã lưu trữ)` : ''} sang <b>{plan.to}</b>.
              </p>
            )}
            {plan.mergesInto && !plan.issue && <p className="text-amber-800">Thư mục đích đã có tài liệu khác: các tài liệu sẽ được gộp vào đó.</p>}
            {plan.issue && target && <p className="text-rose-700">{plan.issue}</p>}
            {plan.blocked.length > 0 && (
              <ul className="max-h-32 list-disc overflow-y-auto pl-5 text-rose-700">
                {plan.blocked.map((b) => <li key={b.id}><b>{b.title}</b>: {b.reason}</li>)}
              </ul>
            )}
            <p className="text-[11px] text-slate-500">
              Chỉ chuyển các tài liệu bạn xem được. Tài liệu mật mà bạn không được xem (nếu có) vẫn ở đường dẫn cũ; người có quyền xem tài liệu đó cần chuyển riêng.
            </p>
          </div>
          {plan.changes.length > 0 && !plan.issue && (
            <details className="mt-2 text-slate-600">
              <summary className="cursor-pointer">Xem danh sách tài liệu sẽ chuyển</summary>
              <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto">
                {plan.changes.map((c) => <li key={c.id}>{c.title}: <span className="text-slate-400">{c.from}</span> → {c.to}</li>)}
              </ul>
            </details>
          )}
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={busy || !!plan.issue} onClick={submit} className="rounded-lg bg-amber-600 px-3 py-2 font-bold text-white disabled:opacity-50">
              {busy ? 'Đang chuyển...' : 'Đổi tên thư mục'}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 px-3 py-2">Hủy</button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Có tài liệu nào (người dùng xem được) trong nhánh thư mục không. */
export function folderHasFiles(files: LibraryFile[], folder: string): boolean {
  return files.some((f) => inFolderBranch(f.folder, folder));
}
