/**
 * MIG: independent P0 READ-only user-directory / email-index QA.
 * NEW scope vs PR #65: GET/LIST; no CREATE/UPDATE/DELETE probes.
 * Synthetic project demo-mig-rules. RED-first before narrow READ Rules change.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';

type Outcome = 'ALLOW' | 'DENY' | 'ERROR';
interface Probe { id: string; description: string; expected: 'ALLOW' | 'DENY'; actual: Outcome; passed: boolean; error?: string }
const probes: Probe[] = [];
async function probe(description: string, expected: 'ALLOW' | 'DENY', op: () => Promise<unknown>) {
  let actual: Outcome = 'ALLOW';
  let error = '';
  try { await op(); } catch (e) {
    const x = e as { code?: string; message?: string };
    error = String(x?.message ?? e);
    actual = x.code === 'permission-denied' || /PERMISSION_DENIED|missing or insufficient permissions/i.test(error)
      ? 'DENY' : 'ERROR';
  }
  const p: Probe = { id: 'DR-' + String(probes.length + 1).padStart(3, '0'), description, expected,
    actual, passed: expected === actual, ...(actual === 'ERROR' ? { error: error.slice(0, 400) } : {}) };
  probes.push(p);
  console.log('MIG_DIR_READ|' + (p.passed ? 'PASS' : actual === 'ERROR' ? 'ERROR' : 'FAIL') +
    '|' + p.id + '|expected=' + expected + '|actual=' + actual + '|' + description);
}
async function run() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') }
  });
  try {
    await env.clearFirestore();
    const auth = (uid: string, email: string, token: Record<string, unknown> = {}) =>
      env.authenticatedContext(uid, { email, email_verified: true, ...token }).firestore();
    const foreign = auth('read-foreign-admin', 'foreign@other.invalid',
      { app: 'unrelated', admin: true, role: 'SUPREME_ADMIN' });
    const foreignLegacy = auth('read-legacy-admin', 'foreign-legacy@other.invalid',
      { app: 'unrelated' });
    const foreignRole = auth('read-foreign-role', 'foreign-role@other.invalid',
      { role: 'SUPREME_ADMIN', app: 'unrelated' });
    const admin = auth('read-mig-admin', 'admin@mig.invalid',
      { app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN' });
    const staff = auth('read-mig-staff', 'staff@mig.invalid',
      { app: 'mig', migStaff: true });
    const mvn = auth('read-mvn-staff', 'mvn@mig.invalid', { app: 'mig', migStaff: true });
    const legacyStaff = auth('read-auth-legacy', 'linked@mig.invalid',
      { app: 'mig', migStaff: true });
    const demoted = auth('read-mig-demoted', 'demoted@mig.invalid',
      { app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN' });
    const mismatch = auth('read-mig-mismatch', 'different@mig.invalid',
      { app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN' });
    const customer = auth('read-mig-customer', 'customer@mig.invalid',
      { app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN' });
    const locked = auth('read-mig-locked', 'locked@mig.invalid',
      { app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN' });
    const unverified = auth('read-mig-unverified', 'unverified@mig.invalid',
      { app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN', email_verified: false });
    const profile = (uid: string, email: string, entity: string, role='STAFF', extras: Record<string, unknown>={}) => ({
      id: uid, fullName: 'Synthetic MIG staff', email, entity,
      role, roleCode: role, departmentCode: 'PHONG_KINH_DOANH',
      status: 'ACTIVE', accountKind: 'STAFF', customSubsystems: [], ...extras
    });
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      const put = async (uid:string,email:string,entity:string,role='STAFF',extras:Record<string,unknown>={}) =>
        setDoc(doc(db, 'erp_users', uid), profile(uid, email, entity, role, extras));
      await put('read-mig-admin', 'admin@mig.invalid', 'MIG', 'SUPREME_ADMIN');
      await put('read-mig-staff', 'staff@mig.invalid', 'MIG');
      await put('read-mvn-staff', 'mvn@mig.invalid', 'MVN');
      await put('read-auth-legacy-profile', 'linked@mig.invalid', 'MIG');
      await put('read-mig-demoted', 'demoted@mig.invalid', 'MIG');
      await put('read-mig-mismatch', 'expected@mig.invalid', 'MIG', 'SUPREME_ADMIN');
      await put('read-mig-customer', 'customer@mig.invalid', 'MIG', 'SUPREME_ADMIN', { accountKind: 'CUSTOMER' });
      await put('read-mig-locked', 'locked@mig.invalid', 'MIG', 'SUPREME_ADMIN', { status: 'LOCKED' });
      await put('read-mig-unverified', 'unverified@mig.invalid', 'MIG', 'SUPREME_ADMIN');
      await put('read-mig-colleague', 'colleague@mig.invalid', 'MIG');
      await put('read-mvn-colleague', 'colleague@mvn.invalid', 'MVN');
      await setDoc(doc(db, 'admins', 'read-legacy-admin'), { email: 'foreign-legacy@other.invalid' });
      await setDoc(doc(db, 'erp_user_by_email', 'staff@mig.invalid'), { profileId: 'read-mig-staff' });
      await setDoc(doc(db, 'erp_user_by_email', 'admin@mig.invalid'), { profileId: 'read-mig-admin' });
      await setDoc(doc(db, 'erp_user_by_email', 'linked@mig.invalid'), { profileId: 'read-auth-legacy-profile' });
    });
    const getUser = (db: ReturnType<typeof auth>, uid: string) =>
      getDoc(doc(db, 'erp_users', uid));
    const listUsers = (db: ReturnType<typeof auth>) =>
      getDocs(collection(db, 'erp_users'));
    const listEntity = (db: ReturnType<typeof auth>, entity: string) =>
      getDocs(query(collection(db, 'erp_users'), where('entity', '==', entity)));
    const getIndex = (db: ReturnType<typeof auth>, key: string) =>
      getDoc(doc(db, 'erp_user_by_email', key));
    const listIndex = (db: ReturnType<typeof auth>) =>
      getDocs(collection(db, 'erp_user_by_email'));

    // Token admin/legacy index from OTHER Firebase application must not leak MIG staff.
    await probe('Foreign app admin token GET MIG staff profile', 'DENY', () => getUser(foreign,'read-mig-colleague'));
    await probe('Foreign app admin token GET cross entity staff profile', 'DENY', () => getUser(foreign,'read-mvn-colleague'));
    await probe('Foreign app admin token LIST all MIG staff', 'DENY', () => listUsers(foreign));
    await probe('Foreign app admin token LIST MVN employee subset', 'DENY', () => listEntity(foreign,'MVN'));
    await probe('Foreign app admin GET unrelated email index', 'DENY', () => getIndex(foreign,'staff@mig.invalid'));
    await probe('Foreign app admin LIST employee email indexes', 'DENY', () => listIndex(foreign));
    await probe('Foreign SUPREME_ADMIN role token GET staff', 'DENY', () => getUser(foreignRole,'read-mig-colleague'));
    await probe('Foreign SUPREME_ADMIN role token LIST staff', 'DENY', () => listUsers(foreignRole));
    await probe('Legacy other-app admins index GET employee profile', 'DENY', () => getUser(foreignLegacy,'read-mig-colleague'));
    await probe('Legacy other-app admins index LIST employee profile', 'DENY', () => listUsers(foreignLegacy));
    await probe('Legacy other-app admins index GET email index', 'DENY', () => getIndex(foreignLegacy,'staff@mig.invalid'));
    await probe('Legacy other-app admins index LIST email index', 'DENY', () => listIndex(foreignLegacy));

    // Bad/obsolete MIG persisted identities cannot inherit current staff directory grants.
    await probe('Email mismatched claimed admin GET staff profile', 'DENY', () => getUser(mismatch,'read-mvn-colleague'));
    await probe('Email mismatched claimed admin LIST directory', 'DENY', () => listUsers(mismatch));
    await probe('CUSTOMER with leftover staff admin fields GET another staff', 'DENY', () => getUser(customer,'read-mvn-colleague'));
    await probe('CUSTOMER with leftover staff admin fields LIST', 'DENY', () => listUsers(customer));
    await probe('CUSTOMER with leftover admin fields GET other email index', 'DENY', () => getIndex(customer,'staff@mig.invalid'));
    await probe('LOCKED claimed admin LIST directory', 'DENY', () => listUsers(locked));
    await probe('Unverified canonical UID claimed admin GET other profile', 'DENY', () => getUser(unverified,'read-mvn-colleague'));
    await probe('Unverified canonical UID claimed admin LIST email index', 'DENY', () => listIndex(unverified));
    await probe('Demoted admin cannot list cross-entity', 'DENY', () => listEntity(demoted,'MVN'));

    // Positive controls — preserve real staff and legacy linked staff.
    await probe('Canonical MIG admin GET other entity profile', 'ALLOW', () => getUser(admin,'read-mvn-colleague'));
    await probe('Canonical MIG admin LIST all employee entities', 'ALLOW', () => listUsers(admin));
    await probe('Canonical MIG admin GET another employee email index', 'ALLOW', () => getIndex(admin,'staff@mig.invalid'));
    await probe('Canonical MIG admin LIST email indexes', 'ALLOW', () => listIndex(admin));
    await probe('MIG staff GET same-entity colleague', 'ALLOW', () => getUser(staff,'read-mig-colleague'));
    await probe('MIG staff LIST scoped own legal entity', 'ALLOW', () => listEntity(staff,'MIG'));
    await probe('MIG staff cannot GET cross-entity colleague', 'DENY', () => getUser(staff,'read-mvn-colleague'));
    await probe('MIG staff cannot LIST cross-entity employee subset', 'DENY', () => listEntity(staff,'MVN'));
    await probe('MVN staff GET same-entity colleague', 'ALLOW', () => getUser(mvn,'read-mvn-colleague'));
    await probe('MVN staff cannot GET MIG colleague', 'DENY', () => getUser(mvn,'read-mig-colleague'));
    await probe('Legacy email-indexed staff GET own-entity colleague', 'ALLOW', () => getUser(legacyStaff,'read-mig-colleague'));
    await probe('Legacy email-indexed staff cannot GET other-entity colleague', 'DENY', () => getUser(legacyStaff,'read-mvn-colleague'));
    await probe('Staff GET own email index', 'ALLOW', () => getIndex(staff,'staff@mig.invalid'));
    await probe('Staff cannot GET other email index', 'DENY', () => getIndex(staff,'admin@mig.invalid'));
    await probe('Demoted MIG admin may GET same-entity colleague as staff', 'ALLOW', () => getUser(demoted,'read-mig-colleague'));
    await probe('MIG staff GET own UID profile', 'ALLOW', () => getUser(staff,'read-mig-staff'));

    const failed = probes.filter(x=>!x.passed && x.actual !== 'ERROR').length;
    const errors = probes.filter(x=>x.actual === 'ERROR').length;
    const result = { project: 'demo-mig-rules', scope: 'user-directory GET/LIST; synthetic emulator only',
      total: probes.length, passed: probes.length-failed-errors, failed, errors, probes };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync('qa-test-results/mig-directory-read-shared-auth.json', JSON.stringify(result, null, 2) + '\n');
    console.log('MIG_DIR_READ_SUMMARY|total=' + result.total + '|passed=' + result.passed +
      '|failed=' + failed + '|errors=' + errors);
    if (failed || errors) process.exitCode=1;
  } finally { await env.cleanup(); }
}
run().catch(e => { console.error('MIG_DIR_READ_FATAL', e); process.exitCode=1; });
