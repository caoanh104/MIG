import assert from 'node:assert/strict';
import type { ERPTask, ERPUserAccount } from '../types/erp';
import {
  assignQueries, candidates, canFormalize, countTasks, daysLate, dueState, formalizerNames, inScope, isoOf, matchesFilter, mayAssign, meetingTasks, normalizeTask, scopesFor, searchTask, sortTasks, statusText, viewerActor,
} from './workAssign';
import { SECONDMENT_SEED } from './personnelSecondment';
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
assert.deepEqual(
  candidates(by('troly'), [acc('kn2', 'PHONG_MUA_HANG_KHO', 'STAFF', { extraDeptUntil: { PHONG_KINH_DOANH: 253402214400000 } })])[0].memberDepts.sort(),
  ['PHONG_KINH_DOANH', 'PHONG_MUA_HANG_KHO'],
  'người kiêm nhiệm hiện ở cả phòng chính và phòng nhận'
);
{
  const dao = acc('dao', 'PHONG_MUA_HANG_KHO', 'STAFF', { fullName: 'Đào Thị Linh' });
  const row = candidates(by('troly'), [dao], Date.parse('2026-12-20T03:00:00Z'), [])[0];
  assert.ok(row.memberDepts.includes('PHONG_KINH_DOANH'), 'không cần hồ sơ nhân sự vẫn lọc được phòng kiêm nhiệm từ dữ liệu mẫu');
  assert.ok(row.concurrentNotes.some((n) => n.includes('30%') && n.includes('MIG')), 'hiện tỷ trọng và công ty kiêm nhiệm');
  assert.equal(row.concurrentNotes.filter((n) => n.includes('30%')).length, 1);
}
{
  const tung = acc('tung', 'KHOI_SAN_XUAT_MES', 'STAFF', { fullName: 'Hoàng Khánh Tùng' });
  const row = candidates(by('troly'), [tung], Date.parse('2026-12-20T03:00:00Z'), [])[0];
  assert.equal(row.concurrentNotes.filter((n) => n.includes('60%')).length, 1, 'KH-SX-KD 60% chỉ ghi một lần');
  assert.ok(row.concurrentNotes.some((n) => n.includes('MVN') && n.includes('60%')));
  assert.ok(!row.concurrentNotes.some((n) => /Sản xuất/.test(n) && !n.includes('MVN')), 'không ghi kiêm nhiệm đúng phòng chính');
}
{
  const huy = acc('huy', 'BAN_TONG_GIAM_DOC', 'DEPT_HEAD', { fullName: 'Nguyễn Quang Huy', entity: 'ALL', departmentName: 'Ban Tổng Giám đốc' });
  const row = candidates(by('troly'), [huy], Date.parse('2026-12-20T03:00:00Z'), [])[0];
  assert.ok(row.concurrentNotes.some((n) => n.includes('MVN') && n.includes('Ban Giám đốc')), 'tài khoản ALL vẫn hiện kiêm nhiệm Ban Giám đốc MVN');
}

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
assert.deepEqual(['troly', 'tp', 'nv1'].map((id) => canFormalize(by(id), done)), [true, true, false]);
assert.equal(canFormalize(by('troly'), dept), false, 'việc đã giao chính thức thì không giao lại');
assert.equal(formalizerNames(done, accounts), 'Người tp, Ban Tổng Giám đốc');
assert.deepEqual(meetingTasks(olds, accounts, by('tp')).map((x) => x.id), ['tsk-oa-m-1']);
assert.deepEqual(meetingTasks(olds, accounts, by('troly')).map((x) => x.id), ['tsk-oa-m-1', 'tsk-oa-m-2']);

// Danh sách dự án (phân hệ 13) không lẫn việc giao trực tiếp
const mixed = [{ id: 'tsk-01' }, { id: 'viec-a-1', assigned: true }, { id: 'tsk-oa-m-3', assigned: true }];
assert.deepEqual(projectTasks(mixed).map((x) => x.id), ['tsk-01', 'tsk-oa-m-3']);
assert.equal(isAssigned(mixed[1]), true);
console.log('workAssign (giao diện): OK');

