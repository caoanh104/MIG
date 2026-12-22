/**
 * Giao việc (lõi của writeWorkAssign). Chạy thuần: tsx functions/src/workAssign.test.ts
 */
import assert from 'node:assert/strict';
import { planWorkAssign, vnDay, viDay, type AssignResult } from './workAssign';
import { NO_END_MS } from './extraDepartments';
import { howToPrompt } from './assistant/howTo';
import { systemPrompt } from './assistant/gemini';

type Doc = Record<string, unknown>;
const NOW = Date.parse('2026-12-22T03:00:00.000Z');
const LATER = Date.parse('2027-01-10T03:00:00.000Z');
const db = new Map<string, Doc>();
const user = (id: string, departmentCode: string, role = 'STAFF', extra: Doc = {}) => db.set(`erp_users/${id}`, {
  id, fullName: `Người ${id}`, title: 'Chuyên viên', email: `${id}@mig.com.vn`, status: 'ACTIVE', accountKind: 'STAFF', role, departmentCode, departmentName: departmentCode, entity: 'MIG', ...extra,
});
user('tgd', 'BAN_TONG_GIAM_DOC', 'DEPT_HEAD');
user('troly', 'BAN_TONG_GIAM_DOC');
user('tpkd', 'PHONG_KINH_DOANH', 'DEPT_HEAD', { title: 'Trưởng phòng' });
user('ppkd', 'PHONG_KINH_DOANH', 'DEPT_HEAD', { title: 'Phó phòng' });
user('nv1', 'PHONG_KINH_DOANH');
user('nv2', 'PHONG_KINH_DOANH');
user('kt', 'PHONG_TAI_CHINH_KE_TOAN');
user('khoa', 'PHONG_KINH_DOANH', 'STAFF', { status: 'LOCKED' });
user('khach', 'PHONG_KINH_DOANH', 'STAFF', { accountKind: 'CUSTOMER' });
user('mvn', 'PHONG_KINH_DOANH', 'STAFF', { entity: 'MVN' });
user('kiem', 'KHOI_RD_CONG_NGHE', 'STAFF', { extraDeptHeadUntil: { PHONG_QA_QC: NO_END_MS }, extraDeptUntil: { PHONG_QA_QC: NO_END_MS } });
user('qa', 'PHONG_QA_QC');
user('linh', 'PHONG_HANH_CHINH_NHAN_SU', 'SUPREME_ADMIN', { entity: 'ALL' });
user('tpall', 'KHOI_SAN_XUAT_MES', 'DEPT_HEAD', { entity: 'ALL' });
user('nvall', 'KHOI_SAN_XUAT_MES', 'STAFF', { entity: 'ALL' });
user('tudat', 'PHONG_KINH_DOANH', 'STAFF', { title: 'Trợ lý Ban Tổng Giám đốc' });

// Tài khoản cũ: uid đăng nhập khác mã hồ sơ, nối qua email.
user('hoso', 'PHONG_KINH_DOANH');
db.set('erp_user_by_email/hoso@mig.com.vn', { profileId: 'hoso' });
user('thieu', 'PHONG_KINH_DOANH');
delete db.get('erp_users/thieu')!.status;

async function run(uid: string, input: Doc, nowMs = NOW): Promise<AssignResult> {
  const r = await planWorkAssign(
    { uid, email: uid === 'dangnhap' ? 'hoso@mig.com.vn' : `${uid}@mig.com.vn`, emailVerified: true, claims: {} },
    input,
    {
      read: async (path) => db.get(path) || null,
      profileOf: async (id) => (id === 'dangnhap' ? 'hoso' : ''),
      heads: async (dept) => [...db].filter(([k, d]) => k.startsWith('erp_users/') &&
        ((d.role === 'DEPT_HEAD' && d.departmentCode === dept) || ((d.extraDeptHeadUntil as Doc | undefined)?.[dept] as number) > nowMs))
        .map(([k, data]) => ({ id: k.slice(10), data })),
    },
    nowMs,
  );
  if (r.ok) r.writes.forEach((w) => db.set(`erp_projects/${w.id}`, structuredClone(w.data)));
  return r;
}
let n = 0;
const form = (extra: Doc = {}): Doc => ({ action: 'create', batchId: `batch${String(n += 1).padStart(6, '0')}`, title: 'Lập báo cáo', content: 'Chi tiết', dueIso: '2026-12-30', priority: 'HIGH', sourceKind: 'DIRECTIVE', sourceText: 'Tổng Giám đốc', targetUids: ['nv1'], coordUids: [], ...extra });
const ok = (r: AssignResult) => { assert.ok(r.ok, r.ok ? '' : `${r.code}: ${r.message}`); return r; };
const no = (r: AssignResult, code: string, note: string) => assert.ok(!r.ok && r.code === code, `${note}: ${JSON.stringify(r.ok ? 'ĐƯỢC' : r)}`);
const task = (id: string) => db.get(`erp_projects/${id}`)!;

