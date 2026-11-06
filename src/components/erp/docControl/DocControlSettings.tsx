import React, { useEffect, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { useERP } from '../../../context/ERPContext';
import { DOC_DEPARTMENTS, emptyDocSettings, settingsOpenQuestions, type DocControlSettings as Settings, type DocEntity, type TrialApproverMode } from '../../../utils/docControl';

const GROUPS = ['00', '01', '02', '03', '04', '05', '06', '07', '08', '09', '10'];

export function DocControlSettings({
  entity,
  settings,
  onShowToast,
}: {
  entity: DocEntity;
  settings: Settings | null;
  onShowToast?: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { currentUser, userAccounts } = useERP();
  const base = settings || emptyDocSettings(entity);
  const [draft, setDraft] = useState<Settings>(base);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (settings) setDraft(settings);
  }, [settings]);
  const people = userAccounts.filter((user) => user.accountKind !== 'CUSTOMER' && user.status === 'ACTIVE' && (user.entity === entity || user.entity === 'ALL'));

  const save = async () => {
    setBusy(true);
    try {
      const payload: Settings = {
        ...draft,
        id: `doc-control-${entity}`,
        kind: 'DOC_CONTROL',
        entity,
        reviewIntervalMonths: Math.min(36, Math.max(1, Number(draft.reviewIntervalMonths) || 12)),
        updatedAt: new Date().toISOString(),
        updatedByUid: currentUser?.id || '',
      };
      await setDoc(doc(db, 'erp_settings', payload.id), payload, { merge: true });
      onShowToast?.('Đã lưu cài đặt kiểm soát tài liệu.', 'success');
    } catch (error) {
      onShowToast?.(error instanceof Error ? error.message : 'Không lưu được cài đặt.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const questions = settingsOpenQuestions(draft);

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
      {questions.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">
          <p className="font-semibold">Việc còn mở</p>
          <ul className="list-disc pl-5">{questions.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
      )}
      <p className="text-xs text-slate-500">Người duyệt, thư ký tài liệu và vai trò Anh Phong / Anh Giang là cài đặt. Không gán cứng một người trong phần mềm.</p>
      <MultiPeople
        label="Thư ký tài liệu"
        people={people}
        selected={draft.controllerProfileIds}
        onChange={(ids) => setDraft({ ...draft, controllerProfileIds: ids })}
      />
      {GROUPS.map((group) => (
        <fieldset key={group} className="rounded-xl border border-slate-200 p-3">
          <legend className="px-1 font-semibold">Nhóm {group}</legend>
          <DeptChecks
            label="Phòng được lập nháp"
            selected={draft.authorDepartments[group] || []}
            onChange={(ids) => setDraft({ ...draft, authorDepartments: { ...draft.authorDepartments, [group]: ids } })}
          />
          <MultiPeople
            label="Người duyệt cuối"
            people={people}
            selected={draft.approverProfileIds[group] || []}
            onChange={(ids) => setDraft({ ...draft, approverProfileIds: { ...draft.approverProfileIds, [group]: ids } })}
          />
          <DeptChecks
            label="Trưởng phòng cũng được duyệt"
            selected={draft.approverDeptHeads[group] || []}
            onChange={(ids) => setDraft({ ...draft, approverDeptHeads: { ...draft.approverDeptHeads, [group]: ids } })}
          />
          <DeptChecks
            label="Phòng được mở tệp ban hành (để trống = mọi nhân sự cùng pháp nhân)"
            selected={draft.defaultFileReaders[group] || []}
            onChange={(ids) => setDraft({ ...draft, defaultFileReaders: { ...draft.defaultFileReaders, [group]: ids } })}
          />
        </fieldset>
      ))}
      <label className="block">
        Thử nghiệm cần duyệt
        <select
          value={draft.trialApproverMode}
          onChange={(event) => setDraft({ ...draft, trialApproverMode: event.target.value as TrialApproverMode })}
          className="mt-1 rounded-lg border border-slate-300 px-2 py-1"
        >
          <option value="SAME">Cùng người duyệt ban hành</option>
          <option value="DEPT_HEAD_ONLY">Chỉ trưởng phòng</option>
          <option value="NONE">Không cần duyệt</option>
        </select>
      </label>
      <label className="block">
        Cách đánh số phiên bản mặc định
        <select value={draft.revScheme} onChange={(event) => setDraft({ ...draft, revScheme: event.target.value as 'ALPHA' | 'NUMERIC' })} className="mt-1 rounded-lg border border-slate-300 px-2 py-1">
          <option value="ALPHA">A, B, C…</option>
          <option value="NUMERIC">1.0, 1.1…</option>
        </select>
      </label>
      <label className="block">
        Chu kỳ rà soát (tháng)
        <input type="number" min={1} max={36} value={draft.reviewIntervalMonths} onChange={(event) => setDraft({ ...draft, reviewIntervalMonths: Number(event.target.value) })} className="mt-1 w-24 rounded-lg border border-slate-300 px-2 py-1" />
      </label>
      {(['PHONG', 'GIANG'] as const).map((key) => {
        const alias = draft.ownerAliases[key] || { label: '', profileId: '', roleTitle: '' };
        return (
          <fieldset key={key} className="rounded-xl border border-slate-200 p-3">
            <legend className="px-1 font-semibold">{key}</legend>
            <label className="mr-3">Tên trên danh mục
              <input value={alias.label} onChange={(event) => setDraft({ ...draft, ownerAliases: { ...draft.ownerAliases, [key]: { ...alias, label: event.target.value } } })} className="ml-2 rounded border border-slate-300 px-2 py-1" />
            </label>
            <label className="mr-3">Chức danh
              <input value={alias.roleTitle} onChange={(event) => setDraft({ ...draft, ownerAliases: { ...draft.ownerAliases, [key]: { ...alias, roleTitle: event.target.value } } })} className="ml-2 rounded border border-slate-300 px-2 py-1" />
            </label>
            <label>Hồ sơ
              <select value={alias.profileId} onChange={(event) => setDraft({ ...draft, ownerAliases: { ...draft.ownerAliases, [key]: { ...alias, profileId: event.target.value } } })} className="ml-2 rounded border border-slate-300 px-2 py-1">
                <option value="">Chưa gắn</option>
                {people.map((person) => <option key={person.id} value={person.id}>{person.fullName} · {person.email}</option>)}
              </select>
            </label>
          </fieldset>
        );
      })}
      <label className="block">
        Ghi chú pháp nhân sở hữu danh mục
        <textarea value={draft.ownerEntityNote} onChange={(event) => setDraft({ ...draft, ownerEntityNote: event.target.value })} maxLength={2000} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
      </label>
      <button type="button" disabled={busy} onClick={save} className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white">Lưu cài đặt</button>
    </div>
  );
}

function DeptChecks({ label, selected, onChange }: { label: string; selected: string[]; onChange: (ids: string[]) => void }) {
  return (
    <div className="mt-2">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <div className="flex flex-wrap gap-2">
        {DOC_DEPARTMENTS.map((dept) => (
          <label key={dept.code} className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              checked={selected.includes(dept.code)}
              onChange={(event) => onChange(event.target.checked ? [...selected, dept.code] : selected.filter((id) => id !== dept.code))}
            />
            {dept.label}
          </label>
        ))}
      </div>
    </div>
  );
}

function MultiPeople({
  label,
  people,
  selected,
  onChange,
}: {
  label: string;
  people: Array<{ id: string; fullName: string; email: string }>;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <label className="mt-2 block">
      {label}
      <select
        multiple
        value={selected}
        onChange={(event) => onChange([...event.target.selectedOptions].map((option) => option.value))}
        className="mt-1 h-24 w-full rounded-lg border border-slate-300 px-2 py-1"
      >
        {people.map((person) => <option key={person.id} value={person.id}>{person.fullName} · {person.email}</option>)}
      </select>
    </label>
  );
}
