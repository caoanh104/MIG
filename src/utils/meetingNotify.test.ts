import assert from 'node:assert/strict';
import { makeOk, type OaActor } from '../../functions/src/officeAdminWrite';
import { newOffice, type OfficeActor, type OfficeDoc } from './officeAdmin';
import {
  departmentGroups,
  departmentState,
  formatRange,
  MAX_MEETING_PARTICIPANTS,
  meetingCancelNotices,
  meetingChanges,
  meetingSaveNotices,
  noticeDocs,
  SECRET_CHANGE,
  SECRET_TITLE,
  toggleDepartment,
} from './meetingNotify';

const actor: OfficeActor = { uid: 'u-owner', name: 'Chủ họp', departmentCode: 'PHONG_KY_THUAT', departmentName: 'Phòng Kỹ thuật', entity: 'MIG' };
const rooms: Record<string, string> = { r1: 'Phòng họp tầng 3', r2: 'Phòng họp lớn' };
const roomName = (id: string) => rooms[id] || '';

function meeting(extra: Partial<OfficeDoc> = {}): OfficeDoc {
  return newOffice('MEETING', actor, '2026-12-17T08:00:00.000Z', {
    id: 'oa-meeting-1',
    title: 'Giao ban kỹ thuật tuần 51',
    status: 'SCHEDULED',
    startsAt: '2026-12-18T08:30',
    endsAt: '2026-12-18T09:30',
    roomId: 'r1',
    chairUid: 'u-owner',
    chairName: 'Chủ họp',
    participantUids: ['u-owner', 'u-a', 'u-b', 'u-c'],
    agenda: 'Tiến độ dự án',
    ...extra,
  });
}

const allText = (rows: Array<{ title: string; body: string; chat: string }>) => rows.map((r) => `${r.title}\n${r.body}\n${r.chat}`).join('\n');

// ---- Tạo mới: mời mọi người trừ người tạo
{
  const rows = meetingSaveNotices(null, meeting(), 'u-owner', roomName);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'INVITE');
  assert.deepEqual(rows[0].uids, ['u-a', 'u-b', 'u-c']);
  assert.match(rows[0].title, /^Mời họp: Giao ban/);
  assert.match(rows[0].body, /Bạn được mời họp "Giao ban kỹ thuật tuần 51"/);
}

// ---- Tạo mới chỉ có mình người tạo: không gửi gì
assert.deepEqual(meetingSaveNotices(null, meeting({ participantUids: ['u-owner'] }), 'u-owner', roomName), []);

// ---- Sửa: đổi giờ + phòng, thêm u-d, bỏ u-c
{
  const before = meeting();
  const after = meeting({ startsAt: '2026-12-18T09:00', endsAt: '2026-12-18T10:00', roomId: 'r2', participantUids: ['u-owner', 'u-a', 'u-b', 'u-d'] });
  const rows = meetingSaveNotices(before, after, 'u-owner', roomName);
  const by = Object.fromEntries(rows.map((r) => [r.kind, r]));
  assert.deepEqual(Object.keys(by).sort(), ['CHANGE', 'INVITE', 'REMOVED']);
  assert.deepEqual(by.INVITE.uids, ['u-d']);
  assert.deepEqual(by.CHANGE.uids, ['u-a', 'u-b']);
  assert.deepEqual(by.REMOVED.uids, ['u-c']);
  assert.match(by.CHANGE.body, /- Giờ: 08:30–09:30 18\/12\/2026 → 09:00–10:00 18\/12\/2026/);
  assert.match(by.CHANGE.body, /- Phòng: Phòng họp tầng 3 → Phòng họp lớn/);
  assert.equal(by.CHANGE.chat, by.CHANGE.body);
  assert.match(by.REMOVED.body, /Bạn không còn trong danh sách họp "Giao ban kỹ thuật tuần 51"/);
  assert.ok(!by.CHANGE.uids.includes('u-owner'));
}

// ---- Đổi ngày, link, chủ trì, tiêu đề
{
  const before = meeting({ onlineLink: '' });
  const after = meeting({ startsAt: '2026-12-19T08:30', endsAt: '2026-12-19T09:30', onlineLink: 'https://meet.example/abc', chairUid: 'u-a', chairName: 'Anh A', title: 'Giao ban kỹ thuật (dời)' });
  const changes = meetingChanges(before, after, roomName);
  assert.deepEqual(changes.map((c) => c.label), ['Tiêu đề', 'Ngày giờ', 'Liên kết', 'Chủ trì']);
  assert.deepEqual(changes[2], { label: 'Liên kết', from: 'không có', to: 'https://meet.example/abc' });
  assert.deepEqual(changes[3], { label: 'Chủ trì', from: 'Chủ họp', to: 'Anh A' });
}

// ---- Chỉ sửa chương trình / tài liệu / phạm vi: không báo ai
{
  const before = meeting();
  const after = meeting({ agenda: 'Tiến độ dự án, bổ sung mục 3', attachments: ['TL-01'], scope: 'BGD' });
  assert.deepEqual(meetingSaveNotices(before, after, 'u-owner', roomName), []);
}

