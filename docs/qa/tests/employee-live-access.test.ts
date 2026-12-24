/** Synthetic Rules probes only: never connect to a real Firebase project. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

type Result = { id: string; scenario: string; expected: 'ALLOW' | 'DENY'; actual: 'ALLOW' | 'DENY' | 'ERROR'; result: 'PASS' | 'FAIL' | 'ERROR'; details?: string };
const results: Result[] = [];
async function check(scenario: string, expected: Result['expected'], action: () => Promise<unknown>) {
  let actual: Result['actual'] = 'ALLOW';
  let details = '';
  try { await action(); } catch (error) {
    const e = error as { code?: string; message?: string };
    // A lookup/expression LIMIT failure is never evidence of a healthy denial.
    const evaluationFailure = /maximum of|exceeded.*(access|call|limit)/i.test(String(e.message));
    actual = e.code === 'permission-denied' && !evaluationFailure ? 'DENY' : 'ERROR';
    details = String(e.message ?? error).slice(0, 300);
  }
  const result = actual === 'ERROR' ? 'ERROR' : actual === expected ? 'PASS' : 'FAIL';
  const row: Result = { id: `EMP-${String(results.length + 1).padStart(3, '0')}`, scenario, expected, actual, result, ...(actual === 'ERROR' ? { details } : {}) };
  results.push(row);
  console.log(`QA_EMP|${result}|${row.id}|${scenario}|expected=${expected}|actual=${actual}`);
}

const HR = 'PHONG_HANH_CHINH_NHAN_SU';
const FINANCE = 'PHONG_TAI_CHINH_KE_TOAN';
const SALES = 'PHONG_KINH_DOANH';
const BOARD = 'BAN_TONG_GIAM_DOC';
const employee = (id: string, entity = 'MIG') => ({ id, code: `QA-${id}`, fullName: 'Synthetic employee', baseSalary: 0, entity });

async function main() {
  if (!process.env.FIRESTORE_EMULATOR_HOST || !/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST)) {
    throw new Error('Requires a local Firestore Emulator; no production connection permitted');
  }
  const env = await initializeTestEnvironment({ projectId: 'demo-mig-rules', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
  try {
    await env.clearFirestore();
    const actors = [
      { uid: 'emp-hr', dept: HR, token: { departmentCode: HR } },
      { uid: 'emp-finance', dept: FINANCE },
      { uid: 'emp-board', dept: BOARD, entity: 'ALL' },
      { uid: 'emp-admin', dept: BOARD, role: 'SUPREME_ADMIN', entity: 'ALL', token: { admin: true } },
      { uid: 'emp-stale-finance', dept: SALES, token: { departmentCode: FINANCE } },
      { uid: 'emp-stale-hr', dept: SALES, token: { departmentCode: HR } },
      { uid: 'emp-sales', dept: SALES },
      { uid: 'emp-locked', dept: HR, status: 'LOCKED', token: { departmentCode: HR } },
      { uid: 'emp-unverified', dept: HR, verified: false },
      { uid: 'emp-customer', dept: HR, accountKind: 'CUSTOMER' },
      { uid: 'emp-legacy-hr', dept: HR, linked: true },
      { uid: 'emp-legacy-stale', dept: SALES, linked: true, token: { departmentCode: HR } },
      { uid: 'emp-conflicting', dept: HR, status: 'LOCKED', alternate: true },
      { uid: 'emp-stale-admin', dept: SALES, token: { admin: true } },
      { uid: 'emp-locked-admin', dept: BOARD, role: 'SUPREME_ADMIN', status: 'LOCKED', token: { admin: true }, adminRow: true },
      { uid: 'emp-missing-link', dept: SALES, missing: true, brokenLink: true, token: { departmentCode: HR } },
      { uid: 'emp-no-profile', dept: SALES, missing: true, token: { departmentCode: HR } }
    ];
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      for (const actor of actors) {
        if (actor.adminRow) await setDoc(doc(db, 'admins', actor.uid), { testOnly: true });
        if (actor.brokenLink) await setDoc(doc(db, 'erp_user_by_email', `${actor.uid}@qa.invalid`), { profileId: 'missing-profile' });
        if (actor.missing) continue;
        const profileId = actor.linked ? `usr-${actor.uid}` : actor.uid;
        await setDoc(doc(db, 'erp_users', profileId), { id: profileId, email: `${actor.uid}@qa.invalid`, fullName: 'QA synthetic', role: actor.role ?? 'STAFF', departmentCode: actor.dept, status: actor.status ?? 'ACTIVE', entity: actor.entity ?? 'MIG', accountKind: actor.accountKind ?? 'STAFF' });
        if (actor.linked || actor.alternate) {
          const linkedId = actor.alternate ? `usr-${actor.uid}` : profileId;
          if (actor.alternate) await setDoc(doc(db, 'erp_users', linkedId), { id: linkedId, role: 'STAFF', departmentCode: HR, entity: 'MIG', status: 'ACTIVE' });
          await setDoc(doc(db, 'erp_user_by_email', `${actor.uid}@qa.invalid`), { profileId: linkedId });
        }
      }
      for (const entity of ['MIG', 'MVN', 'MSG']) await setDoc(doc(db, 'erp_employees', `employee-${entity}`), employee(`employee-${entity}`, entity));
      const { entity: _entity, ...legacy } = employee('employee-legacy');
      await setDoc(doc(db, 'erp_employees', 'employee-legacy'), legacy);
    });
    const dbFor = (uid: string) => {
      const actor = actors.find(a => a.uid === uid)!;
      return env.authenticatedContext(uid, { email: `${uid}@qa.invalid`, email_verified: actor.verified !== false, ...actor.token }).firestore();
    };
    let serial = 0;
    const exercise = async (uid: string, expected: Result['expected'], entity = 'MIG') => {
      const db = dbFor(uid);
      await check(`${uid}: GET ${entity} salary`, expected, () => getDoc(doc(db, 'erp_employees', `employee-${entity}`)));
      await check(`${uid}: LIST ${entity} salaries`, expected, () => getDocs(query(collection(db, 'erp_employees'), where('entity', '==', entity))));
      const id = `created-${++serial}`;
      await check(`${uid}: CREATE ${entity} employee`, expected, () => setDoc(doc(db, 'erp_employees', id), employee(id, entity)));
      await check(`${uid}: UPDATE ${entity} salary`, expected, () => updateDoc(doc(db, 'erp_employees', `employee-${entity}`), { fullName: `Synthetic ${serial}`, baseSalary: 0 }));
    };
    for (const uid of ['emp-stale-finance', 'emp-stale-hr', 'emp-legacy-stale']) await exercise(uid, 'DENY');
    await exercise('emp-stale-admin', 'DENY');
    for (const uid of ['emp-hr', 'emp-finance', 'emp-board', 'emp-admin', 'emp-legacy-hr']) await exercise(uid, 'ALLOW');
    for (const uid of ['emp-sales', 'emp-locked', 'emp-unverified', 'emp-customer', 'emp-conflicting', 'emp-no-profile', 'emp-locked-admin', 'emp-missing-link']) {
      const db = dbFor(uid);
      await check(`${uid}: GET denied without a live authorized actor`, 'DENY', () => getDoc(doc(db, 'erp_employees', 'employee-MIG')));
      const id = `blocked-${++serial}`;
      await check(`${uid}: CREATE denied without a live authorized actor`, 'DENY', () => setDoc(doc(db, 'erp_employees', id), employee(id)));
    }
    await exercise('emp-hr', 'DENY', 'MVN');
    await check('HR cannot transfer employee to another entity', 'DENY', () => updateDoc(doc(dbFor('emp-hr'), 'erp_employees', 'employee-MIG'), { entity: 'MSG' }));
    await check('HR can read legacy employee without entity (MIG default)', 'ALLOW', () => getDoc(doc(dbFor('emp-hr'), 'erp_employees', 'employee-legacy')));
    await check('HR cannot list all entities without filter', 'DENY', () => getDocs(collection(dbFor('emp-hr'), 'erp_employees')));
    await check('Board can list all entities', 'ALLOW', () => getDocs(collection(dbFor('emp-board'), 'erp_employees')));
    await check('Admin can transfer an employee entity', 'ALLOW', () => updateDoc(doc(dbFor('emp-admin'), 'erp_employees', 'employee-MSG'), { entity: 'MVN' }));
    const live = dbFor('emp-hr');
    await check('HR access before persisted role revocation', 'ALLOW', () => getDoc(doc(live, 'erp_employees', 'employee-MIG')));
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), 'erp_users', 'emp-hr'), { departmentCode: SALES }));
    await check('Same HR session denied immediately after persisted role revocation', 'DENY', () => getDoc(doc(live, 'erp_employees', 'employee-MIG')));
  } finally {
    await env.cleanup();
    mkdirSync('qa-test-results', { recursive: true });
    const summary = { total: results.length, pass: results.filter(r => r.result === 'PASS').length, fail: results.filter(r => r.result === 'FAIL').length, error: results.filter(r => r.result === 'ERROR').length };
    writeFileSync('qa-test-results/employee-live-access.json', JSON.stringify({ summary, results }, null, 2));
    console.log(`QA_EMP_SUMMARY|${JSON.stringify(summary)}`);
    if (!results.length || summary.fail || summary.error) process.exitCode = 1;
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
