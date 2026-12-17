/**
 * "Lịch của tôi": gộp cuộc họp (Mục 27) với kế hoạch ngày/tuần (Mục 23) để xem chung.
 * Logic thuần — không gọi Firebase, không đụng DOM. Giờ lưu trong hồ sơ là giờ Việt Nam (UTC+7).
 */
import { addDays, monthDays, shiftMonth, startOfWeek, weekDays, type OfficeDoc } from './officeAdmin';
import { BLOCK_LABELS, isoWeekId, type WeekPlan } from './workPlan';

export type CalSpan = 'day' | 'week' | 'month';
export type CalItemKind = 'MEETING' | 'BLOCK' | 'TASK';

export const CAL_KIND_LABELS: Record<CalItemKind, string> = {
  MEETING: 'Cuộc họp',
  BLOCK: 'Khối giờ kế hoạch ngày',
  TASK: 'Việc trong kế hoạch tuần',
};

/** Tiêu đề thay thế cho họp mật khi đưa ra ngoài phần mềm. */
export const CONFIDENTIAL_TITLE = 'Họp nội bộ MIG';
export const DEFAULT_START_HOUR = 7;
export const DEFAULT_END_HOUR = 20;
const VN_OFFSET_MINUTES = 7 * 60;

export interface CalItem {
  /** Khóa duy nhất trong lịch (họp: m-{id}, khối: b-{planId}-{ngày}-{id}, việc: t-{planId}-{id}). */
  key: string;
  kind: CalItemKind;
  day: string;
  /** Phút kể từ 0:00; null = cả ngày / chưa có giờ. */
  startMin: number | null;
  endMin: number | null;
  title: string;
  detail: string;
  done: boolean;
  meeting?: OfficeDoc;
}

export interface PlacedItem {
  item: CalItem;
  /** Vị trí theo phút trong khung giờ đang vẽ. */
  top: number;
  height: number;
  col: number;
  cols: number;
}

// ---------- Ngày và giờ ----------

/** "HH:MM" hoặc phần giờ của "YYYY-MM-DDTHH:MM" → phút; sai định dạng → null. */
export function minutesOf(value: string): number | null {
  const match = /(?:^|T)(\d{1,2}):(\d{2})/.exec(value || '');
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 24 || m > 59 || (h === 24 && m > 0)) return null;
  return h * 60 + m;
}

