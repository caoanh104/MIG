/**
 * MIG P0 independent payment-request CREATE/UPDATE authorization probes.
 * DELETE is covered by PR #70. All data synthetic: demo Firestore Emulator.
 * A Rules expression ERROR is never counted as a successful DENY.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

type Expected = 'ALLOW' | 'DENY';
type Actual = Expected | 'ERROR';
type Probe = { id: string; op: string; actor: string; target: string;
  expected: Expected; actual: Actual; passed: boolean; detail?: string };
const probes: Probe[] = [];

async function probe(op: string, actor: string, target: string, expected: Expected,
  operation: () => Promise<unknown>) {
  let actual: Actual = 'ALLOW';
  let detail = '';
  try { await operation(); } catch (e) {
    const err = e as { code?: string; message?: string };
    const message = String(err?.message ?? e);
    actual = err?.code === 'permission-denied' ||
      /PERMISSION_DENIED|missing or insufficient permissions/i.test(message) ? 'DENY' : 'ERROR';
    if (actual === 'ERROR') detail = message.slice(0, 280);
  }
  const id = 'PW-' + String(probes.length + 1).padStart(3, '0');
  const passed = expected === actual;
  probes.push({ id, op, actor, target, expected, actual, passed, ...(detail ? { detail } : {}) });
  console.log('MIG_PAYMENT_REQUEST_WRITE|' +
    (passed ? 'PASS' : actual === 'ERROR' ? 'ERROR' : 'FAIL') +
    '|' + id + '|op=' + op + '|actor=' + actor + '|target=' + target +
    '|expected=' + expected + '|actual=' + actual +
    (detail ? '|detail=' + detail : ''));
}

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') }
  });
  try {
    await env.clearFirestore();
    const auth = (uid: string, email: string, claims: Record<string, unknown> = {}) =>
      env.authenticatedContext(uid, { email, email_verified: true, ...claims }).firestore();
    const actors = {
      foreignAdmin: auth('pw-foreign-admin', 'foreign@unrelated.invalid',
        { admin: true, role: 'SUPREME_ADMIN' }),
      foreignRole: auth('pw-foreign-role', 'role@unrelated.invalid', { role: 'SUPREME_ADMIN' }),
      foreignRegistry: auth('pw-foreign-registry', 'registry@unrelated.invalid'),
      noProfileStaff: auth('pw-no-profile', 'external@unrelated.invalid', { role: 'STAFF' }),
      uidMismatch: auth('pw-uid-mismatch', 'real@mig.invalid',
        { admin: true, role: 'SUPREME_ADMIN' }),
      staleCustomer: auth('pw-customer', 'customer@mig.invalid',
        { admin: true, role: 'SUPREME_ADMIN' }),
      unverified: auth('pw-unverified', 'unverified@mig.invalid',
        { email_verified: false, admin: true, role: 'SUPREME_ADMIN' }),
      locked: auth('pw-locked', 'locked@mig.invalid',
        { admin: true, role: 'SUPREME_ADMIN' }),
      canonicalAdmin: auth('pw-admin', 'admin@mig.invalid',
        { admin: true, role: 'SUPREME_ADMIN' }),
      staffMig: auth('pw-staff-mig', 'staff@mig.invalid', { role: 'STAFF' }),
      staffMvn: auth('pw-staff-mvn', 'mvn@mig.invalid', { role: 'STAFF' }),
      demotedMvn: auth('pw-demoted', 'demoted@mig.invalid',
        { admin: true, role: 'SUPREME_ADMIN' }),
      legacyMig: auth('pw-legacy-mig', 'legacy@mig.invalid', { role: 'STAFF' }),
      foreignLinkedMvn: auth('pw-foreign-linked', 'linked@unrelated.invalid',
        { admin: true, role: 'SUPREME_ADMIN' })
    };
    const profile = (uid: string, email: string, role: string,
      extra: Record<string, unknown> = {}) => ({
      id: uid, fullName: 'Synthetic QA', email, role, roleCode: role, status: 'ACTIVE',
      accountKind: 'STAFF', entity: 'MIG', departmentCode: 'PHONG_KINH_DOANH',
      customSubsystems: [], ...extra
    });
    // Setup is privileged *only on a local test emulator*. No production Firebase access.
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      for (const [uid, email, role, extra] of [
        ['pw-uid-mismatch', 'different@mig.invalid', 'SUPREME_ADMIN', {}],
        ['pw-customer', 'customer@mig.invalid', 'SUPREME_ADMIN', { accountKind: 'CUSTOMER' }],
        ['pw-unverified', 'unverified@mig.invalid', 'SUPREME_ADMIN', {}],
        ['pw-locked', 'locked@mig.invalid', 'SUPREME_ADMIN', { status: 'LOCKED' }],
        ['pw-admin', 'admin@mig.invalid', 'SUPREME_ADMIN', {}],
        ['pw-staff-mig', 'staff@mig.invalid', 'STAFF', {}],
        ['pw-staff-mvn', 'mvn@mig.invalid', 'STAFF', { entity: 'MVN' }],
        ['pw-demoted', 'demoted@mig.invalid', 'STAFF', { entity: 'MVN' }],
        ['usr-pw-legacy', 'legacy@mig.invalid', 'STAFF', {}],
        ['usr-pw-linked', 'linked@unrelated.invalid', 'STAFF', { entity: 'MVN' }]
      ] as Array<[string, string, string, Record<string, unknown>]>) {
        await setDoc(doc(db, 'erp_users', uid), profile(uid, email, role, extra));
      }
      await setDoc(doc(db, 'erp_user_by_email', 'legacy@mig.invalid'),
        { email: 'legacy@mig.invalid', profileId: 'usr-pw-legacy' });
      await setDoc(doc(db, 'erp_user_by_email', 'linked@unrelated.invalid'),
        { email: 'linked@unrelated.invalid', profileId: 'usr-pw-linked' });
      await setDoc(doc(db, 'admins', 'pw-foreign-registry'),
        { email: 'registry@unrelated.invalid' });
      // Dedicated update fixture per actor prevents test order from changing results.
      let n = 0;
      for (const key of Object.keys(actors)) {
        await setDoc(doc(db, 'erp_payment_requests', 'pw-existing-' + n), {
          id: 'pw-existing-' + n, entity: 'MIG', code: 'PAY-' + n,
          requestedAmount: 100, status: 'PENDING', title: 'Synthetic'
        });
        n++;
      }
      for (const [id, entity] of [['pw-existing-mvn','MVN'], ['pw-existing-admin','MVN']]) {
        await setDoc(doc(db, 'erp_payment_requests', id), {
          id, entity, code: id, requestedAmount: 100, status: 'PENDING'
        });
      }
    });

    const cases: Array<[keyof typeof actors, Expected]> = [
      ['foreignAdmin', 'DENY'],
      ['foreignRole', 'DENY'],
      ['foreignRegistry', 'DENY'],
      ['noProfileStaff', 'DENY'],
      ['uidMismatch', 'DENY'],
      ['staleCustomer', 'DENY'],
      ['unverified', 'DENY'],
      ['locked', 'DENY'],
      ['canonicalAdmin', 'ALLOW'],
      ['staffMig', 'ALLOW'],
      ['staffMvn', 'DENY'],
      ['demotedMvn', 'DENY'],
      ['legacyMig', 'ALLOW'],
      ['foreignLinkedMvn', 'DENY']
    ];
    for (const [key, expected] of cases) {
      const id = 'pw-create-' + key;
      await probe('CREATE', key, 'MIG', expected,
        () => setDoc(doc(actors[key], 'erp_payment_requests', id),
          { id, entity: 'MIG', code: 'QA-' + key, requestedAmount: 100, status: 'PENDING' }));
    }
    let index = 0;
    for (const [key, expected] of cases) {
      const id = 'pw-existing-' + index++;
      await probe('UPDATE_AMOUNT', key, 'MIG', expected,
        () => updateDoc(doc(actors[key], 'erp_payment_requests', id), { requestedAmount: 110 }));
    }
    // Distinguish intentional cross-entity denial from legitimate MVN staff writes.
    await probe('CREATE', 'staffMvn', 'MVN', 'ALLOW', () => {
      const id = 'pw-create-mvn';
      return setDoc(doc(actors.staffMvn, 'erp_payment_requests', id),
        { id, entity: 'MVN', code: 'QA-MVN', requestedAmount: 100, status: 'PENDING' });
    });
    await probe('UPDATE_AMOUNT', 'staffMvn', 'MVN', 'ALLOW',
      () => updateDoc(doc(actors.staffMvn, 'erp_payment_requests', 'pw-existing-mvn'),
        { requestedAmount: 110 }));
    await probe('UPDATE_ENTITY', 'staffMig', 'MIG-to-MVN', 'DENY',
      () => updateDoc(doc(actors.staffMig, 'erp_payment_requests', 'pw-existing-9'),
        { entity: 'MVN' }));
    await probe('UPDATE_ENTITY', 'canonicalAdmin', 'MIG-to-MVN', 'ALLOW',
      () => updateDoc(doc(actors.canonicalAdmin, 'erp_payment_requests', 'pw-existing-8'),
        { entity: 'MVN' }));
    await probe('CREATE', 'canonicalAdmin', 'MVN', 'ALLOW', () => {
      const id = 'pw-admin-cross-entity';
      return setDoc(doc(actors.canonicalAdmin, 'erp_payment_requests', id),
        { id, entity: 'MVN', code: 'QA-MVN-ADMIN', requestedAmount: 50, status: 'PENDING' });
    });
    await probe('UPDATE_AMOUNT', 'canonicalAdmin', 'MVN', 'ALLOW',
      () => updateDoc(doc(actors.canonicalAdmin, 'erp_payment_requests', 'pw-existing-admin'),
        { requestedAmount: 120 }));
    await probe('CREATE_PREAPPROVED', 'staffMig', 'MIG', 'DENY', () => {
      const id = 'pw-preapproved';
      return setDoc(doc(actors.staffMig, 'erp_payment_requests', id),
        { id, entity: 'MIG', code: id, requestedAmount: 100, status: 'APPROVED' });
    });
    const failed = probes.filter(x => !x.passed && x.actual !== 'ERROR').length;
    const errors = probes.filter(x => x.actual === 'ERROR').length;
    const summary = { scope: 'erp_payment_requests CREATE/UPDATE only; synthetic Emulator', total: probes.length,
      passed: probes.length - failed - errors, failed, errors, probes };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync('qa-test-results/mig-payment-request-write.json', JSON.stringify(summary, null, 2) + '\n');
    console.log('MIG_PAYMENT_REQUEST_WRITE_SUMMARY|total=' + summary.total +
      '|passed=' + summary.passed + '|failed=' + failed + '|errors=' + errors);
    if (failed || errors) process.exitCode = 1;
  } finally {
    await env.cleanup();
  }
}
main().catch(e => { console.error('MIG_PAYMENT_REQUEST_WRITE_FATAL', e); process.exitCode = 1; });
