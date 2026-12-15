import assert from 'node:assert/strict';
import {
  approvalFor,
  calendarMeetings,
  canAdvanceClaim,
  canDecideOfficeApproval,
  canManageOffice,
  canRejectClaim,
  claimNeedsBoard,
  claimIssues,
  claimTotal,
  formatVnd,
  entitiesFor,
  followUp,
  holdFrom,
  inviteText,
  meetingIssues,
  newOffice,
  officeStatusFromApproval,
  parseAttachments,
  rangesOverlap,
  slotConflict,
  claimDocId,
  hourKeys,
  shiftMonth,
  startOfWeek,
  vehicleSlotId,
  taskFromConclusion,
  tripIssues,
  vehicleRequestIssues,
  weekDays,
  type OfficeDoc,
} from './officeAdmin';
import { claimExcelRows, claimSheetHtml, travelOrderHtml } from './officeAdminPrint';

const actor = {
  uid: 'u-an',
  name: 'An Thử',
  departmentCode: 'PHONG_KINH_DOANH',
  departmentName: 'Kinh doanh',
  entity: 'MIG' as const,
  role: 'STAFF',
  status: 'ACTIVE' as const,
};

const now = '2026-12-15T02:00:00.000Z';

assert.equal(rangesOverlap('2026-12-15T09:00', '2026-12-15T10:00', '2026-12-15T10:00', '2026-12-15T11:00'), false);
assert.equal(rangesOverlap('2026-12-15T09:00', '2026-12-15T10:30', '2026-12-15T10:00', '2026-12-15T11:00'), true);
assert.equal(rangesOverlap('2026-12-15T11:00', '2026-12-15T10:00', '2026-12-15T09:00', '2026-12-15T12:00'), false);

const roomA = { id: 'h1', resourceId: 'room-a', startsAt: '2026-12-15T09:00', endsAt: '2026-12-15T10:00', status: 'BOOKED', kind: 'HOLD' };
const hit = slotConflict([
  roomA,
  { ...roomA, id: 'h2', resourceId: 'room-b' },
  { ...roomA, id: 'h3', status: 'CANCELLED' },
], { id: 'h-new', resourceId: 'room-a', startsAt: '2026-12-15T09:30', endsAt: '2026-12-15T11:00', status: 'BOOKED', kind: 'HOLD' }, 'room');
assert.equal(hit?.id, 'h1');
assert.equal(slotConflict([roomA], { ...roomA, id: 'h1' }, 'room'), null);
assert.equal(slotConflict([{ ...roomA, kind: 'MEETING' }], { id: 'x', resourceId: 'room-a', startsAt: '2026-12-15T09:30', endsAt: '2026-12-15T11:00', status: 'BOOKED', kind: 'HOLD' }, 'room'), null);

const meeting = newOffice('MEETING', actor, now, {
  title: 'Giao ban',
  startsAt: '2026-12-15T09:00',
  endsAt: '2026-12-15T10:00',
  roomId: 'room-a',
  chairName: 'An Thử',
  participantUids: ['u-an', 'u-binh', 'u-binh'],
});
assert.deepEqual(meeting.participantUids, ['u-an', 'u-binh']);
assert.deepEqual(meetingIssues(meeting), []);
assert.ok(meetingIssues({ ...meeting, roomId: '', onlineLink: '' }).length > 0);

const hold = holdFrom(meeting, 'room', now);
assert.equal(hold.kind, 'HOLD');
assert.equal(hold.id, `hold-${meeting.id}`);
assert.equal(hold.roomId, 'room-a');
assert.equal(hold.status, 'BOOKED');

const bgdMeeting: OfficeDoc = { ...meeting, id: 'm-bgd', ownerUid: 'u-bgd', participantUids: [], chairUid: '', scope: 'BGD', departmentCode: 'BAN_TONG_GIAM_DOC' };
const other: OfficeDoc = { ...meeting, id: 'm-other', ownerUid: 'u-khac', participantUids: [], chairUid: '' };
assert.deepEqual(calendarMeetings([meeting, other, bgdMeeting], 'u-an', 'mine', '').map((d) => d.id), [meeting.id]);
assert.deepEqual(calendarMeetings([meeting, bgdMeeting], 'u-an', 'bgd', '').map((d) => d.id), ['m-bgd']);
assert.equal(calendarMeetings([{ ...meeting, status: 'CANCELLED' }], 'u-an', 'mine', '').length, 0);