export function clockOf(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Các ngày cần vẽ cho chế độ xem. */
export function spanDays(anchor: string, span: CalSpan): string[] {
  if (span === 'day') return [anchor];
  return span === 'week' ? weekDays(anchor) : monthDays(anchor);
}

/** Lùi/tiến một ngày, một tuần hoặc một tháng. */
export function shiftAnchor(anchor: string, span: CalSpan, delta: -1 | 1): string {
  if (span === 'day') return addDays(anchor, delta);
  if (span === 'week') return addDays(startOfWeek(anchor), delta * 7);
  return shiftMonth(anchor, delta);
}

/** Mã tuần ISO của các tuần chạm khoảng ngày (để đọc kế hoạch tuần của chính mình). */
export function weekIdsFor(days: readonly string[]): string[] {
  return [...new Set(days.map((day) => isoWeekId(day)))];
}

/** "YYYY-MM-DDTHH:MM[:SS]" giờ Việt Nam → "YYYYMMDDTHHMMSSZ" (UTC). Sai định dạng → "". */
export function vnToUtcStamp(local: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(local || '');
  if (!match) return '';
  const [y, mo, d, h, mi, s] = match.slice(1).map((part) => Number(part || 0));
  const ms = Date.UTC(y, mo - 1, d, h, mi, s) - VN_OFFSET_MINUTES * 60_000;
  if (!Number.isFinite(ms)) return '';
  return utcStamp(new Date(ms));
}

export function utcStamp(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}T${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}Z`;
}

/** Giờ kết thúc dùng khi xuất ra ngoài: thiếu hoặc không sau giờ bắt đầu thì lấy bắt đầu + 1 giờ. */
function exportEnd(startsAt: string, endsAt: string): string {
  const start = vnToUtcStamp(startsAt);
  const end = vnToUtcStamp(endsAt);
  if (end && end > start) return end;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(startsAt);
  if (!match) return '';
  const [y, mo, d, h, mi] = match.slice(1).map(Number);
  return utcStamp(new Date(Date.UTC(y, mo - 1, d, h, mi) - VN_OFFSET_MINUTES * 60_000 + 3_600_000));
}

// ---------- Gộp mục ----------

/** Cuộc họp → mục lịch theo ngày bắt đầu. Họp kéo qua nửa đêm được cắt ở 24:00. */
export function meetingItems(meetings: readonly OfficeDoc[]): CalItem[] {
  return meetings.filter((m) => m.kind === 'MEETING' && m.status !== 'CANCELLED' && m.startsAt).map((m) => {
    const day = m.startsAt.slice(0, 10);
    const start = minutesOf(m.startsAt);
    let end = m.endsAt && m.endsAt.slice(0, 10) === day ? minutesOf(m.endsAt) : (m.endsAt > m.startsAt ? 24 * 60 : null);
    if (start !== null && (end === null || end <= start)) end = Math.min(start + 60, 24 * 60);
    return {
      key: `m-${m.id}`,
      kind: 'MEETING' as const,
      day,
      startMin: start,
      endMin: start === null ? null : end,
      title: m.title || 'Cuộc họp',
      detail: m.chairName ? `Chủ trì: ${m.chairName}` : '',
      done: m.status === 'MINUTED',
      meeting: m,
    };
  });
}

/** Khối giờ trong kế hoạch ngày và việc đã xếp ngày trong kế hoạch tuần (chỉ đọc). */
export function planItems(plans: readonly (WeekPlan | null | undefined)[]): CalItem[] {
  const out: CalItem[] = [];
  const seen = new Set<string>();
  plans.forEach((plan) => {
    if (!plan || plan.kind !== 'WEEK' || seen.has(plan.id)) return;
    seen.add(plan.id);
    const tasks = Array.isArray(plan.tasks) ? plan.tasks : [];
    const taskTitle = (id: string) => tasks.find((t) => t.id === id)?.title || '';
    Object.entries(plan.days || {}).forEach(([day, dayPlan]) => {
      (dayPlan?.blocks || []).forEach((block) => {
        const start = minutesOf(block.start);
        const end = minutesOf(block.end);
        const timed = start !== null && end !== null && end > start;
        const title = block.title?.trim() || taskTitle(block.taskId) || BLOCK_LABELS[block.kind] || 'Khối giờ';
        out.push({
          key: `b-${plan.id}-${day}-${block.id}`,
          kind: 'BLOCK',
          day,
          startMin: timed ? start : null,
          endMin: timed ? end : null,
          title,
          detail: BLOCK_LABELS[block.kind] || '',
          done: Boolean(dayPlan?.closedAt),
        });
      });
    });
    tasks.forEach((task) => {
      if (!task.day) return;
      out.push({
        key: `t-${plan.id}-${task.id}`,
        kind: 'TASK',
        day: task.day,
        startMin: null,
        endMin: null,
        title: `${task.critical ? '⭐ ' : ''}${task.title || 'Việc'}`,
        detail: task.estimate ? `Ước lượng ${task.estimate} giờ` : '',
        done: task.status === 'DONE',
      });
    });
  });
  return out;
}

const KIND_ORDER: Record<CalItemKind, number> = { MEETING: 0, BLOCK: 1, TASK: 2 };

export function sortItems(items: readonly CalItem[]): CalItem[] {
  return [...items].sort((a, b) => (
    (a.startMin ?? -1) - (b.startMin ?? -1)
    || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
    || a.title.localeCompare(b.title, 'vi')
  ));
}

export function itemsOn(items: readonly CalItem[], day: string): CalItem[] {
  return sortItems(items.filter((item) => item.day === day));
}

export function timed(item: CalItem): item is CalItem & { startMin: number; endMin: number } {
  return item.startMin !== null && item.endMin !== null && item.endMin > item.startMin;
}

// ---------- Trùng giờ ----------

/**
 * Trùng giờ của chính mình: họp trùng họp, họp trùng khối giờ kế hoạch.
 * Trả về key mục → tên các mục bị trùng. Hai khối kế hoạch trùng nhau không tính (Mục 23 tự kiểm).
 */
export function conflictsOf(items: readonly CalItem[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const rows = items.filter(timed).filter((item) => item.kind !== 'TASK');
  for (let i = 0; i < rows.length; i += 1) {
    for (let j = i + 1; j < rows.length; j += 1) {
      const a = rows[i];
      const b = rows[j];
      if (a.day !== b.day) continue;
      if (a.kind !== 'MEETING' && b.kind !== 'MEETING') continue;
      if (!(a.startMin < b.endMin && b.startMin < a.endMin)) continue;
      out.set(a.key, [...(out.get(a.key) || []), b.title]);
      out.set(b.key, [...(out.get(b.key) || []), a.title]);
    }
  }
  return out;
}

// ---------- Lưới giờ ----------

/** Khung giờ vẽ: mặc định 7:00–20:00, nới ra nếu có mục nằm ngoài. */
export function hourRange(items: readonly CalItem[]): { startHour: number; endHour: number } {
  let startHour = DEFAULT_START_HOUR;
  let endHour = DEFAULT_END_HOUR;
  items.filter(timed).forEach((item) => {
    startHour = Math.min(startHour, Math.floor(item.startMin / 60));
    endHour = Math.max(endHour, Math.ceil(item.endMin / 60));
  });
  return { startHour: Math.max(0, startHour), endHour: Math.min(24, endHour) };
}

/**
 * Xếp mục có giờ của một ngày vào lưới: các mục chồng nhau chia cột đứng cạnh nhau.
 * top/height tính bằng phút kể từ startHour.
 */
export function layoutDay(items: readonly CalItem[], startHour: number): PlacedItem[] {
  const rows = sortItems(items.filter(timed)).sort((a, b) => a.startMin! - b.startMin! || b.endMin! - a.endMin!);
  const placed: PlacedItem[] = [];
  let cluster: PlacedItem[] = [];
  let colEnds: number[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = Math.max(1, colEnds.length);
    cluster.forEach((row) => { row.cols = cols; });
    placed.push(...cluster);
    cluster = [];
    colEnds = [];
  };
  rows.forEach((item) => {
    const start = item.startMin!;
    const end = item.endMin!;
    if (cluster.length && start >= clusterEnd) flush();
    let col = colEnds.findIndex((colEnd) => colEnd <= start);
    if (col < 0) {
      col = colEnds.length;
      colEnds.push(end);
    } else {
      colEnds[col] = end;
    }
    clusterEnd = cluster.length ? Math.max(clusterEnd, end) : end;
    cluster.push({ item, top: start - startHour * 60, height: Math.max(end - start, 15), col, cols: 1 });
  });
  if (cluster.length) flush();
  return placed;
}

// ---------- Xuất ra Google Calendar / .ics ----------

type ExportMeeting = Pick<OfficeDoc, 'id' | 'title' | 'startsAt' | 'endsAt' | 'confidential' | 'chairName' | 'agenda' | 'onlineLink'>;

interface ExportText {
  title: string;
  details: string;
  location: string;
}

/** Nội dung được phép đưa ra ngoài. Họp mật: chỉ "Họp nội bộ MIG", không chi tiết, không địa điểm. */
export function exportText(meeting: ExportMeeting, roomName = ''): ExportText {
  if (meeting.confidential) {
    return { title: CONFIDENTIAL_TITLE, details: 'Xem chi tiết trên phần mềm MIG (Mục 27).', location: '' };
  }
  const lines = [
    meeting.chairName ? `Chủ trì: ${meeting.chairName}` : '',
    meeting.agenda ? `Nội dung: ${meeting.agenda}` : '',
    meeting.onlineLink ? `Liên kết họp: ${meeting.onlineLink}` : '',
    'Lịch từ phần mềm MIG (Mục 27).',
  ].filter(Boolean);
  return {
    title: (meeting.title || 'Cuộc họp').slice(0, 300),
    details: lines.join('\n').slice(0, 1500),
    location: (roomName || meeting.onlineLink || '').slice(0, 300),
  };
}

/** Link mở mẫu sự kiện trên Google Calendar. Không có giờ bắt đầu hợp lệ → "". */
export function googleCalendarUrl(meeting: ExportMeeting, roomName = ''): string {
  const start = vnToUtcStamp(meeting.startsAt);
  const end = exportEnd(meeting.startsAt, meeting.endsAt);
  if (!start || !end) return '';
  const text = exportText(meeting, roomName);
  const params = new URLSearchParams({ action: 'TEMPLATE', text: text.title, dates: `${start}/${end}`, details: text.details });
  if (text.location) params.set('location', text.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function icsEscape(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Gấp dòng .ics ở 75 byte UTF-8, không cắt giữa ký tự. */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    const limit = parts.length ? 74 : 75;
    if (bytes + size > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** Tệp .ics một sự kiện. nowIso dùng cho DTSTAMP. Không có giờ hợp lệ → "". */
export function meetingIcs(meeting: ExportMeeting, nowIso: string, roomName = ''): string {
  const start = vnToUtcStamp(meeting.startsAt);
  const end = exportEnd(meeting.startsAt, meeting.endsAt);
  if (!start || !end) return '';
  const text = exportText(meeting, roomName);
  const stamp = Number.isFinite(Date.parse(nowIso)) ? utcStamp(new Date(nowIso)) : start;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MIG Enterprise Platform//Lich hop//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${icsEscape(meeting.id || start)}@mig-enterprise-platform`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${icsEscape(text.title)}`,
    `DESCRIPTION:${icsEscape(text.details)}`,
    ...(text.location ? [`LOCATION:${icsEscape(text.location)}`] : []),
    ...(meeting.confidential ? ['CLASS:PRIVATE'] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

/** Tên tệp .ics an toàn (không lộ tiêu đề họp mật). */
export function icsFileName(meeting: Pick<OfficeDoc, 'title' | 'startsAt' | 'confidential'>): string {
  const base = meeting.confidential ? 'hop-noi-bo' : (meeting.title || 'cuoc-hop')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 50) || 'cuoc-hop';
  return `${base}-${(meeting.startsAt || '').slice(0, 10) || 'lich'}.ics`;
}
