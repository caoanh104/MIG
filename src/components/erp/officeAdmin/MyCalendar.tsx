// "Lịch của tôi": cuộc họp (Mục 27) + khối giờ kế hoạch ngày và việc kế hoạch tuần (Mục 23, chỉ đọc).
// Xem Ngày/Tuần dạng lưới giờ, Tháng dạng ô ngày. Logic thuần ở src/utils/myCalendar.ts.
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarPlus, Download, ExternalLink, X } from 'lucide-react';
import { subscribeMyWeek } from '../../../lib/workPlanApi';
import type { WeekPlan } from '../../../utils/workPlan';
import { todayIso, type OfficeDoc } from '../../../utils/officeAdmin';
import {
  CAL_KIND_LABELS,
  clockOf,
  conflictsOf,
  googleCalendarUrl,
  hourRange,
  icsFileName,
  itemsOn,
  layoutDay,
  meetingIcs,
  meetingItems,
  planItems,
  spanDays,
  timed,
  weekIdsFor,
  type CalItem,
  type CalItemKind,
  type CalSpan,
} from '../../../utils/myCalendar';

interface Props {
  anchor: string;
  span: CalSpan;
  meetings: OfficeDoc[];
  uid: string;
  /** Chế độ "Lịch của tôi": thêm kế hoạch Mục 23 và cảnh báo trùng giờ. */
  personal: boolean;
  roomName: (id: string) => string;
  onOpenMeeting: (meeting: OfficeDoc) => void;
  onOpenWorkPlan?: () => void;
  onPickDay: (day: string) => void;
}

