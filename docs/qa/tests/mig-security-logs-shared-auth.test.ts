/**
 * MIG P0 isolated shared-Firebase-Auth audit/login-log integrity QA.
 * Coverage is UPDATE/DELETE only; the directory READ and signing tests exist
 * in prior PRs. Uses synthetic documents and demo-mig-rules Emulator, never Prod.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';

type Outcome = 'ALLOW' | 'DENY' | 'ERROR';
type Expected = 'ALLOW' | 'DENY';
interface Probe { id: string; description: string; expected: Expected; actual: Outcome; passed: boolean; error?: string }
const probes: Probe[] = [];

async function probe(description: string, expected: Expected, op: () => Promise<unknown>) {
  let actual: Outcome = 'ALLOW';
  let error = '';
  try { await op(); } catch (ex) {
    const e = ex as { code?: string; message?: string };
    error = String(e?.message ?? ex);
    actual = e.code === 'permission-denied' || /PERMISSION_DENIED|missing or insufficient permissions/i.test(error)
      ? 'DENY' : 'ERROR';
  }
  const result: Probe = {
    id: 'SL-' + String(probes.length + 1).padStart(3, '0'), description,
    expected, actual, passed: expected === actual,
    ...(actual === 'ERROR' ? { error: error.slice(0, 500) } : {})
  };
  probes.push(result);
  console.log('MIG_SECURITY_LOG|' + (result.passed ? 'PASS' : actual === 'ERROR' ? 'ERROR' : 'FAIL') +
    '|' + result.id + '|expected=' + expected + '|actual=' + actual + '|' + description);
}

async function run() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') }
  });
  try {
    await env.clearFirestore();
    const as = (uid: string, email: string, token: Record<string, unknown> = {}) =>
      env.authenticatedContext(uid, { email, email_verified: true, ...token }).firestore();
    const foreign = as('log-foreign', 'foreign@other.invalid',
      { app: 'other-app', admin: true, role: 'SUPREME_ADMIN' });
    const foreignRole = as('log-foreign-role', 'foreign-role@other.invalid',
      { app: 'other-app', role: 'SUPREME_ADMIN' });
    const foreignLegacy = as('log-foreign-legacy', 'foreign-legacy@other.invalid',
      { app: 'other-app' });
    const canonical = as('log-canonical-admin', 'admin@mig.invalid',
      { app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN' });
    const mismatch = as('log-mismatch', 'wrong@mig.invalid',
      { app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN' });
    const customer = as('log-customer', 'customer@mig.invalid',
      { app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN' });
    const unverified = as('log-unverified', 'unverified@mig.invalid',
      { app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN',
        email_verified: false });
    const locked = as('log-locked', 'locked@mig.invalid',
      { app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN' });
    const demoted = as('log-demoted', 'demoted@mig.invalid',
      { app: 'mig', migStaff: true, admin: true, role: 'SUPREME_ADMIN' });
    const staff = as('log-staff', 'staff@mig.invalid',
      { app: 'mig', migStaff: true });

    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      const put = async (uid: string, email: string, role = 'STAFF',
                         extras: Record<string, unknown> = {}) =>
        setDoc(doc(db, 'erp_users', uid), {
          id: uid, fullName: 'Synthetic MIG staff', email, entity: 'MIG',
          role, roleCode: role, departmentCode: 'PHONG_KINH_DOANH',
          accountKind: 'STAFF', status: 'ACTIVE', ...extras
        });
      await put('log-canonical-admin', 'admin@mig.invalid', 'SUPREME_ADMIN');
      await put('log-mismatch', 'expected@mig.invalid', 'SUPREME_ADMIN');
      await put('log-customer', 'customer@mig.invalid', 'SUPREME_ADMIN',
        { accountKind: 'CUSTOMER' });
      await put('log-unverified', 'unverified@mig.invalid', 'SUPREME_ADMIN');
      await put('log-locked', 'locked@mig.invalid', 'SUPREME_ADMIN',
        { status: 'LOCKED' });
      await put('log-demoted', 'demoted@mig.invalid', 'STAFF');
      await put('log-staff', 'staff@mig.invalid');
      await setDoc(doc(db, 'admins', 'log-foreign-legacy'),
        { email: 'foreign-legacy@other.invalid' });
    });

    // Separate untouched targets for each probe prevent deleting/reusing a doc
    // from hiding later authorization failures. Seed through admin bypass only.
    const actors: Array<{
      label: string; db: ReturnType<typeof as>; expected: Expected
    }> = [
      { label: 'foreign admin token', db: foreign, expected: 'DENY' },
      { label: 'foreign role-only token', db: foreignRole, expected: 'DENY' },
      { label: 'foreign legacy admins registry', db: foreignLegacy, expected: 'DENY' },
      { label: 'canonical MIG UID admin', db: canonical, expected: 'ALLOW' },
      { label: 'canonical UID but mismatched email', db: mismatch, expected: 'DENY' },
      { label: 'CUSTOMER with stale admin metadata', db: customer, expected: 'DENY' },
      { label: 'unverified MIG admin email', db: unverified, expected: 'DENY' },
      { label: 'LOCKED claimed admin', db: locked, expected: 'DENY' },
      { label: 'demoted staff with stale token admin', db: demoted, expected: 'DENY' },
      { label: 'ordinary MIG staff', db: staff, expected: 'DENY' }
    ];
    for (const [i, a] of actors.entries()) {
      const key = String(i + 1).padStart(2, '0');
      const auditId = 'security-audit-' + key;
      const loginUpdateId = 'security-login-update-' + key;
      const loginDeleteId = 'security-login-delete-' + key;
      await env.withSecurityRulesDisabled(async ctx => {
        const db = ctx.firestore();
        await setDoc(doc(db, 'erp_audit_logs', auditId), {
          id: auditId, actorUid: 'seed-mig-user', entity: 'MIG', summary: 'Synthetic audit',
          targetCode: 'P0-TEST', createdAt: new Date('2026-11-05T00:00:00Z')
        });
        for (const id of [loginUpdateId, loginDeleteId]) {
          await setDoc(doc(db, 'erp_login_logs', id), {
            id, uid: 'seed-mig-user', userName: 'Synthetic original', email: 'seed@mig.invalid',
            entity: 'MIG', timestamp: '2026-11-05T00:00:00Z', status: 'SUCCESS'
          });
        }
      });
      await probe(a.label + ' DELETE immutable security audit record', a.expected,
        () => deleteDoc(doc(a.db, 'erp_audit_logs', auditId)));
      await probe(a.label + ' UPDATE login history fields', a.expected,
        () => updateDoc(doc(a.db, 'erp_login_logs', loginUpdateId),
          { userName: 'Changed by ' + a.label }));
      await probe(a.label + ' DELETE login history record', a.expected,
        () => deleteDoc(doc(a.db, 'erp_login_logs', loginDeleteId)));
    }

    // Independent safety regression: even MIG admin cannot rewrite old audit.
    const existingAuditId = 'security-audit-01';
    await probe('canonical MIG admin UPDATE existing audit log is always denied',
      'DENY', () => updateDoc(doc(canonical, 'erp_audit_logs', existingAuditId),
        { summary: 'Retrospective rewrite forbidden' }));

    const failed = probes.filter(p => !p.passed && p.actual !== 'ERROR').length;
    const errors = probes.filter(p => p.actual === 'ERROR').length;
    const summary = {
      scope: 'security log WRITE only; demo Firestore Emulator, synthetic records',
      total: probes.length, passed: probes.length - failed - errors, failed, errors, probes
    };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync('qa-test-results/mig-security-logs-shared-auth.json',
      JSON.stringify(summary, null, 2) + '\n');
    console.log('MIG_SECURITY_LOG_SUMMARY|total=' + summary.total +
      '|passed=' + summary.passed + '|failed=' + failed + '|errors=' + errors);
    if (failed || errors) process.exitCode = 1;
  } finally { await env.cleanup(); }
}
run().catch(e => { console.error('MIG_SECURITY_LOG_FATAL', e); process.exitCode = 1; });
