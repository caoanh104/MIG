import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useERP } from '../../../context/ERPContext';
import { auth } from '../../../lib/firebase';
import { writeCapability } from '../../../lib/capabilityApi';
import { saveLibraryFile, subscribeLibrary, uploadLibraryFile } from '../../../lib/libraryApi';
import { buildLibraryFile, canWriteLibrary, currentVersion, formatBytes, libraryFileId, newLibraryIssue, type LibraryFile, type NewLibraryInput } from '../../../utils/library';
import { CAPABILITY_ROOT, underRoot } from '../../../utils/capabilityLibrary';
import { CATEGORY_FOLDERS, type SeedCert } from '../../../utils/capabilityRecords';
import {
  CAPABILITY_CATEGORIES,
  CAPABILITY_OFFICE_DEPT,
  CAPABILITY_UPLOAD_SOURCE,
  CATEGORY_LABELS,
  fieldsIssue,
  NUMBER_OPTIONAL,
  readFields,
  vnToday,
  type CapabilityCategory,
  type CapabilityDoc,
  type CapabilityEntity,
  type CapabilityFields,
  type CapabilityFileRef,
  type SubmitKind,
} from '../../../../functions/src/capability';
import { Modal } from '../../common/Modal';

export type FormTarget =
  | { mode: 'NEW' }
  | { mode: 'SEED'; seed: SeedCert }
  | { mode: 'EDIT' | 'RENEW'; doc: CapabilityDoc };

