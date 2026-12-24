import assert from 'node:assert/strict';
import { hoursBefore, newOffice, type OfficeActor, type OfficeDoc } from './officeAdmin';
import {
  canCancelMeetingAs,
  canEditMeeting,
  clashingVehicleSlots,
  draftIsStale,
  followUpLabel,
  ifMatchOf,
  isPartyOf,
  meetingStatusOnSave,
  splitNotices,
  taskIdsToRead,
  vnDateTime,
} from './officeMeetingSafe';

const actor: OfficeActor = { uid: 'u1', name: 'Người lập', departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Kinh doanh', entity: 'MIG' };
const meeting = (id: string, extra: Partial<OfficeDoc> = {}): OfficeDoc => newOffice('MEETING', actor, '2026-12-01T01:00:00.000Z', { id, title: 'Họp', ...extra });

// 1. Biên bản: người mở trước, lưu sau không được ghi đè bản mới hơn.
{
  const opened = meeting('m1');
  assert.equal(draftIsStale(opened, opened), false, 'bản đang lưu chưa đổi');
  assert.equal(draftIsStale(opened, { ...opened, updatedAt: '2026-12-02T03:00:00.000Z' }), true, 'người khác đã lưu bản mới');
  assert.equal(draftIsStale(opened, null), false, 'cuộc họp mới chưa lưu');
  assert.equal(draftIsStale(opened, undefined), false);
  // Máy chủ so mốc của bản mình đã mở; hồ sơ mới thì không gửi điều kiện.
  assert.equal(ifMatchOf(opened, opened), '2026-12-01T01:00:00.000Z');
  assert.equal(ifMatchOf(opened, null), undefined);
  // Hồ sơ cũ thiếu mốc cập nhật: không gửi điều kiện (mốc rỗng nghĩa là "phải chưa tồn tại").
  const legacy = { ...opened, updatedAt: '' };
  assert.equal(ifMatchOf(legacy, legacy), undefined);
  assert.equal(draftIsStale(legacy, legacy), false);
}

// 2. Sửa lịch không làm mất "Đã có biên bản" / "Đã hủy".
assert.equal(meetingStatusOnSave('MINUTED'), 'MINUTED');
assert.equal(meetingStatusOnSave('CANCELLED'), 'CANCELLED');
assert.equal(meetingStatusOnSave('SCHEDULED'), 'SCHEDULED');
assert.equal(meetingStatusOnSave(''), 'SCHEDULED');

// 3. Chỉ người lập sửa được lịch; hủy thì khớp máy chủ.
{
  const m = meeting('m2', { chairUid: 'u-chair' });
  assert.equal(canEditMeeting(m, 'u1'), true);
  assert.equal(canEditMeeting(m, 'u-chair'), false, 'chủ trì không sửa được lịch');
  assert.equal(canEditMeeting(null, 'u9'), true, 'cuộc họp đang tạo mới');
  assert.equal(canCancelMeetingAs(m, 'u1', { manager: false, board: false }), true, 'người lập');
  assert.equal(canCancelMeetingAs(m, 'u-hc', { manager: true, board: false }), true, 'Văn phòng hủy họp thường');
  assert.equal(canCancelMeetingAs(m, 'u-x', { manager: false, board: false }), false);
  const secret = { ...m, confidential: true };
  assert.equal(canCancelMeetingAs(secret, 'u-chair', { manager: true, board: false }), false, 'họp mật: nhân viên Văn phòng là chủ trì vẫn không hủy được');
  assert.equal(canCancelMeetingAs(secret, 'u-bgd', { manager: true, board: true }), true);
  assert.equal(canCancelMeetingAs(secret, 'u1', { manager: false, board: false }), true);
}

// 4. Đăng ký xe nối giờ nhau không bị báo trùng.
{
  const slot = (bookingId: string, slotKey: string) => ({ bookingId, slotKey });
  // Phiếu A 08:00–10:00 giữ ô 08 và 09. Truy vấn của phiếu B 10:00–12:00 lấy từ 09:00 nên trả về cả ô 09.
  assert.equal(hoursBefore('2026-12-23T10:00', 1), '2026-12-23T09:00');
  const near = [slot('A', '20261223T0900')];
  assert.deepEqual(clashingVehicleSlots(near, 'B', '2026-12-23T10:00', '2026-12-23T12:00'), [], '10:00–12:00 không trùng 08:00–10:00');
  assert.equal(clashingVehicleSlots(near, 'B', '2026-12-23T09:30', '2026-12-23T11:00').length, 1, '09:30 chạm giờ 09 của phiếu A');
  assert.equal(clashingVehicleSlots(near, 'A', '2026-12-23T09:00', '2026-12-23T10:00').length, 0, 'ô của chính phiếu này');
  assert.equal(clashingVehicleSlots([slot('A', '20261223T1100')], 'B', '2026-12-23T10:00', '2026-12-23T12:00').length, 1);
  assert.deepEqual(clashingVehicleSlots(near, 'B', '', ''), [], 'chưa nhập giờ');
}

// 5. Cuộc họp rất cũ: việc của biên bản đang mở luôn được đọc trạng thái.
{
  const row = (taskId: string) => ({ id: taskId, text: 'Việc', assigneeUid: '', assigneeName: '', deadline: '', taskId });
  const docs = Array.from({ length: 30 }, (_, i) => meeting(`m${i}`, { conclusions: [row(`t${i}-1`), row(`t${i}-2`)] }));
  const old = docs[29];
  const plain = taskIdsToRead(docs, null);
  assert.equal(plain.length, 40);
  assert.equal(plain.includes('t29-1'), false, 'không mở biên bản: cuộc họp thứ 30 nằm ngoài 40 mã đầu');
  const withOpen = taskIdsToRead(docs, old);
  assert.deepEqual(withOpen.slice(0, 2), ['t29-1', 't29-2'], 'biên bản đang mở đứng đầu');
  assert.equal(withOpen.length, 42);
  assert.equal(new Set(withOpen).size, withOpen.length, 'không lặp mã');
  // Dòng chưa có việc, hồ sơ không phải cuộc họp và hồ sơ cũ thiếu conclusions đều bỏ qua.
  assert.deepEqual(taskIdsToRead([meeting('x', { conclusions: [row('')] }), { kind: 'NOTICE', conclusions: [row('n1')] } as OfficeDoc, { kind: 'MEETING' } as OfficeDoc], null), []);

  // Danh sách: cuộc họp chưa đọc trạng thái việc thì không báo "0 việc đã xong".
  assert.equal(followUpLabel(old.conclusions, {}), '2 việc phát sinh');
  assert.equal(followUpLabel(old.conclusions, { 't29-1': 'DONE' }), '2 việc phát sinh', 'một việc đọc lỗi: chưa đủ để đếm');
  assert.equal(followUpLabel(old.conclusions, { 't29-1': 'DONE', 't29-2': 'TODO' }), '1/2 việc đã xong');
  assert.equal(followUpLabel([], {}), 'Chưa có việc phát sinh');
}

// 6. Thông báo: chỉ đếm tin gửi tới mình, tin mình gửi để riêng.
{
  const notice = (id: string, ownerUid: string, to: string[]) => ({ ...newOffice('NOTICE', { ...actor, uid: ownerUid }, '2026-12-01T01:00:00.000Z', { id, title: 'Mời họp', participantUids: to }) });
  const docs = [notice('n1', 'u1', ['u2', 'u3']), notice('n2', 'u2', ['u1']), notice('n3', 'u3', ['u4']), meeting('m')];
  const split = splitNotices(docs, 'u1');
  assert.deepEqual(split.received.map((d) => d.id), ['n2']);
  assert.deepEqual(split.sent.map((d) => d.id), ['n1']);
}

// 7. Giờ ghi thông báo hiện theo giờ Việt Nam.
assert.equal(vnDateTime('2026-12-23T08:04:00.000Z'), '15:04 23/12/2026');
assert.equal(vnDateTime('2026-12-31T18:30:00.000Z'), '01:30 01/01/2027');
assert.equal(vnDateTime(''), '');
assert.equal(vnDateTime('không phải ngày'), '');

// 8. Người có tên trong phiếu không tự duyệt, không tự chuyển Kế toán (máy chủ từ chối).
{
  const trip = { ownerUid: 'u1', participantUids: ['u1', 'u-hc-head'] };
  assert.equal(isPartyOf(trip, 'u1'), true);
  assert.equal(isPartyOf(trip, 'u-hc-head'), true, 'trưởng phòng Hành chính đi cùng chuyến');
  assert.equal(isPartyOf(trip, 'u-bgd'), false);
  assert.equal(isPartyOf(trip, ''), false);
  assert.equal(isPartyOf({ ownerUid: 'u1' } as unknown as OfficeDoc, 'u2'), false, 'phiếu cũ thiếu danh sách người đi');
}

console.log('officeMeetingSafe.test.ts: all assertions passed');