// Lãnh đạo đang giữ quyền Admin tối cao vẫn có trong danh sách nhận việc phòng (GY-0024).
{
  const heads = (a: ERPUserAccount) => candidates(by('troly'), [a])[0].headDepts;
  assert.deepEqual(heads(acc('tan', 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', { title: 'Tổng Giám đốc' })), ['BAN_TONG_GIAM_DOC']);
  assert.deepEqual(heads(acc('qt', 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', { title: 'Quản Trị Hệ Thống' })), []);
}

// Hai hồ sơ cùng email: chỉ hiện hồ sơ gắn với tài khoản đăng nhập.
{
  const uid = 'cUl4gAbCdEfGhIjKlMnOpQrStUv1';
  const old = acc('usr-supreme-minh', 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', { email: 'Minh@mig.com.vn', title: 'Giám đốc' });
  const live = acc(uid, 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', { email: 'minh@mig.com.vn', title: 'Giám đốc' });
  const ids = (list: ERPUserAccount[]) => candidates(by('troly'), list).map((c) => c.id);
  assert.deepEqual(ids([old, live]), [uid]);
  assert.deepEqual(ids([live, old]), [uid]);
  assert.deepEqual(ids([old]), ['usr-supreme-minh'], 'chưa có hồ sơ đăng nhập thì vẫn hiện hồ sơ cũ');
  assert.deepEqual(ids([old, { ...live, status: 'LOCKED' } as ERPUserAccount]), [], 'tài khoản bị khóa thì hồ sơ cũ cũng không nhận việc');
  assert.equal(ids([acc('usr-a', 'PHONG_KINH_DOANH', 'STAFF', { email: '' }), acc('usr-b', 'PHONG_KINH_DOANH', 'STAFF', { email: '' })]).length, 2, 'thiếu email thì không gộp');
}

// Người có hồ sơ cũ trùng email vẫn giữ ghi chú kiêm nhiệm ở hồ sơ đăng nhập, kể cả khi hồ sơ nhân sự còn trỏ tới hồ sơ cũ.
{
  const uid = 'cUl4gAbCdEfGhIjKlMnOpQrStUv1';
  const base = { fullName: 'TS. Hà Trần Minh', email: 'minh@mig.com.vn', entity: 'ALL' as const, departmentName: 'Ban Tổng Giám đốc' };
  const pair = [acc('usr-supreme-minh', 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', base), acc(uid, 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', base)];
  const on = Date.parse('2026-12-20T03:00:00Z');
  const hasMvn = (rows: ReturnType<typeof candidates>) => rows.length === 1 && rows[0].id === uid && rows[0].concurrentNotes.some((n) => n.includes('MVN'));
  assert.ok(hasMvn(candidates(by('troly'), pair, on, [])));
  const emp = { id: 'emp-minh', fullName: 'Hà Trần Minh', entity: 'MIG' as const, email: 'minh@mig.com.vn', profileId: 'usr-supreme-minh', secondments: [] };
  assert.ok(hasMvn(candidates(by('troly'), pair, on, [emp])));
}
{
  const tan = acc('tan', 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', { fullName: 'ThS. Sử Từ Tân', entity: 'ALL', departmentName: 'Ban Tổng Giám đốc' });
  const row = candidates(by('troly'), [tan], Date.parse('2026-12-20T03:00:00Z'), [])[0];
  assert.ok(row.concurrentNotes.some((n) => n.includes('Quản lý sản xuất')), 'học vị trước tên không làm mất ghi chú kiêm nhiệm');
}

// Nhân sự đã kết thúc kiêm nhiệm trên hồ sơ có học vị thì mục mẫu cùng đơn vị không hiện lại.
{
  const uid = 'cUl4gAbCdEfGhIjKlMnOpQrStUv1';
  const minh = acc(uid, 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', { fullName: 'TS. Hà Trần Minh', email: 'minh@mig.com.vn', entity: 'ALL', departmentName: 'Ban Tổng Giám đốc' });
  const ended = { ...SECONDMENT_SEED.find((x) => x.id.includes('ha-tran-minh-mvn'))!, id: 'that-1', personName: 'TS. Hà Trần Minh', status: 'ENDED' as const, endDate: '2026-12-01' };
  const emp = { id: 'emp-minh', fullName: 'TS. Hà Trần Minh', entity: 'MIG' as const, email: 'minh@mig.com.vn', secondments: [ended] };
  const row = candidates(by('troly'), [minh], Date.parse('2026-12-20T03:00:00Z'), [emp])[0];
  assert.ok(!row.concurrentNotes.some((n) => n.includes('MVN')), JSON.stringify(row.concurrentNotes));
}
