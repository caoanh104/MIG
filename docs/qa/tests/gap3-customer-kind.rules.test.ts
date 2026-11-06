/**
 * Gap3 independent QA: misclassified CUSTOMER profiles must not inherit MIG staff
 * privileges from stale department/customSubsystems/financeDuty metadata.
 * Synthetic fixtures only; Firebase Emulator project demo-mig-rules.
 *
 * RED baseline on #50 intentionally captures a security policy hole.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

type Outcome = 'ALLOW' | 'DENY' | 'ERROR';
type Case = { id: string; expected: 'ALLOW' | 'DENY'; actual: Outcome; verdict: 'PASS' | 'FAIL' | 'ERROR'; detail?: string };
const cases: Case[] = [];

async function probe(id: string, expected: 'ALLOW' | 'DENY', operation: () => Promise<unknown>) {
  let actual: Outcome = 'ALLOW';
  let detail = '';
  try { await operation(); }
  catch (error) {
    const e = error as {code?: string; message?: string};
    const message = String(e?.message ?? error);
    actual = e?.code === 'permission-denied' || /PERMISSION_DENIED|missing or insufficient permissions/i.test(message)
      ? 'DENY' : 'ERROR';
    if (actual === 'ERROR') detail = message.slice(0, 300);
  }
  const verdict = actual === 'ERROR' ? 'ERROR' : expected === actual ? 'PASS' : 'FAIL';
  cases.push({ id, expected, actual, verdict, ...(detail ? {detail} : {}) });
  console.log('GAP3_CUSTOMER|' + verdict + '|' + id + '|expected=' + expected + '|actual=' + actual);
}

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: {host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8')}
  });
  try {
    await env.clearFirestore();
    const user = (uid: string) => env.authenticatedContext(uid, {
      email: uid + '@qa.invalid', email_verified: true
    }).firestore();
    const customerFinance = user('qa-customer-finance');
    const customerWarehouse = user('qa-customer-warehouse');
    const customerCustom = user('qa-customer-custom');
    const chief = user('qa-legit-chief');
    const warehouse = user('qa-legit-warehouse');

    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const profile = async (uid: string, accountKind: string, dept: string, custom: string[], duty = '') => {
        await setDoc(doc(db, 'erp_users', uid), {
          id: uid, email: uid + '@qa.invalid', status: 'ACTIVE',
          accountKind, departmentCode: dept, financeDuty: duty,
          role: 'STAFF', entity: 'MIG', customSubsystems: custom
        });
      };
      // CUSTOMER identity can retain stale internal metadata after migration.
      // Neither a department grant, direct custom grant nor finance duty may
      // convert such an identity into a staff account.
      await profile('qa-customer-finance', 'CUSTOMER', 'PHONG_TAI_CHINH_KE_TOAN', ['KD08'], 'KE_TOAN_TRUONG');
      await profile('qa-customer-warehouse', 'CUSTOMER', 'PHONG_MUA_HANG_KHO', ['09_KHO_TRUY_XUAT']);
      await profile('qa-customer-custom', 'CUSTOMER', 'PHONG_HANH_CHINH_NHAN_SU', ['15_TAI_CHINH']);
      await profile('qa-legit-chief', 'STAFF', 'PHONG_TAI_CHINH_KE_TOAN', ['KD08'], 'KE_TOAN_TRUONG');
      await profile('qa-legit-warehouse', 'STAFF', 'PHONG_MUA_HANG_KHO', ['09_KHO_TRUY_XUAT']);
      await setDoc(doc(db, 'erp_departments', 'dept-perm-tckt'), {
        id: 'dept-perm-tckt', code: 'PHONG_TAI_CHINH_KE_TOAN',
        allowedSubsystems: ['15_TAI_CHINH', 'KD08']
      });
      await setDoc(doc(db, 'erp_finance_entries', 'QA-CUST-LEDGER'), {
        id: 'QA-CUST-LEDGER', entryCode: 'QA-FIN-01', entity: 'MIG',
        amount: 10000, status: 'PENDING', description: 'synthetic'
      });
      await setDoc(doc(db, 'erp_inventory', 'QA-CUST-STOCK'), {
        id: 'QA-CUST-STOCK', entity: 'MIG', sku: 'QA-STOCK',
        name: 'synthetic stock', stockQty: 8, unitPrice: 3
      });
      await setDoc(doc(db, 'erp_payments', 'QA-CUST-PAYMENT'), {
        id: 'QA-CUST-PAYMENT', receiptCode: 'QA-CUST-PAYMENT', entity: 'MIG',
        contractId: 'QA-FAKE', amount: 10000, status: 'REQUESTED',
        accountingStatus: 'PENDING_ACCOUNTING'
      });
    });

    await probe('CUST-001', 'DENY', () => getDoc(doc(customerFinance, 'erp_finance_entries', 'QA-CUST-LEDGER')));
    await probe('CUST-002', 'DENY', () => getDocs(query(collection(customerFinance, 'erp_finance_entries'), where('entity', '==', 'MIG'))));
    await probe('CUST-003', 'DENY', () => getDoc(doc(customerWarehouse, 'erp_inventory', 'QA-CUST-STOCK')));
    await probe('CUST-004', 'DENY', () => getDoc(doc(customerFinance, 'erp_payments', 'QA-CUST-PAYMENT')));
    await probe('CUST-005', 'DENY', () => setDoc(doc(customerFinance, 'erp_finance_entries', 'QA-CUST-FAKE-ENTRY'), {
      id: 'QA-CUST-FAKE-ENTRY', entryCode: 'QA-CUSTOMER', entity: 'MIG',
      amount: 50000, status: 'PENDING'
    }));
    await probe('CUST-006', 'DENY', () => updateDoc(doc(customerWarehouse, 'erp_inventory', 'QA-CUST-STOCK'), {stockQty: 99}));
    await probe('CUST-007', 'DENY', () => updateDoc(doc(customerFinance, 'erp_payments', 'QA-CUST-PAYMENT'), {
      accountingStatus: 'CONFIRMED', confirmedByAccounting: 'forged-customer'
    }));
    await probe('CUST-008', 'DENY', () => setDoc(doc(customerFinance, 'erp_payments', 'QA-CUST-PAID'), {
      id: 'QA-CUST-PAID', receiptCode: 'QA-CUST-PAID', entity: 'MIG',
      contractId: 'QA-FAKE', amount: 7000, status: 'PAID', accountingStatus: 'CONFIRMED'
    }));
    await probe('CUST-009', 'DENY', () => getDoc(doc(customerCustom, 'erp_finance_entries', 'QA-CUST-LEDGER')));

    // Legitimate staff with identical persisted grants must keep working.
    await probe('CUST-010', 'ALLOW', () => getDoc(doc(chief, 'erp_finance_entries', 'QA-CUST-LEDGER')));
    await probe('CUST-011', 'ALLOW', () => getDoc(doc(warehouse, 'erp_inventory', 'QA-CUST-STOCK')));
    await probe('CUST-012', 'ALLOW', () => updateDoc(doc(warehouse, 'erp_inventory', 'QA-CUST-STOCK'), {stockQty: 7}));
    await probe('CUST-013', 'ALLOW', () => updateDoc(doc(chief, 'erp_payments', 'QA-CUST-PAYMENT'), {
      accountingStatus: 'CONFIRMED'
    }));
    await probe('CUST-014', 'ALLOW', () => setDoc(doc(chief, 'erp_finance_entries', 'QA-LEGIT-ENTRY'), {
      id: 'QA-LEGIT-ENTRY', entryCode: 'QA-STAFF', entity: 'MIG',
      amount: 50000, status: 'PENDING'
    }));

    const summary = {
      scope: 'Gap3 CUSTOMER-accountKind independent QA; synthetic Firebase Emulator data only',
      total: cases.length,
      passed: cases.filter(c => c.verdict === 'PASS').length,
      failed: cases.filter(c => c.verdict === 'FAIL').length,
      errors: cases.filter(c => c.verdict === 'ERROR').length,
      cases
    };
    mkdirSync('qa-test-results', {recursive: true});
    writeFileSync('qa-test-results/gap3-customer-kind.json', JSON.stringify(summary, null, 2) + '\n');
    console.log('GAP3_CUSTOMER_SUMMARY|' + JSON.stringify({
      total: summary.total, passed: summary.passed, failed: summary.failed, errors: summary.errors
    }));
    if (summary.failed || summary.errors) process.exitCode = 1;
  } finally {
    await env.cleanup();
  }
}
main().catch(e => { console.error('GAP3_CUSTOMER_FATAL', e); process.exitCode = 1; });
