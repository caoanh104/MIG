import React, { useEffect, useMemo, useState } from 'react';
import type { ERPEmployee, ERPUserAccount } from '../../../types/erp';
import { recentMeetingNames } from '../../../lib/workAssignApi';
import { assignDeptOptions, parseAssignDeptKey } from '../../../utils/assignDeptOptions';
import {
  candidates,
  MAX_COORDS,
  MAX_TARGETS,
  plusDays,
  PRIORITY_TEXT,
  SOURCE_TEXT,
  type Actor,
  type AssignedTask,
  type AssignSource,
} from '../../../utils/workAssign';
import type { ERPTask } from '../../../types/erp';
import { btnGhost, btnPrimary, field } from './parts';
import { PeoplePick } from './PeoplePick';

interface Props {
  me: Actor;
  authUid: string;
  accounts: ERPUserAccount[];
  employees?: ERPEmployee[];
  today: string;
  /** Có thì sửa việc này; không thì giao việc mới. */
  editing?: AssignedTask;
  /** Gợi ý tên dự án, hợp đồng. */
  projects?: string[];
  busy: boolean;
  error: string;
  onSubmit: (payload: Record<string, unknown>) => void;
  onClose: () => void;
}

const newBatchId = () => (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).slice(0, 24);
const label = 'block text-xs font-semibold text-slate-700';

