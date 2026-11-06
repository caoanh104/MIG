/**
 * MIG QA authorization regression matrix (demo Firestore emulator only).
 * Read-only tests with fake users and fake fixture records; no production calls.
 * Each finding maps to one or more of the 125 MIG acceptance cases.
 * Run: firebase emulators:exec --only firestore --project demo-mig-rules
 *      "bunx tsx docs/qa/tests/mig125-firestore-audit.test.ts"
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, setDoc, updateDoc } from 'firebase/firestore';

type Outcome = 'ALLOW' | 'DENY' | 'ERROR';
type Probe = { caseIds: string; title: string; expected: 'ALLOW' | 'DENY'; observed: Outcome; verdict: 'PASS' | 'FAIL' | 'ERROR'; error?: string };
const results: Probe[] = [];
function classifyError(error: unknown): Outcome {
  const data = error as { code?: string; message?: string };
  const message = String(data?.message || error).toLowerCase();
  return data?.code === 'permission-denied' || message.includes('permission_denied') || message.includes('missing or insufficient permissions') ? 'DENY' : 'ERROR';
}
async function probe(caseIds: string, title: string, expected: 'ALLOW' | 'DENY', operation: () => Promise<unknown>) {
  let observed: Outcome = 'ALLOW';
  let error = '';
  try { await operation(); }
  catch (caught) { observed = classifyError(caught); if (observed === 'ERROR') error = String(caught).slice(0, 240); }
  const verdict = observed === 'ERROR' ? 'ERROR' : observed === expected ? 'PASS' : 'FAIL';
  results.push({ caseIds, title, expected, observed, verdict, ...(error ? { error } : {}) });
  console.log(`QA_PROBE|${verdict}|${caseIds}|${title}|expected=${expected}|observed=${observed}`);
}
async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 }
  });
  try {
    await env.clearFirestore();
    const guest = env.unauthenticatedContext().firestore();
    const sales = env.authenticatedContext('qa-sales', { email: 'sales@qa.invalid', email_verified: true }).firestore();
    const locked = env.authenticatedContext('qa-locked', { email: 'locked@qa.invalid', email_verified: true }).firestore();
    const finance = env.authenticatedContext('qa-acc', { email: 'accounting@qa.invalid', email_verified: true }).firestore();
    const clerk = env.authenticatedContext('qa-clerk', { email: 'clerk@qa.invalid', email_verified: true }).firestore();
    const admin = env.authenticatedContext('qa-admin', { email: 'admin@qa.invalid', email_verified: true, admin: true }).firestore();
    const customerA = env.authenticatedContext('qa-cust-a', { email: 'a@qa.invalid', email_verified: true }).firestore();
    const customerB = env.authenticatedContext('qa-cust-b', { email: 'b@qa.invalid', email_verified: true }).firestore();
    const unverifiedVendorEmail = env.authenticatedContext('qa-suspect', { email: 'admin@mig.com.vn', email_verified: false }).firestore();
    const departmentHead = env.authenticatedContext('qa-head', { email: 'head@qa.invalid', email_verified: true, role: 'DEPT_HEAD', departmentCode: 'PHONG_KINH_DOANH' }).firestore();

    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const fixture = async (collectionName: string, id: string, data: Record<string, unknown>) => {
        await setDoc(doc(db, collectionName, id), { id, ...data });
      };
      for (const [uid, email, departmentCode, entity, status] of [
        ['qa-sales','sales@qa.invalid','PHONG_KINH_DOANH','MIG','ACTIVE'],
        ['qa-locked','locked@qa.invalid','PHONG_KINH_DOANH','MIG','LOCKED'],
        ['qa-acc','accounting@qa.invalid','PHONG_TAI_CHINH_KE_TOAN','MIG','ACTIVE'],
        ['qa-clerk','clerk@qa.invalid','PHONG_TAI_CHINH_KE_TOAN','MIG','ACTIVE'],
        ['qa-head','head@qa.invalid','PHONG_KINH_DOANH','MIG','ACTIVE'],
      ]) await fixture('erp_users', uid, { fullName: uid, email, departmentCode, roleCode:uid==='qa-head'?'DEPT_HEAD':'STAFF', role:uid==='qa-head'?'DEPT_HEAD':'STAFF', entity, status, financeDuty: uid==='qa-acc' ? 'KE_TOAN_TRUONG' : '' });

      // MIG's Auth project is shared: an admin claim without a persisted MIG
      // employee profile is NOT authorized for cross-entity commercial reads.
      // Keep this positive fixture canonical rather than weakening Rules.
      await fixture('erp_users', 'qa-admin', {
        fullName: 'Synthetic MIG administrator', email: 'admin@qa.invalid',
        role: 'SUPREME_ADMIN', roleCode: 'SUPREME_ADMIN', accountKind: 'STAFF',
        status: 'ACTIVE', entity: 'MIG', departmentCode: 'BAN_TONG_GIAM_DOC'
      });

      await fixture('erp_customers', 'mvn-customer', { code:'KH-MVN', name:'Customer MVN',taxId:'0100000002',entity:'MVN',viewerEmails:[] });
      await fixture('erp_customers', 'mig-customer', { code:'KH-MIG', name:'Customer MIG',taxId:'0100000001',entity:'MIG',viewerEmails:[] });
      const contract = { customerName:'Demo contract', subtotal:100, taxAmount:10,totalValue:110,paidAmount:0,remainingAmount:110,viewerEmails:[],status:'SIGNED' };
      await fixture('erp_contracts','mvn-contract',{...contract,code:'HD-MVN',entity:'MVN'});
      await fixture('erp_contracts','mig-contract',{...contract,code:'HD-MIG',entity:'MIG'});
      await fixture('erp_contracts','cust-a-contract',{...contract,code:'HD-A',entity:'MIG',viewerEmails:['a@qa.invalid']});
      await fixture('erp_contracts','cust-b-contract',{...contract,code:'HD-B',entity:'MIG',viewerEmails:['b@qa.invalid']});
      await fixture('erp_employees','mvn-employee',{code:'NV-MVN',fullName:'Employee MVN',baseSalary:18000000,entity:'MVN'});
      await fixture('erp_employees','mig-employee',{code:'NV-MIG',fullName:'Employee MIG',baseSalary:24000000,entity:'MIG'});
      await fixture('erp_commissions','mvn-commission',{code:'HH-MVN',employeeId:'other-sales',commissionAmount:10000,entity:'MVN'});
      await fixture('erp_commissions','mig-commission',{code:'HH-MIG',employeeId:'other-sales',commissionAmount:10000,entity:'MIG'});
      await fixture('erp_finance_entries','mvn-finance',{entryCode:'KT-MVN',amount:1000,entity:'MVN'});
      await fixture('erp_finance_entries','mig-finance',{entryCode:'KT-MIG',amount:1000,entity:'MIG'});
      await fixture('erp_payments','mig-payment',{receiptCode:'PT-MIG',amount:200,entity:'MIG',contractId:'mig-contract',status:'REQUESTED'});
      await fixture('erp_inventory','mvn-inventory',{sku:'SKU-MVN',name:'Board MVN',stockQty:10,unitPrice:70,entity:'MVN'});
      await fixture('erp_inventory','mig-inventory',{sku:'SKU-MIG',name:'Board MIG',stockQty:10,unitPrice:70,entity:'MIG'});
      await fixture('erp_price_policies','mig-price',{code:'PRICE-MIG',productName:'Device',basePrice:600,costPrice:350,entity:'MIG'});
      await fixture('erp_assets','mvn-asset',{code:'AST-MVN',name:'Machine MVN',entity:'MVN',purchasePrice:100,currentBookValue:80});
      await fixture('erp_projects','mvn-project',{code:'DA-MVN',name:'Project MVN',budget:10000,entity:'MVN'});
      await fixture('erp_signing_secrets','mig-contract',{docId:'mig-contract',docType:'contract',token:'st_demo_secret_not_real',status:'ACTIVE'});
      await fixture('erp_approvals','mig-approval',{title:'Approve expense',status:'Chờ phê duyệt',sourceId:'mig-finance'});
      await fixture('erp_approvals','head-self-approval',{title:'Head self approval',status:'Chờ phê duyệt',requesterUid:'qa-head',requester:'Head own request',amount:100});
      await fixture('erp_approvals','already-approved',{title:'Approved expense',status:'Đã phê duyệt',requesterUid:'qa-acc',amount:100});
      await fixture('erp_cms_posts','cms-draft',{title:'Draft',status:'Bản nháp'});
      await fixture('erp_cms_posts','cms-published',{title:'Published',status:'Đã xuất bản'});
      await fixture('erp_audit_logs','audit-mig',{actorUid:'qa-acc',createdAt:new Date().toISOString(),targetCode:'KT-MIG',summary:'Created by finance'});
      await fixture('support_tickets','GY-9991',{code:'GY-9991',reporterUid:'qa-sales',reporterEmail:'sales@qa.invalid',departmentCode:'PHONG_KINH_DOANH',title:'Demo support',status:'NEW'});
    });

    // Correctly allowed / denied control cases.
    await probe('MIG-TC-007','staff reads same-entity MIG customer','ALLOW',()=>getDoc(doc(sales,'erp_customers','mig-customer')));
    await probe('MIG-TC-007','admin reads MVN contract','ALLOW',()=>getDoc(doc(admin,'erp_contracts','mvn-contract')));
    await probe('MIG-TC-095','guest cannot read internal contract','DENY',()=>getDoc(doc(guest,'erp_contracts','mig-contract')));
    await probe('MIG-TC-093','customer A cannot read customer B contract','DENY',()=>getDoc(doc(customerA,'erp_contracts','cust-b-contract')));
    await probe('MIG-TC-093','customer A can read own contract','ALLOW',()=>getDoc(doc(customerA,'erp_contracts','cust-a-contract')));
    await probe('MIG-TC-093','customer B cannot read customer A contract','DENY',()=>getDoc(doc(customerB,'erp_contracts','cust-a-contract')));
    await probe('MIG-TC-004','guest cannot read unpublished CMS','DENY',()=>getDoc(doc(guest,'erp_cms_posts','cms-draft')));
    await probe('MIG-TC-004','guest can read published CMS','ALLOW',()=>getDoc(doc(guest,'erp_cms_posts','cms-published')));
    await probe('MIG-TC-094','staff cannot promote self to admin','DENY',()=>updateDoc(doc(sales,'erp_users','qa-sales'),{role:'SUPREME_ADMIN'}));
    await probe('MIG-TC-055','staff cannot approve own request','DENY',()=>updateDoc(doc(sales,'erp_approvals','mig-approval'),{status:'Đã phê duyệt'}));
    await probe('MIG-TC-082','sales cannot directly confirm receipt','DENY',()=>updateDoc(doc(sales,'erp_payments','mig-payment'),{accountingStatus:'CONFIRMED_BY_ACCOUNTING'}));
    await probe('MIG-TC-082','unmarked finance clerk cannot confirm receipt','DENY',()=>updateDoc(doc(clerk,'erp_payments','mig-payment'),{accountingStatus:'CONFIRMED_BY_ACCOUNTING'}));
    await probe('MIG-TC-082','chief accountant can confirm receipt','ALLOW',()=>updateDoc(doc(finance,'erp_payments','mig-payment'),{accountingStatus:'CONFIRMED_BY_ACCOUNTING'}));
    await probe('MIG-TC-043','sales cannot change paidAmount','DENY',()=>updateDoc(doc(sales,'erp_contracts','mig-contract'),{paidAmount:90}));
    await probe('MIG-TC-100','staff cannot edit existing audit log','DENY',()=>updateDoc(doc(sales,'erp_audit_logs','audit-mig'),{summary:'Modified'}));
    await probe('MIG-TC-100','staff cannot delete audit log','DENY',()=>deleteDoc(doc(sales,'erp_audit_logs','audit-mig')));

    // Adversarial authorization probes: preserve every observed result.
    const crossEntity: Array<[string,string,string]> = [
      ['MIG-TC-007,MIG-TC-059,MIG-TC-124','erp_customers','mvn-customer'],
      ['MIG-TC-007,MIG-TC-059,MIG-TC-124','erp_contracts','mvn-contract'],
      ['MIG-TC-007,MIG-TC-046','erp_employees','mvn-employee'],
      ['MIG-TC-007,MIG-TC-043','erp_finance_entries','mvn-finance'],
      ['MIG-TC-007,MIG-TC-090','erp_commissions','mvn-commission'],
      ['MIG-TC-007,MIG-TC-025','erp_inventory','mvn-inventory'],
      ['MIG-TC-007,MIG-TC-051','erp_assets','mvn-asset'],
      ['MIG-TC-007,MIG-TC-038','erp_projects','mvn-project'],
    ];
    for (const [ids,col,id] of crossEntity) {
      await probe(ids,`MIG sales must not read MVN ${col}`,'DENY',()=>getDoc(doc(sales,col,id)));
    }
    await probe('MIG-TC-046','sales cannot read payroll amount in own entity','DENY',()=>getDoc(doc(sales,'erp_employees','mig-employee')));
    await probe('MIG-TC-090','sales cannot read other salesperson commission','DENY',()=>getDoc(doc(sales,'erp_commissions','mig-commission')));
    await probe('MIG-TC-090','sales cannot change other salesperson commission','DENY',()=>updateDoc(doc(sales,'erp_commissions','mig-commission'),{commissionAmount:99999}));
    await probe('MIG-TC-043','sales cannot overwrite finance ledger amount','DENY',()=>updateDoc(doc(sales,'erp_finance_entries','mig-finance'),{amount:99999}));
    await probe('MIG-TC-025','sales cannot change warehouse stock quantity','DENY',()=>updateDoc(doc(sales,'erp_inventory','mig-inventory'),{stockQty:999}));
    await probe('MIG-TC-071','sales cannot overwrite cost price policy','DENY',()=>updateDoc(doc(sales,'erp_price_policies','mig-price'),{costPrice:1}));
    await probe('MIG-TC-015,MIG-TC-077','sales cannot overwrite total value of signed contract','DENY',()=>updateDoc(doc(sales,'erp_contracts','mig-contract'),{totalValue:700}));
    await probe('MIG-TC-043,MIG-TC-082','sales cannot overwrite remainingAmount directly','DENY',()=>updateDoc(doc(sales,'erp_contracts','mig-contract'),{remainingAmount:700}));
    await probe('MIG-TC-082,MIG-TC-102','sales cannot change payment contractId after creation','DENY',()=>updateDoc(doc(sales,'erp_payments','mig-payment'),{contractId:'mvn-contract'}));
    await probe('MIG-TC-048,MIG-TC-099','locked sales user cannot read contract','DENY',()=>getDoc(doc(locked,'erp_contracts','mig-contract')));
    await probe('MIG-TC-048,MIG-TC-099','locked sales user cannot create new customer','DENY',()=>setDoc(doc(locked,'erp_customers','locked-created'),{id:'locked-created',code:'KH-LOCK',name:'Locked customer',taxId:'0100000099',entity:'MIG'}));
    await probe('MIG-TC-015,MIG-TC-098','ordinary sales staff cannot read signing secret','DENY',()=>getDoc(doc(sales,'erp_signing_secrets','mig-contract')));
    await probe('MIG-TC-042,MIG-TC-093','unverified email claimant cannot read support ticket as vendor','DENY',()=>getDoc(doc(unverifiedVendorEmail,'support_tickets','GY-9991')));
    await probe('MIG-TC-055,MIG-TC-024','department head cannot approve their own request','DENY',()=>updateDoc(doc(departmentHead,'erp_approvals','head-self-approval'),{status:'Đã phê duyệt'}));
    await probe('MIG-TC-056','ordinary staff cannot alter amount after approval without reopening approval','DENY',()=>updateDoc(doc(sales,'erp_approvals','already-approved'),{amount:990}));
    await probe('MIG-TC-024,MIG-TC-055','ordinary staff cannot create already-approved payment request','DENY',()=>setDoc(doc(sales,'erp_payment_requests','qa-payrequest-1'),{id:'qa-payrequest-1',code:'DNTT-0001',requestedAmount:100,status:'APPROVED'}));
    await probe('MIG-TC-082,MIG-TC-102','first payment with receipt code can be created','ALLOW',()=>setDoc(doc(sales,'erp_payments','PT-SAME'),{id:'PT-SAME',receiptCode:'PT-SAME',amount:100,status:'REQUESTED',contractId:'mig-contract',entity:'MIG'}));
    await probe('MIG-TC-082,MIG-TC-102','second payment using same receipt code must be rejected','DENY',()=>setDoc(doc(sales,'erp_payments','qa-dup-2'),{id:'qa-dup-2',receiptCode:'PT-SAME',amount:100,status:'REQUESTED',contractId:'mig-contract',entity:'MIG'}));

    const summary = {
      scope:'Firebase Emulator only, fake data, not Production',
      source:'qa/mig-test-plan-20261104',
      total:results.length,
      passed:results.filter(r=>r.verdict==='PASS').length,
      failed:results.filter(r=>r.verdict==='FAIL').length,
      errors:results.filter(r=>r.verdict==='ERROR').length,
      results,
    };
    mkdirSync('qa-test-results',{recursive:true});
    writeFileSync('qa-test-results/mig125-rule-probes.json',JSON.stringify(summary,null,2)+'\n');
    console.log(`QA_SUMMARY|total=${summary.total}|passed=${summary.passed}|failed=${summary.failed}|errors=${summary.errors}`);
    if (summary.failed || summary.errors) process.exitCode = 1;
    assert.equal(summary.total, 42, 'Test catalog changed; update QA report mapping if needed');
  } finally { await env.cleanup(); }
}
main().catch(e => { console.error('QA_FATAL:',e); process.exitCode = 1; });
