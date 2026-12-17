import React, { useEffect, useMemo, useState } from 'react';
import { Archive, FileText, Folder, FolderOpen, History, Plus, Search, Upload } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { auth } from '../../../lib/firebase';
import { openLibraryFile, saveLibraryFile, subscribeLibrary, uploadLibraryFile } from '../../../lib/libraryApi';
import { DOC_DEPARTMENTS } from '../../../utils/docControl';
import {
  addLibraryVersion,
  buildLibraryFile,
  canUploadAnything,
  canWriteLibrary,
  currentVersion,
  DEFAULT_FOLDERS,
  folderTree,
  formatBytes,
  inFolder,
  isLibraryBoard,
  libraryFileId,
  newLibraryIssue,
  VIEW_LEVEL_HINTS,
  VIEW_LEVEL_LABELS,
  type LibraryEntity,
  type LibraryFile,
  type LibraryViewLevel,
} from '../../../utils/library';
import { rootFolderIssue, underRoot } from '../../../utils/capabilityLibrary';
import { folderInputIssue } from '../../../utils/libraryFolders';
import { FolderLookalikeHint, folderHasFiles, MoveToFolderButton, RenameFolderButton } from './FolderTools';

interface Props {
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  /** Chỉ hiện và tải vào thư mục này (vd. Mục 18: "Hồ sơ năng lực"). Bỏ trống = cả thư viện. */
  root?: string;
  /** Thư mục gợi ý khi có root. */
  rootFolders?: string[];
  title?: string;
  description?: string;
  moduleCode?: string;
}

const input = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';
const deptLabel = (code: string) => DOC_DEPARTMENTS.find((d) => d.code === code)?.label || code;
const when = (iso: string) => (iso ? new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '');