const HOUR_PX = 44;
const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const btn = 'inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50';
const btnGhost = `${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

const KIND_STYLE: Record<CalItemKind, string> = {
  MEETING: 'border-sky-600 bg-sky-100 text-sky-950',
  BLOCK: 'border-emerald-600 bg-emerald-100 text-emerald-950',
  TASK: 'border-amber-500 bg-amber-100 text-amber-950',
};
const KIND_DOT: Record<CalItemKind, string> = { MEETING: 'bg-sky-600', BLOCK: 'bg-emerald-600', TASK: 'bg-amber-500' };

function dayTitle(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${WEEKDAY[new Date(y, m - 1, d, 12).getDay()]} ${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

function timeText(item: CalItem): string {
  return timed(item) ? `${clockOf(item.startMin)}–${clockOf(item.endMin)}` : 'Cả ngày';
}

function downloadIcs(meeting: OfficeDoc, roomName: string): boolean {
  const text = meetingIcs(meeting, new Date().toISOString(), roomName);
  if (!text) return false;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = icsFileName(meeting);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

const Chip: React.FC<{ item: CalItem; clash?: string[]; selected: boolean; onSelect: (item: CalItem) => void; compact?: boolean }> = ({ item, clash, selected, onSelect, compact }) => (
  <button
    type="button"
    onClick={() => onSelect(item)}
    title={`${CAL_KIND_LABELS[item.kind]}: ${item.title}${clash?.length ? ` — trùng giờ với ${clash.join(', ')}` : ''}`}
    className={`block w-full truncate rounded-md border-l-4 px-1.5 py-0.5 text-left text-[11px] ${KIND_STYLE[item.kind]} ${clash?.length ? 'ring-2 ring-red-500' : ''} ${selected ? 'outline outline-2 outline-slate-800' : ''} ${item.done ? 'line-through opacity-70' : ''}`}
  >
    {clash?.length ? <AlertTriangle className="mr-0.5 inline h-3 w-3 text-red-600" aria-label="Trùng giờ" /> : null}
    {!compact && timed(item) && <span className="font-semibold">{clockOf(item.startMin)} </span>}
    {item.title}
  </button>
);

const MyCalendar: React.FC<Props> = ({ anchor, span, meetings, uid, personal, roomName, onOpenMeeting, onOpenWorkPlan, onPickDay }) => {
  const days = useMemo(() => spanDays(anchor, span), [anchor, span]);
  const weekIds = useMemo(() => weekIdsFor(days), [days]);
  const [plans, setPlans] = useState<Record<string, WeekPlan | null>>({});
  const [planError, setPlanError] = useState('');
  const [selectedKey, setSelectedKey] = useState('');
  const [notice, setNotice] = useState('');

  const weekKey = weekIds.join(',');
  useEffect(() => {
    if (!personal || !uid) return undefined;
    setPlanError('');
    const stops = weekKey.split(',').filter(Boolean).map((weekId) => subscribeMyWeek(
      uid,
      weekId,
      (plan) => setPlans((prev) => ({ ...prev, [weekId]: plan })),
      setPlanError,
    ));
    return () => stops.forEach((stop) => stop());
  }, [personal, uid, weekKey]);

  const items = useMemo(() => {
    const own = personal ? planItems(weekIds.map((id) => plans[id])) : [];
    const first = days[0] || '';
    const last = days[days.length - 1] || '';
    return [...meetingItems(meetings), ...own].filter((item) => item.day >= first && item.day <= last);
  }, [meetings, plans, personal, weekIds, days]);
  const conflicts = useMemo(() => (personal ? conflictsOf(items) : new Map<string, string[]>()), [items, personal]);
  const selected = items.find((item) => item.key === selectedKey) || null;
  const select = (item: CalItem) => { setNotice(''); setSelectedKey(item.key === selectedKey ? '' : item.key); };
  const clashCount = conflicts.size;
  const today = todayIso();

  const detail = selected && (
    <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-sm">
      <div className="flex items-start gap-2">
        <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${KIND_DOT[selected.kind]}`} />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-slate-500">{CAL_KIND_LABELS[selected.kind]} · {dayTitle(selected.day)} · {timeText(selected)}</p>
          <p className="break-words text-sm font-semibold text-slate-900">{selected.title}</p>
          {selected.meeting?.roomId && roomName(selected.meeting.roomId) && <p className="text-slate-600">Phòng: {roomName(selected.meeting.roomId)}</p>}
          {selected.detail && <p className="text-slate-600">{selected.detail}</p>}
          {conflicts.get(selected.key)?.length ? (
            <p className="mt-1 flex items-center gap-1 font-semibold text-red-700">
              <AlertTriangle className="h-3.5 w-3.5" /> Trùng giờ với: {conflicts.get(selected.key)!.join(', ')}
            </p>
          ) : null}
        </div>
        <button type="button" className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Đóng" onClick={() => setSelectedKey('')}><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {selected.meeting && (() => {
          const meeting = selected.meeting;
          const room = roomName(meeting.roomId);
          const google = googleCalendarUrl(meeting, room);
          return (
            <>
              <button type="button" className={btnGhost} onClick={() => onOpenMeeting(meeting)}>Mở cuộc họp</button>
              {google
                ? <a className={btnGhost} href={google} target="_blank" rel="noopener noreferrer"><CalendarPlus className="h-3.5 w-3.5" /> Thêm vào Google Calendar</a>
                : <span className="text-slate-500">Chưa có giờ họp hợp lệ để xuất lịch.</span>}
              {google && (
                <button type="button" className={btnGhost} onClick={() => setNotice(downloadIcs(meeting, room) ? 'Đã tải tệp .ics. Mở tệp để thêm vào lịch trên máy.' : 'Không tạo được tệp .ics.')}>
                  <Download className="h-3.5 w-3.5" /> Tải .ics
                </button>
              )}
              {meeting.confidential && <span className="self-center text-[11px] text-slate-500">Họp mật: lịch xuất ra chỉ ghi “Họp nội bộ MIG”.</span>}
            </>
          );
        })()}
        {!selected.meeting && (
          <>
            <span className="self-center text-[11px] text-slate-500">Chỉ xem ở đây. Sửa trong Kế hoạch công việc (Mục 23).</span>
            {onOpenWorkPlan && <button type="button" className={btnGhost} onClick={onOpenWorkPlan}><ExternalLink className="h-3.5 w-3.5" /> Mở Mục 23</button>}
          </>
        )}
      </div>
      {notice && <p className="mt-1 text-[11px] text-slate-600">{notice}</p>}
    </div>
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
        <span className="flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-sm ${KIND_DOT.MEETING}`} /> Cuộc họp</span>
        {personal && <span className="flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-sm ${KIND_DOT.BLOCK}`} /> Khối giờ kế hoạch ngày</span>}
        {personal && <span className="flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-sm ${KIND_DOT.TASK}`} /> Việc kế hoạch tuần</span>}
        {personal && <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm ring-2 ring-red-500" /> Trùng giờ</span>}
        {personal && clashCount > 0 && <span className="font-semibold text-red-700">{clashCount} mục đang trùng giờ</span>}
      </div>
      {planError && <p className="text-[11px] text-amber-700">{planError}</p>}
      {detail}
      {span === 'month' ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {days.map((day) => {
            const list = itemsOn(items, day);
            return (
              <div key={day} className={`min-h-24 rounded-xl border p-2 ${day === today ? 'border-sky-400 bg-sky-50' : 'border-slate-200 bg-slate-50'}`}>
                <button type="button" className="text-[11px] font-bold text-slate-500 hover:text-sky-700 hover:underline" onClick={() => onPickDay(day)}>{dayTitle(day)}</button>
                <div className="mt-1 space-y-1">
                  {list.slice(0, 4).map((item) => <Chip key={item.key} item={item} clash={conflicts.get(item.key)} selected={item.key === selectedKey} onSelect={select} />)}
                  {list.length > 4 && <button type="button" className="text-[11px] text-sky-700 hover:underline" onClick={() => onPickDay(day)}>+{list.length - 4} mục nữa</button>}
                  {list.length === 0 && <p className="text-[11px] text-slate-400">Trống</p>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <TimeGrid days={days} items={items} conflicts={conflicts} selectedKey={selectedKey} onSelect={select} onPickDay={span === 'week' ? onPickDay : undefined} today={today} />
      )}
    </div>
  );
};

const TimeGrid: React.FC<{
  days: string[];
  items: CalItem[];
  conflicts: Map<string, string[]>;
  selectedKey: string;
  onSelect: (item: CalItem) => void;
  onPickDay?: (day: string) => void;
  today: string;
}> = ({ days, items, conflicts, selectedKey, onSelect, onPickDay, today }) => {
  const { startHour, endHour } = hourRange(items);
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const height = hours.length * HOUR_PX;
  const cols = `3rem repeat(${days.length}, minmax(0, 1fr))`;
  const wide = days.length > 1;
  return (
    <div className={wide ? 'overflow-x-auto' : ''}>
      <div className={`rounded-xl border border-slate-200 bg-white ${wide ? 'min-w-[760px]' : ''}`}>
        <div className="grid border-b border-slate-200" style={{ gridTemplateColumns: cols }}>
          <div />
          {days.map((day) => (
            <div key={day} className={`border-l border-slate-200 px-1 py-1 text-center text-[11px] font-bold ${day === today ? 'bg-sky-50 text-sky-800' : 'text-slate-600'}`}>
              {onPickDay ? <button type="button" className="hover:underline" onClick={() => onPickDay(day)}>{dayTitle(day)}</button> : dayTitle(day)}
            </div>
          ))}
        </div>
        <div className="grid border-b border-slate-200 bg-slate-50" style={{ gridTemplateColumns: cols }}>
          <div className="px-1 py-1 text-right text-[10px] text-slate-500">Cả ngày</div>
          {days.map((day) => {
            const list = itemsOn(items, day).filter((item) => !timed(item));
            return (
              <div key={day} className="min-h-7 space-y-0.5 border-l border-slate-200 p-0.5">
                {list.map((item) => <Chip key={item.key} item={item} clash={conflicts.get(item.key)} selected={item.key === selectedKey} onSelect={onSelect} compact />)}
              </div>
            );
          })}
        </div>
        <div className="grid" style={{ gridTemplateColumns: cols }}>
          <div className="relative" style={{ height }}>
            {hours.map((hour, i) => (
              <span key={hour} className={`absolute right-1 text-[10px] text-slate-500 ${i === 0 ? '' : '-translate-y-1/2'}`} style={{ top: i * HOUR_PX }}>{hour}:00</span>
            ))}
          </div>
          {days.map((day) => {
            const placed = layoutDay(itemsOn(items, day), startHour);
            return (
              <div key={day} className={`relative border-l border-slate-200 ${day === today ? 'bg-sky-50/40' : ''}`} style={{ height }}>
                {hours.map((hour, i) => <div key={hour} className="absolute inset-x-0 border-t border-slate-100" style={{ top: i * HOUR_PX }} />)}
                {placed.map(({ item, top, height: h, col, cols: n }) => {
                  const clash = conflicts.get(item.key);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => onSelect(item)}
                      title={`${CAL_KIND_LABELS[item.kind]}: ${timeText(item)} ${item.title}${clash?.length ? ` — trùng giờ với ${clash.join(', ')}` : ''}`}
                      className={`absolute overflow-hidden rounded-md border-l-4 px-1 py-0.5 text-left text-[11px] leading-tight shadow-sm ${KIND_STYLE[item.kind]} ${clash?.length ? 'ring-2 ring-red-500' : ''} ${item.key === selectedKey ? 'outline outline-2 outline-slate-800' : ''} ${item.done ? 'opacity-70' : ''}`}
                      style={{ top: (top / 60) * HOUR_PX, height: Math.max((h / 60) * HOUR_PX - 2, 16), left: `calc(${(col / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)` }}
                    >
                      {clash?.length ? <AlertTriangle className="mr-0.5 inline h-3 w-3 align-[-2px] text-red-600" aria-label="Trùng giờ" /> : null}
                      {wide || h < 40 ? (
                        <span className={item.done ? 'line-through' : ''}><span className="font-semibold">{clockOf(item.startMin!)}</span> {item.title}</span>
                      ) : (
                        <>
                          <span className="font-semibold">{timeText(item)}</span>
                          <span className={`block break-words ${item.done ? 'line-through' : ''}`}>{item.title}</span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default MyCalendar;
