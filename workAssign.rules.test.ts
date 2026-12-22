/**
 * Giao việc (erp_projects có assigned = true): trình duyệt chỉ đọc, mọi ghi đi qua hàm writeWorkAssign.
 * Việc dự án và việc sinh từ biên bản họp (chưa có dấu) ghi như trước. Chạy trong firebase emulators:exec.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, FieldPath, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import type { ERPUserAccount } from './src/types/erp';
import { assignQueries, viewerActor } from './src/utils/workAssign';

async function main() {
  const testEnv = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
  const deny = async (name: string, promise: Promise<unknown>) => {
    try { await promise; } catch { return; }
    throw new Error(`EXPECTED DENY: ${name}`);
  };
  const allow = async <T>(name: string, promise: Promise<T>): Promise<T> => {
    try { return await promise; } catch (error) { throw new Error(`EXPECTED ALLOW: ${name}\n${String(error)}`); }
  };
  const users: Record<string, Partial<ERPUserAccount>> = {
    'wa-troly': { departmentCode: 'BAN_TONG_GIAM_DOC', role: 'STAFF', entity: 'MIG' },
    'wa-tp': { departmentCode: 'PHONG_KINH_DOANH', role: 'DEPT_HEAD', entity: 'MIG' },
    'wa-nv': { departmentCode: 'PHONG_KINH_DOANH', role: 'STAFF', entity: 'MIG' },
    'wa-linh': { departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', role: 'SUPREME_ADMIN', entity: 'ALL' },
    'wa-tpall': { departmentCode: 'PHONG_KINH_DOANH', role: 'DEPT_HEAD', entity: 'ALL' },
    'wa-mvn': { departmentCode: 'PHONG_KINH_DOANH', role: 'STAFF', entity: 'MVN' },
  } as Record<string, Partial<ERPUserAccount>>;
  const profile = (uid: string) => ({ id: uid, fullName: uid, title: '', email: `${uid}@mig.com.vn`, status: 'ACTIVE', accountKind: 'STAFF', updatedAt: '', ...users[uid] }) as ERPUserAccount;
  const task = (id: string, extra: Record<string, unknown> = {}) => ({
    id, code: 'V', name: 'Viec', title: 'Viec', budget: 0, entity: 'MIG', status: 'TODO', progress: 0, assigned: true, open: true,
    assigneeUid: 'wa-nv', giverUid: 'wa-troly', departmentCode: 'PHONG_KINH_DOANH', members: { 'wa-nv': true, 'wa-troly': true }, ...extra,
  });
  const plain = (id: string) => ({ id, code: 'TSK-1', name: 'Viec du an', title: 'Viec du an', budget: 0, entity: 'MIG', status: 'TODO', progress: 0 });
  try {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const fs = ctx.firestore();
      for (const uid of Object.keys(users)) await setDoc(doc(fs, 'erp_users', uid), profile(uid));
      await setDoc(doc(fs, 'erp_projects', 'viec-1'), task('viec-1'));
      await setDoc(doc(fs, 'erp_projects', 'viec-mvn'), task('viec-mvn', { entity: 'MVN', assigneeUid: 'wa-mvn', members: { 'wa-mvn': true, 'wa-troly': true } }));
    });
    const db = (uid: string) => testEnv.authenticatedContext(uid, { email: `${uid}@mig.com.vn`, email_verified: true }).firestore();

    // Không ai tự tạo hoặc sửa việc được giao từ trình duyệt, kể cả Ban TGĐ và người nhận.
    for (const uid of ['wa-nv', 'wa-tp', 'wa-troly']) {
      await deny(`${uid} tự tạo việc giao`, setDoc(doc(db(uid), 'erp_projects', `viec-${uid}`), task(`viec-${uid}`)));
      await deny(`${uid} sửa thẳng`, updateDoc(doc(db(uid), 'erp_projects', 'viec-1'), { status: 'DONE' }));
      await deny(`${uid} ghi đè bỏ dấu`, setDoc(doc(db(uid), 'erp_projects', 'viec-1'), plain('viec-1')));
    }
    // Việc dự án / việc họp ghi như cũ, nhưng không gắn được dấu.
    await allow('tạo việc dự án', setDoc(doc(db('wa-nv'), 'erp_projects', 'tsk-oa-m-1'), plain('tsk-oa-m-1')));
    await allow('sửa việc dự án', updateDoc(doc(db('wa-nv'), 'erp_projects', 'tsk-oa-m-1'), { progress: 10 }));
    await deny('gắn dấu cho việc dự án', updateDoc(doc(db('wa-nv'), 'erp_projects', 'tsk-oa-m-1'), { assigned: true }));

    // Các truy vấn của màn Giao việc đều được rules cho phép và trả đúng việc.
    const rowsOf = async (uid: string) => {
      const ids = new Set<string>();
      for (const plan of assignQueries(viewerActor(profile(uid), uid)!, true)) {
        const snap = await allow(`truy vấn ${uid}`, getDocs(query(collection(db(uid), 'erp_projects'), ...plan.map((c) => where(new FieldPath(...c.path), '==', c.value)))));
        snap.docs.forEach((d) => ids.add(d.id));
      }
      return [...ids].sort();
    };
    assert.deepEqual(await rowsOf('wa-troly'), ['viec-1', 'viec-mvn'], 'trợ lý Ban TGĐ thấy toàn công ty');
    assert.deepEqual(await rowsOf('wa-linh'), ['viec-1', 'viec-mvn'], 'SUPREME_ADMIN phòng Hành chính, token không có claim admin');
    assert.deepEqual(await rowsOf('wa-tpall'), ['viec-1', 'viec-mvn'], 'trưởng phòng pháp nhân ALL thấy việc phòng mình ở mọi công ty');
    assert.deepEqual(await rowsOf('wa-tp'), ['viec-1'], 'trưởng phòng thấy việc phòng mình');
    assert.deepEqual(await rowsOf('wa-nv'), ['viec-1']);
    assert.deepEqual(await rowsOf('wa-mvn'), ['viec-mvn']);
    await deny('khác pháp nhân đọc', getDoc(doc(db('wa-mvn'), 'erp_projects', 'viec-1')));
    console.log('workAssign.rules: OK');
  } finally {
    await testEnv.cleanup();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
