/**
 * MIG P0 shared-Firebase-Auth user-directory security.
 * Synthetic Firestore Emulator: no Production writes.
 * Regresses erp_users + erp_user_by_email only, stacked on PR #64.
 * Test file intentionally committed BEFORE the narrow Rules patch for RED evidence.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

type Outcome = 'ALLOW' | 'DENY' | 'ERROR';
type Probe = { id: string; name: string; expected: 'ALLOW' | 'DENY'; actual: Outcome; passed: boolean; detail?: string };
const probes: Probe[] = [];
let seq = 0;
async function probe(name: string, expected: 'ALLOW' | 'DENY', op: () => Promise<unknown>) {
  let actual: Outcome = 'ALLOW';
  let detail = '';
  try { await op(); } catch (err) {
    const e = err as { code?: string; message?: string };
    const msg = String(e?.message ?? err);
    actual = e?.code === 'permission-denied' || /PERMISSION_DENIED|missing or insufficient permissions/i.test(msg)
      ? 'DENY' : 'ERROR';
    if (actual === 'ERROR') detail = msg.slice(0, 350);
  }
  const id = 'UD-' + String(++seq).padStart(3, '0');
  const passed = actual === expected;
  probes.push({ id, name, expected, actual, passed, ...(detail ? { detail } : {}) });
  console.log('MIG_USER_DIR|' + (passed ? 'PASS' : actual === 'ERROR' ? 'ERROR' : 'FAIL') +
    '|' + id + '|expected=' + expected + '|actual=' + actual + '|' + name);
}
async function run() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') }
  });
  try {
    await env.clearFirestore();
    const auth = (uid: string, email: string, claims: Record<string, unknown> = {}) =>
      env.authenticatedContext(uid, {
        email, email_verified: true, ...claims
      }).firestore();
    const other = auth('qa-foreign-user-admin', 'external@other.invalid', {
      app: 'other', migStaff: false, admin: true, role: 'SUPREME_ADMIN'
    });
    const legacy = auth('qa-foreign-user-legacy', 'legacy@other.invalid', {
      app: 'other', migStaff: false
    });
    const migAdmin = auth('qa-mig-user-admin', 'mig-admin@mig.invalid', {
      app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const demoted = auth('qa-mig-user-demoted', 'demoted@mig.invalid', {
      app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const locked = auth('qa-mig-user-locked', 'locked@mig.invalid', {
      app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const customer = auth('qa-mig-user-customer', 'customer@mig.invalid', {
      app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const wrongEmail = auth('qa-mig-user-wrong-email', 'not-profile@mig.invalid', {
      app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const unverified = auth('qa-mig-user-unverified', 'unverified@mig.invalid', {
      app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN',
      email_verified: false
    });
    const staff = auth('qa-mig-user-staff', 'staff@mig.invalid', {
      app: 'mig', migStaff: true
    });
    type FireDB = ReturnType<typeof auth>;
    const profile = (id: string, email: string, role = 'STAFF', extras: Record<string, unknown> = {}) => ({
      id, fullName: 'Synthetic MIG employee', email,
      role, roleCode: role, status: 'ACTIVE', accountKind: 'STAFF',
      departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MIG',
      customSubsystems: [], ...extras
    });
    const pd = (db: FireDB, key: string) => doc(db, 'erp_users', key);
    const ed = (db: FireDB, email: string) => doc(db, 'erp_user_by_email', email);
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(pd(db, 'qa-mig-user-admin'), profile('qa-mig-user-admin', 'mig-admin@mig.invalid', 'SUPREME_ADMIN'));
      await setDoc(pd(db, 'qa-mig-user-demoted'), profile('qa-mig-user-demoted', 'demoted@mig.invalid'));
      await setDoc(pd(db, 'qa-mig-user-locked'), profile('qa-mig-user-locked', 'locked@mig.invalid', 'SUPREME_ADMIN', { status: 'LOCKED' }));
      await setDoc(pd(db, 'qa-mig-user-customer'), profile('qa-mig-user-customer', 'customer@mig.invalid', 'SUPREME_ADMIN', { accountKind: 'CUSTOMER' }));
      await setDoc(pd(db, 'qa-mig-user-wrong-email'), profile('qa-mig-user-wrong-email', 'expected@mig.invalid', 'SUPREME_ADMIN'));
      await setDoc(pd(db, 'qa-mig-user-unverified'), profile('qa-mig-user-unverified', 'unverified@mig.invalid', 'SUPREME_ADMIN'));
      await setDoc(pd(db, 'qa-mig-user-staff'), profile('qa-mig-user-staff', 'staff@mig.invalid'));
      await setDoc(doc(db, 'admins', 'qa-foreign-user-legacy'), { email: 'legacy@other.invalid' });
      await setDoc(doc(db, 'erp_departments', 'qa-escalation-department'), {
        id: 'qa-escalation-department', code: 'PHONG_QA_QC', name: 'Synthetic department', allowedSubsystems: []
      });
      // The index can be written only if its referenced profile exists and email matches.
      for (const key of ['existing', 'delete', 'admin-edit', 'admin-delete', 'admin-create', 'foreign-create', 'legacy-create']) {
        const id = 'qa-dir-' + key;
        await setDoc(pd(db, id), profile(id, key + '@mig.invalid'));
      }
      await setDoc(ed(db, 'existing@mig.invalid'), { profileId: 'qa-dir-existing' });
      await setDoc(ed(db, 'delete@mig.invalid'), { profileId: 'qa-dir-delete' });
      await setDoc(ed(db, 'admin-edit@mig.invalid'), { profileId: 'qa-dir-admin-edit' });
      await setDoc(ed(db, 'admin-delete@mig.invalid'), { profileId: 'qa-dir-admin-delete' });
      for (const key of ['foreign-edit', 'foreign-delete', 'legacy-edit', 'legacy-delete', 'admin-edit', 'admin-delete']) {
        const id = 'qa-profile-' + key;
        await setDoc(pd(db, id), profile(id, key + '@mig.invalid'));
      }
    });

    // P0 profile writes: if foreign token can create its OWN matching admin
    // UID profile, it becomes a canonical MIG admin in PR #64's guard.
    await probe('Foreign app admin cannot CREATE its own SUPREME_ADMIN erp_users UID', 'DENY',
      () => setDoc(pd(other, 'qa-foreign-user-admin'),
        profile('qa-foreign-user-admin', 'external@other.invalid', 'SUPREME_ADMIN')));
    await probe('After attempted self-enrollment foreign admin cannot WRITE PR64 department ACL', 'DENY',
      () => updateDoc(doc(other, 'erp_departments', 'qa-escalation-department'), {
        allowedSubsystems: ['15_TAI_CHINH']
      }));
    await probe('Foreign app admin cannot UPDATE another employee role', 'DENY',
      () => updateDoc(pd(other, 'qa-profile-foreign-edit'), { role: 'SUPREME_ADMIN', roleCode: 'SUPREME_ADMIN' }));
    await probe('Foreign app admin cannot DELETE employee profile', 'DENY',
      () => deleteDoc(pd(other, 'qa-profile-foreign-delete')));
    await probe('Foreign legacy admins record cannot CREATE employee', 'DENY',
      () => setDoc(pd(legacy, 'qa-profile-legacy-create'),
        profile('qa-profile-legacy-create', 'legacy-create@mig.invalid')));
    await probe('Foreign legacy admins record cannot UPDATE employee role', 'DENY',
      () => updateDoc(pd(legacy, 'qa-profile-legacy-edit'), { role: 'SUPREME_ADMIN' }));
    await probe('Foreign legacy admins record cannot DELETE employee', 'DENY',
      () => deleteDoc(pd(legacy, 'qa-profile-legacy-delete')));

    await probe('Persisted demoted admin cannot UPDATE employee', 'DENY',
      () => updateDoc(pd(demoted, 'qa-profile-foreign-edit'), { role: 'SUPREME_ADMIN' }));
    await probe('LOCKED admin cannot UPDATE employee', 'DENY',
      () => updateDoc(pd(locked, 'qa-profile-foreign-edit'), { role: 'SUPREME_ADMIN' }));
    await probe('CUSTOMER with stale SUPREME_ADMIN token cannot UPDATE', 'DENY',
      () => updateDoc(pd(customer, 'qa-profile-foreign-edit'), { role: 'SUPREME_ADMIN' }));
    await probe('Admin UID profile email mismatch cannot UPDATE employee', 'DENY',
      () => updateDoc(pd(wrongEmail, 'qa-profile-foreign-edit'), { role: 'SUPREME_ADMIN' }));
    await probe('Unverified email cannot UPDATE employee', 'DENY',
      () => updateDoc(pd(unverified, 'qa-profile-foreign-edit'), { role: 'SUPREME_ADMIN' }));

    await probe('Verified canonical MIG admin can CREATE employee', 'ALLOW',
      () => setDoc(pd(migAdmin, 'qa-admin-created'), profile('qa-admin-created', 'created@mig.invalid')));
    await probe('Verified canonical MIG admin can UPDATE employee', 'ALLOW',
      () => updateDoc(pd(migAdmin, 'qa-profile-admin-edit'), { fullName: 'Approved employee' }));
    await probe('Verified canonical MIG admin can DELETE employee', 'ALLOW',
      () => deleteDoc(pd(migAdmin, 'qa-profile-admin-delete')));
    await probe('Normal MIG staff can change own fullName without changing privileges', 'ALLOW',
      () => updateDoc(pd(staff, 'qa-mig-user-staff'), { fullName: 'Safe profile edit' }));
    await probe('Normal MIG staff cannot change own SUPREME_ADMIN role', 'DENY',
      () => updateDoc(pd(staff, 'qa-mig-user-staff'), { role: 'SUPREME_ADMIN', roleCode: 'SUPREME_ADMIN' }));

    // P0 email->legacy user profile index: forged delete or retargeting can
    // corrupt legacy profile lookup even while erp_users CRUD is fixed.
    await probe('Foreign app admin cannot CREATE validated user email index', 'DENY',
      () => setDoc(ed(other, 'foreign-create@mig.invalid'), { profileId: 'qa-dir-foreign-create' }));
    await probe('Foreign app admin cannot UPDATE user email index', 'DENY',
      () => updateDoc(ed(other, 'existing@mig.invalid'), { profileId: 'qa-dir-existing' }));
    await probe('Foreign app admin cannot DELETE user email index', 'DENY',
      () => deleteDoc(ed(other, 'delete@mig.invalid')));
    await probe('Foreign legacy admins UID cannot CREATE user email index', 'DENY',
      () => setDoc(ed(legacy, 'legacy-create@mig.invalid'), { profileId: 'qa-dir-legacy-create' }));
    await probe('Foreign legacy admins UID cannot UPDATE user email index', 'DENY',
      () => updateDoc(ed(legacy, 'existing@mig.invalid'), { profileId: 'qa-dir-existing' }));
    await probe('Foreign legacy admins UID cannot DELETE user email index', 'DENY',
      () => deleteDoc(ed(legacy, 'delete@mig.invalid')));

    await probe('Canonical MIG admin can CREATE validated user email index', 'ALLOW',
      () => setDoc(ed(migAdmin, 'admin-edit@mig.invalid'), { profileId: 'qa-dir-admin-edit' }));
    await probe('Canonical MIG admin can UPDATE validated user email index', 'ALLOW',
      () => updateDoc(ed(migAdmin, 'admin-edit@mig.invalid'), { profileId: 'qa-dir-admin-edit' }));
    await probe('Canonical MIG admin can DELETE user email index', 'ALLOW',
      () => deleteDoc(ed(migAdmin, 'admin-delete@mig.invalid')));
    await probe('Normal MIG staff cannot DELETE user index', 'DENY',
      () => deleteDoc(ed(staff, 'existing@mig.invalid')));
    await probe('Demoted MIG admin cannot UPDATE user index', 'DENY',
      () => updateDoc(ed(demoted, 'existing@mig.invalid'), { profileId: 'qa-dir-existing' }));
    await probe('LOCKED MIG admin cannot DELETE user index', 'DENY',
      () => deleteDoc(ed(locked, 'delete@mig.invalid')));
    await probe('CUSTOMER with stale admin token cannot DELETE user index', 'DENY',
      () => deleteDoc(ed(customer, 'delete@mig.invalid')));
    await probe('Wrong-email admin profile cannot DELETE user index', 'DENY',
      () => deleteDoc(ed(wrongEmail, 'delete@mig.invalid')));
    await probe('Unverified admin cannot DELETE user index', 'DENY',
      () => deleteDoc(ed(unverified, 'delete@mig.invalid')));
    await probe('Verified employee can GET only own email index', 'ALLOW',
      () => getDoc(ed(staff, 'staff@mig.invalid')));
    await probe('Verified employee cannot GET another email index', 'DENY',
      () => getDoc(ed(staff, 'existing@mig.invalid')));

    const result = {
      project: 'demo-mig-rules', scope: 'synthetic emulator; NO production',
      target: 'erp_users and erp_user_by_email; foreign shared-Auth admin',
      passed: probes.filter(p => p.passed).length,
      failed: probes.filter(p => !p.passed && p.actual !== 'ERROR').length,
      errors: probes.filter(p => p.actual === 'ERROR').length,
      total: probes.length, probes
    };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync('qa-test-results/mig-user-directory-shared-auth.json', JSON.stringify(result, null, 2) + '\n');
    console.log('MIG_USER_DIR_SUMMARY|total=' + result.total + '|passed=' + result.passed +
      '|failed=' + result.failed + '|errors=' + result.errors);
    if (result.failed || result.errors) process.exitCode = 1;
  } finally { await env.cleanup(); }
}
run().catch(e => { console.error('MIG_USER_DIR_FATAL', e); process.exitCode = 1; });