interface Props {
  target: FormTarget;
  entities: CapabilityEntity[];
  defaultEntity: CapabilityEntity;
  onClose: () => void;
  onSaved: () => void;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const input = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs font-normal disabled:bg-slate-100';
const label = 'block text-[11px] font-bold text-slate-700';
const EMPTY: CapabilityFields = {
  title: '', category: 'ISO', certNumber: '', issuer: '', issuedOn: '', expiresOn: '', noExpiry: false, scope: '', file: null,
};

function initial(target: FormTarget): CapabilityFields {
  if (target.mode === 'NEW') return EMPTY;
  if (target.mode === 'SEED') {
    const s = target.seed;
    return { ...EMPTY, title: s.title, category: s.category, certNumber: s.certNumber, issuer: s.issuer, issuedOn: s.issuedOn };
  }
  const base = target.mode === 'EDIT' ? target.doc.draft || target.doc.current : target.doc.current;
  if (!base) return EMPTY;
  const { title, category, certNumber, issuer, issuedOn, expiresOn, noExpiry, scope, file } = base;
  // Bản cấp lại: số hiệu, ngày và bản scan phải nhập theo giấy mới.
  if (target.mode === 'RENEW') return { ...EMPTY, title, category, issuer, scope };
  return { title, category, certNumber, issuer, issuedOn, expiresOn, noExpiry, scope, file };
}

/** Biểu mẫu thêm / sửa / gửi bản cấp lại hồ sơ năng lực. Lưu xong là chờ Ban Tổng Giám đốc duyệt. */
export const CapabilityForm: React.FC<Props> = ({ target, entities, defaultEntity, onClose, onSaved, onShowToast }) => {
  const { currentUser } = useERP();
  const uid = auth.currentUser?.uid || '';
  const doc = target.mode === 'EDIT' || target.mode === 'RENEW' ? target.doc : null;
  const start = useMemo(() => initial(target), [target]);
  const [fields, setFields] = useState<CapabilityFields>(start);
  const [entity, setEntity] = useState<CapabilityEntity>(doc?.entity || defaultEntity);
  const [changeNote, setChangeNote] = useState(target.mode === 'EDIT' ? doc?.draft?.changeNote || '' : '');
  const [source, setSource] = useState<'KEEP' | 'UPLOAD' | 'LIBRARY' | 'NONE'>(start.file ? 'KEEP' : 'UPLOAD');
  const [picked, setPicked] = useState<File | null>(null);
  const [libraryId, setLibraryId] = useState('');
  const [library, setLibrary] = useState<LibraryFile[]>([]);
  const [issue, setIssue] = useState('');
  const [busy, setBusy] = useState(false);
  // Tệp đã tải lên nhưng lưu hồ sơ lỗi: lần bấm sau dùng lại, không tải thêm bản nữa.
  const uploaded = useRef<{ file: File; entity: string; ref: CapabilityFileRef } | null>(null);

  useEffect(
    () => subscribeLibrary(currentUser, uid, (all) => setLibrary(all.filter((f) => f.status === 'ACTIVE' && underRoot(f.folder, CAPABILITY_ROOT))), () => undefined),
    [currentUser, uid],
  );

  const set = <K extends keyof CapabilityFields>(key: K, value: CapabilityFields[K]) => {
    setIssue('');
    setFields((prev) => ({ ...prev, [key]: value }));
  };
  // Tệp cũ nằm trong kho của pháp nhân cũ: đổi pháp nhân thì phải chọn lại tệp.
  const keepable = !!start.file?.path.startsWith(`library/${entity}/`);
  const changeEntity = (next: CapabilityEntity) => {
    setEntity(next);
    setLibraryId('');
    setIssue('');
    setSource((prev) => (prev === 'KEEP' && !start.file?.path.startsWith(`library/${next}/`) ? 'UPLOAD' : prev));
  };
  const choices = library.filter((f) => f.entity === entity).sort((a, b) => a.title.localeCompare(b.title, 'vi'));
  const canUpload = canWriteLibrary(currentUser, entity, CAPABILITY_OFFICE_DEPT);

  const attach = async (clean: Omit<CapabilityFields, 'file'>): Promise<CapabilityFileRef | null> => {
    if (source === 'NONE') return null;
    if (source === 'KEEP') return start.file;
    if (source === 'LIBRARY') {
      const file = choices.find((f) => f.id === libraryId);
      const version = file && currentVersion(file);
      if (!file || !version) throw new Error('Chọn tệp trong Thư viện, hoặc chọn Chưa đính kèm.');
      return { fileId: file.id, path: version.path, name: version.name, size: version.size };
    }
    if (!picked) throw new Error('Chọn tệp cần tải lên, hoặc chọn Chưa đính kèm.');
    if (uploaded.current && uploaded.current.file === picked && uploaded.current.entity === entity) return uploaded.current.ref;
    const form: NewLibraryInput = {
      id: libraryFileId(), entity, ownerDept: CAPABILITY_OFFICE_DEPT, folder: CATEGORY_FOLDERS[clean.category],
      title: clean.certNumber ? `${clean.title} (${clean.certNumber})` : clean.title, viewLevel: 'PHONG_BAN',
    };
    const bad = newLibraryIssue(form, picked);
    if (bad) throw new Error(bad);
    const up = await uploadLibraryFile({ fileId: form.id, entity, ownerDept: form.ownerDept, rev: 1 }, picked);
    await saveLibraryFile({ ...buildLibraryFile(form, { path: up.path, name: picked.name, size: picked.size, contentType: up.contentType, note: '' }, currentUser?.fullName || 'Văn phòng', uid, new Date().toISOString()), uploadSource: CAPABILITY_UPLOAD_SOURCE });
    const ref: CapabilityFileRef = { fileId: form.id, path: up.path, name: picked.name, size: picked.size };
    uploaded.current = { file: picked, entity, ref };
    return ref;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const clean = readFields(fields);
    const bad = fieldsIssue(clean, vnToday(Date.now()));
    if (bad) { setIssue(bad); return; }
    setBusy(true);
    setIssue('');
    try {
      const file = await attach(clean);
      const kind: SubmitKind = target.mode === 'RENEW' || (target.mode === 'EDIT' && doc?.draft?.kind === 'RENEW') ? 'RENEW' : doc ? 'EDIT' : 'NEW';
      await writeCapability({
        action: 'submit', entity, kind, fields: { ...clean, file }, changeNote: changeNote.trim(),
        ...(doc ? { id: doc.id, ifMatch: doc.updatedAt } : {}),
        ...(target.mode === 'SEED' ? { seedKey: target.seed.key } : {}),
      });
      onShowToast('Đã gửi, chờ Ban Tổng Giám đốc duyệt.', 'success');
      onSaved();
    } catch (error) {
      setIssue(error instanceof Error ? error.message : 'Không gửi được. Thử lại sau.');
    } finally {
      setBusy(false);
    }
  };

  const heading = target.mode === 'NEW' ? 'Thêm hồ sơ năng lực'
    : target.mode === 'SEED' ? 'Cập nhật chứng nhận có sẵn'
      : target.mode === 'RENEW' ? 'Gửi bản cấp lại'
        : doc?.draft ? 'Sửa bản gửi duyệt' : 'Sửa hồ sơ năng lực';

  return (
    <Modal open onClose={() => { if (!busy) onClose(); }} className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4">
      <form noValidate onSubmit={submit} aria-label={heading} className="my-4 w-full max-w-2xl space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{heading}</h3>
          <p className="mt-1 text-xs text-slate-600">
            {target.mode === 'SEED' && 'Một số ô được điền từ thẻ có sẵn. Đối chiếu với bản giấy rồi mới gửi. '}
            {doc?.current && 'Bản đang dùng vẫn giữ nguyên cho đến khi bản này được duyệt. '}
            Gửi xong hồ sơ ở trạng thái chờ Ban Tổng Giám đốc duyệt.
          </p>
          {target.mode === 'EDIT' && doc?.draft?.state === 'REJECTED' && (
            <p className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-800">{doc.draft.rejectedBy} trả lại: {doc.draft.rejectReason}</p>
          )}
        </div>

        <label className={label}>Tên hồ sơ, chứng nhận
          <input className={input} value={fields.title} maxLength={200} onChange={(e) => set('title', e.target.value)} />
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className={label}>Loại
            <select className={input} value={fields.category} onChange={(e) => set('category', e.target.value as CapabilityCategory)}>
              {CAPABILITY_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
            </select>
          </label>
          <label className={label}>Pháp nhân
            <select className={input} value={entity} disabled={!!doc?.current || entities.length < 2} onChange={(e) => { changeEntity(e.target.value as CapabilityEntity); }}>
              {(entities.includes(entity) ? entities : [entity, ...entities]).map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </label>
          <label className={label}>{NUMBER_OPTIONAL.includes(fields.category) ? 'Số hiệu (nếu có)' : 'Số hiệu'}
            <input className={input} value={fields.certNumber} maxLength={100} onChange={(e) => set('certNumber', e.target.value)} />
          </label>
          <label className={label}>Nơi cấp
            <input className={input} value={fields.issuer} maxLength={200} onChange={(e) => set('issuer', e.target.value)} />
          </label>
          <label className={label}>Ngày cấp
            <input type="date" className={input} value={fields.issuedOn} onChange={(e) => set('issuedOn', e.target.value)} />
          </label>
          <div>
            <label className={label}>Ngày hết hạn
              <input type="date" className={input} value={fields.expiresOn} disabled={fields.noExpiry} onChange={(e) => set('expiresOn', e.target.value)} />
            </label>
            <label className="mt-1 flex items-center gap-1.5 text-xs text-slate-700">
              <input type="checkbox" checked={fields.noExpiry} onChange={(e) => { setIssue(''); setFields((p) => ({ ...p, noExpiry: e.target.checked, expiresOn: e.target.checked ? '' : p.expiresOn })); }} /> Không thời hạn
            </label>
          </div>
        </div>
        <label className={label}>Phạm vi áp dụng (sản phẩm, nhà máy, hoạt động)
          <textarea className={input} rows={2} maxLength={1000} value={fields.scope} onChange={(e) => set('scope', e.target.value)} />
        </label>

        <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs">
          <legend className="px-1 text-[11px] font-bold text-slate-700">Bản scan đính kèm</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {keepable && <label className="flex items-center gap-1.5"><input type="radio" name="cap-file" checked={source === 'KEEP'} onChange={() => setSource('KEEP')} /> Giữ tệp {start.file?.name}</label>}
            <label className="flex items-center gap-1.5"><input type="radio" name="cap-file" checked={source === 'UPLOAD'} onChange={() => setSource('UPLOAD')} /> Tải tệp mới</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="cap-file" checked={source === 'LIBRARY'} onChange={() => setSource('LIBRARY')} /> Chọn tệp đã có trong Thư viện</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="cap-file" checked={source === 'NONE'} onChange={() => setSource('NONE')} /> Chưa đính kèm</label>
          </div>
          {source === 'UPLOAD' && (canUpload ? (
            <>
              <input type="file" aria-label="Tệp tải lên" className={input} onChange={(e) => { setPicked(e.target.files?.[0] || null); setIssue(''); }} />
              <p className="text-slate-500">Tối đa 25 MB. Khi chờ duyệt, tệp để mức xem Theo phòng ban của Văn phòng; duyệt xong thì nhân sự cùng pháp nhân mở được.</p>
            </>
          ) : <p className="text-slate-500">Tài khoản này không tải tệp lên Thư viện được. Chọn tệp đã có, hoặc nhờ Phòng Hành chính - Văn phòng tải lên.</p>)}
          {source === 'LIBRARY' && (choices.length ? (
            <>
              <select aria-label="Tệp trong Thư viện" className={input} value={libraryId} onChange={(e) => { setLibraryId(e.target.value); setIssue(''); }}>
                <option value="">Chọn tệp</option>
                {choices.map((f) => <option key={f.id} value={f.id}>{f.title} · {currentVersion(f)?.name} · {formatBytes(currentVersion(f)?.size || 0)}</option>)}
              </select>
              <p className="text-slate-500">Mức xem của tệp giữ như đang đặt trong Thư viện.</p>
            </>
          ) : <p className="text-slate-500">Thư mục Hồ sơ năng lực của {entity} chưa có tệp nào.</p>)}
        </fieldset>

        <label className={label}>Ghi chú cho người duyệt (nếu có)
          <textarea className={input} rows={2} maxLength={1000} value={changeNote} onChange={(e) => setChangeNote(e.target.value)} />
        </label>

        {issue && <p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs font-semibold text-rose-700">{issue}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">Đóng</button>
          <button type="submit" disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50">{busy ? 'Đang gửi…' : 'Gửi duyệt'}</button>
        </div>
      </form>
    </Modal>
  );
};