assert.equal(startOfWeek('2026-12-16'), '2026-12-14');
assert.equal(weekDays('2026-12-16')[0], '2026-12-14');
assert.equal(weekDays('2026-12-16')[6], '2026-12-20');

assert.equal(claimTotal([{ amountVnd: 1000 }, { amountVnd: 2500.4 }, { amountVnd: -5 }]), 3500);
const claim = newOffice('TRIP_CLAIM', actor, now, {
  tripId: 'trip-1',
  lines: [{ id: 'l1', label: 'Vé', amountVnd: 1500000 }, { id: 'l2', label: 'Khách sạn', amountVnd: 800000 }],
});
assert.deepEqual(claimIssues(claim), []);
assert.ok(claimIssues({ ...claim, tripId: '', lines: [] }).length >= 2);

const trip = newOffice('TRIP', actor, now, {
  title: 'An Thử',
  destination: 'Đà Nẵng',
  purpose: 'Lắp đặt',
  transport: 'Máy bay',
  startsAt: '2026-12-20T06:00',
  endsAt: '2026-12-22T18:00',
  participantUids: ['u-an'],
  totalVnd: 5000000,
});
assert.deepEqual(tripIssues(trip), []);
assert.ok(vehicleRequestIssues(newOffice('VEHICLE_REQ', actor, now)).length >= 2);

assert.deepEqual(followUp([
  { id: 'c1', text: 'Gửi biên bản', assigneeUid: 'u-binh', assigneeName: 'Bình Thử', deadline: '2026-12-20', taskId: 'tsk-1' },
  { id: 'c2', text: 'Chốt phòng', assigneeUid: 'u-an', assigneeName: 'An Thử', deadline: '2026-12-18', taskId: 'tsk-2' },
  { id: 'c3', text: '   ', assigneeUid: '', assigneeName: '', deadline: '', taskId: '' },
], [{ id: 'tsk-1', status: 'DONE' }, { id: 'tsk-2', status: 'TODO' }]), { total: 2, done: 1, label: '1/2 việc đã xong' });

const task = taskFromConclusion(meeting, meeting.conclusions[0] || {
  id: 'c1', text: 'Gửi biên bản', assigneeUid: 'u-binh', assigneeName: 'Bình Thử', deadline: '2026-12-20', taskId: '',
}, 0, now);
assert.equal(task.status, 'TODO');
assert.equal(task.entity, 'MIG');
assert.equal(task.assignee, 'Bình Thử');

