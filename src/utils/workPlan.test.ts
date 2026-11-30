import assert from 'node:assert/strict';
import {
  bottleneckAlerts,
  canSeeTeam,
  carryOver,
  checkIn,
  closeDay,
  closeDayIssue,
  dayBudget,
  dayRate,
  isoWeekId,
  lowRateStreak,
  newBottleneck,
  newTask,
  newWeekPlan,
  nextWorkDay,
  planWarnings,
  reopenDay,
  reportDraft,
  reportIssue,
  roundEstimate,
  suggestBlocks,
  teamQueries,
  teamSummary,
  triageIncoming,
  weekDates,
  weekRate,
  weekStartOf,
  type WeekPlan,
} from './workPlan';

const now = '2026-11-30T02:00:00.000Z';
let seed = 0;
const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
const owner = { uid: 'u1', name: 'Nguyễn Văn Kỹ', email: 'Ky@mvn.vn', departmentCode: 'KHOI_RD_CONG_NGHE', entity: 'MVN' };

// Tuần ISO và ngày
assert.equal(isoWeekId('2026-11-30'), '2026-W49');
assert.equal(isoWeekId('2026-12-06'), '2026-W49');
assert.equal(isoWeekId('2027-01-01'), '2026-W53');
assert.equal(isoWeekId('2026-01-01'), '2026-W01');
assert.equal(weekStartOf('2026-12-03'), '2026-11-30');
assert.equal(weekStartOf('2026-12-06'), '2026-11-30');
assert.deepEqual(weekDates('2026-11-30'), ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
assert.equal(roundEstimate(1.3), 1.5);
assert.equal(roundEstimate(0), 0.5);
assert.equal(roundEstimate(99), 40);

const base = newWeekPlan(owner, '2026-12-02', now);
assert.equal(base.id, 'wp-u1-2026-W49');
assert.equal(base.weekStart, '2026-11-30');
assert.equal(base.ownerEmail, 'ky@mvn.vn');
assert.equal(nextWorkDay(base, '2026-12-03'), '2026-12-04');
assert.equal(nextWorkDay(base, '2026-12-04'), '', 'Thứ 7 quỹ 0 giờ thì hết tuần');

// Cảnh báo BM-01
const star = newTask({ title: 'Datasheet bản tiếng Anh', critical: true, group: 2, estimate: 6, day: '2026-11-30' }, rnd);
const small = newTask({ title: 'Trả lời NCC khuôn', group: 3, estimate: 0.5, day: '2026-11-30' }, rnd);
const loose = newTask({ title: 'Bản vẽ lắp ráp', group: 2, estimate: 2 }, rnd);
let plan: WeekPlan = { ...base, tasks: [star, small, loose] };
const warns = planWarnings(plan).map((w) => w.text);
assert.ok(warns.some((t) => t.includes('chưa có phương án dự phòng')));
assert.ok(warns.some((t) => t.includes('nên chia nhỏ')));
assert.ok(warns.some((t) => t.includes('vượt 80% quỹ giờ ngày')), 'Thứ 2 xếp 6,5 giờ > 6,4 giờ');
assert.ok(warns.some((t) => t.includes('1 việc chưa xếp ngày')));
assert.ok(!warns.some((t) => t.includes('quỹ giờ tuần')), '8,5 giờ < 32 giờ');
plan.tasks[0] = { ...star, backupPlan: 'Thuê dịch thuật ngoài', estimate: 4 };
assert.ok(!planWarnings(plan).some((w) => w.level === 'alert'));

// 60–20–20
const budget = dayBudget(plan, '2026-11-30');
assert.equal(budget.capacity, 8);
assert.equal(budget.plan, 4.8);
assert.equal(budget.planned, 4);
assert.equal(budget.supportPlanned, 0.5);

// Lịch khung giờ
const blocks = suggestBlocks(plan, '2026-11-30', rnd);
assert.equal(blocks.length, 7);
assert.equal(blocks[0].taskId, star.id, 'Hạng mục ⭐ vào khối đầu tiên');
assert.equal(blocks[1].kind, 'CHECKIN');
assert.ok(blocks[3].title.includes('Trả lời NCC khuôn'));
assert.equal(blocks[5].kind, 'BUFFER');

// Phát sinh
assert.equal(triageIncoming({ important: true, urgent: false, under2Min: false, hours: 1, bufferLeft: 2 }).decision, 'NEGOTIATE');
assert.equal(triageIncoming({ important: true, urgent: true, under2Min: true, hours: 0, bufferLeft: 0 }).decision, 'DO_NOW');
assert.equal(triageIncoming({ important: true, urgent: true, under2Min: false, hours: 1, bufferLeft: 1.6 }).decision, 'BUFFER');
assert.equal(triageIncoming({ important: true, urgent: true, under2Min: false, hours: 3, bufferLeft: 1.6 }).decision, 'TRADE_OFF');

// Chốt ngày
assert.match(closeDayIssue(plan, '2026-11-30', {}), /Chọn kết quả/);
assert.match(closeDayIssue(plan, '2026-11-30', { [star.id]: { status: 'PARTIAL', reason: '' }, [small.id]: { status: 'DONE', reason: '' } }), /lý do/);
const results = { [star.id]: { status: 'PARTIAL' as const, reason: 'Chờ số liệu đo' }, [small.id]: { status: 'DONE' as const, reason: '' } };
assert.equal(closeDayIssue(plan, '2026-11-30', results), '');
plan = closeDay(plan, '2026-11-30', results, { badNews: 'Khuôn trễ 3 ngày', evidenceLink: '' }, now);
assert.equal(dayRate(plan.days['2026-11-30']), 0.5);
assert.equal(plan.tasks.find((t) => t.id === star.id)!.day, '2026-12-01', 'Việc chưa xong chuyển sang ngày kế');
assert.equal(plan.tasks.find((t) => t.id === star.id)!.carriedFrom, '2026-11-30');
assert.equal(plan.tasks.find((t) => t.id === small.id)!.status, 'DONE');
assert.deepEqual(lowRateStreak(plan), []);
const reopened = reopenDay(plan, '2026-11-30', now);
assert.equal(reopened.tasks.find((t) => t.id === star.id)!.day, '2026-11-30');
assert.equal(reopened.tasks.find((t) => t.id === small.id)!.status, 'OPEN');
assert.equal(reopened.days['2026-11-30'].closedAt, '');

plan = closeDay(plan, '2026-12-01', { [star.id]: { status: 'NOT_DONE', reason: 'Ốm' } }, { badNews: '', evidenceLink: '' }, now);
assert.deepEqual(lowRateStreak(plan), ['2026-11-30', '2026-12-01'], 'Hai ngày liền dưới 85%');

// Hết tuần thì giữ trạng thái
const friday = { ...plan, tasks: plan.tasks.map((t) => (t.id === star.id ? { ...t, day: '2026-12-04' } : t)) };
const endWeek = closeDay(friday, '2026-12-04', { [star.id]: { status: 'PARTIAL', reason: 'Chưa có số liệu' } }, { badNews: '', evidenceLink: '' }, now);
assert.equal(endWeek.tasks.find((t) => t.id === star.id)!.status, 'PARTIAL');
assert.equal(endWeek.tasks.find((t) => t.id === star.id)!.day, '2026-12-04');

// Báo cáo tuần
assert.equal(weekRate(endWeek), 1 / 3);
const draft = reportDraft(endWeek);
assert.ok(draft.deliverables.includes('Trả lời NCC khuôn'));
assert.ok(draft.completion.startsWith('Hoàn thành 1/3 việc (33%)'));
assert.ok(draft.risks.includes('Khuôn trễ 3 ngày'));
assert.match(reportIssue({ ...draft, risks: '' }), /bắt buộc/);
assert.ok(reportDraft({ ...endWeek, report: { ...endWeek.report, completion: 'cũ', risks: 'Tự viết' } }).completion.startsWith('Hoàn thành 1/3'), 'Mục 2 luôn lấy số mới');
assert.equal(reportDraft({ ...endWeek, report: { ...endWeek.report, risks: 'Tự viết' } }).risks, 'Tự viết');
assert.match(reportIssue(draft), /tuần tới/);
assert.equal(reportIssue({ ...draft, nextWeek: '1. Datasheet' }), '');

// Mang việc sang tuần sau
const carried = carryOver(endWeek, rnd);
assert.equal(carried.length, 2);
assert.ok(carried.every((t) => t.day === '' && t.status === 'OPEN'));

// Sổ nút thắt
let rows = [
  newBottleneck({ project: 'RF300', item: 'Bản vẽ cơ khí từ đối tác', contact: 'Anh A', dueDate: '2026-11-27', status: 'VANG' }, rnd),
  newBottleneck({ project: 'C6i', item: 'Pin và tài liệu an toàn pin', critical: true, status: 'DO' }, rnd),
];
const alerts = bottleneckAlerts(rows, '2026-11-30').map((a) => a.text);
assert.ok(alerts.some((t) => t.includes('ĐỎ')));
assert.ok(alerts.some((t) => t.includes('quá hạn cam kết 27/11/2026')));
assert.ok(alerts.some((t) => t.includes('2 dòng chưa check-in')));
rows = checkIn(rows, rows[0].id, '2026-11-30', 'XANH');
assert.equal(rows[0].status, 'XANH');
assert.ok(bottleneckAlerts(rows, '2026-11-30').some((a) => a.text.includes('1 dòng chưa check-in')));

// Quyền xem nhóm và truy vấn
assert.equal(canSeeTeam({ role: 'STAFF', departmentCode: 'KHOI_RD_CONG_NGHE', status: 'ACTIVE' }), false);
assert.equal(canSeeTeam({ role: 'DEPT_HEAD', departmentCode: 'KHOI_RD_CONG_NGHE', status: 'ACTIVE' }), true);
assert.equal(canSeeTeam({ role: 'DEPT_HEAD', departmentCode: 'KHOI_RD_CONG_NGHE', status: 'LOCKED' }), false);
assert.equal(canSeeTeam({ role: 'DEPT_HEAD', departmentCode: 'KHOI_RD_CONG_NGHE', status: 'ACTIVE', accountKind: 'CUSTOMER' }), false);
assert.deepEqual(teamQueries({ role: 'STAFF', departmentCode: 'BAN_TONG_GIAM_DOC', status: 'ACTIVE' }, 'WEEK', '2026-W49'), [[{ field: 'kind', value: 'WEEK' }, { field: 'weekId', value: '2026-W49' }]]);
const head = teamQueries({ role: 'DEPT_HEAD', departmentCode: 'KHOI_RD_CONG_NGHE', entity: 'MVN', status: 'ACTIVE' }, 'BOTTLENECKS', '2026-W49');
assert.deepEqual(head, [[{ field: 'kind', value: 'BOTTLENECKS' }, { field: 'departmentCode', value: 'KHOI_RD_CONG_NGHE' }, { field: 'entity', value: 'MVN' }]]);
assert.equal(teamQueries({ role: 'DEPT_HEAD', departmentCode: 'KHOI_RD_CONG_NGHE', entity: 'ALL', status: 'ACTIVE' }, 'WEEK', '2026-W49').length, 4);

// Tổng hợp nhóm
const summary = teamSummary([endWeek], [{ id: 'wb-u1', kind: 'BOTTLENECKS', ownerUid: 'u1', ownerName: owner.name, departmentCode: owner.departmentCode, entity: 'MVN', rows, updatedAt: now }], '2026-11-30');
assert.equal(summary.length, 1);
assert.equal(summary[0].redRows, 1);
assert.equal(summary[0].lowDays, 3);
assert.equal(summary[0].reported, false);

console.log('workPlan.test.ts: ok');
