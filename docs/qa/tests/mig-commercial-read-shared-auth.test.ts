/**
 * MIG P0 independent commercial READ audit: quotes + contracts GET/LIST.
 * These are NEW probes (DELETE covered separately by PR #70).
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
const collections = ['erp_quotes', 'erp_contracts'] as const;

async function probe(op: string, collectionName: string, actor: string, expected: Expected,
  runOperation: () => Promise<unknown>) {
  let actual: Actual = 'ALLOW';
  let detail = '';
  try {
    await runOperation();
  } catch (e) {
    const err = e as { code?: string; message?: string };
    const msg = String(err?.message ?? e);
    actual = err?.code === 'permission-denied' ||
      /PERMISSION_DENIED|missing or insufficient permissions/i.test(msg) ? 'DENY' : 'ERROR';
    if (actual === 'ERROR') detail = msg.slice(0, 300);
  }
  const id = 'CR-' + String(probes.length + 1).padStart(3, '0');
  const passed = actual === expected;
  probes.push({ id, op, collection: collectionName, actor, expected, actual, passed,
    ...(detail ? { detail } : {}) });
  console.log('MIG_COMMERCIAL_READ|' + (passed ? 'PASS' : actual === 'ERROR' ? 'ERROR' : 'FAIL') +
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
      foreignAdmin: auth('cr-foreign-admin', 'foreign@unrelated.invalid',
        { admin: true, role: 'SUPREME_ADMIN' }),
      foreignRole: auth('cr-foreign-role', 'role@unrelated.invalid',
        { role: 'SUPREME_ADMIN' }),
      foreignRegistry: auth('cr-foreign-registry', 'registry@unrelated.invalid'),
      uidMismatch: auth('cr-mismatch', 'actual@mig.invalid',
        { role: 'SUPREME_ADMIN', admin: true }),
      customerMetadata: auth('cr-customer', 'customer@mig.invalid',
        { role: 'SUPREME_ADMIN', admin: true }),
      unverified: auth('cr-unverified', 'unverified@mig.invalid',
        { role: 'SUPREME_ADMIN', admin: true, email_verified: false }),
      locked: auth('cr-locked', 'locked@mig.invalid',
        { role: 'SUPREME_ADMIN', admin: true }),
      canonicalAdmin: auth('cr-admin', 'admin@mig.invalid',
        { role: 'SUPREME_ADMIN', admin: true }),
      staffMig: auth('cr-staff-mig', 'staff@mig.invalid', { role: 'STAFF' }),
      staffMvn: auth('cr-staff-mvn', 'mvn@mig.invalid', { role: 'STAFF' }),
      demotedMvn: auth('cr-demoted', 'demoted@mig.invalid',
        { role: 'SUPREME_ADMIN', admin: true }),
      legacyMig: auth('cr-legacy-mig', 'legacy@mig.invalid', { role: 'STAFF' }),
      foreignLinkedMvn: auth('cr-foreign-linked', 'linked@unrelated.invalid',
        { role: 'SUPREME_ADMIN', admin: true }),
      portalOwn: auth('cr-portal-own', 'portal-owner@customer.invalid'),
      portalOther: auth('cr-portal-other', 'portal-other@customer.invalid')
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
        ['cr-mismatch', 'different@mig.invalid', 'SUPREME_ADMIN', {}],
        ['cr-customer', 'customer@mig.invalid', 'SUPREME_ADMIN', { accountKind: 'CUSTOMER' }],
        ['cr-unverified', 'unverified@mig.invalid', 'SUPREME_ADMIN', {}],
        ['cr-locked', 'locked@mig.invalid', 'SUPREME_ADMIN', { status: 'LOCKED' }],
        ['cr-admin', 'admin@mig.invalid', 'SUPREME_ADMIN', {}],
        ['cr-staff-mig', 'staff@mig.invalid', 'STAFF', {}],
        ['cr-staff-mvn', 'mvn@mig.invalid', 'STAFF', { entity: 'MVN' }],
        ['cr-demoted', 'demoted@mig.invalid', 'STAFF', { entity: 'MVN' }],
        ['usr-cr-legacy', 'legacy@mig.invalid', 'STAFF', {}],
        ['usr-cr-linked', 'linked@unrelated.invalid', 'STAFF', { entity: 'MVN' }]
      ] as Array<[string, string, string, Record<string, unknown>]>) {
        await setDoc(doc(db, 'erp_users', uid), profile(uid, email, role, extra));
      }
      await setDoc(doc(db, 'erp_user_by_email', 'legacy@mig.invalid'),
        { email: 'legacy@mig.invalid', profileId: 'usr-cr-legacy' });
      await setDoc(doc(db, 'erp_user_by_email', 'linked@unrelated.invalid'),
        { email: 'linked@unrelated.invalid', profileId: 'usr-cr-linked' });
      await setDoc(doc(db, 'admins', 'cr-foreign-registry'),
        { email: 'registry@unrelated.invalid' });
      for (const coll of collections) {
        await setDoc(doc(db, coll, 'cr-mig'), {
          id: 'cr-mig', entity: 'MIG', code: 'CR-MIG',
          status: 'Chờ phê duyệt', viewerEmails: ['portal-owner@customer.invalid']
        });
        await setDoc(doc(db, coll, 'cr-mvn'), {
          id: 'cr-mvn', entity: 'MVN', code: 'CR-MVN',
          status: 'Chờ phê duyệt', viewerEmails: []
        });
      }
    });

    // GET: reject foreign project-wide Auth admin and malformed/stale MIG status;
    // retain same-entity staff, legacy indexed employees and verified portal owner.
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
          () => getDoc(doc(actor[key], coll, 'cr-mig')));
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

    // Customer portal: only contracts with exact viewerEmails is authorized,
    // quote GET never gets an implicit public portal allowance.
    await probe('GET', 'erp_contracts', 'verified portal owner viewerEmails', 'ALLOW',
      () => getDoc(doc(actor.portalOwn, 'erp_contracts', 'cr-mig')));
    await probe('GET', 'erp_contracts', 'verified unrelated portal account', 'DENY',
      () => getDoc(doc(actor.portalOther, 'erp_contracts', 'cr-mig')));
    await probe('GET', 'erp_quotes', 'verified portal owner not internal staff', 'DENY',
      () => getDoc(doc(actor.portalOwn, 'erp_quotes', 'cr-mig')));

    const failed = probes.filter(p => !p.passed && p.actual !== 'ERROR').length;
    const errors = probes.filter(p => p.actual === 'ERROR').length;
    const summary = {
      scope: 'quote/contract GET/LIST only; demo Firestore Emulator; no Production',
      total: probes.length, passed: probes.length - failed - errors, failed, errors, probes
    };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync('qa-test-results/mig-commercial-read-shared-auth.json',
      JSON.stringify(summary, null, 2) + '\n');
    console.log('MIG_COMMERCIAL_READ_SUMMARY|total=' + summary.total +
      '|passed=' + summary.passed + '|failed=' + failed + '|errors=' + errors);
    if (failed || errors) process.exitCode = 1;
  } finally {
    await env.cleanup();
  }
}
main().catch(e => { console.error('MIG_COMMERCIAL_READ_FATAL', e); process.exitCode = 1; });