assert.equal(canManageOffice(actor), false);
assert.equal(canManageOffice({ ...actor, departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' }), true);
assert.equal(canManageOffice({ ...actor, departmentCode: 'BAN_TONG_GIAM_DOC' }), true);
assert.equal(canManageOffice({ ...actor, role: 'SUPREME_ADMIN' }), true);
assert.equal(canManageOffice({ ...actor, departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', accountKind: 'CUSTOMER' }), false);
const hcnsHead = { ...actor, uid: 'u-hc', role: 'DEPT_HEAD', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' };
assert.equal(canDecideOfficeApproval(hcnsHead, 'u-an'), true);
assert.equal(canDecideOfficeApproval(hcnsHead, 'u-hc'), false);
assert.equal(canDecideOfficeApproval({ ...actor, departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' }, 'u-an'), false);
assert.equal(canDecideOfficeApproval({ ...actor, role: 'DEPT_HEAD', departmentCode: 'PHONG_KINH_DOANH' }, 'u-an'), false);
const salesHead = { ...actor, uid: 'u-kd', role: 'DEPT_HEAD', departmentCode: 'PHONG_KINH_DOANH' };
const lowClaim = { ...claim, status: 'PENDING', departmentCode: 'PHONG_KINH_DOANH', totalVnd: 1000000, limitVnd: 5000000 };
const highClaim = { ...lowClaim, totalVnd: 6000000 };
assert.equal(canAdvanceClaim(salesHead, lowClaim), 'FINAL');
assert.equal(canAdvanceClaim(hcnsHead, lowClaim), '');
assert.equal(canAdvanceClaim(salesHead, highClaim), 'DEPT');
assert.equal(canAdvanceClaim({ ...actor, uid: 'u-bgd', departmentCode: 'BAN_TONG_GIAM_DOC' }, highClaim), '');
assert.equal(canAdvanceClaim({ ...actor, uid: 'u-bgd', departmentCode: 'BAN_TONG_GIAM_DOC' }, { ...highClaim, status: 'DEPT_OK' }), 'FINAL');
assert.equal(canRejectClaim(salesHead, highClaim), false);
assert.equal(canRejectClaim(salesHead, lowClaim), true);
assert.equal(canRejectClaim({ ...actor, uid: 'u-bgd', departmentCode: 'BAN_TONG_GIAM_DOC' }, highClaim), true);
assert.equal(canRejectClaim({ ...salesHead, uid: 'u-an' }, lowClaim), false);
assert.equal(claimNeedsBoard(lowClaim), false);
assert.equal(claimNeedsBoard(highClaim), true);
assert.equal(approvalFor(claim, 'Kinh doanh', 'An Thử').id, `apr-oa-${claim.id}`);
assert.notEqual(approvalFor(claim, 'Kinh doanh', 'An Thử', true).id, `apr-oa-${claim.id}`);

assert.equal(officeStatusFromApproval('Đã phê duyệt'), 'APPROVED');
assert.equal(officeStatusFromApproval('Từ chối'), 'REJECTED');
assert.equal(officeStatusFromApproval('Chờ phê duyệt'), '');

assert.deepEqual(entitiesFor('MVN', 'MIG'), ['MVN']);
assert.deepEqual(entitiesFor('ALL', 'MSG'), ['MSG']);
assert.deepEqual(entitiesFor('ALL', 'ALL'), ['MIG', 'MVN', 'MSG']);
assert.deepEqual(parseAttachments(' Biên bản \nBiên bản\n<hồ sơ> '), ['Biên bản', '<hồ sơ>']);

const printed = travelOrderHtml({ ...trip, title: 'An <script>alert(1)</script>' });
assert.equal(printed.includes('<script>'), false);
assert.ok(printed.includes('Đà Nẵng'));
assert.ok(printed.includes('&lt;script&gt;'));
assert.ok(printed.includes('chưa có hiệu lực'));
const approvedPrint = travelOrderHtml({ ...trip, status: 'APPROVED' });
assert.equal(approvedPrint.includes('chưa có hiệu lực'), false);

const sheet = claimSheetHtml({ ...claim, title: 'Quyết toán Đà Nẵng', destination: 'Đà Nẵng', status: 'CHUYEN_KE_TOAN' });
assert.ok(sheet.includes('Không ghi sổ kế toán'));
assert.ok(sheet.includes(formatVnd(2300000)));
const excel = claimExcelRows({ ...claim, destination: 'Đà Nẵng', status: 'CHUYEN_KE_TOAN', ownerName: 'An Thử' });
assert.equal(excel.some((row) => row[0] === 'Không ghi sổ kế toán — chỉ chuyển Phòng Kế toán'), true);
assert.equal(excel.some((row) => row[2] === 1500000), true);
assert.ok(inviteText(meeting).includes('Giao ban'));
assert.ok(inviteText(meeting).includes('phân hệ 27'));
assert.equal(shiftMonth('2026-03-01', -1), '2026-02-01');
assert.equal(shiftMonth('2026-01-15', -1), '2025-12-15');
assert.equal(shiftMonth('2026-12-01', 1), '2027-01-01');
assert.deepEqual(hourKeys('2026-12-15T08:30', '2026-12-15T10:15'), ['20261215T0800', '20261215T0900', '20261215T1000']);
assert.equal(vehicleSlotId('oa-car-1', '20261215T0800'), 'vs-oa-car-1-20261215T0800');
assert.equal(claimDocId('oa-trip-1'), 'claim-oa-trip-1');
assert.equal(hold.note, '');
assert.equal(hold.title, 'Đặt phòng');

console.log('officeAdmin.test.ts: all assertions passed');
