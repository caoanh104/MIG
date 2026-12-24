/**
 * Quyền sổ công văn & con dấu (erp_office_registers).
 * Chạy cùng emulator: npm run test:rules
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, where, deleteDoc, writeBatch } from 'firebase/firestore';
import type { Caller } from './functions/src/attendanceWrite';
import { planRegisterWrites, type RegisterWrite } from './functions/src/officeRegisterWrite';

const rules = readFileSync('firestore.rules', 'utf8');
const blockAt = rules.indexOf('match /erp_office_registers/');
assert.ok(blockAt > 0);
// Đo đúng khối (đếm ngoặc từ dấu { cuối dòng match), không tới hết file: PR khác thêm khối sau.
let blockEnd = rules.indexOf('{\n', blockAt);
for (let i = blockEnd, depth = 0; i < rules.length; i += 1) {
  if (rules[i] === '{') depth += 1;
  else if (rules[i] === '}') { depth -= 1; if (depth === 0) { blockEnd = i + 1; break; } }
}
const blockBytes = Buffer.byteLength(rules.slice(blockAt, blockEnd));
assert.ok(blockBytes < 8000, `khối erp_office_registers ${blockBytes} byte, vượt ngân sách khối`);
assert.doesNotMatch(rules, /203556/);

function person(uid: string, email: string, departmentCode: string, entity: string, extra: Record<string, unknown> = {}) {
  return {
    id: uid,
    fullName: 'Người thử',
    email,
    departmentCode,
    role: 'STAFF',
    roleCode: 'STAFF',
    accountKind: 'STAFF',
    entity,
    status: 'ACTIVE',
    customSubsystems: [],
    ...extra
  };
}

const stamp = '2026-12-15T01:00:00.000Z';

function row(id: string, uid: string, extra: Record<string, unknown>) {
  const kind = String(extra.kind || 'IN');
  return {
    id,
    entity: 'MIG',
    year: '2026',
    summary: kind === 'COUNTER' ? '' : 'Trích yếu thử',
    note: '',
    uids: kind === 'COUNTER' ? [] : [uid],
    createdByUid: uid,
    createdByName: 'Người thử',
    createdAt: stamp,
    updatedAt: stamp,
    updatedBy: 'Người thử',
    ...extra
  };
}

const incoming = (id: string, uid: string, extra: Record<string, unknown> = {}) => row(id, uid, {
  kind: 'IN', status: 'W', seq: 1, regNo: '01/2026', receivedOn: '2026-12-15', docNo: '12/UB', sender: 'Cơ quan thử',
  docType: 'CV', urgency: 'THUONG', secrecy: 'THUONG', assigneeUid: '', assigneeName: '', dueOn: '', libraryFileId: '', libraryTitle: '',
  ...extra
});

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules, host: '127.0.0.1', port: 8080 }
  });
  const expectDeny = async (name: string, promise: Promise<unknown>, code?: string) => {
    try {
      await promise;
      throw new Error(`EXPECTED DENY: ${name}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith('EXPECTED DENY')) throw error;
      if (code && !message.startsWith(`${code}:`)) throw new Error(`EXPECTED ${code}: ${name}\n${message}`);
    }
  };
  const expectAllow = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`EXPECTED ALLOW: ${name}\n${message}`);
    }
  };

  try {
    await env.clearFirestore();
    const db = (uid: string, email: string, token: Record<string, unknown> = {}) =>
      env.authenticatedContext(uid, { email, email_verified: true, ...token }).firestore();
    const vt = db('vt-mig', 'vt.mig@mig.test');
    const sales = db('kd-mig', 'kd.mig@mig.test');
    const mvn = db('kd-mvn', 'kd.mvn@mig.test');
    const guest = env.unauthenticatedContext().firestore();
    const admin = db('adm-mig', 'adm.mig@mig.test', { admin: true, role: 'SUPREME_ADMIN' });

    const caller = (uid: string, email: string, claims: Record<string, unknown> = {}): Caller =>
      ({ uid, email, emailVerified: true, claims: { email, email_verified: true, ...claims } });
    const who = {
      vt: caller('vt-mig', 'vt.mig@mig.test'),
      sales: caller('kd-mig', 'kd.mig@mig.test'),
      mvn: caller('kd-mvn', 'kd.mvn@mig.test'),
      admin: caller('adm-mig', 'adm.mig@mig.test', { admin: true, role: 'SUPREME_ADMIN' }),
      guest: { uid: '', email: '', emailVerified: false, claims: {} } as Caller
    };
    // Ghi erp_office_registers đi qua đúng lõi xét quyền của hàm writeOfficeRegister, rồi ghi bằng quyền máy chủ.
    const reg = (by: Caller, writes: RegisterWrite[]) =>
      env.withSecurityRulesDisabled(async (ctx) => {
        const fs = ctx.firestore();
        const read = async (path: string) => {
          const snap = await getDoc(doc(fs, path));
          return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
        };
        const planned = await planRegisterWrites(by, writes, read);
        if (!planned.ok) throw new Error(`${planned.code}: ${planned.message}`);
        const batch = writeBatch(fs);
        for (const w of planned.plan) batch.set(doc(fs, 'erp_office_registers', w.id), w.data, { merge: w.merge });
        await batch.commit();
      });

    await env.withSecurityRulesDisabled(async (setup) => {
      const root = setup.firestore();
      await setDoc(doc(root, 'erp_users', 'vt-mig'), person('vt-mig', 'vt.mig@mig.test', 'PHONG_HANH_CHINH_NHAN_SU', 'MIG'));
      await setDoc(doc(root, 'erp_users', 'kd-mig'), person('kd-mig', 'kd.mig@mig.test', 'PHONG_KINH_DOANH', 'MIG'));
      await setDoc(doc(root, 'erp_users', 'kd-mvn'), person('kd-mvn', 'kd.mvn@mig.test', 'PHONG_KINH_DOANH', 'MVN'));
      await setDoc(doc(root, 'erp_users', 'adm-mig'), person('adm-mig', 'adm.mig@mig.test', 'BAN_TONG_GIAM_DOC', 'MIG', { role: 'SUPREME_ADMIN' }));
    });

    await expectDeny('khách không ghi sổ đến', reg(who.guest, [{ id: 'cvin-a', data: incoming('cvin-a', 'vt-mig'), merge: false }]));
    await expectDeny('kinh doanh không ghi sổ đến', reg(who.sales, [{ id: 'cvin-kd', data: incoming('cvin-kd', 'kd-mig'), merge: false }]));
    await expectDeny('văn thư MIG không ghi sổ MVN', reg(who.vt, [{ id: 'cvin-mvn', data: incoming('cvin-mvn', 'vt-mig', { entity: 'MVN' }), merge: false }]));
    await expectDeny('trình duyệt không ghi thẳng vào sổ', setDoc(doc(vt, 'erp_office_registers', 'seal-direct'), row('seal-direct', 'vt-mig', {
      kind: 'SEAL', status: 'G', sealType: 'CONG_TY', keeperUid: 'vt-mig', keeperName: 'Người thử', summary: 'Dấu thử'
    })));
    await expectAllow('văn thư vào sổ đến cùng sổ số', reg(who.vt, [
      { id: 'MIG-2026-IN', data: row('MIG-2026-IN', 'vt-mig', { kind: 'COUNTER', book: 'IN', seq: 1, prefix: 'CV-MIG', status: 'OPEN', lastId: 'cvin-a' }), merge: false, ifMatch: '' },
      { id: 'cvin-a', data: incoming('cvin-a', 'vt-mig'), merge: false, ifMatch: '' }
    ]));
    await expectDeny('mở lại sổ số đã có thì báo trùng', reg(who.vt, [
      { id: 'MIG-2026-IN', data: row('MIG-2026-IN', 'vt-mig', { kind: 'COUNTER', book: 'IN', seq: 1, prefix: 'CV-MIG', status: 'OPEN', lastId: 'cvin-z' }), merge: false, ifMatch: '' },
      { id: 'cvin-z', data: incoming('cvin-z', 'vt-mig'), merge: false, ifMatch: '' }
    ]), 'aborted');
    await expectDeny('hồ sơ sai thì sổ số cũng không tăng', reg(who.vt, [
      { id: 'MIG-2026-IN', data: { seq: 2, lastId: 'cvin-y', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true },
      { id: 'cvin-y', data: incoming('cvin-y', 'vt-mig', { seq: 2, regNo: '02/2026', receivedOn: '2025-01-01' }), merge: false }
    ]));
    await env.withSecurityRulesDisabled(async (ctx) => {
      assert.equal((await getDoc(doc(ctx.firestore(), 'erp_office_registers', 'MIG-2026-IN'))).get('seq'), 1);
    });
    await expectDeny('văn thư không cấp lại số đến vừa dùng', reg(who.vt, [{ id: 'cvin-dup', data: incoming('cvin-dup', 'vt-mig'), merge: false }]));
    await expectDeny('một lần tăng sổ không cấp cho hai công văn', reg(who.vt, [
      { id: 'MIG-2026-IN', data: { seq: 2, lastId: 'cvin-b', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true },
      { id: 'cvin-b', data: incoming('cvin-b', 'vt-mig', { seq: 2, regNo: '02/2026' }), merge: false },
      { id: 'cvin-c', data: incoming('cvin-c', 'vt-mig', { seq: 2, regNo: '02/2026' }), merge: false }
    ]));
    await expectDeny('kinh doanh không đọc sổ đến của văn thư', getDoc(doc(sales, 'erp_office_registers', 'cvin-a')));
    await expectAllow('văn thư đọc sổ đến vừa ghi', getDoc(doc(vt, 'erp_office_registers', 'cvin-a')));

    const out = row('cvout-a', 'kd-mig', {
      kind: 'OUT', status: 'N', seq: 0, regNo: '', symbol: '', approvalId: '', docDate: '2026-03-02',
      signerName: 'Người ký thử', signerUid: '', recipient: 'Sở thử'
    });
    await expectAllow('văn thư đọc được sổ số chưa mở', getDoc(doc(vt, 'erp_office_registers', 'MIG-2099-IN')));
    const seal = row('seal-a', 'vt-mig', {
      kind: 'SEAL', status: 'G', sealType: 'CONG_TY', keeperUid: 'vt-mig', keeperName: 'Người thử', summary: 'Dấu thử'
    });
    await expectAllow('văn thư thêm dấu', reg(who.vt, [{ id: 'seal-a', data: seal, merge: false }]));
    await expectAllow('nhân sự khác cùng pháp nhân xem danh mục dấu', getDoc(doc(sales, 'erp_office_registers', 'seal-a')));
    const reqSelf = row('sreq-self', 'kd-mig', {
      kind: 'REQ', status: 'C', mode: 'DONG', sealId: 'seal-a', sealName: 'Dấu thử', pages: 1, copies: 1,
      reason: 'Tự giữ', approvalId: '', keeperUid: 'kd-mig', keeperName: 'Kinh doanh', uids: ['kd-mig']
    });
    const reqKeep = row('sreq-ok', 'kd-mig', {
      kind: 'REQ', status: 'C', mode: 'DONG', sealId: 'seal-a', sealName: 'Dấu thử', pages: 1, copies: 1,
      reason: 'Nhờ văn thư', approvalId: '', keeperUid: 'vt-mig', keeperName: 'Văn thư', uids: ['kd-mig', 'vt-mig']
    });
    await expectDeny('người đề nghị không tự nhận là người giữ dấu', reg(who.sales, [{ id: 'sreq-self', data: reqSelf, merge: false }]));
    await expectAllow('đề nghị gắn đúng người giữ trong danh mục', reg(who.sales, [{ id: 'sreq-ok', data: reqKeep, merge: false }]));
    const fakeSeal = row('cvout-fake', 'kd-mig', {
      kind: 'OUT', status: 'N', seq: 0, regNo: '', symbol: '', approvalId: '', docDate: '2026-03-02',
      signerName: 'Người ký thử', signerUid: '', recipient: 'Sở thử', keeperUid: 'kd-mig'
    });
    await expectAllow('nháp đi có người giữ giả', reg(who.sales, [{ id: 'cvout-fake', data: fakeSeal, merge: false }]));
    await expectDeny('không lấy nháp đi làm con dấu', reg(who.sales, [{ id: 'sreq-fake', data: {
      ...reqSelf, id: 'sreq-fake', sealId: 'cvout-fake', keeperUid: 'kd-mig', uids: ['kd-mig']
    }, merge: false }]));
    await expectDeny('nhân sự MVN không xem dấu MIG', getDoc(doc(mvn, 'erp_office_registers', 'seal-a')));
    await expectAllow(
      'nhân sự liệt kê dấu cùng pháp nhân',
      getDocs(query(collection(sales, 'erp_office_registers'), where('entity', '==', 'MIG'), where('kind', '==', 'SEAL')))
    );
    await expectDeny('khách không dò sổ số', getDoc(doc(guest, 'erp_office_registers', 'MIG-2099-IN')));
    await expectDeny('kinh doanh không mở sổ số đến', reg(who.sales, [{ id: 'MIG-2026-IN', data: row('MIG-2026-IN', 'kd-mig', { kind: 'COUNTER', book: 'IN', seq: 1, prefix: 'CV-MIG', status: 'OPEN' }), merge: false }]));
    await expectDeny('kinh doanh không mở sổ số đi', reg(who.sales, [{ id: 'MIG-2026-OUT', data: row('MIG-2026-OUT', 'kd-mig', { kind: 'COUNTER', book: 'OUT', seq: 1, prefix: 'CV-MIG', status: 'OPEN' }), merge: false }]));
    await expectAllow('kinh doanh ghi công văn đi nháp chưa có số', reg(who.sales, [{ id: 'cvout-a', data: out, merge: false }]));
    await expectDeny('kinh doanh không chiếm mã sổ số', reg(who.sales, [{ id: 'MIG-2026-OUT', data: { ...out, id: 'MIG-2026-OUT' }, merge: false }]));
    await expectDeny('kinh doanh MVN không ghi công văn đi MIG', reg(who.mvn, [{ id: 'cvout-mvn', data: { ...out, id: 'cvout-mvn' }, merge: false }]));
    await expectAllow('kinh doanh đọc công văn đi của mình', getDoc(doc(sales, 'erp_office_registers', 'cvout-a')));
    await expectAllow('văn thư đọc công văn đi cùng pháp nhân', getDoc(doc(vt, 'erp_office_registers', 'cvout-a')));
    await expectDeny(
      'kinh doanh không liệt kê cả sổ',
      getDocs(query(collection(sales, 'erp_office_registers'), where('entity', '==', 'MIG')))
    );
    await expectAllow(
      'kinh doanh liệt kê việc của mình',
      getDocs(query(collection(sales, 'erp_office_registers'), where('entity', '==', 'MIG'), where('uids', 'array-contains', 'kd-mig')))
    );
    await expectAllow(
      'văn thư liệt kê sổ MIG',
      getDocs(query(collection(vt, 'erp_office_registers'), where('entity', '==', 'MIG')))
    );

    await expectAllow('người lập gửi duyệt', reg(who.sales, [{ id: 'cvout-a', data: {
      status: 'C', approvalId: 'apr-cv-out', updatedAt: stamp, updatedBy: 'Người thử'
    }, merge: true }]));
    await expectDeny('văn thư không phát hành khi chưa duyệt', reg(who.vt, [{ id: 'cvout-a', data: { status: 'H', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));
    await expectDeny('văn thư không tự ghi đã duyệt khi chưa có phiếu', reg(who.vt, [{ id: 'cvout-a', data: { status: 'A', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));

    await env.withSecurityRulesDisabled(async (setup) => {
      const ticket = {
        sourceId: 'cvout-a', sourceType: 'erp_office_registers', entity: 'MIG', createdByUid: 'kd-mig',
        requesterUid: 'kd-mig', kind: 'OUT', status: 'Đã phê duyệt', approvedByUid: 'vt-mig', approverEntity: 'MIG'
      };
      await setDoc(doc(setup.firestore(), 'erp_approvals', 'apr-cv-out'), { id: 'apr-cv-out', title: 'Công văn đi: Trích yếu thử (2026-03-02)', ...ticket });
      await setDoc(doc(setup.firestore(), 'erp_approvals', 'apr-bad-kind'), { ...ticket, id: 'apr-bad-kind', kind: 'REQ' });
      await setDoc(doc(setup.firestore(), 'erp_approvals', 'apr-bad-entity'), { ...ticket, id: 'apr-bad-entity', entity: 'MVN', approverEntity: 'MVN' });
      await setDoc(doc(setup.firestore(), 'erp_approvals', 'apr-bad-scope'), { ...ticket, id: 'apr-bad-scope', approverEntity: 'MSG', approverDept: 'PHONG_KINH_DOANH' });
      await setDoc(doc(setup.firestore(), 'erp_approvals', 'apr-bad-self'), { ...ticket, id: 'apr-bad-self', approvedByUid: 'kd-mig' });
      await setDoc(doc(setup.firestore(), 'erp_approvals', 'apr-bad-status'), { ...ticket, id: 'apr-bad-status', status: 'Chờ phê duyệt' });
      await setDoc(doc(setup.firestore(), 'erp_office_registers', 'cvin-xl'), incoming('cvin-xl', 'vt-mig', {
        regNo: '02/2026', seq: 2, assigneeUid: 'kd-mig', assigneeName: 'Người xử lý thử', dueOn: '2026-12-20',
        uids: ['vt-mig', 'kd-mig']
      }));
    });
    await expectDeny('phiếu sai loại không duyệt được', reg(who.vt, [{ id: 'cvout-a', data: { status: 'A', approvalId: 'apr-bad-kind', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));
    await expectDeny('phiếu khác pháp nhân không duyệt được', reg(who.vt, [{ id: 'cvout-a', data: { status: 'A', approvalId: 'apr-bad-entity', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));
    await expectDeny('người duyệt khác pháp nhân không được ghi đã duyệt', reg(who.vt, [{ id: 'cvout-a', data: { status: 'A', approvalId: 'apr-bad-scope', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));
    await expectDeny('người lập không tự duyệt phiếu của mình', reg(who.vt, [{ id: 'cvout-a', data: { status: 'A', approvalId: 'apr-bad-self', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));
    await expectDeny('phiếu chưa duyệt không chuyển trạng thái', reg(who.vt, [{ id: 'cvout-a', data: { status: 'A', approvalId: 'apr-bad-status', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));
    await expectDeny('đang chờ duyệt thì không sửa trích yếu', reg(who.vt, [{ id: 'cvout-a', data: { summary: 'Sửa khi đang chờ', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));
    await expectAllow('văn thư ghi đã duyệt khi phiếu đã duyệt', reg(who.vt, [{ id: 'cvout-a', data: { status: 'A', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));
    await expectDeny('văn thư không mở lại hồ sơ đã duyệt để sửa', reg(who.vt, [{ id: 'cvout-a', data: { status: 'C', summary: 'Đổi trích yếu sau duyệt', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));
    await expectDeny('người lập không tự phát hành', reg(who.sales, [{ id: 'cvout-a', data: { status: 'H', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));
    await expectAllow('văn thư phát hành và cấp số trong cùng giao dịch', reg(who.vt, [
      { id: 'MIG-2026-OUT', data: row('MIG-2026-OUT', 'vt-mig', { kind: 'COUNTER', book: 'OUT', seq: 1, prefix: 'CV-MIG', status: 'OPEN', lastId: 'cvout-a' }), merge: false },
      { id: 'cvout-a', data: { status: 'H', seq: 1, regNo: '01/2026', symbol: '01/2026/CV-MIG', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }
    ]));
    await expectDeny('đặt ký hiệu khi người khác vừa sửa sổ thì báo trùng', reg(who.vt, [
      { id: 'MIG-2026-OUT', data: { prefix: 'CV-MOI', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true, ifMatch: '2000-01-01T00:00:00.000Z' }
    ]), 'aborted');
    await expectAllow('văn thư đổi ký hiệu sổ đi', reg(who.vt, [
      { id: 'MIG-2026-OUT', data: { prefix: 'CV-MOI', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true, ifMatch: stamp }
    ]));
    await expectDeny('kinh doanh không tăng sổ số đi', reg(who.sales, [{ id: 'MIG-2026-OUT', data: { seq: 2, updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));
    await expectAllow('người được giao đọc công văn đến', getDoc(doc(sales, 'erp_office_registers', 'cvin-xl')));
    await expectAllow('người được giao nhận xử lý', reg(who.sales, [{ id: 'cvin-xl', data: { status: 'P', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));
    await expectDeny('người được giao không tự lưu hồ sơ', reg(who.sales, [{ id: 'cvin-xl', data: { status: 'L', updatedAt: stamp, updatedBy: 'Người thử' }, merge: true }]));
    await expectDeny('kinh doanh không xóa sổ', deleteDoc(doc(sales, 'erp_office_registers', 'cvout-a')));
    await expectAllow('quản trị xóa được', deleteDoc(doc(admin, 'erp_office_registers', 'cvin-a')));
    console.log(`officeRegister.rules.test.ts ok (khối rules ${blockBytes} byte)`);
  } finally {
    await env.cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