/** Thư viện tài liệu chung: cây thư mục, tải lên, thay bản mới, xem theo mức xem. */
const LibraryPanel: React.FC<Props> = ({ onShowToast, root = '', rootFolders, title, description, moduleCode = '22_VAN_THU' }) => {
  const { currentUser, recordAuditLog, userAccounts } = useERP();
  const uid = auth.currentUser?.uid || '';
  const [files, setFiles] = useState<LibraryFile[]>([]);
  const [error, setError] = useState('');
  const [folder, setFolder] = useState('');
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const actor = currentUser?.fullName || 'Nhân sự MIG';
  const board = isLibraryBoard(currentUser);

  useEffect(() => {
    setError('');
    return subscribeLibrary(currentUser, uid, (all) => setFiles(root ? all.filter((f) => underRoot(f.folder, root)) : all), setError);
  }, [currentUser, uid, root]);

  const tree = useMemo(
    () => folderTree([...(root ? rootFolders || [root] : DEFAULT_FOLDERS), ...files.map((f) => f.folder)]).filter((t) => underRoot(t.path, root)),
    [files, root, rootFolders]
  );
  const shown = files
    .filter((f) => (showArchived ? f.status === 'ARCHIVED' : f.status !== 'ARCHIVED'))
    .filter((f) => inFolder(f, folder))
    .filter((f) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return [f.title, f.note, f.folder, currentVersion(f)?.name || ''].some((s) => s.toLowerCase().includes(q));
    })
    .sort((a, b) => a.folder.localeCompare(b.folder, 'vi') || a.title.localeCompare(b.title, 'vi'));

  const audit = async (file: LibraryFile, action: string, summary: string) => {
    try {
      await recordAuditLog({ moduleCode, action, targetId: file.id, targetCode: file.title.slice(0, 60), summary, entity: file.entity });
    } catch {
      // Nhật ký lỗi không chặn thao tác chính.
    }
  };

  const open = async (file: LibraryFile, path: string) => {
    try {
      await openLibraryFile(file.id, path);
      void audit(file, 'MO_TAI_LIEU', `Mở ${file.title}`);
    } catch (e) {
      onShowToast(e instanceof Error ? e.message : 'Không mở được tệp.', 'error');
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <FolderOpen className="h-4 w-4 text-amber-600" /> {title || 'Thư viện tài liệu chung'}
          </h3>
          <p className="text-xs text-slate-500">
            {description || 'Biểu mẫu, quy chế, hồ sơ pháp lý và tài liệu họp của công ty. Thay bản mới thì bản cũ vẫn được giữ để xem lại.'}
          </p>
        </div>
        {canUploadAnything(currentUser) && (
          <button type="button" onClick={() => setCreating(true)} className="flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-white">
            <Plus className="h-3.5 w-3.5" /> Tải tài liệu lên
          </button>
        )}
      </div>

      {error && <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}

      {creating && currentUser && (
        <CreateForm
          busy={busy}
          folders={tree.map((t) => t.path)}
          defaultFolder={folder || (root ? (rootFolders || [root])[0] : '')}
          defaultEntity={(currentUser.entity === 'MVN' || currentUser.entity === 'MSG' ? currentUser.entity : 'MIG') as LibraryEntity}
          allowEntity={board || currentUser.entity === 'ALL'}
          defaultDept={currentUser.departmentCode === 'BAN_TONG_GIAM_DOC' || !currentUser.departmentCode ? 'PHONG_HANH_CHINH_NHAN_SU' : currentUser.departmentCode}
          canWrite={(entity, dept) => canWriteLibrary(currentUser, entity, dept)}
          people={(userAccounts || [])
            .filter((u) => u.status === 'ACTIVE' && u.accountKind !== 'CUSTOMER' && u.id !== uid)
            .map((u) => ({ uid: u.id, name: u.fullName || u.email || u.id }))}
          onCancel={() => setCreating(false)}
          onSubmit={async (form, picked) => {
            const issue = newLibraryIssue(form, picked) || folderInputIssue(form.folder) || rootFolderIssue(form.folder, root);
            if (issue) { onShowToast(issue, 'error'); return; }
            if (!picked) return;
            setBusy(true);
            try {
              const up = await uploadLibraryFile({ fileId: form.id, entity: form.entity, ownerDept: form.ownerDept, rev: 1 }, picked);
              const record = buildLibraryFile(form, { path: up.path, name: picked.name, size: picked.size, contentType: up.contentType, note: '' }, actor, uid, new Date().toISOString());
              await saveLibraryFile(record);
              void audit(record, 'TAI_LEN_TAI_LIEU', `Tải lên ${record.title} (${record.folder})`);
              onShowToast(`Đã tải lên "${record.title}"`, 'success');
              setCreating(false);
              setFolder(record.folder);
            } catch (e) {
              onShowToast(e instanceof Error ? e.message : 'Không tải lên được.', 'error');
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        <nav className="space-y-0.5 rounded-xl bg-slate-50 p-2 text-xs" aria-label="Thư mục">
          <button type="button" onClick={() => setFolder('')} className={`flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left ${folder === '' ? 'bg-amber-100 font-bold text-amber-900' : 'text-slate-700'}`}>
            <Folder className="h-3.5 w-3.5" /> Tất cả ({files.filter((f) => f.status !== 'ARCHIVED').length})
          </button>
          {tree.map((t) => {
            const count = files.filter((f) => f.status !== 'ARCHIVED' && inFolder(f, t.path)).length;
            return (
              <button key={t.path} type="button" onClick={() => setFolder(t.path)} style={{ paddingLeft: 8 + t.depth * 14 }}
                className={`flex w-full items-center gap-1.5 rounded py-1.5 pr-2 text-left ${folder === t.path ? 'bg-amber-100 font-bold text-amber-900' : 'text-slate-700'}`}>
                <Folder className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{t.name}</span> <span className="text-slate-400">({count})</span>
              </button>
            );
          })}
          {folder && canUploadAnything(currentUser) && folderHasFiles(files, folder) && (
            <RenameFolderButton folder={folder} files={files} folders={tree.map((t) => t.path)} root={root} actor={actor}
              canWrite={(f) => canWriteLibrary(currentUser, f.entity, f.ownerDept)} onShowToast={onShowToast} onAudit={audit} onRenamed={setFolder} />
          )}
          <label className="mt-2 flex items-center gap-1.5 px-2 pt-2 text-slate-500">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Xem tài liệu đã lưu trữ
          </label>
        </nav>

        <div className="space-y-2 lg:col-span-3">
          <div className="relative">
            <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input aria-label="Tìm tài liệu" placeholder="Tìm theo tên, ghi chú, tên tệp" value={search} onChange={(e) => setSearch(e.target.value)} className={`${input} pl-7`} />
          </div>
          {shown.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">{folder ? 'Thư mục này chưa có tài liệu.' : 'Chưa có tài liệu nào.'}</p>
          ) : shown.map((f) => {
            const cur = currentVersion(f);
            const writable = canWriteLibrary(currentUser, f.entity, f.ownerDept);
            return (
              <div key={f.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900"><FileText className="h-3.5 w-3.5 text-amber-600" />{f.title}</div>
                    <div className="mt-0.5 text-slate-500">
                      {f.folder} · {f.entity} · {deptLabel(f.ownerDept)} · <span className={f.viewLevel === 'MAT' ? 'font-bold text-rose-700' : ''}>{VIEW_LEVEL_LABELS[f.viewLevel]}</span>
                    </div>
                    {cur && <div className="text-slate-400">Bản {cur.rev} · {cur.name} · {formatBytes(cur.size)} · {cur.by} · {when(cur.at)}</div>}
                    {f.note && <div className="mt-1 text-slate-600">{f.note}</div>}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    {writable && <MoveToFolderButton file={f} folders={tree.map((t) => t.path)} root={root} actor={actor} onShowToast={onShowToast} onAudit={audit} />}
                    {cur && <button type="button" onClick={() => open(f, cur.path)} className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white">Mở / tải về</button>}
                    <button type="button" onClick={() => setOpenId(openId === f.id ? null : f.id)} className="flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1.5">
                      <History className="h-3.5 w-3.5" /> Bản cũ ({Math.max(0, f.versions.length - 1)})
                    </button>
                  </div>
                </div>
                {openId === f.id && (
                  <div className="mt-2 space-y-2 border-t border-slate-100 pt-2">
                    <ol className="space-y-1">
                      {[...f.versions].reverse().map((v) => (
                        <li key={v.rev} className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">Bản {v.rev}{v.rev === f.currentRev ? ' (đang dùng)' : ''}</span>
                          <span className="text-slate-500">{v.name} · {formatBytes(v.size)} · {v.by} · {when(v.at)}{v.note ? ` · ${v.note}` : ''}</span>
                          <button type="button" onClick={() => open(f, v.path)} className="font-bold text-amber-700">Mở</button>
                        </li>
                      ))}
                    </ol>
                    {writable && f.status === 'ACTIVE' && (
                      <NewVersion busy={busy} onSubmit={async (picked, note) => {
                        setBusy(true);
                        try {
                          const up = await uploadLibraryFile({ fileId: f.id, entity: f.entity, ownerDept: f.ownerDept, rev: f.currentRev + 1 }, picked);
                          const next = addLibraryVersion(f, { path: up.path, name: picked.name, size: picked.size, contentType: up.contentType, note: note.trim().slice(0, 300) }, actor, uid, new Date().toISOString());
                          await saveLibraryFile(next);
                          void audit(next, 'THAY_BAN_MOI', `${f.title}: thay bản ${next.currentRev}`);
                          onShowToast(`Đã thay bản ${next.currentRev} cho "${f.title}"`, 'success');
                        } catch (e) {
                          onShowToast(e instanceof Error ? e.message : 'Không thay được bản mới.', 'error');
                        } finally {
                          setBusy(false);
                        }
                      }} />
                    )}
                    {writable && (
                      <button type="button" disabled={busy} className="flex items-center gap-1 font-bold text-slate-600"
                        onClick={async () => {
                          const archived = f.status === 'ACTIVE';
                          try {
                            await saveLibraryFile({ ...f, status: archived ? 'ARCHIVED' : 'ACTIVE', updatedBy: actor, updatedAt: new Date().toISOString() });
                            void audit(f, archived ? 'LUU_TRU_TAI_LIEU' : 'DUNG_LAI_TAI_LIEU', `${archived ? 'Lưu trữ' : 'Dùng lại'} ${f.title}`);
                            onShowToast(archived ? 'Đã chuyển vào mục lưu trữ.' : 'Đã đưa tài liệu dùng lại.', 'success');
                          } catch (e) {
                            onShowToast(e instanceof Error ? e.message : 'Không lưu được.', 'error');
                          }
                        }}>
                        <Archive className="h-3.5 w-3.5" /> {f.status === 'ACTIVE' ? 'Chuyển vào lưu trữ (không còn dùng)' : 'Dùng lại tài liệu này'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

function NewVersion({ busy, onSubmit }: { busy: boolean; onSubmit: (file: File, note: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState('');
  return (
    <form className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-2" onSubmit={(e) => { e.preventDefault(); if (file) onSubmit(file, note); }}>
      <Upload className="h-3.5 w-3.5 text-amber-700" />
      <input type="file" aria-label="Tệp bản mới" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs" />
      <input aria-label="Ghi chú bản mới" placeholder="Sửa gì ở bản này" value={note} onChange={(e) => setNote(e.target.value)} className="min-w-40 flex-1 rounded border border-slate-300 p-1.5 text-xs" />
      <button disabled={busy || !file} className="rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white disabled:opacity-50">Thay bản mới</button>
    </form>
  );
}

type CreateFormValue = {
  id: string; entity: LibraryEntity; ownerDept: string; folder: string; title: string; note: string;
  viewLevel: LibraryViewLevel; deptCodes: string[]; viewers: Array<{ uid: string; name: string }>;
};

function CreateForm({ busy, folders, defaultFolder, defaultEntity, allowEntity, defaultDept, canWrite, people, onCancel, onSubmit }: {
  busy: boolean; folders: string[]; defaultFolder: string; defaultEntity: LibraryEntity; allowEntity: boolean; defaultDept: string;
  canWrite: (entity: string, dept: string) => boolean; people: Array<{ uid: string; name: string }>;
  onCancel: () => void; onSubmit: (form: CreateFormValue, file: File | null) => void;
}) {
  const [f, setF] = useState<CreateFormValue>({
    id: libraryFileId(), entity: defaultEntity, ownerDept: defaultDept, folder: defaultFolder || DEFAULT_FOLDERS[0],
    title: '', note: '', viewLevel: 'NOI_BO', deptCodes: [], viewers: [],
  });
  const [file, setFile] = useState<File | null>(null);
  const [viewerPick, setViewerPick] = useState('');
  const depts = DOC_DEPARTMENTS.filter((d) => canWrite(f.entity, d.code));
  return (
    <form className="grid grid-cols-1 gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs md:grid-cols-2"
      onSubmit={(e) => { e.preventDefault(); onSubmit(f, file); }}>
      <label className="md:col-span-2">Tệp (PDF, Word, Excel, ảnh scan; tối đa 25 MB)
        <input type="file" aria-label="Tệp tài liệu" className={input} onChange={(e) => {
          const picked = e.target.files?.[0] || null;
          setFile(picked);
          if (picked && !f.title) setF({ ...f, title: picked.name.replace(/\.[^.]+$/, '') });
        }} />
      </label>
      <label>Tên tài liệu<input aria-label="Tên tài liệu" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={input} /></label>
      <label>Thư mục (phân cấp bằng dấu /)
        <input aria-label="Thư mục" list="lib-folders" value={f.folder} onChange={(e) => setF({ ...f, folder: e.target.value })} className={input} />
        <datalist id="lib-folders">{folders.map((p) => <option key={p} value={p} />)}</datalist>
        <FolderLookalikeHint value={f.folder} folders={folders} onUse={(path) => setF({ ...f, folder: path })} />
      </label>
      {allowEntity && (
        <label>Pháp nhân<select aria-label="Pháp nhân" value={f.entity} onChange={(e) => setF({ ...f, entity: e.target.value as LibraryEntity })} className={input}>
          {(['MIG', 'MVN', 'MSG'] as LibraryEntity[]).map((x) => <option key={x}>{x}</option>)}
        </select></label>
      )}
      <label>Phòng quản lý<select aria-label="Phòng quản lý" value={f.ownerDept} onChange={(e) => setF({ ...f, ownerDept: e.target.value })} className={input}>
        {depts.map((d) => <option key={d.code} value={d.code}>{d.label}</option>)}
      </select></label>
      <label>Mức xem<select aria-label="Mức xem" value={f.viewLevel} onChange={(e) => setF({ ...f, viewLevel: e.target.value as LibraryViewLevel })} className={input}>
        {(Object.keys(VIEW_LEVEL_LABELS) as LibraryViewLevel[]).map((v) => <option key={v} value={v}>{VIEW_LEVEL_LABELS[v]}</option>)}
      </select><span className="text-[11px] text-slate-500">{VIEW_LEVEL_HINTS[f.viewLevel]}</span></label>
      {f.viewLevel === 'PHONG_BAN' && (
        <fieldset className="md:col-span-2"><legend>Phòng được xem thêm</legend>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {DOC_DEPARTMENTS.map((d) => (
              <label key={d.code} className="flex items-center gap-1">
                <input type="checkbox" checked={f.deptCodes.includes(d.code)} onChange={(e) => setF({ ...f, deptCodes: e.target.checked ? [...f.deptCodes, d.code] : f.deptCodes.filter((c) => c !== d.code) })} />{d.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {f.viewLevel !== 'NOI_BO' && (
        <div className="md:col-span-2">
          <div>Người được xem đích danh {people.length === 0 && <span className="text-slate-500">(chỉ quản trị mới thấy danh sách nhân sự để chọn)</span>}</div>
          {people.length > 0 && (
            <div className="flex gap-2">
              <select aria-label="Chọn người được xem" value={viewerPick} onChange={(e) => setViewerPick(e.target.value)} className={input}>
                <option value="">Chọn người</option>
                {people.filter((p) => !f.viewers.some((v) => v.uid === p.uid)).map((p) => <option key={p.uid} value={p.uid}>{p.name}</option>)}
              </select>
              <button type="button" className="rounded-lg border border-slate-300 px-3" onClick={() => {
                const hit = people.find((p) => p.uid === viewerPick);
                if (hit) { setF({ ...f, viewers: [...f.viewers, hit] }); setViewerPick(''); }
              }}>Thêm</button>
            </div>
          )}
          <div className="mt-1 flex flex-wrap gap-1">
            {f.viewers.map((v) => (
              <button key={v.uid} type="button" className="rounded-full bg-white px-2 py-0.5" onClick={() => setF({ ...f, viewers: f.viewers.filter((x) => x.uid !== v.uid) })}>{v.name} ✕</button>
            ))}
          </div>
        </div>
      )}
      <label className="md:col-span-2">Ghi chú<input aria-label="Ghi chú tài liệu" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className={input} /></label>
      <div className="flex gap-2 md:col-span-2">
        <button disabled={busy} className="rounded-lg bg-amber-600 px-3 py-2 font-bold text-white disabled:opacity-60">{busy ? 'Đang tải lên...' : 'Tải lên'}</button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-3 py-2">Hủy</button>
      </div>
    </form>
  );
}

export default LibraryPanel;
