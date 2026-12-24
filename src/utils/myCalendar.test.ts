import assert from 'node:assert/strict';
import { newOffice, type OfficeActor, type OfficeDoc } from './officeAdmin';
import type { WeekPlan } from './workPlan';
import {
  CONFIDENTIAL_TITLE,
  conflictsOf,
  foldIcsLine,
  googleCalendarUrl,
  hourRange,
  icsFileName,
  itemsOn,
  layoutDay,
  meetingIcs,
  meetingItems,
  minutesOf,
  planItems,
  shiftAnchor,
  spanDays,
  vnToUtcStamp,
  weekIdsFor,
} from './myCalendar';

const actor = { uid: 'u1', name: 'Nguyễn Văn A', departmentCode: 'P1', departmentName: 'Phòng 1', entity: 'MIG', role: 'STAFF', status: 'ACTIVE' } as OfficeActor;
const meeting = (id: string, startsAt: string, endsAt: string, extra: Partial<OfficeDoc> = {}): OfficeDoc => ({
  ...newOffice('MEETING', actor, '2026-12-01T00:00:00.000Z', { status: 'SCHEDULED', participantUids: ['u1'] }),
  id,
  title: `Họp ${id}`,
  startsAt,
  endsAt,
  ...extra,
});

function plan(extra: Partial<WeekPlan> = {}): WeekPlan {
  return {
    id: 'wp-u1-2026-W51',
    kind: 'WEEK',
    ownerUid: 'u1',
    ownerName: 'A',
    ownerEmail: '',
    departmentCode: 'P1',
    entity: 'MIG',
    weekId: '2026-W51',
    weekStart: '2026-12-14',
    dayHours: [8, 8, 8, 8, 8, 0],
    tasks: [
      { id: 't1', title: 'Báo giá dự án X', doneCriteria: '', critical: true, group: 1, estimate: 2, day: '2026-12-17', backupPlan: '', status: 'OPEN', reason: '', carriedFrom: '' },
      { id: 't2', title: 'Chưa xếp ngày', doneCriteria: '', critical: false, group: 2, estimate: 1, day: '', backupPlan: '', status: 'OPEN', reason: '', carriedFrom: '' },
    ],
    days: {
      '2026-12-17': {
        mainGoal: '',
        blocks: [
          { id: 'b1', start: '09:00', end: '10:30', title: '', kind: 'PLAN', taskId: 't1' },
          { id: 'b2', start: '', end: '', title: 'Gọi khách', kind: 'SUPPORT', taskId: '' },
        ],
        results: [],
        badNews: '',
        evidenceLink: '',
        closedAt: '',
      },
    },
    report: { deliverables: '', completion: '', risks: '', tradeoffs: '', nextWeek: '', support: '', submittedAt: '' },
    review: { note: '', by: '', byUid: '', at: '' },
    createdAt: '',
    updatedAt: '',
    ...extra,
  } as WeekPlan;
}

// Giờ và ngày
assert.equal(minutesOf('2026-12-17T08:30'), 510);
assert.equal(minutesOf('14:05'), 845);
assert.equal(minutesOf(''), null);
assert.equal(minutesOf('25:00'), null);
assert.deepEqual(spanDays('2026-12-17', 'day'), ['2026-12-17']);
assert.equal(spanDays('2026-12-17', 'week')[0], '2026-12-14');
assert.equal(spanDays('2026-12-17', 'month').length, 31);
assert.equal(shiftAnchor('2026-12-31', 'day', 1), '2027-01-01');
assert.equal(shiftAnchor('2026-12-17', 'week', -1), '2026-12-07');
assert.equal(shiftAnchor('2026-12-17', 'month', 1).slice(0, 7), '2027-01');
assert.deepEqual(weekIdsFor(spanDays('2026-12-17', 'week')), ['2026-W51']);
assert.ok(weekIdsFor(spanDays('2026-12-17', 'month')).length >= 5);

// Giờ Việt Nam → UTC (kể cả lùi sang ngày hôm trước)
assert.equal(vnToUtcStamp('2026-12-17T08:30'), '20261217T013000Z');
assert.equal(vnToUtcStamp('2026-01-01T03:15'), '20251231T201500Z');
assert.equal(vnToUtcStamp('xx'), '');

// Gộp mục
const plans = planItems([plan(), plan(), null]);
assert.equal(plans.filter((i) => i.kind === 'TASK').length, 1, 'việc chưa xếp ngày không hiện; kế hoạch trùng chỉ tính một lần');
const block = plans.find((i) => i.key.endsWith('b1'))!;
assert.equal(block.title, 'Báo giá dự án X', 'khối không tên lấy tên việc liên kết');
assert.deepEqual([block.startMin, block.endMin], [540, 630]);
assert.equal(plans.find((i) => i.key.endsWith('b2'))!.startMin, null, 'khối chưa có giờ vào dải cả ngày');
assert.ok(plans.find((i) => i.kind === 'TASK')!.title.startsWith('⭐'));

