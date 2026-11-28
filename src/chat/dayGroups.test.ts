import assert from 'node:assert/strict';
import { dayLabel, groupByDay, mergeMessagePages, shortWhen, timeLabel, vnDayKey } from './dayGroups';

const ts = (ms: number) => ({ toMillis: () => ms }) as never;
// 27/11/2026 10:00 giờ VN = 03:00 UTC
const now = Date.UTC(2026, 10, 27, 3, 0);

// 23:30 UTC ngày 26 = 06:30 sáng 27 giờ VN
assert.equal(vnDayKey(Date.UTC(2026, 10, 26, 23, 30)), '2026-11-27');
assert.equal(dayLabel(now - 3600_000, now), 'Hôm nay');
assert.equal(dayLabel(now - 86400_000, now), 'Hôm qua');
assert.equal(dayLabel(Date.UTC(2026, 10, 23, 3, 0), now), 'Thứ Hai, 23/11/2026');
assert.equal(timeLabel(now), '10:00');
assert.equal(shortWhen(now, now), '10:00');
assert.equal(shortWhen(now - 86400_000, now), 'Hôm qua');
assert.equal(shortWhen(Date.UTC(2026, 10, 2, 3, 0), now), '02/11');
assert.equal(shortWhen(null, now), '');

const msgs = [
  { id: '1', senderUid: 'a', kind: 'TEXT', createdAt: ts(now - 86400_000) },
  { id: '2', senderUid: 'a', kind: 'TEXT', createdAt: ts(now - 600_000) },
  { id: '3', senderUid: 'a', kind: 'TEXT', createdAt: ts(now - 540_000) },
  { id: '4', senderUid: 'b', kind: 'TEXT', createdAt: ts(now - 500_000) },
  { id: '5', senderUid: 'b', kind: 'TEXT', createdAt: ts(now - 100_000) },
  { id: '6', senderUid: 'b', kind: 'TEXT', createdAt: null },
] as never[];
const groups = groupByDay(msgs, now);
assert.deepEqual(groups.map((g) => g.label), ['Hôm qua', 'Hôm nay']);
assert.deepEqual(
  groups[1].rows.map((r) => r.showSender),
  [true, false, true, true, false] // 4→5 cách >5 phút nên hiện lại tên; 6 đang gửi coi như bây giờ
);

const merged = mergeMessagePages(
  [{ id: 'x', createdAt: ts(1) }, { id: 'y', createdAt: ts(2) }],
  [{ id: 'y', createdAt: ts(2) }, { id: 'z', createdAt: null as never }],
  now
);
assert.deepEqual(merged.map((m) => m.id), ['x', 'y', 'z']);

console.log('chat/dayGroups.test: OK');
