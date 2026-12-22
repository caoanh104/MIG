import assert from 'node:assert/strict';
import type { ERPTask, ERPUserAccount } from '../types/erp';
import {
  assignQueries, candidates, canFormalize, countTasks, daysLate, dueState, formalizerNames, inScope, isoOf, matchesFilter, mayAssign, meetingTasks, normalizeTask, scopesFor, searchTask, sortTasks, statusText, viewerActor,
} from './workAssign';
import { isAssigned, projectTasks } from './assignedTask';

const acc = (id: string, departmentCode: string, role = 'STAFF', extra: Partial<ERPUserAccount> = {}) => ({
  id, fullName: `Người ${id}`, title: '', email: `${id}@mig.com.vn`, departmentCode, departmentName: departmentCode, role, entity: 'MIG', status: 'ACTIVE', updatedAt: '', ...extra,
} as ERPUserAccount);
const accounts = [
  acc('troly', 'BAN_TONG_GIAM_DOC'), acc('tp', 'PHONG_KINH_DOANH', 'DEPT_HEAD'), acc('nv1', 'PHONG_KINH_DOANH'), acc('nv2', 'PHONG_KINH_DOANH'),
  acc('kt', 'PHONG_TAI_CHINH_KE_TOAN'), acc('khoa', 'PHONG_KINH_DOANH', 'STAFF', { status: 'LOCKED' }), acc('khach', 'PHONG_KINH_DOANH', 'STAFF', { accountKind: 'CUSTOMER' }),
];
const by = (id: string) => viewerActor(accounts.find((a) => a.id === id), id)!;
const TODAY = '2026-12-22';

// Quyền hiện nút
assert.equal(mayAssign(by('troly')), true);
assert.equal(mayAssign(by('tp')), true);
assert.equal(mayAssign(by('nv1')), false);
assert.equal(viewerActor(accounts[5], 'khoa'), null);
assert.equal(viewerActor(accounts[6], 'khach'), null);
assert.deepEqual(candidates(by('tp'), accounts).map((c) => c.id).sort(), ['nv1', 'nv2', 'tp']);
assert.deepEqual(candidates(by('troly'), accounts).map((c) => c.id).sort(), ['kt', 'nv1', 'nv2', 'tp', 'troly']);
assert.deepEqual(candidates(by('nv1'), accounts), []);
assert.deepEqual(candidates(by('troly'), [acc('kn', 'PHONG_KINH_DOANH', 'STAFF', { extraDeptHeadUntil: { TT_NC_PTSP: 253402214400000 } })])[0].headDepts, ['TT_NC_PTSP'], 'trưởng phòng kiêm nhiệm');

// Truy vấn: nhân sự thường luôn kèm pháp nhân (rules mới chứng minh được)
assert.equal(assignQueries(by('troly'), true).length, 1);
const mine = assignQueries(by('nv1'), true);
assert.equal(mine.length, 1);
assert.ok(mine[0].some((c) => c.path.join() === 'entity' && c.value === 'MIG') && mine[0].some((c) => c.path.join() === 'members,nv1'));
assert.equal(assignQueries(by('tp'), false).length, 2);

// Bản ghi cũ thiếu trường
const bare = normalizeTask({ id: 'x', title: 'Cũ', dueDate: '5/12/2026' });
assert.equal(bare.dueIso, '2026-12-05');
assert.deepEqual(bare.log, []);
assert.equal(isoOf('không rõ'), '');

const t = (over: Record<string, unknown>) => normalizeTask({ id: String(over.id || 'a'), title: 'Việc', assigned: true, entity: 'MIG', status: 'TODO', dueIso: '2026-12-30', updatedAt: '', ...over });
assert.equal(dueState(t({ dueIso: '2026-12-21' }), TODAY), 'overdue');
assert.equal(dueState(t({ dueIso: TODAY }), TODAY), 'soon', 'đúng hạn hôm nay chưa quá hạn');
assert.equal(dueState(t({ dueIso: '2026-12-25' }), TODAY), 'soon');
assert.equal(dueState(t({ dueIso: '2026-12-26' }), TODAY), 'ok');
assert.equal(dueState(t({ dueIso: '2026-12-01', status: 'REVIEW' }), TODAY), 'none');
assert.equal(dueState(t({ dueIso: '' }), TODAY), 'none');
assert.equal(daysLate('2026-12-20', TODAY), 2);
assert.equal(statusText(t({ status: 'IN_PROGRESS', returnReason: 'x' })), 'Trả lại, đang làm');
assert.equal(statusText(t({ cancelledAt: 'x' })), 'Đã hủy');
assert.equal(matchesFilter(t({ cancelledAt: 'x' }), 'open', TODAY), false);
assert.equal(matchesFilter(t({ cancelledAt: 'x' }), 'closed', TODAY), true);
assert.deepEqual(sortTasks([t({ id: '1', dueIso: '' }), t({ id: '2', dueIso: '2026-12-30' }), t({ id: '3', dueIso: '2026-12-01' })], false).map((x) => x.id), ['3', '2', '1']);
assert.ok(searchTask(t({ title: 'Đối chiếu công nợ' }), 'doi chieu'));