// ---- Có đổi giờ kèm đổi chương trình: ghi thêm dòng chương trình
{
  const rows = meetingSaveNotices(meeting(), meeting({ endsAt: '2026-12-18T10:00', agenda: 'Khác' }), 'u-owner', roomName);
  assert.equal(rows.length, 1);
  assert.match(rows[0].body, /Chương trình \/ tài liệu cũng đã cập nhật/);
}

// ---- Sửa cuộc họp đã hủy: không gửi
assert.deepEqual(meetingSaveNotices(meeting({ status: 'CANCELLED' }), meeting({ status: 'CANCELLED', startsAt: '2026-12-18T07:00' }), 'u-owner', roomName), []);

// ---- Họp mật: mọi thông báo không lộ tiêu đề / giờ / phòng / link / lý do
{
  const secretWords = /Giao ban|08:30|09:00|Phòng họp|meet\.example|ngân sách/;
  const before = meeting({ confidential: true, onlineLink: 'https://meet.example/x' });
  const after = meeting({ confidential: true, startsAt: '2026-12-18T09:00', endsAt: '2026-12-18T10:00', roomId: 'r2', participantUids: ['u-owner', 'u-a', 'u-d'] });
  const rows = meetingSaveNotices(before, after, 'u-owner', roomName);
  assert.deepEqual(rows.map((r) => r.kind).sort(), ['CHANGE', 'INVITE', 'REMOVED']);
  rows.forEach((r) => {
    assert.equal(r.confidential, true);
    assert.equal(r.title, SECRET_TITLE);
  });
  assert.doesNotMatch(allText(rows), secretWords);
  assert.equal(rows.find((r) => r.kind === 'CHANGE')!.body, SECRET_CHANGE);

  const created = meetingSaveNotices(null, after, 'u-owner', roomName);
  assert.doesNotMatch(allText(created), secretWords);

  const cancelled = meetingCancelNotices(after, 'u-owner', 'Cắt ngân sách');
  assert.equal(cancelled.length, 1);
  assert.doesNotMatch(allText(cancelled), secretWords);
  assert.equal(cancelled[0].body, SECRET_CHANGE);
}

// ---- Bật "họp mật" khi sửa: người cũ cũng chỉ nhận thông báo chung
{
  const rows = meetingSaveNotices(meeting(), meeting({ confidential: true, startsAt: '2026-12-18T09:00' }), 'u-owner', roomName);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, SECRET_TITLE);
  assert.doesNotMatch(allText(rows), /Giao ban/);
}

// ---- Hủy: mọi người trừ người hủy, có lý do
{
  const rows = meetingCancelNotices(meeting(), 'u-hc', 'Chủ trì đi công tác');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'CANCELLED');
  assert.deepEqual(rows[0].uids, ['u-owner', 'u-a', 'u-b', 'u-c']);
  assert.equal(rows[0].body, 'Đã hủy cuộc họp "Giao ban kỹ thuật tuần 51" (08:30–09:30 18/12/2026). Lý do: Chủ trì đi công tác');
  assert.doesNotMatch(meetingCancelNotices(meeting(), 'u-owner')[0].body, /Lý do/);
  assert.deepEqual(meetingCancelNotices(meeting({ participantUids: ['u-owner'] }), 'u-owner'), []);
}

assert.equal(formatRange('2026-12-18T08:30', '2026-12-19T17:00'), '08:30 18/12/2026 – 17:00 19/12/2026');
assert.equal(formatRange('', ''), 'chưa chốt giờ');

