/** Synthetic Firebase Emulator P0 direct SDK CREATE/UPDATE/DELETE, never Production. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';

type Kind = 'erp_annexes' | 'erp_acceptances' | 'erp_liquidations';
type Op = 'CREATE' | 'UPDATE' | 'DELETE';
type Outcome = 'ALLOW' | 'DENY' | 'ERROR';
type Row = { coll: Kind; op: Op; actor: string; expected: Outcome; id: string;
  entity?: string; moveTo?: string; actual?: Outcome; error?: string };
const rows: Row[] = [];
const kinds: Kind[] = ['erp_annexes', 'erp_acceptances', 'erp_liquidations'];
const docData = (coll: Kind, id: string, entity = 'MIG') => ({
  id, entity, code: 'DOC-2026', status: 'DRAFT',
  ...(coll === 'erp_annexes' ? { parentContractId: 'parent-1' } : {}),
  ...(coll === 'erp_acceptances' ? { acceptedValue: 100 } : {}),
  ...(coll === 'erp_liquidations'
    ? { totalContractValue: 1000, totalPaidAmount: 400, remainingObligation: 600 } : {})
});
const profile = (id: string, email: string, role: string, extra = {}) => ({
  id, fullName: 'Synthetic MIG', email, role, roleCode: role, status: 'ACTIVE',
  accountKind: 'STAFF', entity: 'MIG', departmentCode: 'PHONG_KINH_DOANH',
  customSubsystems: [], ...extra
});

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') }
  });
  try {
    await env.clearFirestore();
    const auth = (id: string, email: string, claims = {}) =>
      env.authenticatedContext(id, { email, email_verified: true, ...claims }).firestore();
    const actors = {
      foreignAdmin: auth('cdw-foreign', 'foreign@other.invalid', { admin: true, role: 'SUPREME_ADMIN' }),
      foreignRole: auth('cdw-role', 'role@other.invalid', { role: 'SUPREME_ADMIN' }),
      foreignRegistry: auth('cdw-registry', 'registry@other.invalid'),
      mismatch: auth('cdw-mismatch', 'actual@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' }),
      customer: auth('cdw-customer', 'customer@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' }),
      unverified: auth('cdw-unverified', 'unverified@mig.invalid',
        { email_verified: false, admin: true, role: 'SUPREME_ADMIN' }),
      locked: auth('cdw-locked', 'locked@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' }),
      admin: auth('cdw-admin', 'admin@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' }),
      staff: auth('cdw-staff', 'staff@mig.invalid', { role: 'STAFF' }),
      mvnStaff: auth('cdw-mvn', 'mvn@mig.invalid', { role: 'STAFF' }),
      demoted: auth('cdw-demoted', 'demoted@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' }),
      legacy: auth('cdw-legacy', 'legacy@mig.invalid', { role: 'STAFF' }),
      customerPortal: auth('cdw-portal', 'portal@customer.invalid'),
      public: env.unauthenticatedContext().firestore()
    };
    const denies = ['foreignAdmin', 'foreignRole', 'foreignRegistry', 'mismatch',
      'customer', 'unverified', 'locked', 'mvnStaff', 'demoted', 'customerPortal', 'public'];
    for (const coll of kinds) {
      for (const op of ['CREATE', 'UPDATE', 'DELETE'] as Op[]) {
        for (const actor of denies) rows.push({ coll, op, actor, expected: 'DENY',
          id: 'cdw-' + (rows.length + 1) });
        for (const actor of ['admin', 'staff', 'legacy']) rows.push({
          coll, op, actor, expected: op === 'DELETE' && actor !== 'admin' ? 'DENY' : 'ALLOW',
          id: 'cdw-' + (rows.length + 1)
        });
      }
      for (const op of ['CREATE', 'UPDATE'] as Op[]) rows.push({
        coll, op, actor: 'mvnStaff', entity: 'MVN', expected: 'ALLOW',
        id: 'cdw-' + (rows.length + 1)
      });
      rows.push({ coll, op: 'DELETE', actor: 'admin', entity: 'MVN', expected: 'ALLOW',
        id: 'cdw-' + (rows.length + 1) });
      rows.push({ coll, op: 'UPDATE', actor: 'staff', moveTo: 'MVN', expected: 'DENY',
        id: 'cdw-' + (rows.length + 1) });
      rows.push({ coll, op: 'UPDATE', actor: 'admin', moveTo: 'MVN', expected: 'ALLOW',
        id: 'cdw-' + (rows.length + 1) });
      rows.push({ coll, op: 'UPDATE', actor: 'mvnStaff', entity: 'MVN',
        moveTo: 'MIG', expected: 'DENY', id: 'cdw-' + (rows.length + 1) });
    }
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      const users: Array<[string, string, string, Record<string, unknown>]> = [
        ['cdw-mismatch', 'other@mig.invalid', 'SUPREME_ADMIN', {}],
        ['cdw-customer', 'customer@mig.invalid', 'SUPREME_ADMIN', { accountKind: 'CUSTOMER' }],
        ['cdw-unverified', 'unverified@mig.invalid', 'SUPREME_ADMIN', {}],
        ['cdw-locked', 'locked@mig.invalid', 'SUPREME_ADMIN', { status: 'LOCKED' }],
        ['cdw-admin', 'admin@mig.invalid', 'SUPREME_ADMIN', {}],
        ['cdw-staff', 'staff@mig.invalid', 'STAFF', {}],
        ['cdw-mvn', 'mvn@mig.invalid', 'STAFF', { entity: 'MVN' }],
        ['cdw-demoted', 'demoted@mig.invalid', 'STAFF', { entity: 'MVN' }],
        ['usr-cdw-legacy', 'legacy@mig.invalid', 'STAFF', {}]
      ];
      for (const [id, email, role, extra] of users)
        await setDoc(doc(db, 'erp_users', id), profile(id, email, role, extra));
      await setDoc(doc(db, 'erp_user_by_email', 'legacy@mig.invalid'),
        { email: 'legacy@mig.invalid', profileId: 'usr-cdw-legacy' });
      await setDoc(doc(db, 'admins', 'cdw-registry'), { email: 'registry@other.invalid' });
      for (const row of rows.filter(r => r.op !== 'CREATE'))
        await setDoc(doc(db, row.coll, row.id), docData(row.coll, row.id, row.entity));
      await setDoc(doc(db, 'erp_acceptances', 'cdw-party-a-proof'),
        docData('erp_acceptances', 'cdw-party-a-proof'));
      await setDoc(doc(db, 'erp_acceptances', 'cdw-missing-proof'),
        docData('erp_acceptances', 'cdw-missing-proof'));
      await setDoc(doc(db, 'erp_signing_secrets', 'cdw-party-a-proof'),
        { status: 'ACTIVE', token: 'synthetic-emulator-only-token-123456' });
      await setDoc(doc(db, 'erp_party_a_proofs', 'cdw-party-a-proof'),
        { docId: 'cdw-party-a-proof', token: 'synthetic-emulator-only-token-123456',
          partyASignature: 'SYNTHETIC_SIGNED_PARTY_A' });
    });

    async function run(row: Row, operation: () => Promise<unknown>) {
      let actual: Outcome = 'ALLOW', error = '';
      try { await operation(); } catch (e) {
        const err = e as { code?: string; message?: string };
        const msg = String(err.message ?? e);
        actual = err.code === 'permission-denied' ||
          /PERMISSION_DENIED|missing or insufficient permissions/i.test(msg) ? 'DENY' : 'ERROR';
        if (actual === 'ERROR') error = msg.slice(0, 240);
      }
      row.actual = actual; row.error = error;
      console.log('MIG_COMMERCIAL_DOCS_WRITE|' + (actual === row.expected ? 'PASS' :
        actual === 'ERROR' ? 'ERROR' : 'FAIL') + '|collection=' + row.coll +
        '|op=' + row.op + '|actor=' + row.actor + '|expected=' + row.expected +
        '|actual=' + actual + '|entity=' + (row.entity ?? 'MIG') +
        '|move=' + (row.moveTo ?? '-') + (error ? '|detail=' + error : ''));
    }
    for (const row of rows) {
      const database = actors[row.actor as keyof typeof actors];
      const reference = doc(database, row.coll, row.id);
      await run(row, () => row.op === 'CREATE'
        ? setDoc(reference, docData(row.coll, row.id, row.entity))
        : row.op === 'UPDATE'
          ? updateDoc(reference, { status: 'UPDATED', ...(row.moveTo ? { entity: row.moveTo } : {}) })
          : deleteDoc(reference));
    }
    const proof: Row = { coll: 'erp_acceptances', op: 'UPDATE', actor: 'public',
      id: 'cdw-party-a-proof', expected: 'ALLOW' };
    rows.push(proof);
    await run(proof, () => updateDoc(doc(actors.public, proof.coll, proof.id),
      { partyASignature: 'SYNTHETIC_SIGNED_PARTY_A', status: 'SIGNED',
        updatedAt: '2026-11-05T20:00:00+07:00' }));
    const forged: Row = { coll: 'erp_acceptances', op: 'UPDATE', actor: 'customerPortal',
      id: 'cdw-party-a-proof', expected: 'DENY' };
    rows.push(forged);
    await run(forged, () => updateDoc(doc(actors.customerPortal, forged.coll, forged.id),
      { status: 'APPROVED' }));
    const missingProof: Row = { coll: 'erp_acceptances', op: 'UPDATE', actor: 'public',
      id: 'cdw-missing-proof', expected: 'DENY' };
    rows.push(missingProof);
    await run(missingProof, () => updateDoc(doc(actors.public, missingProof.coll, missingProof.id),
      { partyASignature: 'SYNTHETIC_SIGNED_PARTY_A', status: 'SIGNED',
        updatedAt: '2026-11-05T20:00:00+07:00' }));
    const modifiedAmount: Row = { coll: 'erp_acceptances', op: 'UPDATE', actor: 'public',
      id: 'cdw-party-a-proof', expected: 'DENY' };
    rows.push(modifiedAmount);
    await run(modifiedAmount, () => updateDoc(doc(actors.public, modifiedAmount.coll, modifiedAmount.id),
      { acceptedValue: 999 }));
    const failed = rows.filter(r => r.actual !== r.expected && r.actual !== 'ERROR').length;
    const errors = rows.filter(r => r.actual === 'ERROR').length;
    const summary = { scope: '3 collections CREATE/UPDATE/DELETE direct SDK synthetic demo-mig-rules',
      total: rows.length, passed: rows.length - failed - errors, failed, errors,
      wrongAllow: rows.filter(r => r.expected === 'DENY' && r.actual === 'ALLOW').length, rows };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync('qa-test-results/mig-commercial-docs-write-qa.json',
      JSON.stringify(summary, null, 2) + '\n');
    console.log('MIG_COMMERCIAL_DOCS_WRITE_SUMMARY|total=' + summary.total +
      '|passed=' + summary.passed + '|failed=' + failed + '|errors=' + errors +
      '|wrongAllow=' + summary.wrongAllow);
    if (failed || errors) process.exitCode = 1;
  } finally { await env.cleanup(); }
}
main().catch(e => { console.error('MIG_COMMERCIAL_DOCS_WRITE_FATAL', e); process.exitCode = 1; });