// Phạm vi
const dept = t({ assigneeUid: 'nv1', giverUid: 'troly', departmentCode: 'PHONG_KINH_DOANH', coordUids: ['nv2'] });
assert.equal(inScope(by('nv1'), dept, 'mine'), true);
assert.equal(inScope(by('tp'), dept, 'dept'), true);
assert.equal(inScope(by('nv1'), dept, 'dept'), false);
assert.equal(inScope(by('nv1'), dept, 'all'), false);
assert.deepEqual(scopesFor(by('nv2'), [dept]), ['mine', 'coord']);
assert.deepEqual(scopesFor(by('troly'), []), ['mine', 'given', 'all']);
assert.deepEqual(countTasks(by('troly'), [dept, t({ id: 'b', giverUid: 'troly', status: 'REVIEW' }), t({ id: 'c', dueIso: '2026-12-01' })], TODAY), { mine: 0, mineLate: 0, review: 1, all: 3, allLate: 1 });

// Việc từ biên bản họp cũ
const old = (id: string, assignee: string) => ({ id, title: 'Kết luận', assignee, projectName: 'Họp: A', status: 'TODO', progress: 0, dueDate: '1/12/2026', department: 'KD', priority: 'MEDIUM', code: '', projectCode: 'm', updatedAt: '' } as ERPTask);
const olds = [old('tsk-oa-m-1', 'Người nv1'), old('tsk-oa-m-2', 'Người kt'), old('tsk-01', 'Người nv1'), { ...old('tsk-oa-m-3', 'Người nv1'), assigned: true } as ERPTask];
assert.deepEqual(meetingTasks(olds, accounts, by('nv1')).map((x) => x.id), ['tsk-oa-m-1']);
// Việc họp do trình duyệt ghi không bao giờ hiện như đã xác nhận.
const done = meetingTasks([{ ...olds[0], status: 'DONE', progress: 100 } as ERPTask], accounts, by('troly'))[0];
assert.equal(statusText(done), 'Chưa giao chính thức, có ghi đã làm xong');
assert.deepEqual((['open', 'overdue', 'review', 'closed'] as const).map((k) => matchesFilter(done, k, TODAY)), [true, false, true, false]);
assert.equal(statusText(meetingTasks(olds, accounts, by('nv1'))[0]), 'Chưa giao chính thức');
assert.equal(statusText(meetingTasks([{ ...olds[0], status: 'REVIEW' } as ERPTask], accounts, by('nv1'))[0]), 'Chưa giao chính thức');
assert.deepEqual(['troly', 'tp', 'nv1'].map((id) => canFormalize(by(id), done, accounts)), [true, true, false]);
assert.equal(formalizerNames(done, accounts), 'Người tp, Ban Tổng Giám đốc');
const kt = { ...old('tsk-oa-m-9', 'Người kt'), meetingUids: ['nv1', 'tp'], chairUid: 'tp', attended: true } as ERPTask;
const [ktTp, ktNv] = ['tp', 'nv1'].map((id) => meetingTasks([kt], accounts, by(id))[0]);
assert.equal(canFormalize(by('tp'), ktTp, accounts), true, 'chủ trì là trưởng phòng');
assert.equal(canFormalize(by('nv1'), ktNv, accounts), false, 'người ghi biên bản thấy việc nhưng không giao được');
assert.equal(canFormalize(by('tp'), { ...ktTp, attended: false }, accounts), false, 'người nhận không dự họp');
assert.equal(canFormalize(by('tp'), ktTp, accounts.map((a) => (a.id === 'kt' ? { ...a, entity: 'MVN' } : a))), false, 'khác pháp nhân');
assert.equal(canFormalize(by('tp'), ktTp, accounts.map((a) => (a.id === 'kt' ? { ...a, status: 'LOCKED' } : a))), false, 'đã khóa');
assert.equal(inScope(by('nv1'), ktNv, 'given'), true);
assert.equal(formalizerNames(ktNv, accounts), 'Người tp (chủ trì), Ban Tổng Giám đốc');
assert.equal(canFormalize(by('troly'), dept, accounts), false, 'việc đã giao chính thức thì không giao lại');
assert.deepEqual(meetingTasks(olds, accounts, by('tp')).map((x) => x.id), ['tsk-oa-m-1']);
assert.deepEqual(meetingTasks(olds, accounts, by('troly')).map((x) => x.id), ['tsk-oa-m-1', 'tsk-oa-m-2']);

// Danh sách dự án (phân hệ 13) không lẫn việc giao trực tiếp
const mixed = [{ id: 'tsk-01' }, { id: 'viec-a-1', assigned: true }, { id: 'tsk-oa-m-3', assigned: true }];
assert.deepEqual(projectTasks(mixed).map((x) => x.id), ['tsk-01', 'tsk-oa-m-3']);
assert.equal(isAssigned(mixed[1]), true);
console.log('workAssign (giao diện): OK');
