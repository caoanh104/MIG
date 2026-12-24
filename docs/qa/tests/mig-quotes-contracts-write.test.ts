/** Synthetic direct-SDK Firestore Emulator probes — NEVER production. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

type Collection = 'erp_quotes' | 'erp_contracts';
type Op = 'CREATE' | 'UPDATE';
type Outcome = 'ALLOW' | 'DENY' | 'ERROR';
type Row = { collection: Collection; op: Op; actor: string; expected: Outcome; id: string;
  entity?: string; moveTo?: string; actual?: Outcome; error?: string };
const rows: Row[] = [];
const collections: Collection[] = ['erp_quotes', 'erp_contracts'];
const data = (collection: Collection, id: string, entity = 'MIG') => ({
  id, entity, code: 'SYNTHETIC-2026', status: 'DRAFT', customerName: 'Synthetic test only',
  subtotal: 1000, taxAmount: 100,
  ...(collection === 'erp_quotes'
    ? { totalAmount: 1100, opportunityId: 'qa-lead-ok' }
    : { totalValue: 1100, paidAmount: 0, remainingAmount: 1100 })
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
    const signed = (uid: string, email: string, claims = {}) =>
      env.authenticatedContext(uid, { email, email_verified: true, ...claims }).firestore();
    const actors = {
      foreignAdmin: signed('qcw-foreign', 'foreign@other.invalid', { admin: true, role: 'SUPREME_ADMIN' }),
      foreignRole: signed('qcw-role', 'role@other.invalid', { role: 'SUPREME_ADMIN' }),
      foreignRegistry: signed('qcw-registry', 'registry@other.invalid'),
      mismatch: signed('qcw-mismatch', 'actual@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' }),
      customer: signed('qcw-customer', 'customer@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' }),
      unverified: signed('qcw-unverified', 'unverified@mig.invalid', { email_verified: false, admin: true }),
      locked: signed('qcw-locked', 'locked@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' }),
      admin: signed('qcw-admin', 'admin@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' }),
      staff: signed('qcw-staff', 'staff@mig.invalid', { role: 'STAFF' }),
      mvnStaff: signed('qcw-mvn', 'mvn@mig.invalid', { role: 'STAFF' }),
      demoted: signed('qcw-demoted', 'demoted@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' }),
      legacy: signed('qcw-legacy', 'legacy@mig.invalid', { role: 'STAFF' }),
      portal: signed('qcw-portal', 'portal@customer.invalid'),
      public: env.unauthenticatedContext().firestore()
    };
    const deniedActors = ['foreignAdmin', 'foreignRole', 'foreignRegistry', 'mismatch',
      'customer', 'unverified', 'locked', 'mvnStaff', 'demoted', 'portal', 'public'];
    for (const collection of collections) {
      for (const op of ['CREATE', 'UPDATE'] as Op[]) {
        for (const actor of deniedActors) rows.push({
          collection, op, actor, expected: 'DENY', id: 'qcw-' + (rows.length + 1)
        });
        for (const actor of ['admin', 'staff', 'legacy']) rows.push({
          collection, op, actor, expected: 'ALLOW', id: 'qcw-' + (rows.length + 1)
        });
        rows.push({ collection, op, actor: 'mvnStaff', entity: 'MVN',
          expected: 'ALLOW', id: 'qcw-' + (rows.length + 1) });
      }
      rows.push({ collection, op: 'UPDATE', actor: 'staff', moveTo: 'MVN',
        expected: 'DENY', id: 'qcw-' + (rows.length + 1) });
      rows.push({ collection, op: 'UPDATE', actor: 'admin', moveTo: 'MVN',
        expected: 'ALLOW', id: 'qcw-' + (rows.length + 1) });
      rows.push({ collection, op: 'UPDATE', actor: 'mvnStaff', entity: 'MVN',
        moveTo: 'MIG', expected: 'DENY', id: 'qcw-' + (rows.length + 1) });
    }
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      // Lưu đồ bước III: báo giá mới phải gắn cơ hội đã được duyệt nhận làm đơn.
      await setDoc(doc(db, 'erp_approvals', 'apr-feas-qa-lead-ok'), {
        id: 'apr-feas-qa-lead-ok', title: 'Synthetic', kind: 'FEASIBILITY', status: 'Đã phê duyệt',
        sourceType: 'erp_leads', sourceId: 'qa-lead-ok', entity: 'MIG'
      });
      // Cơ hội cùng khách với báo giá (rules quoteFeasOk so customerId; cả hai đều trống ở đây).
      await setDoc(doc(db, 'erp_leads', 'qa-lead-ok'), { id: 'qa-lead-ok', entity: 'MIG' });
      const users: Array<[string, string, string, Record<string, unknown>]> = [
        ['qcw-mismatch', 'different@mig.invalid', 'SUPREME_ADMIN', {}],
        ['qcw-customer', 'customer@mig.invalid', 'SUPREME_ADMIN', { accountKind: 'CUSTOMER' }],
        ['qcw-unverified', 'unverified@mig.invalid', 'SUPREME_ADMIN', {}],
        ['qcw-locked', 'locked@mig.invalid', 'SUPREME_ADMIN', { status: 'LOCKED' }],
        ['qcw-admin', 'admin@mig.invalid', 'SUPREME_ADMIN', {}],
        ['qcw-staff', 'staff@mig.invalid', 'STAFF', {}],
        ['qcw-mvn', 'mvn@mig.invalid', 'STAFF', { entity: 'MVN' }],
        ['qcw-demoted', 'demoted@mig.invalid', 'STAFF', { entity: 'MVN' }],
        ['usr-qcw-legacy', 'legacy@mig.invalid', 'STAFF', {}]
      ];
      for (const [id, email, role, extra] of users)
        await setDoc(doc(db, 'erp_users', id), profile(id, email, role, extra));
      await setDoc(doc(db, 'erp_user_by_email', 'legacy@mig.invalid'),
        { email: 'legacy@mig.invalid', profileId: 'usr-qcw-legacy' });
      await setDoc(doc(db, 'admins', 'qcw-registry'), { email: 'registry@other.invalid' });
      for (const row of rows.filter(r => r.op === 'UPDATE'))
        await setDoc(doc(db, row.collection, row.id), data(row.collection, row.id, row.entity));
    });

    async function run(row: Row, action: () => Promise<unknown>) {
      let actual: Outcome = 'ALLOW', error = '';
      try { await action(); } catch (e) {
        const err = e as { code?: string; message?: string };
        const msg = String(err.message ?? e);
        actual = err.code === 'permission-denied' ||
          /PERMISSION_DENIED|missing or insufficient permissions/i.test(msg) ? 'DENY' : 'ERROR';
        if (actual === 'ERROR') error = msg.slice(0, 240);
      }
      row.actual = actual; row.error = error;
      console.log('MIG_QC_WRITE|' + (actual === row.expected ? 'PASS' :
        actual === 'ERROR' ? 'ERROR' : 'FAIL') + '|collection=' + row.collection +
        '|op=' + row.op + '|actor=' + row.actor + '|expected=' + row.expected +
        '|actual=' + actual + '|entity=' + (row.entity ?? 'MIG') +
        '|move=' + (row.moveTo ?? '-') + (error ? '|detail=' + error : ''));
    }
    for (const row of rows) {
      const db = actors[row.actor as keyof typeof actors];
      const reference = doc(db, row.collection, row.id);
      await run(row, () => row.op === 'CREATE'
        ? setDoc(reference, data(row.collection, row.id, row.entity))
        : updateDoc(reference, {
          status: 'UPDATED', ...(row.moveTo ? { entity: row.moveTo } : {})
        }));
    }
    const failed = rows.filter(r => r.actual !== r.expected && r.actual !== 'ERROR').length;
    const errors = rows.filter(r => r.actual === 'ERROR').length;
    const summary = {
      scope: 'quotes/contracts CREATE UPDATE direct SDK synthetic demo-mig-rules',
      total: rows.length, passed: rows.length - failed - errors,
      failed, errors,
      wrongAllow: rows.filter(r => r.expected === 'DENY' && r.actual === 'ALLOW').length,
      wrongDeny: rows.filter(r => r.expected === 'ALLOW' && r.actual === 'DENY').length,
      rows
    };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync('qa-test-results/mig-quotes-contracts-write.json',
      JSON.stringify(summary, null, 2) + '\n');
    console.log('MIG_QC_WRITE_SUMMARY|total=' + summary.total +
      '|passed=' + summary.passed + '|failed=' + failed +
      '|errors=' + errors + '|wrongAllow=' + summary.wrongAllow +
      '|wrongDeny=' + summary.wrongDeny);
    if (failed || errors) process.exitCode = 1;
  } finally { await env.cleanup(); }
}
main().catch(e => { console.error('MIG_QC_WRITE_FATAL', e); process.exitCode = 1; });