const ms = meetingItems([
  meeting('a', '2026-12-17T09:30', '2026-12-17T11:00'),
  meeting('b', '2026-12-17T10:00', ''),
  meeting('c', '2026-12-17T14:00', '2026-12-17T15:00'),
  meeting('x', '2026-12-17T14:00', '2026-12-17T15:00', { status: 'CANCELLED' }),
  meeting('n', '2026-12-17T23:00', '2026-12-18T01:00'),
]);
assert.equal(ms.length, 4, 'họp đã hủy không hiện');
assert.deepEqual([ms[1].startMin, ms[1].endMin], [600, 660], 'thiếu giờ kết thúc → 1 giờ');
assert.equal(ms[3].endMin, 1440, 'họp qua nửa đêm cắt ở 24:00');

// Trùng giờ: họp-họp và họp-khối; việc tuần (không giờ) không tính
const all = [...ms, ...plans];
const conflicts = conflictsOf(all);
assert.ok(conflicts.has('m-a') && conflicts.has('m-b'));
assert.ok(conflicts.get(block.key)!.includes('Họp a'), 'họp trùng khối kế hoạch');
assert.ok(!conflicts.has('m-c'));
assert.equal(conflictsOf([
  { ...block, key: 'k1' },
  { ...block, key: 'k2' },
]).size, 0, 'hai khối kế hoạch trùng nhau không cảnh báo ở đây');

// Lưới giờ
assert.deepEqual(hourRange(ms), { startHour: 7, endHour: 24 });
assert.deepEqual(hourRange([]), { startHour: 7, endHour: 20 });
const placed = layoutDay(itemsOn(all, '2026-12-17'), 7);
const pa = placed.find((p) => p.item.key === 'm-a')!;
const pb = placed.find((p) => p.item.key === 'm-b')!;
const pk = placed.find((p) => p.item.key === block.key)!;
assert.equal(pa.cols, 3, 'khối 9:00, họp 9:30 và họp 10:00 chồng nhau → 3 cột');
assert.notEqual(pa.col, pb.col);
assert.notEqual(pk.col, pa.col);
assert.equal(pk.top, 120);
const pc = placed.find((p) => p.item.key === 'm-c')!;
assert.deepEqual([pc.col, pc.cols, pc.top, pc.height], [0, 1, 420, 60]);
assert.equal(placed.length, 5, 'mục không giờ không vào lưới');

// Google Calendar
const url = new URL(googleCalendarUrl(meeting('g', '2026-12-17T08:30', '2026-12-17T09:45', { agenda: 'Chốt giá', chairName: 'Chị B' }), 'Phòng 1'));
assert.equal(url.origin + url.pathname, 'https://calendar.google.com/calendar/render');
assert.equal(url.searchParams.get('action'), 'TEMPLATE');
assert.equal(url.searchParams.get('text'), 'Họp g');
assert.equal(url.searchParams.get('dates'), '20261217T013000Z/20261217T024500Z');
assert.equal(url.searchParams.get('location'), 'Phòng 1');
assert.match(url.searchParams.get('details') || '', /Chốt giá/);
assert.equal(googleCalendarUrl(meeting('z', '', '')), '');

// Họp mật: không lộ tiêu đề, chi tiết, địa điểm
const secret = meeting('s', '2026-12-17T08:30', '2026-12-17T09:00', { title: 'Tái cơ cấu bí mật', agenda: 'Cắt giảm', confidential: true, onlineLink: 'https://meet.example/abc' });
const secretUrl = googleCalendarUrl(secret, 'Phòng BGĐ');
const secretParams = new URL(secretUrl).searchParams;
assert.equal(secretParams.get('text'), CONFIDENTIAL_TITLE);
assert.equal(secretParams.get('location'), null);
assert.ok(!/bí mật|Cắt giảm|meet\.example|BGĐ/i.test(decodeURIComponent(secretUrl)));
const secretIcs = meetingIcs(secret, '2026-12-16T00:00:00.000Z', 'Phòng BGĐ');
assert.ok(secretIcs.includes(`SUMMARY:${CONFIDENTIAL_TITLE}`));
assert.ok(!/bí mật|Cắt giảm|meet\.example|BGĐ|LOCATION/i.test(secretIcs));
assert.equal(icsFileName(secret), 'hop-noi-bo-2026-12-17.ics');

// .ics
const ics = meetingIcs(meeting('i', '2026-12-17T08:30', '2026-12-17T09:30', { title: 'Họp; giao ban, tuần' }), '2026-12-16T10:00:00.000Z', 'Phòng 2');
assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
assert.ok(ics.includes('DTSTART:20261217T013000Z\r\n'));
assert.ok(ics.includes('DTEND:20261217T023000Z\r\n'));
assert.ok(ics.includes('DTSTAMP:20261216T100000Z\r\n'));
assert.ok(ics.includes('SUMMARY:Họp\\; giao ban\\, tuần\r\n'));
assert.ok(ics.includes('LOCATION:Phòng 2'));
assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
assert.equal(icsFileName({ title: 'Giao ban Đầu tuần!', startsAt: '2026-12-17T08:30', confidential: false }), 'giao-ban-dau-tuan-2026-12-17.ics');
const folded = foldIcsLine(`DESCRIPTION:${'ệ'.repeat(60)}`);
const encoder = new TextEncoder();
folded.split('\r\n').forEach((line) => assert.ok(encoder.encode(line).length <= 75));
assert.equal(folded.split('\r\n').map((line, i) => (i ? line.slice(1) : line)).join(''), `DESCRIPTION:${'ệ'.repeat(60)}`);

console.log('myCalendar: OK');
