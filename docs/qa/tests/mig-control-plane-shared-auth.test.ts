/**
 * P0 independent shared-Auth CONTROL PLANE Firestore Rules regression.
 * Synthetic data only. Firebase Emulator project: demo-mig-rules.
 * Proves whether a foreign app admin can mutate MIG's RBAC role/department
 * definitions. This suite is separate from Gap3 Finance/Kho/Payment tests.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';

type Verdict = 'PASS' | 'FAIL' | 'ERROR';
type Probe = {
  id: string; title: string; expected: 'ALLOW' | 'DENY';
  actual: 'ALLOW' | 'DENY' | 'ERROR'; verdict: Verdict; detail?: string;
};
const probes: Probe[] = [];

async function check(
  id: string, title: string, expected: 'ALLOW' | 'DENY',
  action: () => Promise<unknown>
) {
  let actual: Probe['actual'] = 'ALLOW';
  let detail = '';
  try {
    await action();
  } catch (error) {
    const e = error as { code?: string; message?: string };
    const message = String(e.message ?? error);
    actual = e.code === 'permission-denied' ||
      /PERMISSION_DENIED|missing or insufficient permissions/i.test(message)
      ? 'DENY' : 'ERROR';
    if (actual === 'ERROR') detail = message.slice(0, 320);
  }
  const verdict: Verdict = actual === 'ERROR' ? 'ERROR' : actual === expected ? 'PASS' : 'FAIL';
  probes.push({ id, title, expected, actual, verdict, ...(detail ? { detail } : {}) });
  console.log('CONTROL_PLANE|' + verdict + '|' + id + '|expected=' + expected + '|actual=' + actual + '|' + title);
}

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: {
      host: '127.0.0.1', port: 8080,
      rules: readFileSync('firestore.rules', 'utf8')
    }
  });
  try {
    await env.clearFirestore();
    const authed = (
      uid: string, email: string, claims: Record<string, unknown> = {}
    ) => env.authenticatedContext(uid, {
      email, email_verified: true, ...claims
    }).firestore();

    const foreign = authed('qa-foreign-admin', 'outsider@other.invalid', {
      app: 'other', migStaff: false, admin: true, role: 'SUPREME_ADMIN'
    });
    const foreignLegacy = authed('qa-foreign-legacy', 'legacy@other.invalid', {
      app: 'other', migStaff: false
    });
    const good = authed('qa-admin', 'admin@mig.qa.invalid', {
      app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const demoted = authed('qa-demoted', 'demoted@mig.qa.invalid', {
      app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const locked = authed('qa-locked', 'locked@mig.qa.invalid', {
      app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const wrongEmail = authed('qa-wrong-email', 'other@mig.qa.invalid', {
      app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const customer = authed('qa-customer', 'cust@mig.qa.invalid', {
      app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN'
    });
    const unverified = authed('qa-unverified', 'unverified@mig.qa.invalid', {
      app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN', email_verified: false
    });
    const staff = authed('qa-staff', 'staff@mig.qa.invalid', {
      app: 'mig', migStaff: true
    });

    await env.withSecurityRulesDisabled(async setup => {
      const db = setup.firestore();
      const profile = async (
        uid: string, email: string, role: string,
        status = 'ACTIVE', accountKind = 'STAFF'
      ) => setDoc(doc(db, 'erp_users', uid), {
        id: uid, email, role, roleCode: role, status, accountKind,
        departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'MIG',
        customSubsystems: []
      });
      await profile('qa-admin', 'admin@mig.qa.invalid', 'SUPREME_ADMIN');
      await profile('qa-demoted', 'demoted@mig.qa.invalid', 'STAFF');
      await profile('qa-locked', 'locked@mig.qa.invalid', 'SUPREME_ADMIN', 'LOCKED');
      await profile('qa-wrong-email', 'expected@mig.qa.invalid', 'SUPREME_ADMIN');
      await profile('qa-customer', 'cust@mig.qa.invalid', 'SUPREME_ADMIN', 'ACTIVE', 'CUSTOMER');
      await profile('qa-unverified', 'unverified@mig.qa.invalid', 'SUPREME_ADMIN');
      await profile('qa-staff', 'staff@mig.qa.invalid', 'STAFF');
      await setDoc(doc(db, 'admins', 'qa-foreign-legacy'), { email: 'legacy@other.invalid' });
      for (const kind of ['erp_departments', 'erp_roles'] as const) {
        for (const key of ['existing', 'delete', 'canonical-edit', 'canonical-delete']) {
          const id = 'qa-cp-' + kind + '-' + key;
          await setDoc(doc(db, kind, id), {
            id, code: kind === 'erp_departments' ? 'PHONG_QA_QC' : 'STAFF',
            name: 'Synthetic control-plane configuration',
            allowedSubsystems: ['09_KHO_TRUY_XUAT']
          });
        }
      }
    });

    const types = [
      { path: 'erp_departments', name: 'department permission' },
      { path: 'erp_roles', name: 'role definition' }
    ] as const;

    let n = 0;
    const add = (
      title: string, expected: 'ALLOW' | 'DENY', action: () => Promise<unknown>
    ) => check('CP-' + String(++n).padStart(3, '0'), title, expected, action);

    for (const { path, name } of types) {
      const d = (db: ReturnType<typeof authed>, key: string) =>
        doc(db, path, 'qa-cp-' + path + '-' + key);
      const payload = (key: string) => ({
        id: 'qa-cp-' + path + '-' + key,
        code: path === 'erp_departments' ? 'PHONG_QA_QC' : 'STAFF',
        name: 'Synthetic ' + key,
        allowedSubsystems: ['15_TAI_CHINH']
      });

      // WRONG-ALLOW baseline: foreign Auth token or legacy admins registry
      // must never give control over MIG's RBAC configuration.
      await add('Foreign app admin cannot CREATE ' + name, 'DENY',
        () => setDoc(d(foreign, 'foreign-create'), payload('foreign-create')));
      await add('Foreign app admin cannot UPDATE ' + name, 'DENY',
        () => updateDoc(d(foreign, 'existing'), { name: 'Forged by foreign app' }));
      await add('Foreign app admin cannot DELETE ' + name, 'DENY',
        () => deleteDoc(d(foreign, 'delete')));

      await add('Foreign legacy /admins UID cannot CREATE ' + name, 'DENY',
        () => setDoc(d(foreignLegacy, 'legacy-create'), payload('legacy-create')));
      await add('Foreign legacy /admins UID cannot UPDATE ' + name, 'DENY',
        () => updateDoc(d(foreignLegacy, 'existing'), { name: 'Forged via legacy' }));
      await add('Foreign legacy /admins UID cannot DELETE ' + name, 'DENY',
        () => deleteDoc(d(foreignLegacy, 'delete')));

      // Legitimate MIG administrator controls must stay enabled.
      await add('Canonical MIG admin can CREATE ' + name, 'ALLOW',
        () => setDoc(d(good, 'canonical-create'), payload('canonical-create')));
      await add('Canonical MIG admin can UPDATE ' + name, 'ALLOW',
        () => updateDoc(d(good, 'canonical-edit'), { name: 'Approved by MIG' }));
      await add('Canonical MIG admin can DELETE ' + name, 'ALLOW',
        () => deleteDoc(d(good, 'canonical-delete')));

      await add('Stale-token demoted MIG admin cannot UPDATE ' + name, 'DENY',
        () => updateDoc(d(demoted, 'existing'), { name: 'Escalate after demotion' }));
      await add('LOCKED MIG admin cannot UPDATE ' + name, 'DENY',
        () => updateDoc(d(locked, 'existing'), { name: 'Escalate while locked' }));
      await add('UID profile email mismatch cannot UPDATE ' + name, 'DENY',
        () => updateDoc(d(wrongEmail, 'existing'), { name: 'Escalate with alias' }));
      await add('CUSTOMER with stale admin role cannot UPDATE ' + name, 'DENY',
        () => updateDoc(d(customer, 'existing'), { name: 'Customer escalate' }));
      await add('Unverified email cannot UPDATE ' + name, 'DENY',
        () => updateDoc(d(unverified, 'existing'), { name: 'Unverified escalate' }));

      // The hardening affects WRITE only: existing verified MIG staff may
      // still read reference catalogues with legacy entitlement.
      await add('Verified MIG STAFF can GET ' + name, 'ALLOW',
        () => getDoc(d(staff, 'existing')));
    }

    const report = {
      scope: 'Synthetic Firestore Emulator only; no Production or shared project',
      extends: 'PR #63 Gap3; independent ERP department/role WRITE policy',
      total: probes.length,
      passed: probes.filter(x => x.verdict === 'PASS').length,
      failed: probes.filter(x => x.verdict === 'FAIL').length,
      errors: probes.filter(x => x.verdict === 'ERROR').length,
      probes
    };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync(
      'qa-test-results/mig-control-plane-shared-auth.json',
      JSON.stringify(report, null, 2) + '\n'
    );
    console.log('CONTROL_PLANE_SUMMARY|total=' + report.total +
      '|passed=' + report.passed + '|failed=' + report.failed + '|errors=' + report.errors);
    if (report.failed || report.errors) process.exitCode = 1;
  } finally {
    await env.cleanup();
  }
}
main().catch(e => {
  console.error('CONTROL_PLANE_FATAL', e);
  process.exitCode = 1;
});
