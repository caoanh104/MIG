import assert from 'node:assert/strict';
import { groupOptions, groupTasks, inGroup, NO_PROJECT, projectSuggestions, taskDept } from './assignGroups';
import { normalizeTask } from './workAssign';

const TODAY = '2026-12-25';
const t = (id: string, extra: Record<string, unknown>) => normalizeTask({ id, title: id, assigned: true, open: true, entity: 'MIG', dueIso: '2026-12-31', status: 'TODO', ...extra });
const rows = [
  t('a', { departmentCode: 'PHONG_KINH_DOANH', department: 'Phòng Kinh Doanh & Dự Án B2B', workProject: 'camera 4g', createdAt: '2026-12-25' }),
  t('b', { departmentCode: 'BAN_TONG_GIAM_DOC', department: 'Phó Tổng Giám đốc 1 (Hành chính – Tài chính)', dueIso: '2026-12-01' }),
  t('c', { departmentCode: 'BAN_TONG_GIAM_DOC', department: 'Ban Tổng Giám đốc', workProject: ' Camera  4G ', createdAt: '2026-12-24' }),
  t('d', { departmentCode: 'PHONG_KINH_DOANH', department: 'P. KH-SX-KD', entity: 'MVN', status: 'DONE' }),
];
const byDept = groupTasks(rows, 'dept', TODAY);
assert.equal(byDept[0].name, 'Ban Tổng Giám đốc', 'Ban Tổng Giám đốc đứng đầu, gom cả các Phó Tổng Giám đốc');
assert.deepEqual(byDept[0].tasks.map((x) => x.id), ['b', 'c']);
assert.equal(byDept[0].overdue, 1);
assert.ok(byDept.some((g) => g.name === 'Kinh doanh' && g.tasks.length === 1), 'tên phòng cũ hiện theo cơ cấu mới');
assert.ok(byDept.some((g) => g.name.includes('MVN')), 'phòng của MVN tách khỏi phòng của MIG');
assert.equal(taskDept({ departmentCode: 'BAN_TONG_GIAM_DOC', department: '', entity: 'MSG' }), 'Ban Giám đốc (MSG)');
const byProject = groupTasks(rows, 'project', TODAY);
assert.deepEqual(byProject.map((g) => [g.name, g.tasks.length]), [['Camera 4G', 2], [NO_PROJECT, 2]], 'gõ khác hoa thường, thừa dấu cách vẫn là một dự án; chưa ghi thì đứng cuối');
assert.equal(groupOptions(rows, 'dept', TODAY).find((g) => g.name.includes('MVN'))!.open, 0, 'chỉ đếm việc đang mở');
assert.ok(inGroup(rows[2], 'project', byProject[0].key) && !inGroup(rows[1], 'project', byProject[0].key) && inGroup(rows[1], 'project', ''));
assert.deepEqual(projectSuggestions(rows, [{ code: 'HD-01', partnerName: 'AVIC' }]), ['camera 4g', 'HD-01 – AVIC']);
console.log('assignGroups: OK');
