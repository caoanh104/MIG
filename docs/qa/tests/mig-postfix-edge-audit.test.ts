/**
 * Edge cases cho issue #28 (đọc chéo pháp nhân) và #29 (tài khoản khóa).
 * Chạy trên Firebase Emulator, project demo-mig-rules, dữ liệu giả.
 * npm run test:rules đã gọi file này. Có thể chạy riêng khi emulator đang bật:
 *   tsx docs/qa/tests/mig-postfix-edge-audit.test.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, limit, query, setDoc, where } from 'firebase/firestore';

type RecordResult = {
  code: string;
  scenario: string;
  expected: 'ALLOW' | 'DENY';
  actual: 'ALLOW' | 'DENY' | 'ERROR';
  result: 'PASS' | 'FAIL' | 'ERROR';
  details?: string;
};
const results: RecordResult[] = [];

async function check(code: string, scenario: string, expected: 'ALLOW' | 'DENY', fn: () => Promise<unknown>) {
  let actual: RecordResult['actual'] = 'ALLOW';
  let details = '';
  try {
    await fn();
  } catch (error) {
    const e = error as { code?: string; message?: string };
    const message = String(e?.message ?? error);
    actual = e?.code === 'permission-denied' || /permission.?denied|missing or insufficient permissions/i.test(message) ? 'DENY' : 'ERROR';
    if (actual === 'ERROR') details = message.slice(0, 300);
  }
  const result: RecordResult['result'] = actual === 'ERROR' ? 'ERROR' : actual === expected ? 'PASS' : 'FAIL';
  const row = { code, scenario, expected, actual, result, ...(details ? { details } : {}) };
  results.push(row);
  console.log(`QA_EDGE|${result}|${code}|${scenario}|expected=${expected}|actual=${actual}`);
}

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 }
  });
  try {
    await env.clearFirestore();
    const sales = env.authenticatedContext('edge-sales', { email: 'sales@qa.invalid', email_verified: true }).firestore();
    const lockedExec = env.authenticatedContext('edge-locked-exec', { email: 'locked-exec@qa.invalid', email_verified: true }).firestore();
    const lockedSales = env.authenticatedContext('edge-locked-sales', { email: 'locked-sales@qa.invalid', email_verified: true }).firestore();
    const lockedAdmin = env.authenticatedContext('edge-locked-admin', {
      email: 'locked-admin@qa.invalid',
      email_verified: true,
      admin: true
    }).firestore();
    const admin = env.authenticatedContext('edge-admin', { email: 'admin@qa.invalid', email_verified: true, admin: true }).firestore();
    const head = env.authenticatedContext('edge-head', { email: 'head@qa.invalid', email_verified: true }).firestore();
    const hr = env.authenticatedContext('edge-hr', { email: 'hr@qa.invalid', email_verified: true }).firestore();
    const bgd = env.authenticatedContext('edge-bgd', { email: 'bgd@qa.invalid', email_verified: true }).firestore();
    const mvnSales = env.authenticatedContext('edge-mvn-sales', { email: 'mvn-sales@qa.invalid', email_verified: true }).firestore();
    const finance = env.authenticatedContext('edge-finance', { email: 'finance@qa.invalid', email_verified: true }).firestore();

    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const seed = async (table: string, id: string, values: Record<string, unknown>) => setDoc(doc(db, table, id), { id, ...values });
      // Cross-entity positive admin is a *canonical verified MIG UID profile*,
      // not a foreign shared-Firebase Auth token with no MIG employee profile.
      // The independent P0 negative probes deny foreign/legacy admins.
      await seed('erp_users', 'edge-admin', { fullName: 'QA MIG Admin', email: 'admin@qa.invalid', role: 'SUPREME_ADMIN', roleCode: 'SUPREME_ADMIN', status: 'ACTIVE', accountKind: 'STAFF', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' });
      await seed('erp_users', 'edge-sales', { fullName: 'QA Sales', email: 'sales@qa.invalid', role: 'STAFF', roleCode: 'STAFF', status: 'ACTIVE', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG' });
      await seed('erp_users', 'edge-locked-exec', { fullName: 'QA Locked Executive', email: 'locked-exec@qa.invalid', role: 'DEPT_HEAD', roleCode: 'DEPT_HEAD', status: 'LOCKED', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' });
      await seed('erp_users', 'edge-locked-sales', { fullName: 'QA Locked Sales', email: 'locked-sales@qa.invalid', role: 'STAFF', roleCode: 'STAFF', status: 'LOCKED', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG' });
      await seed('erp_users', 'edge-locked-admin', { fullName: 'QA Locked Admin', email: 'locked-admin@qa.invalid', role: 'SUPREME_ADMIN', roleCode: 'SUPREME_ADMIN', status: 'LOCKED', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' });
      await seed('erp_users', 'usr-mvn-hr', { fullName: 'MVN HR profile', email: 'hr-mvn@qa.invalid', role: 'STAFF', roleCode: 'STAFF', status: 'ACTIVE', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MVN' });
      await seed('erp_users', 'usr-mig-peer', { fullName: 'MIG peer', email: 'peer@qa.invalid', role: 'STAFF', roleCode: 'STAFF', status: 'ACTIVE', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG' });
      await seed('erp_users', 'usr-all', { fullName: 'ALL exec', email: 'all@qa.invalid', role: 'DEPT_HEAD', roleCode: 'DEPT_HEAD', status: 'ACTIVE', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' });
      await seed('erp_users', 'usr-legacy', { fullName: 'Legacy no entity', email: 'legacy-user@qa.invalid', role: 'STAFF', roleCode: 'STAFF', status: 'ACTIVE', departmentCode: 'PHONG_KINH_DOANH' });
      await seed('erp_users', 'edge-head', { fullName: 'MIG sales head', email: 'head@qa.invalid', role: 'DEPT_HEAD', roleCode: 'DEPT_HEAD', status: 'ACTIVE', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG' });
      await seed('erp_users', 'edge-hr', { fullName: 'MIG HR', email: 'hr@qa.invalid', role: 'STAFF', roleCode: 'STAFF', status: 'ACTIVE', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MIG' });
      await seed('erp_users', 'edge-bgd', { fullName: 'BGD', email: 'bgd@qa.invalid', role: 'DEPT_HEAD', roleCode: 'DEPT_HEAD', status: 'ACTIVE', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' });
      await seed('erp_users', 'edge-mvn-sales', { fullName: 'MVN sales', email: 'mvn-sales@qa.invalid', role: 'STAFF', roleCode: 'STAFF', status: 'ACTIVE', departmentCode: 'PHONG_KINH_DOANH', entity: 'MVN' });
      await seed('erp_users', 'edge-finance', { fullName: 'Finance', email: 'finance@qa.invalid', role: 'STAFF', roleCode: 'STAFF', status: 'ACTIVE', departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', entity: 'MIG' });
      await seed('erp_customers', 'cus-mvn', { code: 'KH-MVN', name: 'Fake MVN Customer', taxId: '00000', entity: 'MVN', viewerEmails: [] });
      await seed('erp_customers', 'cus-mig', { code: 'KH-MIG', name: 'Fake MIG Customer', taxId: '00001', entity: 'MIG', viewerEmails: [] });
      await seed('erp_contracts', 'ct-mvn', { code: 'HD-MVN', customerName: 'Fake MVN Customer', totalValue: 100, paidAmount: 0, remainingAmount: 100, status: 'SIGNED', entity: 'MVN', viewerEmails: [] });
      await seed('erp_contracts', 'ct-mig', { code: 'HD-MIG', customerName: 'Fake MIG Customer', totalValue: 100, paidAmount: 0, remainingAmount: 100, status: 'SIGNED', entity: 'MIG', viewerEmails: [] });
      await seed('erp_approvals', 'approval-mvn', { title: 'MVN approved finance item', status: 'Đã phê duyệt', entity: 'MVN', requester: 'Other', requesterUid: 'usr-other', amount: 500 });
      await seed('erp_approvals', 'approval-mig', { title: 'MIG approval', status: 'Chờ phê duyệt', entity: 'MIG', requester: 'Peer', requesterUid: 'usr-mig-peer' });
      await seed('erp_approvals', 'approval-own', { title: 'Sales own request', status: 'Chờ phê duyệt', entity: 'MIG', requester: 'QA Sales', requesterUid: 'edge-sales' });
      await seed('erp_approvals', 'approval-legacy', { title: 'Legacy approval', status: 'Chờ phê duyệt', requester: 'Old', requesterUid: 'usr-old' });
      await seed('erp_login_logs', 'login-mvn', { entity: 'MVN', email: 'hr-mvn@qa.invalid', userName: 'HR', authMethod: 'password', status: 'SUCCESS', uid: 'usr-mvn-hr' });
      await seed('erp_login_logs', 'login-mig', { entity: 'MIG', email: 'peer@qa.invalid', userName: 'Peer', authMethod: 'password', status: 'SUCCESS', uid: 'usr-mig-peer' });
      await seed('erp_login_logs', 'login-own', { entity: 'MIG', email: 'sales@qa.invalid', userName: 'QA Sales', authMethod: 'password', status: 'SUCCESS', uid: 'edge-sales' });
      await seed('erp_audit_logs', 'audit-mvn', { entity: 'MVN', actorUid: 'hr-mvn', createdAt: '2026-11-04T00:00:00.000Z', targetCode: 'MVN-001', summary: 'Sensitive approval history' });
      await seed('erp_audit_logs', 'audit-mig', { entity: 'MIG', actorUid: 'usr-mig-peer', createdAt: '2026-11-04T00:00:00.000Z', targetCode: 'MIG-001', summary: 'MIG audit' });
      await seed('erp_audit_logs', 'audit-own', { entity: 'MVN', actorUid: 'edge-sales', createdAt: '2026-11-04T00:00:00.000Z', targetCode: 'OWN-001', summary: 'Own action' });
      await seed('erp_commissions', 'commission-locked', { entity: 'MIG', code: 'HH-1', beneficiaryUid: 'edge-locked-sales', commissionAmount: 500 });
      await seed('erp_commissions', 'commission-sales', { entity: 'MIG', code: 'HH-2', beneficiaryUid: 'edge-sales', commissionAmount: 200 });
    });

    await check('MIG-TC-007/MIG-TC-059', 'Admin can read MVN approval', 'ALLOW', () => getDoc(doc(admin, 'erp_approvals', 'approval-mvn')));
    await check('MIG-TC-007/MIG-TC-059', 'Admin can read MVN audit trail', 'ALLOW', () => getDoc(doc(admin, 'erp_audit_logs', 'audit-mvn')));
    await check('MIG-TC-007/MIG-TC-059', 'Admin can read MVN login log', 'ALLOW', () => getDoc(doc(admin, 'erp_login_logs', 'login-mvn')));
    await check('MIG-TC-007/MIG-TC-059', 'Admin can read another legal entity employee profile', 'ALLOW', () => getDoc(doc(admin, 'erp_users', 'usr-mvn-hr')));
    await check('MIG-TC-007/MIG-TC-059', 'Sales MIG must not read MVN approval', 'DENY', () => getDoc(doc(sales, 'erp_approvals', 'approval-mvn')));
    await check('MIG-TC-007/MIG-TC-059', 'Sales MIG must not read MVN audit trail', 'DENY', () => getDoc(doc(sales, 'erp_audit_logs', 'audit-mvn')));
    await check('MIG-TC-007/MIG-TC-059', 'Sales MIG must not read MVN login log', 'DENY', () => getDoc(doc(sales, 'erp_login_logs', 'login-mvn')));
    await check('MIG-TC-007/MIG-TC-059', 'Sales MIG must not read another legal entity employee profile', 'DENY', () => getDoc(doc(sales, 'erp_users', 'usr-mvn-hr')));
    await check('MIG-TC-048/MIG-TC-099', 'Locked executive cannot GET MVN contract', 'DENY', () => getDoc(doc(lockedExec, 'erp_contracts', 'ct-mvn')));
    await check('MIG-TC-048/MIG-TC-099', 'Locked executive cannot LIST contracts', 'DENY', () => getDocs(query(collection(lockedExec, 'erp_contracts'), limit(10))));
    await check('MIG-TC-048/MIG-TC-099', 'Locked executive cannot LIST customers', 'DENY', () => getDocs(query(collection(lockedExec, 'erp_customers'), limit(10))));
    await check('MIG-TC-048/MIG-TC-090', 'Locked Sales cannot read own commission after account revocation', 'DENY', () => getDoc(doc(lockedSales, 'erp_commissions', 'commission-locked')));

    await check('ALLOW', 'Same-entity sales reads a MIG colleague', 'ALLOW', () => getDoc(doc(sales, 'erp_users', 'usr-mig-peer')));
    await check('ALLOW', 'Same-entity sales lists MIG users', 'ALLOW', () => getDocs(query(collection(sales, 'erp_users'), where('entity', '==', 'MIG'), limit(20))));
    await check('DENY', 'Sales cannot list users without an entity filter', 'DENY', () => getDocs(query(collection(sales, 'erp_users'), limit(20))));
    await check('ALLOW', 'MIG sales can get an ALL profile', 'ALLOW', () => getDoc(doc(sales, 'erp_users', 'usr-all')));
    await check('ALLOW', 'MIG sales lists own entity and ALL profiles', 'ALLOW', async () => {
      const snap = await getDocs(query(collection(sales, 'erp_users'), where('entity', 'in', ['MIG', 'ALL']), limit(20)));
      const ids = snap.docs.map((item) => item.id);
      if (!ids.includes('usr-all') || !ids.includes('usr-mig-peer') || ids.includes('usr-mvn-hr')) {
        throw new Error(`unexpected user ids: ${ids.join(',')}`);
      }
    });
    await check('DENY', 'MIG sales cannot list MVN profiles', 'DENY', () => getDocs(query(collection(sales, 'erp_users'), where('entity', '==', 'MVN'), limit(20))));
    await check('ALLOW', 'MIG sales can get a legacy user missing entity', 'ALLOW', () => getDoc(doc(sales, 'erp_users', 'usr-legacy')));
    await check('DENY', 'MVN sales cannot get a legacy user missing entity', 'DENY', () => getDoc(doc(mvnSales, 'erp_users', 'usr-legacy')));
    await check('ALLOW', 'BGD lists every user profile', 'ALLOW', () => getDocs(query(collection(bgd, 'erp_users'), limit(30))));

    await check('ALLOW', 'Sales reads an approval they submitted', 'ALLOW', () => getDoc(doc(sales, 'erp_approvals', 'approval-own')));
    await check('ALLOW', 'Sales lists approvals by requesterUid', 'ALLOW', () => getDocs(query(collection(sales, 'erp_approvals'), where('requesterUid', '==', 'edge-sales'), limit(10))));
    await check('DENY', 'Sales cannot list approvals by entity alone', 'DENY', () => getDocs(query(collection(sales, 'erp_approvals'), where('entity', '==', 'MIG'), limit(10))));
    await check('ALLOW', 'Sales head reads a same-entity approval', 'ALLOW', () => getDoc(doc(head, 'erp_approvals', 'approval-mig')));
    await check('DENY', 'Sales head cannot read an MVN approval', 'DENY', () => getDoc(doc(head, 'erp_approvals', 'approval-mvn')));
    await check('ALLOW', 'Sales head lists MIG approvals', 'ALLOW', () => getDocs(query(collection(head, 'erp_approvals'), where('entity', '==', 'MIG'), limit(10))));
    await check('ALLOW', 'Finance lists MIG approvals', 'ALLOW', () => getDocs(query(collection(finance, 'erp_approvals'), where('entity', '==', 'MIG'), limit(10))));
    await check('ALLOW', 'MIG approver can get a legacy approval missing entity', 'ALLOW', () => getDoc(doc(head, 'erp_approvals', 'approval-legacy')));
    await check('ALLOW', 'BGD lists approvals without an entity filter', 'ALLOW', () => getDocs(query(collection(bgd, 'erp_approvals'), limit(10))));

    await check('ALLOW', 'HR reads a MIG audit log', 'ALLOW', () => getDoc(doc(hr, 'erp_audit_logs', 'audit-mig')));
    await check('DENY', 'HR cannot read an MVN audit log', 'DENY', () => getDoc(doc(hr, 'erp_audit_logs', 'audit-mvn')));
    await check('ALLOW', 'HR lists MIG audit logs', 'ALLOW', () => getDocs(query(collection(hr, 'erp_audit_logs'), where('entity', '==', 'MIG'), limit(10))));
    await check('ALLOW', 'HR reads a MIG login log', 'ALLOW', () => getDoc(doc(hr, 'erp_login_logs', 'login-mig')));
    await check('DENY', 'HR cannot read an MVN login log', 'DENY', () => getDoc(doc(hr, 'erp_login_logs', 'login-mvn')));
    await check('ALLOW', 'Sales reads their own audit row', 'ALLOW', () => getDoc(doc(sales, 'erp_audit_logs', 'audit-own')));
    await check('ALLOW', 'Sales lists audit rows by actorUid', 'ALLOW', () => getDocs(query(collection(sales, 'erp_audit_logs'), where('actorUid', '==', 'edge-sales'), limit(10))));
    await check('ALLOW', 'Sales reads their own login row', 'ALLOW', () => getDoc(doc(sales, 'erp_login_logs', 'login-own')));
    await check('ALLOW', 'Sales lists login rows by uid', 'ALLOW', () => getDocs(query(collection(sales, 'erp_login_logs'), where('uid', '==', 'edge-sales'), limit(10))));
    await check('ALLOW', 'BGD lists audit logs without an entity filter', 'ALLOW', () => getDocs(query(collection(bgd, 'erp_audit_logs'), limit(10))));

    await check('ALLOW', 'Active sales reads own commission', 'ALLOW', () => getDoc(doc(sales, 'erp_commissions', 'commission-sales')));
    await check('ALLOW', 'Active BGD lists contracts without an entity filter', 'ALLOW', () => getDocs(query(collection(bgd, 'erp_contracts'), limit(10))));
    await check('ALLOW', 'Claim admin without a profile lists contracts', 'ALLOW', () => getDocs(query(collection(admin, 'erp_contracts'), limit(10))));
    await check('DENY', 'Locked profile with admin claim cannot GET a contract', 'DENY', () => getDoc(doc(lockedAdmin, 'erp_contracts', 'ct-mig')));
    await check('DENY', 'Locked profile with admin claim cannot LIST contracts', 'DENY', () => getDocs(query(collection(lockedAdmin, 'erp_contracts'), limit(10))));
    await check('ALLOW', 'Locked sales still reads own profile', 'ALLOW', () => getDoc(doc(lockedSales, 'erp_users', 'edge-locked-sales')));
    await check('ALLOW', 'Same-entity sales lists MIG customers', 'ALLOW', () => getDocs(query(collection(sales, 'erp_customers'), where('entity', '==', 'MIG'), limit(10))));

    const summary = {
      scope: 'independent post-fix edge cases on Firebase Emulator only',
      baseCommit: '0d45fbe',
      total: results.length,
      passed: results.filter((x) => x.result === 'PASS').length,
      failed: results.filter((x) => x.result === 'FAIL').length,
      errors: results.filter((x) => x.result === 'ERROR').length,
      results
    };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync('qa-test-results/mig-postfix-edge-probes.json', JSON.stringify(summary, null, 2) + '\n');
    console.log(`QA_EDGE_SUMMARY|total=${summary.total}|passed=${summary.passed}|failed=${summary.failed}|errors=${summary.errors}`);
    if (summary.failed || summary.errors) process.exitCode = 1;
  } finally {
    await env.cleanup();
  }
}

main().catch((err) => {
  console.error('QA_EDGE_FATAL:', err);
  process.exitCode = 1;
});
