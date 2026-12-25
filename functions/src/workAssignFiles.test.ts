/**
 * Tệp kết quả, dự án và người nhận việc phòng (phiếu GY-0024). Chạy thuần: tsx functions/src/workAssignFiles.test.ts
 */
import assert from 'node:assert/strict';
import { leadsDept, planWorkAssign, type AssignResult } from './workAssign';
import { planAssignFile } from './workAssignFileGrant';
import { parseAssignFilePath, type AssignFile } from './workAssignFiles';

type Doc = Record<string, unknown>;
const NOW = Date.parse('2026-12-25T03:00:00.000Z');
const db = new Map<string, Doc>();
const stored = new Map<string, { size: number; contentType: string }>();
const user = (id: string, departmentCode: string, role = 'STAFF', extra: Doc = {}) => db.set(`erp_users/${id}`, {
  id, fullName: `Người ${id}`, title: '', email: `${id}@mig.com.vn`, status: 'ACTIVE', accountKind: 'STAFF', role, departmentCode, departmentName: departmentCode, entity: 'MIG', ...extra,
});
user('troly', 'BAN_TONG_GIAM_DOC');
user('tan', 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', { title: 'Tổng Giám đốc', entity: 'ALL' });
user('quantri', 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', { title: 'Quản Trị Hệ Thống & Phân Quyền Bảo Mật' });
user('khanh', 'KHOI_RD_CONG_NGHE', 'SUPREME_ADMIN', { title: 'Trưởng Ban Công nghệ' });
user('linh', 'PHONG_HANH_CHINH_NHAN_SU', 'SUPREME_ADMIN', { title: 'Trợ lý GĐ' });
user('nv', 'KHOI_RD_CONG_NGHE');
user('nv2', 'KHOI_RD_CONG_NGHE');
user('la', 'PHONG_KINH_DOANH');
user('tpkd', 'PHONG_KINH_DOANH', 'DEPT_HEAD');

const caller = (uid: string, emailVerified = true) => ({ uid, email: `${uid}@mig.com.vn`, emailVerified, claims: {} });
const read = async (path: string) => db.get(path) || null;
async function run(uid: string, input: Doc): Promise<AssignResult> {
  const r = await planWorkAssign(caller(uid), input, {
    read,
    fileInfo: async (path) => stored.get(path) || null,
    heads: async (dept) => [...db].filter(([k, d]) => k.startsWith('erp_users/') && d.departmentCode === dept && (d.role === 'DEPT_HEAD' || d.role === 'SUPREME_ADMIN')).map(([k, data]) => ({ id: k.slice(10), data })),
  }, NOW);
  if (r.ok) r.writes.forEach((w) => db.set(`erp_projects/${w.id}`, structuredClone(w.data)));
  return r;
}
let n = 0;
const file = (uid: string, id: string, extra: Doc = {}) => planAssignFile(caller(uid), { mode: 'upload', id, name: 'Báo cáo.pdf', size: 1000, contentType: 'application/pdf', ...extra }, read, `nonce${n += 1}`, NOW);
const form = (extra: Doc = {}): Doc => ({ action: 'create', batchId: `tep${String(n += 1).padStart(8, '0')}`, title: 'Lập báo cáo', dueIso: '2026-12-31', priority: 'HIGH', sourceKind: 'OTHER', targetUids: ['nv'], coordUids: [], ...extra });
const ok = (r: AssignResult) => { assert.ok(r.ok, r.ok ? '' : `${r.code}: ${r.message}`); return r; };
const no = (r: { ok: boolean; code?: string }, code: string, note: string) => assert.ok(!r.ok && r.code === code, `${note}: ${JSON.stringify(r)}`);
const task = (id: string) => db.get(`erp_projects/${id}`)!;
const files = (id: string) => (task(id).files || []) as AssignFile[];

async function main() {
  // ---- Lãnh đạo đang giữ quyền Admin tối cao vẫn nhận được việc giao cho phòng ----
  const lead = (id: string, dept: string) => leadsDept(db.get(`erp_users/${id}`)!, dept, NOW);
  assert.ok(lead('tan', 'BAN_TONG_GIAM_DOC') && lead('khanh', 'KHOI_RD_CONG_NGHE') && lead('tpkd', 'PHONG_KINH_DOANH'));
  assert.ok(!lead('quantri', 'BAN_TONG_GIAM_DOC') && !lead('linh', 'PHONG_HANH_CHINH_NHAN_SU') && !lead('khanh', 'BAN_TONG_GIAM_DOC') && !lead('nv', 'KHOI_RD_CONG_NGHE'));
  let r = ok(await run('troly', form({ targetUids: [], targetDept: 'BAN_TONG_GIAM_DOC', targetHeadUid: 'tan' })));
  assert.equal(r.writes[0].data.assigneeUid, 'tan');
  r = ok(await run('troly', form({ targetUids: [], targetDept: 'KHOI_RD_CONG_NGHE' })));
  const dept = r.writes[0].id;
  assert.equal(task(dept).assigneeUid, 'khanh');
  ok(await run('khanh', { action: 'reassign', id: dept, toUid: 'nv' }));
  assert.deepEqual([task(dept).assigneeUid, task(dept).viaUid, task(dept).targetKind], ['nv', 'khanh', 'DEPT'], 'trưởng ban phân lại cho nhân viên, việc vẫn đứng tên phòng');
  no(await run('linh', form({ targetUids: [], targetDept: 'PHONG_HANH_CHINH_NHAN_SU' })), 'failed-precondition', 'trợ lý không đứng tên trưởng phòng');

  // ---- Dự án ----
  r = ok(await run('troly', form({ workProject: '  Camera   4G ' })));
  const id = r.writes[0].id;
  assert.equal(task(id).workProject, 'Camera 4G');
  ok(await run('troly', { action: 'edit', id, title: 'Lập báo cáo', dueIso: '2026-12-31' }));
  assert.equal(task(id).workProject, 'Camera 4G', 'trang cũ không gửi dự án thì giữ nguyên');
  ok(await run('troly', { action: 'edit', id, title: 'Lập báo cáo', dueIso: '2026-12-31', workProject: '' }));
  assert.equal(task(id).workProject, '');

  // ---- Xin quyền tải lên ----
  const g = await file('nv', id);
  assert.ok(g.ok && g.mode === 'upload' && parseAssignFilePath(g.path)?.uid === 'nv' && g.path.endsWith('-Bao-cao.pdf'));
  no(await file('la', id), 'permission-denied', 'người ngoài việc');
  no(await planAssignFile(caller('nv', false), { mode: 'upload', id, name: 'a.pdf', size: 1, contentType: 'application/pdf' }, read, 'nonce0', NOW), 'permission-denied', 'email chưa xác minh');
  no(await file('nv', id, { name: 'a.exe' }), 'invalid-argument', 'tệp chạy được');
  no(await file('nv', id, { name: 'a.html', contentType: 'text/html' }), 'invalid-argument', 'trang web');
  no(await file('nv', id, { size: 26 * 1024 * 1024 }), 'invalid-argument', 'quá 25 MB');
  no(await file('nv', '../x'), 'invalid-argument', 'mã việc lạ');
  no(await file('nv', 'viec-khong-co'), 'not-found', 'việc không có');

  // ---- Gửi kèm khi báo hoàn thành ----
  const path = g.ok ? g.path : '';
  no(await run('nv', { action: 'complete', id, files: [{ path, name: 'Báo cáo.pdf' }] }), 'failed-precondition', 'tệp chưa lên Storage');
  assert.equal(task(id).status, 'TODO', 'tệp lỗi thì không ghi gì');
  stored.set(path, { size: 1000, contentType: 'application/pdf' });
  no(await run('nv', { action: 'complete', id, files: [{ path: path.replace(id, dept), name: 'x' }] }), 'invalid-argument', 'tệp của việc khác');
  no(await run('troly', { action: 'note', id, files: [{ path, name: 'x' }] }), 'invalid-argument', 'tệp của người khác tải');
  no(await run('nv', { action: 'complete', id, files: Array.from({ length: 11 }, () => ({ path, name: 'x' })) }), 'invalid-argument', 'quá 10 tệp');
  r = ok(await run('nv', { action: 'complete', id, note: 'Xong', files: [{ path, name: 'Báo cáo.pdf', size: 5, contentType: 'text/html' }] }));
  assert.deepEqual([files(id).length, files(id)[0].size, files(id)[0].contentType, files(id)[0].byUid], [1, 1000, 'application/pdf', 'nv'], 'dung lượng, loại tệp theo Storage');
  assert.ok(r.notices.some((x) => x.text.includes('gửi kèm 1 tệp')));
  assert.ok(JSON.stringify(task(id).log).includes('Tệp: Báo cáo.pdf'));

  // ---- Mở tệp ----
  const open = (uid: string, p = path) => planAssignFile(caller(uid), { mode: 'download', id, path: p }, read, 'nonce0', NOW);
  for (const uid of ['nv', 'troly', 'tan']) assert.ok((await open(uid)).ok, `${uid} mở được`);
  no(await open('la'), 'permission-denied', 'người ngoài không mở được');
  no(await open('tpkd'), 'permission-denied', 'trưởng phòng khác không mở được');
  no(await open('nv', path.replace('Bao-cao', 'khac')), 'not-found', 'tệp không có trong việc');

  // ---- Bỏ tệp ----
  no(await run('nv', { action: 'removeFile', id, path }), 'failed-precondition', 'đang chờ xác nhận');
  ok(await run('troly', { action: 'return', id, note: 'Thiếu trang 2' }));
  ok(await run('nv', { action: 'removeFile', id, path }));
  assert.equal(files(id).length, 0);
  no(await open('nv'), 'not-found', 'đã bỏ thì không mở được');

  // ---- Trao đổi chỉ có tệp; việc xong vẫn gửi thêm được; việc hủy thì không ----
  no(await run('troly', { action: 'note', id }), 'invalid-argument', 'không chữ, không tệp');
  const g2 = await file('troly', id);
  const p2 = g2.ok ? g2.path : '';
  stored.set(p2, { size: 9, contentType: 'application/pdf' });
  ok(await run('troly', { action: 'note', id, files: [{ path: p2, name: 'Mẫu.pdf' }] }));
  assert.equal(files(id)[0].name, 'Mẫu.pdf');
  no(await run('nv', { action: 'removeFile', id, path: p2 }), 'permission-denied', 'không bỏ tệp của người khác');
  ok(await run('nv', { action: 'complete', id }));
  assert.equal(files(id).length, 1, 'thao tác sau không làm mất tệp');
  ok(await run('troly', { action: 'confirm', id }));
  assert.ok((await file('nv', id)).ok, 'việc xong vẫn gửi thêm tệp ở Trao đổi');
  no(await run('troly', { action: 'removeFile', id, path: p2 }), 'failed-precondition', 'việc xong thì giữ nguyên tệp');
  ok(await run('troly', { action: 'cancel', id: dept, note: 'Thôi' }));
  no(await file('nv', dept), 'failed-precondition', 'việc đã hủy');
  db.set('erp_projects/tsk-oa-x-1', { id: 'tsk-oa-x-1', title: 'Chưa giao chính thức', assigneeUid: 'nv' });
  no(await file('nv', 'tsk-oa-x-1'), 'failed-precondition', 'việc chưa giao chính thức');
  console.log('workAssignFiles: OK');
}

main().catch((error) => { console.error(error); process.exit(1); });
