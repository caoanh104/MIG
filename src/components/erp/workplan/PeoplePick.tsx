import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { searchCandidate, type Candidate } from '../../../utils/workAssign';
import { orgUnitLabel } from '../../../utils/orgStructure';
import { btnGhost, field } from './parts';

interface Props {
  label: string;
  people: Candidate[];
  selected: string[];
  max: number;
  onChange: (ids: string[]) => void;
  /** Cho bấm chọn nhanh cả nhóm đang lọc. */
  bulk?: boolean;
}

/** Chọn nhiều người: tìm theo tên, lọc lãnh đạo hoặc theo phòng. */
export const PeoplePick: React.FC<Props> = ({ label, people, selected, max, onChange, bulk }) => {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const depts = useMemo(() => {
    const map = new Map<string, string>();
    people.forEach((p) => {
      const codes = p.memberDepts?.length ? p.memberDepts : (p.departmentCode ? [p.departmentCode] : []);
      codes.forEach((code) => {
        if (!code || map.has(code)) return;
        map.set(code, orgUnitLabel({ entity: p.entity, departmentCode: code as never, departmentName: code === p.departmentCode ? p.departmentName : '' }) || p.departmentName || code);
      });
    });
    return [...map].sort((a, b) => a[1].localeCompare(b[1], 'vi'));
  }, [people]);
  const shown = people.filter((p) => searchCandidate(p, q) && (!group || (group === 'HEAD' ? p.head : (p.memberDepts || [p.departmentCode]).includes(group))));
  const chosen = selected.map((id) => people.find((p) => p.id === id)).filter((p): p is Candidate => !!p);
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id].slice(0, max));
  return (
    <fieldset className="rounded-lg border border-slate-200 p-2">
      <legend className="px-1 text-xs font-semibold text-slate-700">{label}{selected.length ? ` (${selected.length})` : ''}</legend>
      {chosen.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1">
          {chosen.map((p) => (
            <button key={p.id} type="button" onClick={() => toggle(p.id)} aria-label={`Bỏ ${p.name}`} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-800 hover:bg-indigo-100">
              {p.name}<X className="h-3 w-3" />
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <input className={`${field} min-w-32 flex-1`} placeholder="Tìm theo tên, chức danh" aria-label={`${label}: tìm theo tên`} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={`${field} max-w-52`} aria-label={`${label}: lọc theo phòng`} value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">Tất cả</option>
          <option value="HEAD">Lãnh đạo, trưởng phòng</option>
          {depts.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </div>
      <ul className="mt-2 max-h-44 overflow-y-auto rounded border border-slate-100">
        {shown.length === 0 && <li className="p-2 text-xs text-slate-500">Không có ai khớp.</li>}
        {shown.map((p) => (
          <li key={p.id}>
            <label className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-xs hover:bg-slate-50">
              <input type="checkbox" checked={selected.includes(p.id)} disabled={!selected.includes(p.id) && selected.length >= max} onChange={() => toggle(p.id)} />
              <span className="min-w-0"><b className="font-semibold text-slate-800">{p.name}</b> <span className="text-slate-500">{[p.title, p.departmentName, p.entity === 'ALL' ? '' : p.entity, ...(p.concurrentNotes || [])].filter(Boolean).join(' · ')}</span></span>
            </label>
          </li>
        ))}
      </ul>
      {bulk && shown.length > 1 && (
        <button type="button" className={`${btnGhost} mt-2`} onClick={() => onChange([...new Set([...selected, ...shown.map((p) => p.id)])].slice(0, max))}>
          Chọn cả {Math.min(shown.length, max)} người đang hiện
        </button>
      )}
      {selected.length >= max && <p className="mt-1 text-[11px] text-amber-700">Tối đa {max} người.</p>}
    </fieldset>
  );
};
