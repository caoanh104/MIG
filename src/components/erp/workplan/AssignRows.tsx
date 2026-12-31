import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Paperclip } from 'lucide-react';
import { daysLate, dueState, statusText, type AssignedTask } from '../../../utils/workAssign';
import { groupTasks, type GroupBy } from '../../../utils/assignGroups';
import { fmtDate } from './parts';

interface Props {
  tasks: AssignedTask[];
  groupBy: GroupBy;
  today: string;
  onOpen: (id: string) => void;
}

/** Bảng việc được giao; có thể chia thành từng nhóm phòng ban hoặc dự án, bấm tên nhóm để thu gọn. */
export const AssignRows: React.FC<Props> = ({ tasks, groupBy, today, onOpen }) => {
  const [closed, setClosed] = useState<string[]>([]);
  const groups = groupBy ? groupTasks(tasks, groupBy, today) : [];
  const row = (t: AssignedTask) => {
    const due = dueState(t, today);
    return (
      <tr key={t.id} className="cursor-pointer border-b border-slate-100 align-top hover:bg-indigo-50/50" onClick={() => onOpen(t.id)}>
        <td className="max-w-md px-3 py-2">
          <button type="button" className="text-left font-semibold text-slate-800 hover:underline">{t.title}</button>
          {t.files.length > 0 && <span className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] text-slate-500" title={`${t.files.length} tệp đính kèm`}><Paperclip className="h-3 w-3" />{t.files.length}</span>}
          <div className="text-[11px] text-slate-500">
            {t.priority === 'HIGH' && <span className="font-semibold text-red-700">Ưu tiên cao. </span>}
            {[t.sourceKind === 'DIRECTIVE' ? `Kết luận của ${t.sourceText}` : t.sourceText, groupBy !== 'project' && t.workProject ? `Dự án: ${t.workProject}` : ''].filter(Boolean).join('. ')}
          </div>
        </td>
        <td className="px-3 py-2">{t.assignee}<div className="text-[11px] text-slate-500">{t.targetKind === 'DEPT' ? `Giao cho ${t.department}` : t.department}</div></td>
        <td className="px-3 py-2">{t.giverName || '—'}</td>
        <td className={`whitespace-nowrap px-3 py-2 ${due === 'overdue' ? 'font-semibold text-red-700' : due === 'soon' ? 'font-semibold text-amber-700' : ''}`}>
          {fmtDate(t.dueIso) || 'Chưa đặt'}{due === 'overdue' && <div className="text-[11px]">Quá {daysLate(t.dueIso, today)} ngày</div>}
        </td>
        <td className="px-3 py-2">{t.progress}%</td>
        <td className="px-3 py-2">{statusText(t)}{t.lateReason && t.status !== 'DONE' && <div className="max-w-52 text-[11px] text-amber-800">Chậm: {t.lateReason}</div>}</td>
      </tr>
    );
  };
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full min-w-[760px] text-xs">
        <thead>
          <tr className="border-b border-slate-200 text-left text-[11px] text-slate-500">
            <th className="px-3 py-2 font-semibold">Việc</th><th className="px-3 font-semibold">Người phụ trách</th><th className="px-3 font-semibold">Người giao</th>
            <th className="px-3 font-semibold">Hạn</th><th className="px-3 font-semibold">Tiến độ</th><th className="px-3 font-semibold">Trạng thái</th>
          </tr>
        </thead>
        {!groupBy ? <tbody>{tasks.map(row)}</tbody> : groups.map((g) => {
          const hidden = closed.includes(g.key);
          return (
            <tbody key={g.key}>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th colSpan={6} scope="colgroup" className="p-0 text-left">
                  <button type="button" aria-expanded={!hidden} className="flex w-full items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
                    onClick={() => setClosed(hidden ? closed.filter((k) => k !== g.key) : [...closed, g.key])}>
                    {hidden ? <ChevronRight className="h-3.5 w-3.5 text-slate-500" /> : <ChevronDown className="h-3.5 w-3.5 text-slate-500" />}
                    {g.name}<span className="font-semibold text-slate-500">{g.tasks.length} việc</span>
                    {g.overdue > 0 && <span className="font-semibold text-red-700">quá hạn {g.overdue}</span>}
                  </button>
                </th>
              </tr>
              {!hidden && g.tasks.map(row)}
            </tbody>
          );
        })}
      </table>
    </div>
  );
};