export const AssignForm: React.FC<Props> = ({ me, authUid, accounts, employees = [], today, editing, projects = [], busy, error, onSubmit, onClose }) => {
  const [batchId] = useState(newBatchId);
  const [title, setTitle] = useState(editing?.title || '');
  const [content, setContent] = useState(editing?.content || '');
  const [dueIso, setDueIso] = useState(editing ? editing.dueIso : plusDays(today, 7));
  const [workProject, setWorkProject] = useState(editing?.workProject || '');
  const [priority, setPriority] = useState<ERPTask['priority']>(editing?.priority || 'MEDIUM');
  const [mode, setMode] = useState<'people' | 'dept'>('people');
  const [uids, setUids] = useState<string[]>([]);
  const [dept, setDept] = useState('');
  const [company, setCompany] = useState(me.entity === 'MVN' || me.entity === 'MSG' ? me.entity : 'MIG');
  const [coords, setCoords] = useState<string[]>(editing?.coordUids || []);
  const [sourceKind, setSourceKind] = useState<AssignSource>('OTHER');
  const [sourceText, setSourceText] = useState('');
  const [meetings, setMeetings] = useState<string[]>([]);
  const [localError, setLocalError] = useState('');

  const people = useMemo(() => candidates(me, accounts, Date.now(), employees), [me, accounts, employees]);
  // Người phối hợp đã có mà mình không tự chọn được (Ban TGĐ chọn từ trước) vẫn giữ lại khi sửa.
  const coordPeople = useMemo(() => {
    const extra = (editing?.coordUids || []).filter((id) => !people.some((p) => p.id === id))
      .map((id) => ({ id, name: editing?.coordNames[editing.coordUids.indexOf(id)] || 'Nhân sự', title: '', departmentCode: '', departmentName: '', entity: 'ALL', head: false, headDepts: [], memberDepts: [], concurrentNotes: [] }));
    return [...people, ...extra].filter((p) => p.id !== editing?.assigneeUid && !(mode === 'people' && uids.length === 1 && uids[0] === p.id));
  }, [people, editing, uids, mode]);
  // Người vừa được chọn phụ trách thì không còn là người phối hợp.
  const activeCoords = coords.filter((id) => coordPeople.some((p) => p.id === id));
  const bosses = people.filter((p) => p.departmentCode === 'BAN_TONG_GIAM_DOC').map((p) => p.name);
  const deptOptions = useMemo(() => assignDeptOptions(company, people), [company, people]);

  useEffect(() => {
    if (editing) return undefined;
    let stop = false;
    void recentMeetingNames(authUid).then((rows) => { if (!stop) setMeetings(rows); });
    return () => { stop = true; };
  }, [authUid, editing]);

  // Người nhận dùng chung các công ty: hỏi việc thuộc công ty nào, để trưởng phòng và người phối hợp của công ty đó đọc được.
  const chosenIds = mode === 'dept' ? [parseAssignDeptKey(dept).headUid] : uids;
  const askCompany = !editing && (me.board || me.entity === 'ALL') && (mode === 'dept' || people.some((p) => p.entity === 'ALL' && chosenIds.includes(p.id)));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const issue = !title.trim() ? 'Nhập tên việc.'
      : !dueIso ? 'Chọn hạn hoàn thành.'
        : editing ? ''
          : mode === 'people' && !uids.length ? 'Chọn ít nhất một người phụ trách.'
            : mode === 'dept' && (!dept || !deptOptions.find((d) => d.key === dept)?.selectable) ? 'Chọn phòng nhận việc.'
              : sourceKind !== 'OTHER' && !sourceText.trim() ? (sourceKind === 'MEETING' ? 'Ghi tên cuộc họp.' : 'Ghi tên người kết luận, chỉ đạo.') : '';
    setLocalError(issue);
    if (issue) return;
    const base = { title: title.trim(), content: content.trim(), dueIso, priority, workProject: workProject.trim(), coordUids: activeCoords };
    if (editing) {
      onSubmit({ action: 'edit', id: editing.id, ...base });
      return;
    }
    const targetEntity = askCompany ? company : '';
    const picked = mode === 'dept' ? parseAssignDeptKey(dept) : { permissionDept: '', headUid: '', unitName: '' };
    onSubmit({ action: 'create', batchId, ...base, sourceKind, sourceText: sourceText.trim(), targetUids: mode === 'people' ? uids : [], targetDept: picked.permissionDept, targetHeadUid: picked.headUid, targetUnitName: picked.unitName, targetEntity: company });
  };
  const deptHead = deptOptions.find((d) => d.key === dept)?.headName;
  const blockedUnits = deptOptions.filter((d) => !d.selectable);

  return (
    <form onSubmit={submit} onChange={() => setLocalError('')} noValidate className="space-y-3">
      <label className={label}>Tên việc
        <input className={`${field} mt-1 font-normal`} maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className={label}>Nội dung, yêu cầu kết quả
        <textarea className={`${field} mt-1 font-normal`} rows={3} maxLength={4000} value={content} onChange={(e) => setContent(e.target.value)} />
      </label>
      <label className={label}>Dự án, hợp đồng (không bắt buộc)
        <input className={`${field} mt-1 font-normal`} maxLength={200} list="assign-project" placeholder="Chọn hoặc gõ tên dự án" value={workProject} onChange={(e) => setWorkProject(e.target.value)} />
        <datalist id="assign-project">{projects.map((x) => <option key={x} value={x} />)}</datalist>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>Hạn hoàn thành
          <input type="date" className={`${field} mt-1 font-normal`} min={editing?.dueIso && editing.dueIso < today ? editing.dueIso : today} value={dueIso} onChange={(e) => setDueIso(e.target.value)} />
        </label>
        <label className={label}>Mức ưu tiên
          <select className={`${field} mt-1 font-normal`} value={priority} onChange={(e) => setPriority(e.target.value as ERPTask['priority'])}>
            {(Object.keys(PRIORITY_TEXT) as Array<ERPTask['priority']>).map((k) => <option key={k} value={k}>{PRIORITY_TEXT[k]}</option>)}
          </select>
        </label>
      </div>

      {!editing && (
        <>
          {me.board && (
            <div role="radiogroup" aria-label="Giao cho" className="flex flex-wrap gap-4 text-xs text-slate-700">
              <span className="font-semibold">Giao cho</span>
              <label className="inline-flex items-center gap-1.5"><input type="radio" name="assign-mode" checked={mode === 'people'} onChange={() => setMode('people')} />Một hoặc nhiều người</label>
              <label className="inline-flex items-center gap-1.5"><input type="radio" name="assign-mode" checked={mode === 'dept'} onChange={() => setMode('dept')} />Cả một phòng</label>
            </div>
          )}
          {mode === 'people' ? (
            <div>
              <PeoplePick label="Người phụ trách" people={people} selected={uids} max={MAX_TARGETS} onChange={setUids} bulk />
              {uids.length > 1 && <p className="mt-1 text-[11px] text-slate-500">Mỗi người nhận một việc riêng, theo dõi và xác nhận riêng.</p>}
            </div>
          ) : (
            <>
            {askCompany && (
              <label className={label}>Việc thuộc công ty
                <select className={`${field} mt-1 font-normal`} value={company} onChange={(e) => { setCompany(e.target.value); setDept(''); }}>
                  {['MIG', 'MVN', 'MSG'].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </label>
            )}
            <label className={label}>Phòng nhận việc
              <select className={`${field} mt-1 font-normal`} value={dept} onChange={(e) => setDept(e.target.value)}>
                <option value="">Chọn phòng</option>
                {deptOptions.map((d) => <option key={d.key} value={d.key} disabled={!d.selectable}>{d.text}</option>)}
              </select>
              <span className="mt-1 block text-[11px] font-normal text-slate-500">
                {deptHead ? `Việc chuyển tới ${deptHead}, người này phân lại cho nhân viên trong phòng.` : 'Danh sách theo cơ cấu của công ty đã chọn, gồm Ban Tổng Giám đốc. Trưởng phòng nhận việc rồi phân lại cho nhân viên.'}
              </span>
              {blockedUnits.length > 0 && (
                <span className="mt-1 block text-[11px] font-normal text-amber-800">
                  {blockedUnits.map((d) => d.reason).filter((v, i, a) => a.indexOf(v) === i).join(' ')}
                </span>
              )}
            </label>
            </>
          )}
        </>
      )}

      {askCompany && mode === 'people' && (
        <label className={label}>Việc thuộc công ty
          <select className={`${field} mt-1 font-normal`} value={company} onChange={(e) => setCompany(e.target.value)}>
            {['MIG', 'MVN', 'MSG'].map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
      )}
      <PeoplePick label="Người phối hợp (không bắt buộc)" people={coordPeople} selected={activeCoords} max={MAX_COORDS} onChange={setCoords} />

      {!editing && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Nguồn việc
            <select className={`${field} mt-1 font-normal`} value={sourceKind} onChange={(e) => { setSourceKind(e.target.value as AssignSource); setSourceText(''); }}>
              {(['MEETING', 'DIRECTIVE', 'OTHER'] as const).map((k) => <option key={k} value={k}>{SOURCE_TEXT[k]}</option>)}
            </select>
          </label>
          <label className={label}>{sourceKind === 'MEETING' ? 'Cuộc họp nào' : sourceKind === 'DIRECTIVE' ? 'Kết luận của ai' : 'Ghi chú nguồn (không bắt buộc)'}
            <input className={`${field} mt-1 font-normal`} maxLength={200} list="assign-source" value={sourceText} onChange={(e) => setSourceText(e.target.value)} />
            <datalist id="assign-source">
              {(sourceKind === 'MEETING' ? meetings : sourceKind === 'DIRECTIVE' ? bosses : []).map((x) => <option key={x} value={x} />)}
            </datalist>
          </label>
        </div>
      )}

      {(localError || error) && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{localError || error}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" className={btnGhost} onClick={onClose}>Đóng</button>
        <button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Giao việc'}</button>
      </div>
    </form>
  );
};
