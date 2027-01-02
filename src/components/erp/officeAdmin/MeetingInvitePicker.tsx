import React, { useMemo } from 'react';
import { legacyPicks } from '../../../utils/loginProfiles';
import { useERP } from '../../../context/ERPContext';
import { vietnamIso } from '../../../utils/vietnamYear';
import { concurrentLinks, concurrentLabel, isOwnPrimaryUnit } from '../../../utils/deptMembership';
import { collectSecondments } from '../../../utils/personnelSecondment';
import { DEPARTMENT_LABELS, isDepartmentCode } from '../../../utils/secondmentDept';
import {
  departmentGroups,
  departmentState,
  MAX_MEETING_PARTICIPANTS,
  toggleDepartment,
  type InvitePerson,
} from '../../../utils/meetingNotify';

interface Props {
  people: InvitePerson[];
  /** Pháp nhân của cuộc họp: "Mời cả phòng" chỉ lấy người cùng pháp nhân (hoặc tài khoản ALL). */
  entity: string;
  selected: string[];
  onChange: (ids: string[]) => void;
}

const todayIso = () => vietnamIso();
const deptLabel = (code: string) => (isDepartmentCode(code) ? DEPARTMENT_LABELS[code] : code);

/**
 * Thành phần họp: tích cả phòng ban để mời hết nhân sự đang làm việc, rồi bỏ bớt từng người nếu cần.
 * Người kiêm nhiệm vào phòng (Cơ cấu tổ chức → Nhân sự kiêm nhiệm) cũng được tính vào phòng đó.
 */
const MeetingInvitePicker: React.FC<Props> = ({ people, entity, selected, onChange }) => {
  const { employees, userAccounts } = useERP();
  // Lịch họp lưu từ trước có thể ghi hồ sơ cũ: hiện thêm dòng đó để bỏ ra, không tính khi mời cả phòng.
  const former = legacyPicks(userAccounts, selected);
  const links = useMemo(() => concurrentLinks(people, collectSecondments(employees || []), employees || [], todayIso()), [people, employees]);
  const groups = useMemo(() => departmentGroups(people, entity, links, deptLabel), [people, entity, links]);
  const concurrentNote = useMemo(() => {
    const notes = new Map<string, string[]>();
    const seen = new Set<string>();
    links.filter((link) => !entity || link.entity === entity).forEach((link) => {
      const person = people.find((p) => p.id === link.uid);
      if (person && isOwnPrimaryUnit(person, link)) return;
      const key = `${link.uid}|${link.secondmentId}`;
      if (seen.has(key)) return;
      seen.add(key);
      notes.set(link.uid, [...(notes.get(link.uid) || []), `${concurrentLabel(link.kind)} ${link.hostUnit} (${link.entity})${link.allocationPct ? ` ${link.allocationPct}%` : ''}`]);
    });
    return notes;
  }, [links, entity]);
  const over = selected.length > MAX_MEETING_PARTICIPANTS;
  return (
    <fieldset className="rounded-lg border border-slate-200 p-2 text-xs sm:col-span-2">
      <legend className="px-1 font-semibold">Thành phần <span className={over ? 'text-red-700' : 'font-normal text-slate-500'}>({selected.length}/{MAX_MEETING_PARTICIPANTS} người)</span></legend>
      {groups.length > 0 && (
        <div className="mb-2 border-b border-slate-100 pb-2">
          <p className="mb-1 text-[11px] font-semibold text-slate-600">Mời cả phòng (tích để thêm mọi người của phòng, bỏ tích để rút cả phòng):</p>
          {groups.map((group) => {
            const state = departmentState(selected, group);
            return (
              <label key={group.code} className="mr-3 inline-flex items-center gap-1 py-0.5">
                <input
                  type="checkbox"
                  aria-label={`Mời cả phòng ${group.name}`}
                  checked={state === 'all'}
                  ref={(el) => { if (el) el.indeterminate = state === 'some'; }}
                  onChange={() => onChange(toggleDepartment(selected, group, state !== 'all'))}
                />
                {group.name} <span className="text-slate-400">({group.uids.length}{group.concurrentUids?.length ? `, gồm ${group.concurrentUids.length} kiêm nhiệm` : ''})</span>
              </label>
            );
          })}
        </div>
      )}
      <div className="max-h-36 overflow-auto">
        {[...people, ...former].map((person) => (
          <label key={person.id} className="mr-3 inline-flex items-center gap-1 py-0.5">
            <input type="checkbox" checked={selected.includes(person.id)} onChange={(event) => onChange(event.target.checked ? [...selected, person.id] : selected.filter((id) => id !== person.id))} />
            {person.fullName} <span className="text-slate-400">({[former.some((x) => x.id === person.id) ? 'hồ sơ cũ, nên bỏ chọn' : person.departmentName, ...(concurrentNote.get(person.id) || [])].filter(Boolean).join('; ')})</span>
          </label>
        ))}
      </div>
      {over && <p className="mt-1 text-red-700">Mỗi cuộc họp mời tối đa {MAX_MEETING_PARTICIPANTS} người. Bỏ bớt người trước khi lưu.</p>}
    </fieldset>
  );
};

export default MeetingInvitePicker;
