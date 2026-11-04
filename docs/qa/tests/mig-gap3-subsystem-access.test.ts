/**
 * MIG Gap 3: subsystem permission enforcement at the Firestore server boundary.
 * Baseline security probes: missing module rights MUST NOT be bypassed by direct SDK calls.
 * These tests intentionally fail until server rules are aligned with the approved policy.
 * Run ONLY in Firebase Emulator with demo-mig-rules; all documents are artificial.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

type Expected = 'ALLOW' | 'DENY';
type Observation = Expected | 'ERROR';
type Finding = {
  id:string;
  title:string;
  requiredSubsystem:string;
  expected:Expected;
  actual:Observation;
  verdict:'PASS'|'FAIL'|'ERROR';
  detail?:string;
};
const findings:Finding[]=[];
async function check(id:string,title:string,requiredSubsystem:string,expected:Expected,run:()=>Promise<unknown>) {
  let actual:Observation='ALLOW';
  let detail='';
  try { await run(); } catch(error) {
    const data=error as { code?:string; message?:string };
    const message=String(data?.message ?? error);
    actual = data?.code==='permission-denied'||/PERMISSION_DENIED|missing or insufficient permissions/i.test(message)
      ? 'DENY' : 'ERROR';
    if(actual==='ERROR') detail=message.slice(0,250);
  }
  const verdict=actual==='ERROR'?'ERROR':expected===actual?'PASS':'FAIL';
  findings.push({id,title,requiredSubsystem,expected,actual,verdict,...(detail?{detail}:{})});
  console.log(`GAP3_PROBE|${verdict}|${id}|${title}|expected=${expected}|actual=${actual}`);
}
async function main() {
  const env=await initializeTestEnvironment({
    projectId:'demo-mig-rules',
    firestore:{host:'127.0.0.1',port:8080,rules:readFileSync('firestore.rules','utf8')}
  });
  try {
    await env.clearFirestore();
    const context=(uid:string,email:string,claims:Record<string,unknown>={})=>
      env.authenticatedContext(uid,{email,email_verified:true,...claims}).firestore();
    const hr=context('gap3-hr','hr@qa.invalid');
    const hrWithFinance=context('gap3-hr-finance','hr-finance@qa.invalid');
    const hrWithWarehouse=context('gap3-hr-warehouse','hr-warehouse@qa.invalid');
    const hrWithSalesPayment=context('gap3-hr-payment','hr-payment@qa.invalid');
    const finance=context('gap3-finance','finance@qa.invalid');
    const mvnFinance=context('gap3-mvn-finance','mvn-finance@qa.invalid');
    const locked=context('gap3-locked','locked@qa.invalid');
    const admin=context('gap3-admin','admin@qa.invalid',{admin:true});

    await env.withSecurityRulesDisabled(async (setup)=>{
      const db=setup.firestore();
      const staff = async (uid:string,email:string,departmentCode:string,entity:string,customSubsystems:string[],status='ACTIVE')=>
        setDoc(doc(db,'erp_users',uid),{
          id:uid,email,fullName:uid,role:'STAFF',roleCode:'STAFF',
          departmentCode,entity,status,customSubsystems
        });
      await staff('gap3-hr','hr@qa.invalid','PHONG_HANH_CHINH_NHAN_SU','MIG',[]);
      await staff('gap3-hr-finance','hr-finance@qa.invalid','PHONG_HANH_CHINH_NHAN_SU','MIG',['15_TAI_CHINH']);
      await staff('gap3-hr-warehouse','hr-warehouse@qa.invalid','PHONG_HANH_CHINH_NHAN_SU','MIG',['09_KHO_TRUY_XUAT']);
      await staff('gap3-hr-payment','hr-payment@qa.invalid','PHONG_HANH_CHINH_NHAN_SU','MIG',['KD08']);
      await staff('gap3-finance','finance@qa.invalid','PHONG_TAI_CHINH_KE_TOAN','MIG',[]);
      await staff('gap3-mvn-finance','mvn-finance@qa.invalid','PHONG_TAI_CHINH_KE_TOAN','MVN',[]);
      await staff('gap3-locked','locked@qa.invalid','PHONG_HANH_CHINH_NHAN_SU','MIG',['15_TAI_CHINH'],'LOCKED');
      const dept = async (id:string,deptCode:string,allowedSubsystems:string[])=>
        setDoc(doc(db,'erp_departments',id),{
          id,code:deptCode,deptCode,deptName:deptCode,name:deptCode,allowedSubsystems,
          canView:true,canCreateEdit:true,canApprove:false,canSignSeal:false,canExportPrint:true
        });
      await dept('dept-perm-hcns','PHONG_HANH_CHINH_NHAN_SU',['01_DIEU_HANH','03_TO_CHUC','16_NHAN_SU','17_TAI_SAN','19_CONG_VIEC_PHE_DUYET']);
      await dept('dept-perm-tckt','PHONG_TAI_CHINH_KE_TOAN',['01_DIEU_HANH','15_TAI_CHINH','KD08']);
      await setDoc(doc(db,'erp_finance_entries','qa-gap3-finance-mig'),{
        id:'qa-gap3-finance-mig',entryCode:'KT-GAP3-001',amount:850000,
        status:'PENDING',entity:'MIG',description:'Private finance ledger fixture'
      });
      await setDoc(doc(db,'erp_finance_entries','qa-gap3-finance-mvn'),{
        id:'qa-gap3-finance-mvn',entryCode:'KT-GAP3-002',amount:920000,
        status:'PENDING',entity:'MVN',description:'Other legal entity finance fixture'
      });
      await setDoc(doc(db,'erp_inventory','qa-gap3-stock'),{
        id:'qa-gap3-stock',sku:'GAP3-PCB-001',name:'PCB stock',
        stockQty:12,unitPrice:70000,entity:'MIG'
      });
      await setDoc(doc(db,'erp_payments','PT-GAP3-001'),{
        id:'PT-GAP3-001',receiptCode:'PT-GAP3-001',amount:100000,
        status:'REQUESTED',entity:'MIG',contractId:'HD-FAKE'
      });
    });

    await check('G3-001','HR without Finance module cannot GET finance ledger','15_TAI_CHINH','DENY',
      ()=>getDoc(doc(hr,'erp_finance_entries','qa-gap3-finance-mig')));
    await check('G3-002','HR without Finance module cannot LIST finance ledger','15_TAI_CHINH','DENY',
      ()=>getDocs(query(collection(hr,'erp_finance_entries'),where('entity','==','MIG'))));
    await check('G3-003','HR explicitly granted Finance module can GET same-entity ledger','15_TAI_CHINH','ALLOW',
      ()=>getDoc(doc(hrWithFinance,'erp_finance_entries','qa-gap3-finance-mig')));
    await check('G3-004','Finance department can GET finance ledger by department permission','15_TAI_CHINH','ALLOW',
      ()=>getDoc(doc(finance,'erp_finance_entries','qa-gap3-finance-mig')));
    await check('G3-005','Finance module grant never bypasses legal entity boundary','15_TAI_CHINH','DENY',
      ()=>getDoc(doc(hrWithFinance,'erp_finance_entries','qa-gap3-finance-mvn')));
    await check('G3-006','LOCKED employee cannot read ledger despite custom grant','15_TAI_CHINH','DENY',
      ()=>getDoc(doc(locked,'erp_finance_entries','qa-gap3-finance-mig')));
    await check('G3-007','HR without Warehouse module cannot GET inventory quantities','09_KHO_TRUY_XUAT','DENY',
      ()=>getDoc(doc(hr,'erp_inventory','qa-gap3-stock')));
    await check('G3-008','HR granted Warehouse module can GET inventory (same entity)','09_KHO_TRUY_XUAT','ALLOW',
      ()=>getDoc(doc(hrWithWarehouse,'erp_inventory','qa-gap3-stock')));
    await check('G3-009','HR without KD08 cannot GET sales payment receipt','KD08','DENY',
      ()=>getDoc(doc(hr,'erp_payments','PT-GAP3-001')));
    await check('G3-010','HR with KD08 custom grant can GET sales payment receipt','KD08','ALLOW',
      ()=>getDoc(doc(hrWithSalesPayment,'erp_payments','PT-GAP3-001')));
    await check('G3-011','Custom Finance read grant does not grant unrestricted ledger WRITE','15_TAI_CHINH','DENY',
      ()=>updateDoc(doc(hrWithFinance,'erp_finance_entries','qa-gap3-finance-mig'),{amount:1}));
    await check('G3-012','Admin can GET cross-entity finance entries (privileged exception)','15_TAI_CHINH','ALLOW',
      ()=>getDoc(doc(admin,'erp_finance_entries','qa-gap3-finance-mvn')));
    await check('G3-013','MVN finance cannot GET MIG finance entry','15_TAI_CHINH','DENY',
      ()=>getDoc(doc(mvnFinance,'erp_finance_entries','qa-gap3-finance-mig')));

    const summary={
      scope:'MIG Gap3 TDD baseline, Firebase Emulator ONLY, fake data',
      baseCommit:'7bf96720b4e9e88e2ae02d6fb3a7e162f7a88bb3',
      total:findings.length,
      passed:findings.filter(x=>x.verdict==='PASS').length,
      failed:findings.filter(x=>x.verdict==='FAIL').length,
      errors:findings.filter(x=>x.verdict==='ERROR').length,
      findings
    };
    mkdirSync('qa-test-results',{recursive:true});
    writeFileSync('qa-test-results/mig-gap3-subsystem-rights.json',JSON.stringify(summary,null,2)+'\n');
    console.log(`GAP3_SUMMARY|total=${summary.total}|passed=${summary.passed}|failed=${summary.failed}|errors=${summary.errors}`);
    if (summary.failed || summary.errors) process.exitCode=1;
  } finally { await env.cleanup(); }
}
main().catch(e=>{console.error('GAP3_FATAL:',e);process.exitCode=1;});