async function main() {
  assert.equal(vnDay(Date.parse('2026-12-22T18:00:00Z')), '2026-12-23', 'ngày theo giờ Việt Nam');
  assert.equal(viDay('2026-12-05'), '5/12/2026');

  // ---- Quyền giao ----
  let r = ok(await run('troly', form({ targetUids: ['nv1', 'kt'], coordUids: ['nv2'] })));
  assert.equal(r.writes.length, 2, 'mỗi người một việc');
  const [a, b] = r.writes.map((w) => w.id);
  assert.equal(task(a).assigneeUid, 'nv1');
  assert.deepEqual(task(a).members, { troly: true, nv1: true, nv2: true });
  assert.equal(task(a).assigned, true);
  assert.equal(task(a).dueDate, '30/12/2026');
  assert.ok(r.notices.some((x) => x.uids.includes('nv1')) && r.notices.some((x) => x.uids.includes('nv2')), 'báo người phụ trách và phối hợp');
  ok(await run('tpkd', form({ targetUids: ['nv1'], coordUids: ['nv2'] })));
  no(await run('tpkd', form({ targetUids: ['kt'] })), 'permission-denied', 'trưởng phòng giao phòng khác');
  no(await run('tpkd', form({ coordUids: ['kt'] })), 'permission-denied', 'trưởng phòng mời phối hợp phòng khác');
  no(await run('tpkd', form({ targetUids: ['mvn'] })), 'permission-denied', 'trưởng phòng giao pháp nhân khác');
  no(await run('tpkd', form({ targetUids: [], targetDept: 'PHONG_QA_QC' })), 'permission-denied', 'trưởng phòng giao cho phòng khác');
  no(await run('nv1', form({ targetUids: ['nv2'] })), 'permission-denied', 'nhân viên giao người khác');
  no(await run('tudat', form()), 'permission-denied', 'tự ghi chức danh trợ lý không có quyền');
  no(await run('khoa', form()), 'permission-denied', 'tài khoản khóa');
  no(await run('khach', form()), 'permission-denied', 'tài khoản khách');
  no(await run('la', form()), 'permission-denied', 'không có hồ sơ');
  // Ca thật: hồ sơ SUPREME_ADMIN, phòng Hành chính, pháp nhân ALL, token không có claim admin (run luôn để claims rỗng).
  ok(await run('linh', form({ targetUids: ['nv1', 'mvn', 'kt', 'tgd'] })));
  ok(await run('linh', form({ targetUids: [], targetDept: 'PHONG_KINH_DOANH', targetHeadUid: 'tpkd' })));
  // Phần lớn tài khoản thật có pháp nhân ALL.
  ok(await run('tpall', form({ targetUids: ['nvall'] })));
  no(await run('tpall', form({ targetUids: ['kt'] })), 'permission-denied', 'trưởng phòng ALL vẫn chỉ trong phòng mình');
  let all = ok(await run('troly', form({ targetUids: [], targetDept: 'KHOI_SAN_XUAT_MES', targetEntity: 'MVN' })));
  assert.equal(all.writes[0].data.assigneeUid, 'tpall', 'trưởng phòng ALL nhận việc phòng của MVN');
  all = ok(await run('tpall', { action: 'reassign', id: all.writes[0].id, toUid: 'nvall' }));
  assert.equal(all.writes[0].data.targetKind, 'DEPT');
  no(await run('troly', form({ targetUids: [], targetDept: 'PHONG_KINH_DOANH', targetHeadUid: 'nv1' })), 'failed-precondition', 'chọn người không phải trưởng phòng');
  assert.equal(ok(await run('troly', form({ targetUids: [], targetDept: 'PHONG_KINH_DOANH', targetHeadUid: 'ppkd' }))).writes[0].data.assigneeUid, 'ppkd', 'đúng người được chọn khi phòng có nhiều trưởng phòng');
  ok(await run('kiem', form({ targetUids: ['qa'] })));
  no(await run('kiem', form({ targetUids: ['nv1'] })), 'permission-denied', 'kiêm nhiệm chỉ trong phòng kiêm nhiệm');

  // ---- Dữ liệu ----
  no(await run('troly', form({ title: ' ' })), 'invalid-argument', 'thiếu tên');
  no(await run('troly', form({ dueIso: '2026-12-01' })), 'invalid-argument', 'hạn đã qua');
  no(await run('troly', form({ dueIso: '2026-02-31' })), 'invalid-argument', 'ngày sai');
  no(await run('troly', form({ sourceKind: 'MEETING', sourceText: '' })), 'invalid-argument', 'thiếu tên họp');
  no(await run('troly', form({ targetUids: [] })), 'invalid-argument', 'thiếu người');
  no(await run('troly', form({ targetUids: ['khoa'] })), 'failed-precondition', 'người đã khóa');
  no(await run('troly', form({ targetUids: ['khach'] })), 'failed-precondition', 'khách');
  no(await run('troly', form({ targetUids: ['nv1'], coordUids: ['mvn'] })), 'failed-precondition', 'phối hợp khác pháp nhân không đọc được');
  r = ok(await run('troly', form({ targetUids: ['mvn'] })));
  assert.equal(r.writes[0].data.entity, 'MVN', 'việc theo pháp nhân người nhận');
  const twice = form();
  ok(await run('troly', twice));
  r = ok(await run('troly', twice));
  assert.equal(r.writes.length, 0, 'gửi lại không tạo trùng');
  assert.equal(ok(await run('troly', twice, LATER)).writes.length, 0, 'gửi lại sau hạn vẫn nhận ra việc đã lưu');
  no(await run('troly', form(), LATER), 'invalid-argument', 'giao mới với hạn đã qua');
  ok(await run('tpkd', form({ targetUids: ['thieu'] })));
  // Người giao và người nhận đều dùng chung các công ty: việc theo công ty được chọn.
  assert.equal(ok(await run('linh', form({ targetUids: ['nvall'], targetEntity: 'MVN' }))).writes[0].data.entity, 'MVN');
  assert.equal(ok(await run('linh', form({ targetUids: [], targetDept: 'KHOI_SAN_XUAT_MES', targetHeadUid: 'tpall', targetEntity: 'MSG' }))).writes[0].data.entity, 'MSG');
  assert.equal(ok(await run('tpkd', form({ targetUids: ['nv1'], targetEntity: 'MVN' }))).writes[0].data.entity, 'MIG', 'trưởng phòng một công ty không giao sang công ty khác');
  no(await run('troly', { ...twice, title: 'Tên khác' }), 'failed-precondition', 'gửi lại nhưng đã sửa nội dung');
  no(await run('troly', { ...twice, coordUids: ['nv2'] }), 'failed-precondition', 'gửi lại nhưng đổi người phối hợp');
  no(await run('troly', { ...twice, targetUids: ['nv1', 'nv2'] }), 'failed-precondition', 'gửi lại nhưng thêm người');
  assert.equal(task(`viec-${twice.batchId}-2`), undefined);
  no(await run('tgd', twice), 'invalid-argument', 'mã lần giao của người khác');

  // ---- Tiến độ, quá hạn, xác nhận, trả lại ----
  no(await run('nv2', { action: 'progress', id: a, progress: 10 }), 'permission-denied', 'người phối hợp không cập nhật');
  no(await run('kt', { action: 'note', id: a, note: 'x' }), 'permission-denied', 'người ngoài');
  ok(await run('nv1', { action: 'progress', id: a, progress: 40, note: 'Đã có số liệu' }));
  assert.equal(task(a).status, 'IN_PROGRESS');
  no(await run('nv1', { action: 'progress', id: a, progress: 100 }), 'invalid-argument', '100% phải báo hoàn thành');
  no(await run('nv1', { action: 'progress', id: a, progress: 50 }, LATER), 'invalid-argument', 'quá hạn thiếu lý do');
  r = ok(await run('nv1', { action: 'progress', id: a, progress: 50, lateReason: 'Chờ khách gửi số' }, LATER));
  assert.ok(r.notices[0].uids.includes('troly'), 'báo người giao biết chậm');
  no(await run('troly', { action: 'confirm', id: a }), 'failed-precondition', 'chưa báo xong');
  ok(await run('nv1', { action: 'complete', id: a, note: 'Đã gửi' }, LATER));
  assert.equal(task(a).status, 'REVIEW');
  assert.equal(task(a).open, true);
  no(await run('nv1', { action: 'confirm', id: a }), 'permission-denied', 'không tự xác nhận');
  no(await run('tpkd', { action: 'confirm', id: a }), 'permission-denied', 'trưởng phòng không xác nhận việc Ban TGĐ giao');
  no(await run('troly', { action: 'return', id: a }), 'invalid-argument', 'trả lại thiếu lý do');
  ok(await run('troly', { action: 'return', id: a, note: 'Thiếu bảng 2' }));
  assert.equal(task(a).status, 'IN_PROGRESS');
  // Gia hạn xong lại quá hạn thì phải ghi lý do mới.
  ok(await run('troly', { action: 'edit', id: a, title: 'Lập báo cáo quý', content: '', dueIso: '2027-01-05', priority: 'LOW', coordUids: ['nv2'] }));
  no(await run('nv1', { action: 'complete', id: a }, LATER), 'invalid-argument', 'lý do cũ không dùng cho hạn mới');
  ok(await run('nv1', { action: 'complete', id: a }));
  ok(await run('tgd', { action: 'confirm', id: a }));
  assert.equal(task(a).status, 'DONE');
  assert.equal(task(a).open, false);
  no(await run('troly', { action: 'cancel', id: a, note: 'x' }), 'failed-precondition', 'việc đã xong');
  no(await run('kt', { action: 'edit', id: b, title: 'x', dueIso: '2027-05-05' }), 'permission-denied', 'người nhận không tự lùi hạn');
  no(await run('kt', { action: 'cancel', id: b, note: 'x' }), 'permission-denied', 'người nhận không hủy');
  no(await run('kt', { action: 'reassign', id: b, toUid: 'nv1' }), 'permission-denied', 'nhân viên không đẩy việc');
  ok(await run('troly', { action: 'cancel', id: b, note: 'Không cần nữa' }));
  assert.equal(task(b).open, false);

  // ---- Giao cho phòng, trưởng phòng phân lại ----
  no(await run('troly', form({ targetUids: [], targetDept: 'PHONG_CSKH_BAO_HANH' })), 'failed-precondition', 'phòng chưa có trưởng phòng');
  r = ok(await run('troly', form({ targetUids: [], targetDept: 'PHONG_KINH_DOANH', targetEntity: 'MIG' })));
  const d = r.writes[0].id;
  assert.equal(task(d).assigneeUid, 'tpkd', 'trưởng phòng nhận, không phải phó phòng');
  no(await run('nv1', { action: 'reassign', id: d, toUid: 'nv2' }), 'permission-denied', 'nhân viên không phân lại');
  no(await run('tpkd', { action: 'reassign', id: d, toUid: 'kt' }), 'permission-denied', 'phân ra ngoài phòng');
  ok(await run('tpkd', { action: 'reassign', id: d, toUid: 'nv1' }));
  assert.equal(task(d).assigneeUid, 'nv1');
  assert.equal(task(d).targetKind, 'DEPT', 'vẫn là việc của phòng');
  assert.deepEqual(task(d).members, { troly: true, nv1: true, tpkd: true });
  no(await run('tpkd', { action: 'edit', id: d, title: 'x', dueIso: '2027-05-05' }), 'permission-denied', 'trưởng phòng không đổi hạn Ban TGĐ đặt');
  ok(await run('nv1', { action: 'complete', id: d }));
  ok(await run('tpkd', { action: 'return', id: d, note: 'Làm kỹ hơn' }));
  ok(await run('tpkd', { action: 'complete', id: d }));
  no(await run('tpkd', { action: 'confirm', id: d }), 'permission-denied', 'phòng không tự xác nhận');
  ok(await run('troly', { action: 'confirm', id: d }));
  r = ok(await run('troly', form({ targetUids: [], targetDept: 'PHONG_QA_QC', targetEntity: 'MIG' })));
  assert.equal(r.writes[0].data.assigneeUid, 'kiem', 'trưởng phòng kiêm nhiệm nhận việc của phòng');

  // ---- Biên bản họp ----
  const meeting = (extra: Doc = {}): Doc => ({ id: 'oa-m1', kind: 'MEETING', status: 'MINUTED', entity: 'MIG', title: 'Giao ban', ownerUid: 'tpkd', ownerName: 'Người tpkd', chairUid: 'tgd', chairName: 'TGĐ', participantUids: ['nv1', 'nv2'], departmentCode: 'PHONG_KINH_DOANH', confidential: false, conclusions: [
    { id: 'c1', text: 'Chốt giá', assigneeUid: 'nv2', assigneeName: 'Người nv2', deadline: '2026-12-25', taskId: 'tsk-oa-oa-m1-1' },
    { id: 'c2', text: 'Việc chưa rõ người', assigneeUid: '', assigneeName: '', deadline: '', taskId: 'tsk-oa-oa-m1-2' },
    { id: 'c3', text: '', assigneeUid: '', assigneeName: '', deadline: '', taskId: '' },
  ], ...extra });
  db.set('erp_office_admin/oa-m1', meeting());
  db.set('erp_projects/tsk-oa-oa-m1-1', { id: 'tsk-oa-oa-m1-1', title: 'Tên giả', assignee: 'Người khác', assigneeUid: 'kt', projectCode: 'oa-m1', status: 'DONE', progress: 100, entity: 'MIG', code: 'TSK-OA-m1-1' });
  no(await run('nv2', { action: 'adoptMeeting', meetingId: 'oa-m1' }), 'permission-denied', 'người dự họp không giao từ biên bản');
  // Việc đã ghi xong từ trước, lưu lại biên bản: để nguyên, không mở lại, không khóa.
  const before = structuredClone(db);
  assert.deepEqual(ok(await run('tpkd', { action: 'adoptMeeting', meetingId: 'oa-m1' })).writes.map((w) => w.id), ['tsk-oa-oa-m1-2']);
  assert.equal(task('tsk-oa-oa-m1-1').status, 'DONE');
  db.clear();
  before.forEach((v, k) => db.set(k, v));
  // Kết luận mới: nội dung lấy từ biên bản, không tin bản ghi trình duyệt tạo sẵn.
  r = ok(await run('tpkd', { action: 'adoptMeeting', meetingId: 'oa-m1', newTaskIds: ['tsk-oa-oa-m1-1'] }));
  assert.equal(r.writes.length, 2);
  const m1 = task('tsk-oa-oa-m1-1');
  assert.deepEqual([m1.status, m1.progress, m1.title, m1.assigneeUid, m1.open], ['TODO', 0, 'Chốt giá', 'nv2', true], 'không tin trạng thái, tiến độ, người nhận do trình duyệt ghi');
  assert.equal(m1.giverUid, 'tpkd');
  assert.equal(m1.sourceText, 'Họp: Giao ban');
  assert.ok(r.notices.length === 1 && r.notices[0].uids[0] === 'nv2');
  assert.equal(ok(await run('tgd', { action: 'adoptMeeting', meetingId: 'oa-m1' })).writes.length, 0, 'lưu lại biên bản không ghi đè');
  no(await run('nv1', { action: 'reassign', id: 'tsk-oa-oa-m1-2', toUid: 'nv2' }), 'permission-denied', 'người ghi biên bản không phải lãnh đạo thì không phân lại');
  ok(await run('troly', { action: 'reassign', id: 'tsk-oa-oa-m1-2', toUid: 'kt' }));
  ok(await run('nv2', { action: 'complete', id: 'tsk-oa-oa-m1-1' }));
  ok(await run('tpkd', { action: 'confirm', id: 'tsk-oa-oa-m1-1' }));
  // Việc họp cũ chưa chuyển: thao tác đầu tiên đối chiếu biên bản.
  db.set('erp_office_admin/oa-m2', meeting({ id: 'oa-m2', confidential: true, conclusions: [{ id: 'c', text: 'Việc cũ', assigneeUid: 'nv2', deadline: '2026-12-01', taskId: 'tsk-oa-oa-m2-1' }] }));
  db.set('erp_projects/tsk-oa-oa-m2-1', { id: 'tsk-oa-oa-m2-1', title: 'Việc cũ', projectCode: 'oa-m2', status: 'TODO', progress: 0, entity: 'MIG' });
  ok(await run('nv2', { action: 'progress', id: 'tsk-oa-oa-m2-1', progress: 20, lateReason: 'Bận' }));
  assert.equal(task('tsk-oa-oa-m2-1').assigned, true);
  assert.equal(task('tsk-oa-oa-m2-1').sourceText, 'Họp nội bộ', 'họp mật không lộ tên');
  // Nhân viên tự lập họp: chỉ giao chính thức cho người dự họp; tự ghi tên chủ trì là lãnh đạo cũng không giao ra ngoài được.
  db.set('erp_office_admin/oa-m4', meeting({ id: 'oa-m4', ownerUid: 'nv1', chairUid: 'tgd', participantUids: ['nv1', 'nv2', 'mvn', 'khoa'], conclusions: [
    { id: 'c', text: 'Nhờ kế toán', assigneeUid: 'kt', assigneeName: 'Người kt', deadline: '', taskId: 'tsk-oa-oa-m4-1' },
    { id: 'd', text: 'Người dự họp', assigneeUid: 'nv2', assigneeName: 'Người nv2', deadline: '', taskId: 'tsk-oa-oa-m4-2' },
    { id: 'e', text: 'Đã khóa', assigneeUid: 'khoa', assigneeName: 'Người khoa', deadline: '', taskId: 'tsk-oa-oa-m4-3' },
  ] }));
  const legacy = (id: string, over: Doc) => db.set(`erp_projects/${id}`, { id, title: 'x', projectCode: 'oa-m4', status: 'TODO', progress: 0, entity: 'MIG', ...over });
  legacy('tsk-oa-oa-m4-1', { status: 'IN_PROGRESS', progress: 35 });
  r = ok(await run('nv1', { action: 'adoptMeeting', meetingId: 'oa-m4', newTaskIds: ['tsk-oa-oa-m4-1', 'tsk-oa-oa-m4-2'], participantUids: ['kt'] }));
  assert.deepEqual(r.writes.map((w) => w.id), ['tsk-oa-oa-m4-2'], 'danh sách dự họp lấy từ máy chủ, không từ dữ liệu gửi lên');
  assert.deepEqual(r.ok && r.skipped, ['Người kt', 'Người khoa'], 'báo tên người chưa giao được');
  assert.equal(task('tsk-oa-oa-m4-1').assigned, undefined, 'giữ như cũ');
  no(await run('nv1', { action: 'note', id: 'tsk-oa-oa-m4-1', note: 'x' }), 'permission-denied', 'không lách qua trao đổi');
  no(await run('nv1', { action: 'adopt', id: 'tsk-oa-oa-m4-1' }), 'permission-denied', 'không tự giao chính thức');
  no(await run('kt', { action: 'progress', id: 'tsk-oa-oa-m4-1', progress: 40 }), 'permission-denied', 'chưa giao chính thức thì chưa cập nhật');
  // Trình duyệt đã ghi DONE: vẫn giao được, về đang làm, giữ dấu vết, chưa ai xác nhận.
  legacy('tsk-oa-oa-m4-1', { status: 'DONE', progress: 100 });
  r = ok(await run('troly', { action: 'adopt', id: 'tsk-oa-oa-m4-1' }));
  const f4 = task('tsk-oa-oa-m4-1');
  assert.deepEqual([f4.assigned, f4.status, f4.progress, f4.open, f4.giverUid, f4.confirmedAt], [true, 'IN_PROGRESS', 99, true, 'troly', undefined]);
  assert.ok(JSON.stringify(f4.log).includes('đã xong, 100%'), 'trạng thái cũ còn trong quá trình');
  assert.ok(r.notices.some((x) => x.uids.includes('kt')));
  no(await run('troly', { action: 'adopt', id: 'tsk-oa-oa-m4-1' }), 'failed-precondition', 'không giao hai lần');
  no(await run('troly', { action: 'confirm', id: 'tsk-oa-oa-m4-1' }), 'failed-precondition', 'phải báo hoàn thành trước');
  ok(await run('kt', { action: 'complete', id: 'tsk-oa-oa-m4-1' }));
  ok(await run('troly', { action: 'confirm', id: 'tsk-oa-oa-m4-1' }));
  // Người dự họp tự cập nhật được dù trình duyệt đã ghi DONE; tiến độ cũ giữ lại.
  db.set('erp_office_admin/oa-m5', meeting({ id: 'oa-m5', ownerUid: 'nv1', chairUid: 'nv1', participantUids: ['kt'], conclusions: [{ id: 'c', text: 'Đang dở', assigneeUid: 'kt', deadline: '', taskId: 'tsk-oa-oa-m5-1' }] }));
  legacy('tsk-oa-oa-m5-1', { projectCode: 'oa-m5', status: 'IN_PROGRESS', progress: 35 });
  no(await run('kt', { action: 'adopt', id: 'tsk-oa-oa-m5-1' }), 'permission-denied', 'người nhận không tự thành người giao');
  db.set('erp_office_admin/oa-m6', meeting({ id: 'oa-m6', ownerUid: 'nv1', chairUid: 'nv1', participantUids: ['tpkd'], conclusions: [{ id: 'c', text: 'Của trưởng phòng', assigneeUid: 'tpkd', deadline: '', taskId: 'tsk-oa-oa-m6-1' }] }));
  legacy('tsk-oa-oa-m6-1', { projectCode: 'oa-m6' });
  // Tài khoản cũ: biên bản ghi uid đăng nhập, người nhận ghi mã hồ sơ; vẫn nhận ra cùng một người, dù ai bấm lưu.
  for (const [mid, who] of [['oa-m8', 'dangnhap'], ['oa-m10', 'nv2']]) {
    db.set(`erp_office_admin/${mid}`, meeting({ id: mid, ownerUid: 'dangnhap', chairUid: 'nv2', participantUids: [], conclusions: [{ id: 'c', text: 'Tự nhận', assigneeUid: 'hoso', deadline: '', taskId: `tsk-oa-${mid}-1` }] }));
    ok(await run(who, { action: 'adoptMeeting', meetingId: mid }));
    assert.equal(task(`tsk-oa-${mid}-1`)?.giverUid, 'nv2', `người nhận không là người giao (${who})`);
    ok(await run('dangnhap', { action: 'complete', id: `tsk-oa-${mid}-1` }));
    no(await run('dangnhap', { action: 'confirm', id: `tsk-oa-${mid}-1` }), 'permission-denied', 'không tự xác nhận');
  }
  // Người ghi biên bản tự nhận việc trong cuộc họp người khác chủ trì: chủ trì là người giao, không tự xác nhận được.
  db.set('erp_office_admin/oa-m7', meeting({ id: 'oa-m7', ownerUid: 'nv1', chairUid: 'nv2', chairName: 'Người nv2', conclusions: [{ id: 'c', text: 'Tự nhận', assigneeUid: 'nv1', deadline: '', taskId: 'tsk-oa-oa-m7-1' }] }));
  ok(await run('nv1', { action: 'adoptMeeting', meetingId: 'oa-m7' }));
  assert.equal(task('tsk-oa-oa-m7-1').giverUid, 'nv2');
  ok(await run('nv1', { action: 'complete', id: 'tsk-oa-oa-m7-1' }));
  assert.equal(task('tsk-oa-oa-m7-1').status, 'REVIEW');
  for (const input of [{ action: 'confirm' }, { action: 'edit', title: 'x', dueIso: '2027-05-05' }, { action: 'cancel', note: 'x' }]) {
    no(await run('nv1', { ...input, id: 'tsk-oa-oa-m7-1' }), 'permission-denied', `người nhận tự ${input.action}`);
  }
  ok(await run('nv2', { action: 'confirm', id: 'tsk-oa-oa-m7-1' }));
  ok(await run('tpkd', { action: 'adopt', id: 'tsk-oa-oa-m6-1' }));
  assert.equal(task('tsk-oa-oa-m6-1').giverUid, 'nv1', 'trưởng phòng nhận việc của mình không tự thành người giao');
  no(await run('tpkd', { action: 'confirm', id: 'tsk-oa-oa-m6-1' }), 'permission-denied', 'không tự xác nhận');
  ok(await run('kt', { action: 'note', id: 'tsk-oa-oa-m5-1', note: 'Vẫn đang làm' }));
  assert.deepEqual([task('tsk-oa-oa-m5-1').status, task('tsk-oa-oa-m5-1').progress], ['IN_PROGRESS', 35], 'không mất tiến độ thật');
  // Biên bản không chiếm được việc của cuộc họp khác.
  db.set('erp_office_admin/oa-m3', meeting({ id: 'oa-m3', ownerUid: 'kt', conclusions: [{ id: 'c', text: 'Chiếm', assigneeUid: 'kt', deadline: '', taskId: 'tsk-oa-oa-m9-1' }] }));
  db.set('erp_projects/tsk-oa-oa-m9-1', { id: 'tsk-oa-oa-m9-1', title: 'Của họp khác', projectCode: 'oa-m9', status: 'TODO', progress: 0 });
  assert.equal(ok(await run('kt', { action: 'adoptMeeting', meetingId: 'oa-m3', newTaskIds: ['tsk-oa-oa-m9-1'] })).writes.length, 0, 'mã việc của cuộc họp khác');
  assert.equal(task('tsk-oa-oa-m9-1').title, 'Của họp khác');
  for (const taskId of ['tsk-oa-oa-m3-1-1', 'tsk-oa-oa-m3-x', 'tsk-oa-oa-m3-', 'tsk-oa-oa-m3-0']) {
    db.set('erp_office_admin/oa-m3', meeting({ id: 'oa-m3', ownerUid: 'kt', conclusions: [{ id: 'c', text: 'Chiếm', assigneeUid: 'kt', deadline: '', taskId }] }));
    assert.equal(ok(await run('kt', { action: 'adoptMeeting', meetingId: 'oa-m3' })).writes.length, 0, `mã lạ ${taskId}`);
  }
  // Bản ghi việc giả mạo (không có trong biên bản) không dùng được.
  db.set('erp_projects/tsk-oa-gia-1', { id: 'tsk-oa-gia-1', title: 'Giả', projectCode: 'oa-m1', assigneeUid: 'nv2', status: 'TODO' });
  no(await run('nv2', { action: 'progress', id: 'tsk-oa-gia-1', progress: 20 }), 'failed-precondition', 'việc không có trong biên bản');
  db.set('erp_projects/tsk-01', { id: 'tsk-01', title: 'Việc dự án', status: 'TODO' });
  no(await run('troly', { action: 'cancel', id: 'tsk-01', note: 'x' }), 'failed-precondition', 'việc dự án để phân hệ 13');
  no(await run('troly', { action: 'xoa', id: d }), 'invalid-argument', 'thao tác lạ');

  // ---- Trợ lý MIG biết hướng dẫn giao việc ----
  assert.ok(systemPrompt('2026-12-22', 'x').includes(howToPrompt()));
  assert.ok(howToPrompt().includes('Giao việc mới') && howToPrompt().includes('phân hệ 23'));
  console.log('workAssign: OK');
}

main().catch((error) => { console.error(error); process.exit(1); });
