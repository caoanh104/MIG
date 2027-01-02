import React, { useEffect, useState } from 'react';
import {
  HR_FILE_KINDS,
  hrFileKindLabel,
  type HrEmployeeFile,
  type HrFileKind,
} from '../../../utils/hrEmployeeFiles';
import {
  hrFileObjectUrl,
  listHrEmployeeFiles,
  removeHrEmployeeFile,
  uploadHrEmployeeFiles,
} from '../../../lib/hrFileUpload';

const INPUT = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';

export const EmployeeDossierPanel: React.FC<{
  employeeId: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  canWrite: boolean;
}> = ({ employeeId, entity, canWrite }) => {
  const [files, setFiles] = useState<HrEmployeeFile[]>([]);
  const [kind, setKind] = useState<HrFileKind>('CCCD');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const reload = async () => {
    setFiles(await listHrEmployeeFiles(employeeId, entity));
  };

  useEffect(() => {
    let cancelled = false;
    setMessage('');
    listHrEmployeeFiles(employeeId, entity)
      .then((rows) => {
        if (!cancelled) setFiles(rows);
      })
      .catch((error: unknown) => {
        if (!cancelled) setMessage(error instanceof Error ? error.message : 'Không tải được danh sách hồ sơ.');
      });
    return () => {
      cancelled = true;
    };
  }, [employeeId, entity]);

  const onPick = async (list: FileList | null) => {
    if (!list || list.length === 0 || !canWrite) return;
    setBusy(true);
    setMessage('');
    try {
      await uploadHrEmployeeFiles(employeeId, entity, kind, Array.from(list), files.length);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được tệp lên.');
    } finally {
      try {
        await reload();
      } catch (error) {
        setMessage((current) => current || (error instanceof Error ? error.message : 'Không tải lại được danh sách hồ sơ.'));
      }
      setBusy(false);
    }
  };

  const openFile = async (file: HrEmployeeFile) => {
    setBusy(true);
    setMessage('');
    try {
      const url = await hrFileObjectUrl(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name || file.id;
      link.rel = 'noopener';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không mở được tệp.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (file: HrEmployeeFile) => {
    if (!canWrite) return;
    if (!window.confirm(`Gỡ "${file.name || file.id}" khỏi hồ sơ? Gỡ rồi không lấy lại được từ màn này.`)) return;
    setBusy(true);
    setMessage('');
    try {
      await removeHrEmployeeFile(file);
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không gỡ được tệp khỏi danh sách.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-slate-500">
        Ảnh CCCD, bằng cấp, hợp đồng đã ký và ảnh cá nhân. Tệp nằm trong kho riêng, không có đường dẫn công khai.
        Chỉ người được xem sổ lao động nhạy cảm mới mở được.
      </p>
      {canWrite && (
        <div className="grid gap-3 md:grid-cols-[1fr_2fr]">
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold text-slate-600">Loại giấy tờ</span>
            <select className={INPUT} value={kind} onChange={(event) => setKind(event.target.value as HrFileKind)}>
              {HR_FILE_KINDS.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold text-slate-600">Tải tệp lên</span>
            <input
              className={INPUT}
              type="file"
              multiple
              disabled={busy}
              accept=".png,.jpg,.jpeg,.webp,.heic,.heif,.pdf,.docx,image/png,image/jpeg,image/webp,application/pdf"
              onChange={(event) => {
                void onPick(event.target.files);
                event.target.value = '';
              }}
            />
          </label>
        </div>
      )}
      {message && <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-red-800">{message}</p>}
      {files.length === 0 && <p className="text-xs text-slate-500">Chưa có tệp hồ sơ.</p>}
      <ul className="space-y-2">
        {files.map((file) => (
          <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2">
            <div>
              <div className="font-semibold text-slate-800">{file.name || file.id}</div>
              <div className="text-[11px] text-slate-500">{hrFileKindLabel(file.kind)} · {Math.max(1, Math.round(file.size / 1024))} KB</div>
            </div>
            <div className="flex gap-2">
              <button type="button" className="rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-bold text-white" disabled={busy} onClick={() => void openFile(file)}>
                Tải xuống
              </button>
              {canWrite && (
                <button type="button" className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700" disabled={busy} onClick={() => void remove(file)}>
                  Gỡ khỏi danh sách
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};
