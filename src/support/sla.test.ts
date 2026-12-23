import assert from 'node:assert/strict';
import { computePriority } from './model';
import { addWorkingDays, addWorkingMinutes, computeSla, isTicketOverdue, nextWorkingInstant, slaForPriority } from './sla';

const ict = (isoLocal: string) => {
  const [date, time] = isoLocal.split(' ');
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh - 7, mm, 0, 0));
};

assert.equal(computePriority({ type: 'BUG', impact: 'MANY', workaround: 'NO' }), 'P1');
assert.equal(computePriority({ type: 'DATA', impact: 'MANY', workaround: 'YES' }), 'P2');
assert.equal(computePriority({ type: 'BUG', impact: 'DEPARTMENT', workaround: 'NO' }), 'P2');
assert.equal(computePriority({ type: 'BUG', impact: 'DEPARTMENT', workaround: 'YES' }), 'P3');
assert.equal(computePriority({ type: 'DATA', impact: 'SELF', workaround: 'NO' }), 'P3');
assert.equal(computePriority({ type: 'QUESTION', impact: 'MANY', workaround: 'NO' }), 'P4');
assert.equal(computePriority({ type: 'IDEA' }), 'P4');

assert.equal(addWorkingMinutes(ict('2026-11-02 09:00'), 60).toISOString(), ict('2026-11-02 10:00').toISOString());
assert.equal(addWorkingMinutes(ict('2026-11-06 17:00'), 60).toISOString(), ict('2026-11-07 08:30').toISOString());
assert.equal(addWorkingMinutes(ict('2026-11-07 17:00'), 60).toISOString(), ict('2026-11-09 08:30').toISOString());
assert.equal(nextWorkingInstant(ict('2026-11-08 12:00')).toISOString(), ict('2026-11-09 08:00').toISOString());
assert.equal(addWorkingDays(ict('2026-11-02 10:00'), 1).toISOString(), ict('2026-11-03 10:00').toISOString());
assert.equal(addWorkingDays(ict('2026-11-07 10:00'), 1).toISOString(), ict('2026-11-09 10:00').toISOString());

const p1 = computeSla('P1', ict('2026-11-02 09:00'));
assert.equal(p1.responseDueAt, ict('2026-11-02 10:00').toISOString());
assert.equal(p1.fixDueAt, ict('2026-11-03 09:00').toISOString());
const p4 = computeSla('P4', ict('2026-11-02 09:00'));
assert.equal(p4.responseDueAt, ict('2026-11-04 09:00').toISOString());
assert.equal(p4.fixDueAt, '');

// Ô đỏ "Quá hạn": chỉ tính phiếu đội hỗ trợ còn việc phải làm.
{
  const now = ict('2026-12-23 10:00');
  const past = ict('2026-12-20 09:00').toISOString();
  const future = ict('2026-12-30 09:00').toISOString();
  const base = { status: 'IN_PROGRESS' as const, firstResponseAt: past, slaResponseDueAt: past, slaFixDueAt: past };
  assert.equal(isTicketOverdue(base, now), true, 'đang xử lý mà quá hạn xử lý: quá hạn');
  assert.equal(isTicketOverdue({ ...base, status: 'REOPENED' }, now), true, 'mở lại mà quá hạn xử lý: quá hạn');
  assert.equal(isTicketOverdue({ ...base, status: 'WAITING_CONFIRM' }, now), false, 'chờ người gửi xác nhận: không tính quá hạn');
  assert.equal(isTicketOverdue({ ...base, status: 'CLOSED' }, now), false, 'đã đóng: không tính quá hạn');
  assert.equal(isTicketOverdue({ ...base, slaFixDueAt: future }, now), false, 'đã phản hồi, chưa tới hạn xử lý');
  assert.equal(isTicketOverdue({ ...base, slaFixDueAt: '' }, now), false, 'P4 không có hạn xử lý');
  assert.equal(isTicketOverdue({ ...base, status: 'NEW', firstResponseAt: '', slaFixDueAt: future }, now), true, 'chưa phản hồi mà quá hạn phản hồi');
  assert.equal(isTicketOverdue({ ...base, status: 'NEW', firstResponseAt: '', slaResponseDueAt: future, slaFixDueAt: future }, now), false, 'phiếu mới chưa tới hạn');
  // Đổi trạng thái sang chờ xác nhận / đóng mà không gửi tin: không còn nợ phản hồi.
  assert.equal(isTicketOverdue({ ...base, status: 'WAITING_CONFIRM', firstResponseAt: '' }, now), false);
  assert.equal(isTicketOverdue({ ...base, status: 'CLOSED', firstResponseAt: '' }, now), false);
  // Phiếu cũ thiếu trường hạn vẫn không vỡ.
  assert.equal(isTicketOverdue({ status: 'NEW', firstResponseAt: '', slaResponseDueAt: '', slaFixDueAt: '' }, now), false);
}

// Đổi mức ưu tiên: hạn tính lại theo mức mới, vẫn từ lúc tạo phiếu.
{
  const created = ict('2026-11-02 09:00').toISOString();
  const p3 = computeSla('P3', new Date(created));
  assert.equal(p3.fixDueAt, ict('2026-11-13 09:00').toISOString(), 'P3: 10 ngày làm việc');
  const raised = slaForPriority('P1', created);
  assert.deepEqual(raised, { slaResponseDueAt: ict('2026-11-02 10:00').toISOString(), slaFixDueAt: ict('2026-11-03 09:00').toISOString() });
  const lowered = slaForPriority('P4', created);
  assert.deepEqual(lowered, { slaResponseDueAt: ict('2026-11-04 09:00').toISOString(), slaFixDueAt: '' });
  assert.equal(slaForPriority('P1', ''), null, 'phiếu cũ thiếu ngày tạo: giữ hạn cũ');
  assert.equal(slaForPriority('P1', 'không phải ngày'), null);
}

console.log('sla.test.ts: all assertions passed');
