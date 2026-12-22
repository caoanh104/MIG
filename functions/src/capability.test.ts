/**
 * Mục 18 Hồ sơ năng lực (writeCapability / readCapability): quyền, vòng duyệt, bản đang dùng, lộ bản nháp.
 * Chạy thuần: tsx functions/src/capability.test.ts
 */
import assert from 'node:assert/strict';
import type { Caller } from './attendanceWrite';
import {
  CAPABILITY_COLLECTION, capabilityOpensFile, capabilityWho, fieldsIssue, planCapabilityWrite, readCapabilityView, readFields, validityOf, vnToday,
  type CapabilityDoc,
} from './capability';
import { toLibraryRecord } from './libraryFiles';

type Doc = Record<string, unknown>;
let clock = Date.parse('2026-12-22T03:00:00.000Z');
const store: Record<string, Doc> = {};
const HC = 'PHONG_HANH_CHINH_NHAN_SU';

function person(uid: string, departmentCode: string, extra: Doc = {}) {
  store[`erp_users/${uid}`] = { id: uid, email: `${uid}@mig.com.vn`, fullName: `Tên ${uid}`, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', departmentCode, entity: 'MIG', ...extra };
}
person('vp', HC);
person('vp2', HC);
person('vpAll', HC, { entity: 'ALL' });
person('vpMvn', HC, { entity: 'MVN' });
person('vpKhoa', HC, { status: 'LOCKED' });
person('vpDoiMk', HC, { authPasswordResetRequired: true });
person('khach', HC, { accountKind: 'CUSTOMER' });
person('kiemVp', 'PHONG_QA_QC', { extraDeptUntil: { [HC]: Date.parse('2027-12-31T00:00:00Z') } });
person('hetKiem', 'PHONG_QA_QC', { extraDeptUntil: { [HC]: Date.parse('2026-01-01T00:00:00Z') } });
person('kd', 'PHONG_KINH_DOANH', { role: 'DEPT_HEAD' });
person('kdMvn', 'PHONG_KINH_DOANH', { entity: 'MVN' });
person('tgd', 'BAN_TONG_GIAM_DOC', { role: 'DEPT_HEAD' });
person('tgdKiemVp', 'BAN_TONG_GIAM_DOC', { extraDeptUntil: { [HC]: Date.parse('2027-12-31T00:00:00Z') } });
person('qt', 'PHONG_QA_QC', { role: 'SUPREME_ADMIN', entity: 'ALL' });
// Như hệ thống thật: người Văn phòng có role SUPREME_ADMIN, entity ALL, token không có claim admin.
person('vpQt', HC, { role: 'SUPREME_ADMIN', entity: 'ALL' });
person('tgdAll', 'BAN_TONG_GIAM_DOC', { entity: 'ALL' });
person('tgdQt', 'BAN_TONG_GIAM_DOC', { role: 'SUPREME_ADMIN', entity: 'ALL', extraDeptUntil: { [HC]: Date.parse('2027-12-31T00:00:00Z') } });
person('kdAll', 'PHONG_KINH_DOANH', { entity: 'ALL' });
store['erp_users/hsLienKet'] = { id: 'hsLienKet', email: 'bi-danh@mig.com.vn', fullName: 'Liên kết', status: 'ACTIVE', role: 'STAFF', departmentCode: HC, entity: 'MIG' };
store['erp_user_by_email/lk@mig.com.vn'] = { profileId: 'hsLienKet' };

const lib = (id: string, over: Doc = {}) => {
  const entity = (over.entity as string) || 'MIG';
  store[`erp_library_files/${id}`] = {
    id, kind: 'LIBRARY_FILE', entity, ownerDept: HC, folder: 'Hồ sơ năng lực', title: id, viewLevel: 'PHONG_BAN', deptCodes: [], viewerUids: [], createdByUid: 'vp',
    status: 'ACTIVE', currentRev: 1, versions: [{ rev: 1, path: `library/${entity}/${id}/v1-a.pdf`, name: 'a.pdf', size: 10, contentType: 'application/pdf' }], ...over,
  };
  // Trình duyệt gửi cờ openOnApprove cũng vô ích: máy chủ tự xét uploadSource và người tải lên.
  return { fileId: id, path: `library/${entity}/${id}/v1-a.pdf`, name: 'giả.pdf', size: 1, openOnApprove: true };
};

const caller = (uid: string, over: Partial<Caller> = {}): Caller => ({
  uid, email: `${uid}@mig.com.vn`, emailVerified: true, claims: uid === 'qt' ? { admin: true, role: 'SUPREME_ADMIN' } : {}, ...over,
});
const read = async (path: string) => (store[path] ? structuredClone(store[path]) : null);
let seq = 0;
async function write(who: string | Caller, input: Doc) {
  clock += 1000;
  const plan = await planCapabilityWrite(typeof who === 'string' ? caller(who) : who, input, read, new Date(clock).toISOString(), () => `cap-test-${(seq += 1)}`);
  if (plan.ok) for (const w of plan.writes) store[w.path] = structuredClone(w.merge ? { ...store[w.path], ...w.data } : w.data);
  return plan;
}
async function deny(name: string, who: string | Caller, input: Doc, code: string, match?: RegExp) {
  const before = JSON.stringify(store);
  const r = await write(who, input);
  assert.equal(r.ok, false, `${name}: phải bị chặn`);
  if (!r.ok) {
    assert.equal(r.code, code, `${name}: ${r.message}`);
    if (match) assert.match(r.message, match, name);
  }
  assert.equal(JSON.stringify(store), before, `${name}: không được ghi gì`);
}
async function ok(name: string, who: string | Caller, input: Doc): Promise<CapabilityDoc> {
  const r = await write(who, input);
  if (!r.ok) throw new Error(`${name}: ${r.message}`);
  return r.doc;
}
const get = (id: string) => store[`${CAPABILITY_COLLECTION}/${id}`] as unknown as CapabilityDoc;
const view = async (uid: string) => readCapabilityView(
  await capabilityWho(caller(uid), read, clock),
  Object.entries(store).filter(([k]) => k.startsWith(`${CAPABILITY_COLLECTION}/`)).map(([, v]) => structuredClone(v) as unknown as CapabilityDoc),
);
const F = { title: 'ISO 9001:2015', category: 'ISO', certNumber: 'QMS-01', issuer: 'QUACERT', issuedOn: '2025-01-10', expiresOn: '2028-01-09', noExpiry: false, scope: 'Sản xuất', file: null as unknown };
const submit = (over: Doc = {}, fields: Doc = {}): Doc => ({ action: 'submit', entity: 'MIG', kind: 'NEW', fields: { ...F, ...fields }, changeNote: '', ...over });

async function main() {
  // Nhập liệu.
  const today = '2026-12-22';
  const issue = (over: Doc) => fieldsIssue(readFields({ ...F, ...over }), today);
  assert.equal(issue({}), '');
  assert.match(issue({ title: '  ' }), /tên/);
  assert.match(issue({ category: 'LA' }), /loại/);
  assert.match(issue({ certNumber: '' }), /số hiệu/);
  assert.equal(issue({ certNumber: '', category: 'GIAI_THUONG' }), '');
  assert.match(issue({ issuedOn: '2025-02-30' }), /ngày cấp/i);
  assert.match(issue({ issuedOn: '2026-12-23' }), /sau hôm nay/);
  assert.match(issue({ expiresOn: '' }), /Không thời hạn/);
  assert.match(issue({ expiresOn: '2025-01-10' }), /sau ngày cấp/);
  assert.match(issue({ noExpiry: true }), /bỏ trống/);
  assert.equal(issue({ noExpiry: true, expiresOn: '' }), '');

  // Hết hạn: ngày ghi trên giấy là ngày cuối còn hiệu lực.
  const v = (expiresOn: string) => validityOf({ expiresOn, noExpiry: false }, today);
  assert.deepEqual(v('2026-12-21'), { state: 'EXPIRED', daysLeft: -1 });
  assert.deepEqual(v('2026-12-22'), { state: 'EXPIRING', daysLeft: 0 });
  assert.deepEqual(v('2027-03-22'), { state: 'EXPIRING', daysLeft: 90 });
  assert.deepEqual(v('2027-03-23'), { state: 'VALID', daysLeft: 91 });
  assert.equal(validityOf({ expiresOn: '', noExpiry: true }, today).state, 'NO_EXPIRY');
  assert.equal(vnToday(Date.parse('2026-12-21T17:30:00Z')), '2026-12-22');

  // Ai được thêm.
  await deny('KD thêm', 'kd', submit(), 'permission-denied');
  await deny('Ban TGĐ không thêm', 'tgd', submit(), 'permission-denied');
  await deny('VP MVN thêm cho MIG', 'vpMvn', submit(), 'permission-denied');
  await deny('VP MIG thêm cho MVN', 'vp', submit({ entity: 'MVN' }), 'permission-denied');
  await deny('tài khoản khóa', 'vpKhoa', submit(), 'permission-denied');
  await deny('chưa đổi mật khẩu', 'vpDoiMk', submit(), 'permission-denied');
  await deny('khách', 'khach', submit(), 'permission-denied');
  await deny('hết kiêm nhiệm', 'hetKiem', submit(), 'permission-denied');
  await deny('email chưa xác minh', caller('vp', { emailVerified: false }), submit(), 'permission-denied');
  await deny('email token khác hồ sơ', caller('vp', { email: 'khac@mig.com.vn' }), submit(), 'permission-denied');
  await deny('claim khóa', caller('vp', { claims: { locked: true } }), submit(), 'permission-denied');
  await deny('không có hồ sơ', 'nguoiLa', submit(), 'permission-denied');
  await deny('thao tác lạ', 'vp', { action: 'delete' }, 'invalid-argument');
  await deny('thiếu số hiệu', 'vp', submit({}, { certNumber: '' }), 'invalid-argument');
  await ok('VP mọi pháp nhân', 'vpAll', submit({ entity: 'MSG' }));
  await ok('kiêm nhiệm VP', 'kiemVp', submit({}, { title: 'Kiêm nhiệm' }));
  const linked = await ok('hồ sơ theo email', caller('uidGoogle', { email: 'lk@mig.com.vn' }), submit({}, { title: 'Liên kết' }));
  assert.deepEqual(linked.draft?.authorIds, ['uidGoogle', 'hsLienKet']);

  // Tệp đính kèm lấy từ Thư viện, tên lấy theo hồ sơ tệp, không theo dữ liệu gửi lên.
  await deny('tệp không có', 'vp', submit({}, { file: { fileId: 'lib-khongco123', path: 'library/MIG/lib-khongco123/v1-a.pdf' } }), 'not-found');
  await deny('tệp MVN', 'vpAll', submit({}, { file: lib('lib-mvn0001', { entity: 'MVN' }) }), 'invalid-argument', /pháp nhân khác/);
  await deny('tệp Mật không được xem', 'vp', submit({}, { file: lib('lib-mat0001', { viewLevel: 'MAT', createdByUid: 'tgd' }) }), 'not-found');
  await deny('sai phiên bản', 'vp', submit({}, { file: { ...lib('lib-sai0001'), path: 'library/MIG/lib-sai0001/v9-x.pdf' } }), 'not-found');

  // Vòng duyệt: thêm, chờ duyệt.
  const file1 = lib('lib-iso0001', { uploadSource: 'CAPABILITY_FORM' });
  const d1 = await ok('VP thêm', 'vp', submit({ changeNote: 'Cấp mới' }, { file: file1 }));
  const id = d1.id;
  assert.equal(d1.current, null);
  assert.equal(d1.draft?.state, 'PENDING');
  assert.equal(d1.draft?.file?.name, 'a.pdf');
  const slip1 = store[`erp_approvals/apr-doc-${id}-1`];
  assert.equal(slip1.status, 'Chờ phê duyệt');
  assert.equal(slip1.requesterUid, 'vp');
  assert.ok(!JSON.stringify(slip1).includes('QMS-01') && !JSON.stringify(slip1).includes('ISO 9001:2015'), 'phiếu dùng chung không lộ tên, số hiệu');

  // Bản nháp: chỉ VP cùng pháp nhân và Ban TGĐ.
  const seen = async (uid: string) => (await view(uid)).docs.find((d) => d.id === id);
  assert.ok(await seen('vp2'));
  assert.ok(await seen('tgd'));
  assert.equal(await seen('kd'), undefined);
  assert.equal(await seen('vpMvn'), undefined);
  assert.equal(await seen('khach'), undefined);
  assert.equal(await seen('vpKhoa'), undefined);

  // Mở bản scan nháp qua hồ sơ: người kiêm nhiệm Văn phòng còn hạn được, người khác không.
  const opens = async (uid: string, fileId = 'lib-iso0001', path = file1.path, over: Doc = {}) => capabilityOpensFile(
    await capabilityWho(caller(uid), read, clock), get(id), fileId, path, toLibraryRecord({ ...store[`erp_library_files/${fileId}`], ...over }));
  assert.equal(await opens('kiemVp'), true);
  for (const uid of ['hetKiem', 'kd', 'kdAll', 'vpMvn', 'vpKhoa', 'khach']) assert.equal(await opens(uid), false, uid);
  assert.equal(await opens('kiemVp', 'lib-iso0001', 'library/MIG/lib-iso0001/v2-b.pdf'), false, 'phiên bản khác');
  assert.equal(await opens('kiemVp', 'lib-sai0001', 'library/MIG/lib-sai0001/v1-a.pdf'), false, 'tệp không gắn hồ sơ');
  assert.equal(await opens('kiemVp', 'lib-iso0001', file1.path, { viewLevel: 'MAT' }), false, 'tệp Mật');
  assert.equal(await opens('kiemVp', 'lib-iso0001', file1.path, { ownerDept: 'PHONG_KINH_DOANH' }), false, 'tệp phòng khác');
  await ok('kiêm nhiệm gắn bản scan của Văn phòng', 'kiemVp', submit({}, { title: 'Kiêm nhiệm gắn tệp', file: lib('lib-kiem0001') }));

  const decide = (over: Doc = {}): Doc => ({ action: 'decide', id, ifMatch: get(id).updatedAt, decision: 'APPROVE', reason: '', ...over });
  await deny('VP tự duyệt', 'vp', decide(), 'permission-denied');
  await deny('trưởng phòng khác duyệt', 'kd', decide(), 'permission-denied');
  await deny('trả lại thiếu lý do', 'tgd', decide({ decision: 'REJECT' }), 'invalid-argument');
  await deny('sai quyết định', 'tgd', decide({ decision: 'x' }), 'invalid-argument');
  await deny('không gửi mốc cập nhật', 'tgd', decide({ ifMatch: undefined }), 'aborted');

  // VP khác sửa bản đang chờ: vẫn một phiếu; Ban TGĐ duyệt theo bản cũ thì bị chặn.
  const stale = get(id).updatedAt;
  await deny('sửa không có mốc', 'vp2', submit({ id }), 'aborted');
  await ok('VP2 sửa bản chờ', 'vp2', submit({ id, ifMatch: stale }, { scope: 'Sản xuất tại Đà Nẵng', file: file1 }));
  await deny('duyệt bản đã đổi', 'tgd', decide({ ifMatch: stale }), 'aborted');
  assert.equal(get(id).submissionCount, 1);
  assert.deepEqual(get(id).draft?.authorIds, ['vp', 'vp2']);

  // Trả lại, sửa rồi trình lại: phiếu mới.
  await ok('trả lại', 'tgd', decide({ decision: 'REJECT', reason: 'Bản scan mờ' }));
  assert.equal(get(id).draft?.state, 'REJECTED');
  assert.equal(store[`erp_approvals/apr-doc-${id}-1`].status, 'Từ chối');
  assert.ok(!JSON.stringify(store[`erp_approvals/apr-doc-${id}-1`]).includes('mờ'), 'lý do không ghi ra phiếu dùng chung');
  await deny('duyệt bản đã trả lại', 'tgd', decide(), 'failed-precondition');
  await ok('trình lại', 'vp', submit({ id, ifMatch: get(id).updatedAt }, { file: file1 }));
  assert.equal(store[`erp_approvals/apr-doc-${id}-2`].status, 'Chờ phê duyệt');

  // Duyệt: thành bản chính thức, mở tệp cho cả pháp nhân.
  await ok('duyệt', 'tgd', decide());
  assert.equal(get(id).draft, null);
  assert.equal(get(id).current?.approvedBy, 'Tên tgd');
  assert.ok(!('authorIds' in (get(id).current as object)));
  assert.equal(store['erp_library_files/lib-iso0001'].viewLevel, 'NOI_BO');
  assert.equal(store[`erp_approvals/apr-doc-${id}-2`].status, 'Đã phê duyệt');
  await deny('duyệt lần hai', 'tgd', decide(), 'failed-precondition');
  const kdView = await seen('kd');
  assert.equal(kdView?.current?.certNumber, 'QMS-01');
  assert.deepEqual([kdView?.draft, kdView?.history, kdView?.past], [null, [], []]);
  assert.equal(await seen('kdMvn'), undefined, 'pháp nhân khác không thấy');

  // Tệp có sẵn trong Thư viện (không do biểu mẫu tải lên, hoặc người khác tải lên) thì duyệt xong vẫn giữ mức xem.
  for (const [fileId, over] of [['lib-cosan001', {}], ['lib-cosan002', { uploadSource: 'CAPABILITY_FORM', createdByUid: 'vp2' }]] as const) {
    for (const who of ['vp', 'kiemVp']) {
      const old = await ok('gắn tệp có sẵn', who, submit({}, { title: fileId, file: lib(fileId, over) }));
      assert.equal(old.draft?.file?.openOnApprove, false);
      await ok('duyệt', 'tgd', { action: 'decide', id: old.id, ifMatch: old.updatedAt, decision: 'APPROVE' });
      assert.equal(store[`erp_library_files/${fileId}`].viewLevel, 'PHONG_BAN', `${who} ${fileId}`);
    }
  }

  // Văn phòng thêm phiên bản vào tệp sau khi gửi: duyệt hồ sơ không mở phiên bản chưa ai xem.
  const late = await ok('gửi', 'vp', submit({}, { title: 'Thêm bản sau', file: lib('lib-themban1', { uploadSource: 'CAPABILITY_FORM' }) }));
  assert.equal(late.draft?.file?.openOnApprove, true);
  (store['erp_library_files/lib-themban1'].versions as Doc[]).push({ rev: 2, path: 'library/MIG/lib-themban1/v2-b.pdf', name: 'b.pdf', size: 1, contentType: 'application/pdf' });
  await ok('duyệt', 'tgd', { action: 'decide', id: late.id, ifMatch: late.updatedAt, decision: 'APPROVE' });
  assert.equal(store['erp_library_files/lib-themban1'].viewLevel, 'PHONG_BAN');

  // Sửa bản đã duyệt: bản đang dùng giữ nguyên, người khác không thấy bản nháp.
  await deny('đổi pháp nhân bản đã duyệt', 'vpAll', submit({ id, ifMatch: get(id).updatedAt, entity: 'MVN' }), 'failed-precondition');
  await deny('cấp lại ngày cũ', 'vp', submit({ id, ifMatch: get(id).updatedAt, kind: 'RENEW' }), 'invalid-argument', /ngày cấp sau/);
  const file2 = { ...lib('lib-iso0002', { viewLevel: 'MAT' }) };
  await ok('cấp lại', 'vp', submit({ id, ifMatch: get(id).updatedAt, kind: 'RENEW' }, { certNumber: 'QMS-02', issuedOn: '2026-12-01', expiresOn: '2029-11-30', file: file2 }));
  assert.equal(get(id).current?.certNumber, 'QMS-01');
  assert.equal(get(id).draft?.kind, 'RENEW');
  assert.equal((await seen('kd'))?.current?.certNumber, 'QMS-01');
  assert.ok(!JSON.stringify(await seen('kd')).includes('QMS-02'));
  await ok('trả lại bản cấp lại', 'tgd', decide({ decision: 'REJECT', reason: 'Thiếu trang 2' }));
  assert.equal(get(id).current?.certNumber, 'QMS-01', 'trả lại không đụng bản đang dùng');
  await ok('trình lại bản cấp lại', 'vp', submit({ id, ifMatch: get(id).updatedAt, kind: 'RENEW' }, { certNumber: 'QMS-02', issuedOn: '2026-12-01', expiresOn: '2029-11-30', file: file2 }));
  await ok('duyệt bản cấp lại', 'tgd', decide());
  assert.equal(get(id).current?.certNumber, 'QMS-02');
  assert.equal(get(id).current?.rev, 2);
  assert.deepEqual(get(id).past.map((p) => p.certNumber), ['QMS-01']);
  assert.equal(store['erp_library_files/lib-iso0002'].viewLevel, 'MAT', 'không hạ mức Mật');
  assert.deepEqual(get(id).history.map((h) => h.action), ['SUBMIT', 'AMEND', 'REJECT', 'SUBMIT', 'APPROVE', 'SUBMIT', 'REJECT', 'SUBMIT', 'APPROVE']);
  assert.ok(get(id).history.every((h) => h.by && h.byUid && h.at));

  // Không tự duyệt, trừ quản trị tối cao.
  const own = await ok('Ban TGĐ kiêm VP thêm', 'tgdKiemVp', submit({}, { title: 'Tự gửi' }));
  await deny('tự duyệt', 'tgdKiemVp', { action: 'decide', id: own.id, ifMatch: own.updatedAt, decision: 'APPROVE' }, 'permission-denied', /tự duyệt/);
  await ok('người khác duyệt', 'tgd', { action: 'decide', id: own.id, ifMatch: own.updatedAt, decision: 'APPROVE' });
  const sup = await ok('quản trị thêm', 'qt', submit({}, { title: 'QT' }));
  await ok('quản trị tự duyệt', 'qt', { action: 'decide', id: sup.id, ifMatch: sup.updatedAt, decision: 'APPROVE' });

  // Role SUPREME_ADMIN không kèm claim: Văn phòng thêm, sửa cho mọi pháp nhân nhưng không duyệt hồ sơ của ai.
  for (const entity of ['MIG', 'MVN', 'MSG']) {
    const mine = await ok(`vpQt thêm ${entity}`, 'vpQt', submit({ entity }, { title: `Của vpQt ${entity}` }));
    const decideIt = { action: 'decide', id: mine.id, ifMatch: mine.updatedAt, decision: 'APPROVE' };
    await deny('vpQt tự duyệt', 'vpQt', decideIt, 'permission-denied');
    await deny('claim admin nhưng hồ sơ không phải quản trị', caller('vp', { claims: { admin: true } }), decideIt, 'permission-denied');
    await ok('Ban TGĐ entity ALL duyệt', 'tgdAll', decideIt);
    await ok('vpQt sửa bản đã duyệt', 'vpQt', submit({ id: mine.id, entity, ifMatch: get(mine.id).updatedAt }, { title: 'Sửa' }));
    assert.ok((await view('kdAll')).docs.find((d) => d.id === mine.id)?.current, 'nhân sự entity ALL thấy bản đã duyệt');
    assert.equal((await view('kdAll')).docs.find((d) => d.id === mine.id)?.draft, null);
  }
  const other = await ok('VP thêm', 'vp', submit({}, { title: 'Của vp' }));
  await deny('vpQt duyệt hồ sơ người khác', 'vpQt', { action: 'decide', id: other.id, ifMatch: other.updatedAt, decision: 'APPROVE' }, 'permission-denied', /Ban Tổng Giám đốc/);
  await deny('vpQt trả lại hồ sơ người khác', 'vpQt', { action: 'decide', id: other.id, ifMatch: other.updatedAt, decision: 'REJECT', reason: 'Không đạt' }, 'permission-denied');
  await deny('nhân sự entity ALL phòng khác thêm', 'kdAll', submit(), 'permission-denied');
  const board = await ok('Ban TGĐ role quản trị, không claim, kiêm VP', 'tgdQt', submit({}, { title: 'tgdQt' }));
  await deny('không claim thì không tự duyệt', 'tgdQt', { action: 'decide', id: board.id, ifMatch: board.updatedAt, decision: 'APPROVE' }, 'permission-denied', /tự duyệt/);
  await ok('nhưng duyệt được hồ sơ người khác', 'tgdQt', { action: 'decide', id: other.id, ifMatch: other.updatedAt, decision: 'APPROVE' });

  // Cập nhật thẻ có sẵn: một hồ sơ cho mỗi thẻ, duyệt xong thẻ cũ mới ẩn.
  await deny('khóa thẻ lạ', 'vp', submit({ seedKey: '../x' }), 'invalid-argument');
  const s1 = await ok('cập nhật thẻ', 'vp', submit({ seedKey: 'seed-iso-9001-14001' }));
  assert.equal(s1.id, 'cap-seed-iso-9001-14001');
  await deny('cập nhật thẻ lần hai', 'vp2', submit({ seedKey: 'seed-iso-9001-14001' }), 'aborted');
  await deny('pháp nhân khác giành thẻ', 'vpMvn', submit({ seedKey: 'seed-iso-9001-14001', entity: 'MVN' }), 'permission-denied', /pháp nhân khác/);
  assert.deepEqual((await view('kd')).replacedSeeds, []);
  assert.deepEqual((await view('vpMvn')).lockedSeeds, ['seed-iso-9001-14001']);
  for (const uid of ['vp', 'vpAll', 'kd']) assert.deepEqual((await view(uid)).lockedSeeds, [], uid);
  await ok('duyệt thẻ', 'tgd', { action: 'decide', id: s1.id, ifMatch: s1.updatedAt, decision: 'APPROVE' });
  assert.deepEqual((await view('kdMvn')).replacedSeeds, ['seed-iso-9001-14001']);

  assert.deepEqual(readCapabilityView(await capabilityWho(caller('uidGoogle', { email: 'lk@mig.com.vn' }), read, clock), []).myIds, ['uidGoogle', 'hsLienKet']);

  // Cờ hiển thị.
  const flags = async (uid: string) => { const r = await view(uid); return [r.canSubmit, r.canDecide, r.entities.join()]; };
  assert.deepEqual(await flags('vp'), [true, false, 'MIG']);
  assert.deepEqual(await flags('tgd'), [false, true, '']);
  assert.deepEqual(await flags('kd'), [false, false, '']);
  assert.deepEqual(await flags('vpQt'), [true, false, 'MIG,MVN,MSG']);
  assert.deepEqual(await flags('tgdAll'), [false, true, '']);
  assert.deepEqual(await flags('qt'), [true, true, 'MIG,MVN,MSG']);
}

main().then(() => console.log('capability.test.ts: ok')).catch((error) => {
  console.error(error);
  process.exit(1);
});