// ---- Mời cả phòng
{
  const people = [
    { id: 'p1', fullName: 'A', departmentCode: 'PHONG_KY_THUAT', departmentName: 'Phòng Kỹ thuật', entity: 'MIG', status: 'ACTIVE' },
    { id: 'p2', fullName: 'B', departmentCode: 'PHONG_KY_THUAT', departmentName: 'Phòng Kỹ thuật', entity: 'ALL', status: 'ACTIVE' },
    { id: 'p3', fullName: 'C', departmentCode: 'PHONG_KY_THUAT', departmentName: 'Phòng Kỹ thuật', entity: 'MVN', status: 'ACTIVE' },
    { id: 'p4', fullName: 'D', departmentCode: 'PHONG_KY_THUAT', departmentName: 'Phòng Kỹ thuật', entity: 'MIG', status: 'LOCKED' },
    { id: 'p5', fullName: 'E', departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Phòng Kinh doanh', entity: 'MIG', status: 'ACTIVE' },
    { id: 'p6', fullName: 'F', departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Phòng Kinh doanh', entity: 'MIG', status: 'ACTIVE', accountKind: 'CUSTOMER' },
  ];
  const groups = departmentGroups(people, 'MIG');
  assert.deepEqual(groups.map((g) => [g.code, g.uids]), [['PHONG_KINH_DOANH', ['p5']], ['PHONG_KY_THUAT', ['p1', 'p2']]]);
  const tech = groups[1];
  let sel = toggleDepartment(['u-owner'], tech, true);
  assert.deepEqual(sel, ['u-owner', 'p1', 'p2']);
  assert.equal(departmentState(sel, tech), 'all');
  sel = sel.filter((id) => id !== 'p2'); // bỏ bớt từng người
  assert.equal(departmentState(sel, tech), 'some');
  sel = toggleDepartment(sel, groups[0], true);
  assert.deepEqual(sel, ['u-owner', 'p1', 'p5']);
  assert.deepEqual(toggleDepartment(['u-owner', 'p1', 'p2', 'p5'], tech, false), ['u-owner', 'p5']);
  assert.equal(departmentState(['u-owner'], tech), 'none');
  assert.deepEqual(departmentGroups(people, 'MVN').find((g) => g.code === 'PHONG_KY_THUAT')!.uids, ['p2', 'p3']);

  // Người kiêm nhiệm: p1 (Kỹ thuật) kiêm nhiệm Kinh doanh tại MIG; p3 kiêm nhiệm Kinh doanh nhưng tại MVN;
  // p4 bị khóa; px không có trong danh sách; p5 đã thuộc Kinh doanh. Phòng chỉ có người kiêm nhiệm vẫn hiện.
  const links = [
    { uid: 'p1', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG' },
    { uid: 'p3', departmentCode: 'PHONG_KINH_DOANH', entity: 'MVN' },
    { uid: 'p4', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG' },
    { uid: 'px', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG' },
    { uid: 'p5', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG' },
    { uid: 'p2', departmentCode: 'PHONG_MUA_HANG_KHO', entity: 'MIG' },
  ];
  const withLinks = departmentGroups(people, 'MIG', links, (code) => (code === 'PHONG_MUA_HANG_KHO' ? 'Mua hàng' : code));
  const kd = withLinks.find((g) => g.code === 'PHONG_KINH_DOANH')!;
  assert.deepEqual(kd.uids, ['p5', 'p1']);
  assert.deepEqual(kd.concurrentUids, ['p1']);
  const mh = withLinks.find((g) => g.code === 'PHONG_MUA_HANG_KHO')!;
  assert.deepEqual([mh.name, mh.uids, mh.concurrentUids], ['Mua hàng', ['p2'], ['p2']]);
  // Người kiêm nhiệm vẫn ở phòng chính của mình
  assert.deepEqual(withLinks.find((g) => g.code === 'PHONG_KY_THUAT')!.uids, ['p1', 'p2']);
  assert.deepEqual(toggleDepartment(['u-owner'], kd, true), ['u-owner', 'p5', 'p1']);
  // Không truyền links: như cũ
  assert.equal(departmentGroups(people, 'MIG').find((g) => g.code === 'PHONG_KINH_DOANH')!.concurrentUids, undefined);
}

// ---- Bản ghi NOTICE: tách nhóm > 40 người, và writeOfficeAdmin (makeOk) chấp nhận như NOTICE hiện có
{
  const many = Array.from({ length: 45 }, (_, i) => `u-${i}`);
  const big = meeting({ participantUids: ['u-owner', ...many] });
  const docs = noticeDocs(actor, big, meetingCancelNotices(big, 'u-owner', 'Hoãn'), '2026-12-17T09:00:00.000Z');
  assert.equal(docs.length, 2);
  assert.deepEqual(docs.map((d) => d.participantUids.length), [MAX_MEETING_PARTICIPANTS, 5]);
  const oa: OaActor = { a: false, s: true, m: false, bgd: false, hcHead: false, acc: false, e: 'MIG', d: 'PHONG_KY_THUAT', r: 'STAFF', uid: 'u-owner' };
  const look = { before: () => null, after: () => null };
  const secretRows = meetingSaveNotices(meeting(), meeting({ confidential: true, endsAt: '2026-12-18T10:00', participantUids: ['u-owner', 'u-a', 'u-z'] }), 'u-owner', roomName);
  const all = [
    ...docs,
    ...noticeDocs(actor, meeting(), meetingSaveNotices(meeting(), meeting({ startsAt: '2026-12-18T08:00', participantUids: ['u-owner', 'u-a', 'u-z'] }), 'u-owner', roomName), '2026-12-17T09:00:00.000Z'),
    ...noticeDocs(actor, meeting(), secretRows, '2026-12-17T09:00:00.000Z'),
  ];
  assert.ok(all.length >= 7);
  all.forEach((d) => {
    assert.equal(d.kind, 'NOTICE');
    assert.equal(d.status, 'NEW');
    assert.equal(d.sourceId, 'oa-meeting-1');
    assert.ok(makeOk(oa, d.id, JSON.parse(JSON.stringify(d)), look), `writeOfficeAdmin từ chối NOTICE ${d.title}`);
  });
  assert.ok(noticeDocs(actor, meeting(), secretRows, 'x').every((d) => d.confidential === true));
}

console.log('meetingNotify.test.ts: ok');
