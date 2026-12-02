/**
 * P0: Signing credentials/proofs in a shared Firebase Auth project.
 * All identity and document fixtures are synthetic and only go to Firestore Emulator.
 * RED baseline branch is intentionally unpatched; do not mark ERROR as DENY.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, setDoc, updateDoc } from 'firebase/firestore';

type Actual = 'ALLOW' | 'DENY' | 'ERROR';
type Expected = Exclude<Actual, 'ERROR'>;
type Result = { id: string; name: string; expected: Expected; actual: Actual; verdict: 'PASS' | 'FAIL' | 'ERROR'; detail?: string };
const results: Result[] = [];
async function check(name: string, expected: Expected, action: () => Promise<unknown>) {
  let actual: Actual = 'ALLOW';
  let detail = '';
  try { await action(); } catch (e) {
    const error = e as { code?: string; message?: string };
    const message = String(error?.message ?? e);
    if (error?.code === 'permission-denied' || /PERMISSION_DENIED|missing or insufficient permissions/i.test(message)) {
      actual = 'DENY';
    } else {
      actual = 'ERROR';
      detail = message.slice(0, 260);
    }
  }
  const id = 'SIGN-' + String(results.length + 1).padStart(3, '0');
  const verdict = actual === 'ERROR' ? 'ERROR' : actual === expected ? 'PASS' : 'FAIL';
  results.push({ id, name, expected, actual, verdict, ...(detail ? { detail } : {}) });
  console.log('MIG_SIGNING|' + verdict + '|' + id + '|expected=' + expected + '|actual=' + actual + '|' + name);
}

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') }
  });
  try {
    await env.clearFirestore();
    const authed = (uid: string, email: string, claims: Record<string, unknown> = {}) =>
      env.authenticatedContext(uid, { email, email_verified: true, ...claims }).firestore();
    const foreign = authed('sign-foreign-admin', 'foreign@another-app.invalid', { admin: true, role: 'SUPREME_ADMIN', app: 'other' });
    const legacy = authed('sign-foreign-legacy', 'legacy@another-app.invalid', { app: 'other' });
    const admin = authed('sign-mig-admin', 'admin@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' });
    const demoted = authed('sign-demoted', 'demoted@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' });
    const locked = authed('sign-locked', 'locked@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' });
    const customer = authed('sign-customer', 'customer@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' });
    const wrongEmail = authed('sign-wrong-email', 'wrong@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' });
    const unverified = authed('sign-unverified', 'unverified@mig.invalid', { admin: true, role: 'SUPREME_ADMIN', email_verified: false });
    const staff = authed('sign-staff', 'staff@mig.invalid', {});
    const seal = authed('sign-sealer', 'seal@mig.invalid', { canSignSeal: true });
    const linked = authed('sign-legacy-uid', 'linked@mig.invalid', {});
    const guest = env.unauthenticatedContext().firestore();

    const secret = (db: ReturnType<typeof authed>, id: string) => doc(db, 'erp_signing_secrets', id);
    const token = (db: ReturnType<typeof authed>, id: string) => doc(db, 'erp_signing_tokens', id);
    const proof = (db: ReturnType<typeof authed>, id: string) => doc(db, 'erp_party_a_proofs', id);
    const secretPayload = (uid: string, id: string) => ({
      id, docId: id, docType: 'quote', status: 'ACTIVE',
      token: 'synthetic_qasigning_token_0000000001', createdByUid: uid
    });
    const tokenPayload = (id: string) => ({
      id, docId: 'sign-doc-active', docType: 'quote', status: 'ACTIVE'
    });
    const profile = (uid: string, email: string, role = 'STAFF', overrides: Record<string, unknown> = {}) => ({
      id: uid, email, fullName: 'Synthetic MIG QA', role, roleCode: role,
      status: 'ACTIVE', accountKind: 'STAFF', departmentCode: 'PHONG_KINH_DOANH',
      entity: 'MIG', customSubsystems: [], ...overrides
    });
    const one = (db: ReturnType<typeof authed>, name: string) =>
      getDocs(query(collection(db, name), limit(1)));

    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'erp_users', 'sign-mig-admin'),
        profile('sign-mig-admin', 'admin@mig.invalid', 'SUPREME_ADMIN'));
      await setDoc(doc(db, 'erp_users', 'sign-demoted'), profile('sign-demoted', 'demoted@mig.invalid', 'STAFF'));
      await setDoc(doc(db, 'erp_users', 'sign-locked'),
        profile('sign-locked', 'locked@mig.invalid', 'SUPREME_ADMIN', { status: 'LOCKED' }));
      await setDoc(doc(db, 'erp_users', 'sign-customer'),
        profile('sign-customer', 'customer@mig.invalid', 'SUPREME_ADMIN', { accountKind: 'CUSTOMER' }));
      await setDoc(doc(db, 'erp_users', 'sign-wrong-email'),
        profile('sign-wrong-email', 'expected@mig.invalid', 'SUPREME_ADMIN'));
      await setDoc(doc(db, 'erp_users', 'sign-unverified'),
        profile('sign-unverified', 'unverified@mig.invalid', 'SUPREME_ADMIN'));
      await setDoc(doc(db, 'erp_users', 'sign-staff'), profile('sign-staff', 'staff@mig.invalid'));
      await setDoc(doc(db, 'erp_users', 'sign-sealer'),
        profile('sign-sealer', 'seal@mig.invalid', 'STAFF', { canSignSeal: true }));
      await setDoc(doc(db, 'erp_users', 'usr-sign-linked'),
        profile('usr-sign-linked', 'linked@mig.invalid', 'STAFF', { canSignSeal: true }));
      await setDoc(doc(db, 'erp_user_by_email', 'linked@mig.invalid'), { profileId: 'usr-sign-linked' });
      await setDoc(doc(db, 'admins', 'sign-foreign-legacy'), { email: 'legacy@another-app.invalid' });
      await setDoc(doc(db, 'erp_quotes', 'sign-doc-active'), {
        id: 'sign-doc-active', code: 'BG-SIGN', customerName: 'Synthetic', entity: 'MIG',
        status: 'SENT', subtotal: 1, taxAmount: 0, totalAmount: 1,
      });

      for (const id of ['sign-doc-active', 'sign-doc-created-staff', 'sign-doc-created-admin',
        'sign-doc-deleted-admin', 'sign-doc-deleted-foreign', 'sign-doc-updated-admin', 'sign-doc-updated-foreign']) {
        await setDoc(secret(db, id), secretPayload('sign-staff', id));
      }
      for (const id of ['sign-doc-active', 'sign-doc-deleted-admin', 'sign-doc-deleted-foreign']) {
        await setDoc(proof(db, id), { id, docId: id, token: 'synthetic_qasigning_token_0000000001',
          partyASignature: { signed: true, signerName: 'Synthetic guest' }, status: 'SIGNED' });
      }
      for (const id of ['sign-token-active-000001', 'sign-token-inactive-001',
        'sign-token-updated-0001', 'sign-token-deleted-0001']) {
        await setDoc(token(db, id), { ...tokenPayload(id),
          status: id === 'sign-token-inactive-001' ? 'REVOKED' : 'ACTIVE' });
      }
    });

    // Threat: foreign Auth project can supply admin=true, role=SUPREME_ADMIN,
    // or a legacy admins/{uid} index without a canonical MIG employee identity.
    for (const [who, db] of [['foreign token', foreign], ['legacy foreign admin', legacy]] as const) {
      await check(who + ' cannot GET existing secret', 'DENY',
        () => getDoc(secret(db, 'sign-doc-active')));
      await check(who + ' cannot LIST secrets', 'DENY', () => one(db, 'erp_signing_secrets'));
      await check(who + ' cannot CREATE secret', 'DENY',
        () => setDoc(secret(db, 'sign-doc-new-' + (db === foreign ? 'foreign' : 'legacy')),
          secretPayload(db === foreign ? 'sign-foreign-admin' : 'sign-foreign-legacy',
            'sign-doc-new-' + (db === foreign ? 'foreign' : 'legacy'))));
      await check(who + ' cannot UPDATE existing secret', 'DENY',
        () => updateDoc(secret(db, 'sign-doc-updated-foreign'), { token: 'forged-secret' }));
      await check(who + ' cannot DELETE secret', 'DENY',
        () => deleteDoc(secret(db, 'sign-doc-deleted-foreign')));
      await check(who + ' cannot GET party A proof', 'DENY',
        () => getDoc(proof(db, 'sign-doc-active')));
      await check(who + ' cannot LIST party A proofs', 'DENY',
        () => one(db, 'erp_party_a_proofs'));
      await check(who + ' cannot DELETE party A proof', 'DENY',
        () => deleteDoc(proof(db, 'sign-doc-deleted-foreign')));
      await check(who + ' cannot LIST signing tokens', 'DENY',
        () => one(db, 'erp_signing_tokens'));
      await check(who + ' cannot CREATE signing token', 'DENY',
        () => setDoc(token(db, 'sign-token-created-' + (db === foreign ? 'foreign-0001' : 'legacy-00001')),
          tokenPayload('sign-token-created-' + (db === foreign ? 'foreign-0001' : 'legacy-00001'))));
      await check(who + ' cannot UPDATE signing token', 'DENY',
        () => updateDoc(token(db, 'sign-token-updated-0001'), { status: 'REVOKED' }));
      await check(who + ' cannot DELETE signing token', 'DENY',
        () => deleteDoc(token(db, 'sign-token-deleted-0001')));
    }

    // Stale token/role: selected sensitive paths must fail closed for
    // inactive, CUSTOMER, wrong email and unverified MIG identities.
    for (const [name, db] of [
      ['demoted', demoted], ['LOCKED', locked], ['CUSTOMER', customer],
      ['UID email mismatch', wrongEmail], ['unverified email', unverified]
    ] as const) {
      await check(name + ' cannot LIST secrets with stale admin claim', 'DENY',
        () => one(db, 'erp_signing_secrets'));
      await check(name + ' cannot UPDATE signing token with stale admin claim', 'DENY',
        () => updateDoc(token(db, 'sign-token-updated-0001'), { status: 'REVOKED' }));
    }

    // Positive controls protect legitimate MIG staff and public guest links.
    await check('Canonical MIG admin GET secret', 'ALLOW', () => getDoc(secret(admin, 'sign-doc-active')));
    await check('Canonical MIG admin LIST secrets', 'ALLOW', () => one(admin, 'erp_signing_secrets'));
    await check('Canonical MIG admin GET party A proof', 'ALLOW', () => getDoc(proof(admin, 'sign-doc-active')));
    await check('Canonical MIG admin LIST tokens', 'ALLOW', () => one(admin, 'erp_signing_tokens'));
    await check('Canonical MIG admin CREATE signing token', 'ALLOW',
      () => setDoc(token(admin, 'sign-token-admin-created-001'), tokenPayload('sign-token-admin-created-001')));
    await check('Canonical MIG admin UPDATE signing token', 'ALLOW',
      () => updateDoc(token(admin, 'sign-token-updated-0001'), { status: 'REVOKED' }));
    await check('Canonical MIG admin DELETE signing token', 'ALLOW',
      () => deleteDoc(token(admin, 'sign-token-deleted-0001')));
    await check('Canonical MIG admin DELETE secret', 'ALLOW',
      () => deleteDoc(secret(admin, 'sign-doc-deleted-admin')));
    await check('Canonical MIG admin DELETE party A proof', 'ALLOW',
      () => deleteDoc(proof(admin, 'sign-doc-deleted-admin')));

    await check('Ordinary MIG staff GET own created signing secret', 'ALLOW',
      () => getDoc(secret(staff, 'sign-doc-active')));
    await check('Ordinary MIG staff cannot LIST signing secrets', 'DENY',
      () => one(staff, 'erp_signing_secrets'));
    await check('Ordinary MIG staff can CREATE secret tied to own UID', 'ALLOW',
      () => setDoc(secret(staff, 'sign-doc-staff-new'), secretPayload('sign-staff', 'sign-doc-staff-new')));
    await check('Ordinary MIG staff cannot CREATE secret on behalf of another UID', 'DENY',
      () => setDoc(secret(staff, 'sign-doc-staff-forged'), secretPayload('sign-sealer', 'sign-doc-staff-forged')));
    await check('Ordinary MIG staff can CREATE signing token', 'ALLOW',
      () => setDoc(token(staff, 'sign-token-staff-created-001'), tokenPayload('sign-token-staff-created-001')));
    await check('Ordinary MIG staff cannot UPDATE token', 'DENY',
      () => updateDoc(token(staff, 'sign-token-updated-0001'), { status: 'REVOKED' }));
    await check('Persisted seal-enabled MIG staff GET existing secret', 'ALLOW',
      () => getDoc(secret(seal, 'sign-doc-active')));
    await check('Legacy verified linked seal employee GET secret', 'ALLOW',
      () => getDoc(secret(linked, 'sign-doc-active')));
    await check('Guest GET active signing token by known id remains enabled', 'ALLOW',
      () => getDoc(token(guest as ReturnType<typeof authed>, 'sign-token-active-000001')));
    await check('Guest cannot GET revoked signing token', 'DENY',
      () => getDoc(token(guest as ReturnType<typeof authed>, 'sign-token-inactive-001')));
    await check('Guest cannot GET signing secret', 'DENY',
      () => getDoc(secret(guest as ReturnType<typeof authed>, 'sign-doc-active')));

    const stats = {
      scope: 'Firestore Emulator synthetic identities only — no production access',
      target: 'erp_signing_secrets, erp_signing_tokens, erp_party_a_proofs',
      base: 'Draft #65; shared project foreign Auth token/legacy admins',
      total: results.length,
      passed: results.filter(r => r.verdict === 'PASS').length,
      failed: results.filter(r => r.verdict === 'FAIL').length,
      errors: results.filter(r => r.verdict === 'ERROR').length,
      results
    };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync('qa-test-results/mig-signing-shared-auth.json', JSON.stringify(stats, null, 2) + '\n');
    console.log('MIG_SIGNING_SUMMARY|total=' + stats.total + '|passed=' + stats.passed +
      '|failed=' + stats.failed + '|errors=' + stats.errors);
    if (stats.failed || stats.errors) process.exitCode = 1;
  } finally {
    await env.cleanup();
  }
}
main().catch(err => { console.error('MIG_SIGNING_FATAL', err); process.exitCode = 1; });
