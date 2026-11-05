/**
 * MIG P0 independent payment-request READ: GET/LIST only.
 * CREATE/UPDATE and DELETE were covered in PR #72 and #70, respectively.
 *
 * All data is synthetic and stored in demo-mig-rules Firestore Emulator.
 * A rejected request with a runtime expression error is NOT a successful deny.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';

type Expected = 'ALLOW' | 'DENY';
type Actual = Expected | 'ERROR';
type Probe = { id: string; op: string; collection: string; actor: string;
  expected: Expected; actual: Actual; passed: boolean; detail?: string };
const probes: Probe[] = [];
const collections = ['erp_payment_requests'] as const;

async function probe(op: string, collectionName: string, actor: string, expected: Expected,
  runOperation: () => Promise<unknown>) {
  let actual: Actual = 'ALLOW';
  let detail = '';
  try {
    const value = await runOperation();
    // Authorized LIST is only evidence when it returns the seeded fixture:
    // an empty allowed query must not count as a meaningful positive.
    if (op === 'LIST' && expected === 'ALLOW' &&
        (value === null || typeof value !== 'object' ||
         !('size' in value) || Number((value as { size: unknown }).size) < 1)) {
      actual = 'ERROR';
      detail = 'Authorized list returned no seeded documents';
    }
  } catch (e) {
    const err = e as { code?: string; message?: string };
    const msg = String(err?.message ?? e);
    actual = err?.code === 'permission-denied' ||
      /PERMISSION_DENIED|missing or insufficient permissions/i.test(msg) ? 'DENY' : 'ERROR';
    if (actual === 'ERROR') detail = msg.slice(0, 300);
  }
  const id = 'PRR-' + String(probes.length + 1).padStart(3, '0');
  const passed = actual === expected;
  probes.push({ id, op, collection: collectionName, actor, expected, actual, passed,
    ...(detail ? { detail } : {}) });
  console.log('MIG_PAYMENT_REQUEST_READ|' + (passed ? 'PASS' : actual === 'ERROR' ? 'ERROR' : 'FAIL') +
    '|' + id + '|op=' + op + '|collection=' + collectionName +
    '|actor=' + actor + '|expected=' + expected + '|actual=' + actual +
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
    const actor = {
      foreignAdmin: auth('prr-foreign-admin', 'foreign@unrelated.invalid',
        { admin: true, role: 'SUPREME_ADMIN' }),
      foreignRole: auth('prr-foreign-role', 'role@unrelated.invalid',
        { role: 'SUPREME_ADMIN' }),
      foreignRegistry: auth('prr-foreign-registry', 'registry@unrelated.invalid'),
      uidMismatch: auth('prr-mismatch', 'actual@mig.invalid',
        { role: 'SUPREME_ADMIN', admin: true }),
      customerMetadata: auth('prr-customer', 'customer@mig.invalid',
        { role: 'SUPREME_ADMIN', admin: true }),
      unverified: auth('prr-unverified', 'unverified@mig.invalid',
        { role: 'SUPREME_ADMIN', admin: true, email_verified: false }),
      locked: auth('prr-locked', 'locked@mig.invalid',
        { role: 'SUPREME_ADMIN', admin: true }),
      canonicalAdmin: auth('prr-admin', 'admin@mig.invalid',
        { role: 'SUPREME_ADMIN', admin: true }),
      staffMig: auth('prr-staff-mig', 'staff@mig.invalid', { role: 'STAFF' }),
      staffMvn: auth('prr-staff-mvn', 'mvn@mig.invalid', { role: 'STAFF' }),
      demotedMvn: auth('prr-demoted', 'demoted@mig.invalid',
        { role: 'SUPREME_ADMIN', admin: true }),
      legacyMig: auth('prr-legacy-mig', 'legacy@mig.invalid', { role: 'STAFF' }),
      foreignLinkedMvn: auth('prr-foreign-linked', 'linked@unrelated.invalid',
        { role: 'SUPREME_ADMIN', admin: true }),
      portalOwn: auth('prr-portal-own', 'portal-owner@customer.invalid'),
      portalOther: auth('prr-portal-other', 'portal-other@customer.invalid')
    };
    const profile = (uid: string, email: string, role: string,
      options: Record<string, unknown> = {}) => ({
      id: uid, fullName: 'Synthetic', email, role, roleCode: role,
      status: 'ACTIVE', accountKind: 'STAFF', entity: 'MIG',
      departmentCode: 'PHONG_KINH_DOANH', customSubsystems: [], ...options
    });
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      for (const [uid, email, role, extra] of [
        ['prr-mismatch', 'different@mig.invalid', 'SUPREME_ADMIN', {}],
        ['prr-customer', 'customer@mig.invalid', 'SUPREME_ADMIN', { accountKind: 'CUSTOMER' }],
        ['prr-unverified', 'unverified@mig.invalid', 'SUPREME_ADMIN', {}],
        ['prr-locked', 'locked@mig.invalid', 'SUPREME_ADMIN', { status: 'LOCKED' }],
        ['prr-admin', 'admin@mig.invalid', 'SUPREME_ADMIN', {}],
        ['prr-staff-mig', 'staff@mig.invalid', 'STAFF', {}],
        ['prr-staff-mvn', 'mvn@mig.invalid', 'STAFF', { entity: 'MVN' }],
        ['prr-demoted', 'demoted@mig.invalid', 'STAFF', { entity: 'MVN' }],
        ['usr-prr-legacy', 'legacy@mig.invalid', 'STAFF', {}],
        ['usr-prr-linked', 'linked@unrelated.invalid', 'STAFF', { entity: 'MVN' }]
      ] as Array<[string, string, string, Record<string, unknown>]>) {
        await setDoc(doc(db, 'erp_users', uid), profile(uid, email, role, extra));
      }
      await setDoc(doc(db, 'erp_user_by_email', 'legacy@mig.invalid'),
        { email: 'legacy@mig.invalid', profileId: 'usr-prr-legacy' });
      await setDoc(doc(db, 'erp_user_by_email', 'linked@unrelated.invalid'),
        { email: 'linked@unrelated.invalid', profileId: 'usr-prr-linked' });
      await setDoc(doc(db, 'admins', 'prr-foreign-registry'),
        { email: 'registry@unrelated.invalid' });
      for (const coll of collections) {
        await setDoc(doc(db, coll, 'prr-mig'), {
          id: 'prr-mig', entity: 'MIG', code: 'CR-MIG',
          status: 'PENDING', requestedAmount: 800, viewerEmails: ['portal-owner@customer.invalid']
        });
        await setDoc(doc(db, coll, 'prr-mvn'), {
          id: 'prr-mvn', entity: 'MVN', code: 'CR-MVN',
          status: 'PENDING', requestedAmount: 400, viewerEmails: []
        });
      }
    });

    // GET: same collection as #72 but a different authorization operation.
    // Foreign app admin, invalid profiles, and cross-entity reads must fail.
    const getCases: Array<[string, keyof typeof actor, Expected]> = [
      ['foreign admin token (no MIG UID)', 'foreignAdmin', 'DENY'],
      ['foreign role SUPREME_ADMIN (no MIG UID)', 'foreignRole', 'DENY'],
      ['foreign legacy admins registry', 'foreignRegistry', 'DENY'],
      ['UID profile email != verified Auth email', 'uidMismatch', 'DENY'],
      ['CUSTOMER with stale staff and admin fields', 'customerMetadata', 'DENY'],
      ['unverified MIG admin', 'unverified', 'DENY'],
      ['LOCKED MIG admin', 'locked', 'DENY'],
      ['verified canonical MIG UID admin', 'canonicalAdmin', 'ALLOW'],
      ['active MIG employee own entity', 'staffMig', 'ALLOW'],
      ['active MVN employee different entity', 'staffMvn', 'DENY'],
      ['demoted MVN staff with stale admin claim', 'demotedMvn', 'DENY'],
      ['active email-indexed legacy MIG staff', 'legacyMig', 'ALLOW'],
      ['unrelated app admin linked to MVN staff cannot see MIG', 'foreignLinkedMvn', 'DENY']
    ];
    for (const coll of collections) {
      for (const [label, key, expected] of getCases) {
        await probe('GET', coll, label, expected,
          () => getDoc(doc(actor[key], coll, 'prr-mig')));
      }
    }

    // Firestore rules are not document filters: use a real query scoped to
    // the entity for staff; admin can list across entities. Denials are expected
    // even if matching synthetic docs exist, so empty results cannot pass as "read".
    const listCases: Array<[string, keyof typeof actor, Expected, boolean]> = [
      ['foreign admin token unscoped', 'foreignAdmin', 'DENY', false],
      ['foreign role unscoped', 'foreignRole', 'DENY', false],
      ['legacy admins registry unscoped', 'foreignRegistry', 'DENY', false],
      ['mismatched UID/email unscoped', 'uidMismatch', 'DENY', false],
      ['CUSTOMER stale admin unscoped', 'customerMetadata', 'DENY', false],
      ['unverified UID admin unscoped', 'unverified', 'DENY', false],
      ['LOCKED UID admin unscoped', 'locked', 'DENY', false],
      ['canonical UID admin all entities', 'canonicalAdmin', 'ALLOW', false],
      ['ordinary MIG employee cannot list every entity', 'staffMig', 'DENY', false],
      ['legacy MIG staff cannot list every entity', 'legacyMig', 'DENY', false],
      ['staff MIG entity-scoped query', 'staffMig', 'ALLOW', true],
      ['staff MVN forbidden MIG entity query', 'staffMvn', 'DENY', true],
      ['stale admin MVN cannot list MIG', 'demotedMvn', 'DENY', true],
      ['legacy MIG employee entity-scoped query', 'legacyMig', 'ALLOW', true],
      ['foreign linked MVN cannot list MIG', 'foreignLinkedMvn', 'DENY', true]
    ];
    for (const coll of collections) {
      for (const [label, key, expected, scoped] of listCases) {
        const ref = collection(actor[key], coll);
        await probe('LIST', coll, label, expected,
          () => getDocs(scoped ? query(ref, where('entity', '==', 'MIG')) : ref));
      }
    }

    // Payment requests have NO customer-portal exception, even when a document
    // includes viewerEmails copied from a commercial contract.
    await probe('GET', 'erp_payment_requests', 'portal viewerEmails is not staff', 'DENY',
      () => getDoc(doc(actor.portalOwn, 'erp_payment_requests', 'prr-mig')));
    await probe('GET', 'erp_payment_requests', 'unrelated portal account', 'DENY',
      () => getDoc(doc(actor.portalOther, 'erp_payment_requests', 'prr-mig')));
    await probe('GET', 'erp_payment_requests', 'MVN employee on own MVN record', 'ALLOW',
      () => getDoc(doc(actor.staffMvn, 'erp_payment_requests', 'prr-mvn')));
    await probe('GET', 'erp_payment_requests', 'MIG employee cannot read MVN record', 'DENY',
      () => getDoc(doc(actor.staffMig, 'erp_payment_requests', 'prr-mvn')));
    await probe('LIST', 'erp_payment_requests', 'MVN staff own entity-scoped query', 'ALLOW',
      () => getDocs(query(collection(actor.staffMvn, 'erp_payment_requests'),
        where('entity', '==', 'MVN'))));

    const failed = probes.filter(p => !p.passed && p.actual !== 'ERROR').length;
    const errors = probes.filter(p => p.actual === 'ERROR').length;
    const summary = {
      scope: 'erp_payment_requests GET/LIST only; demo Firestore Emulator, synthetic data, no Production',
      total: probes.length, passed: probes.length - failed - errors, failed, errors, probes
    };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync('qa-test-results/mig-payment-request-read-shared-auth.json',
      JSON.stringify(summary, null, 2) + '\n');
    console.log('MIG_PAYMENT_REQUEST_READ_SUMMARY|total=' + summary.total +
      '|passed=' + summary.passed + '|failed=' + failed + '|errors=' + errors);
    if (failed || errors) process.exitCode = 1;
  } finally {
    await env.cleanup();
  }
}
main().catch(e => { console.error('MIG_PAYMENT_REQUEST_READ_FATAL', e); process.exitCode = 1; });
