/**
 * P0: self-service erp_users updates must not mint a cash-confirmation grant.
 * Runs only against Firebase Emulator project demo-mig-rules and fake records.
 */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

type Verdict = 'ALLOW' | 'DENY' | 'ERROR';
const results: Array<{id:string;expected:Verdict;actual:Verdict;pass:boolean}> = [];
async function probe(id:string, expected:Verdict, op:()=>Promise<unknown>) {
  let actual:Verdict = 'ALLOW';
  try { await op(); }
  catch(e) {
    const error=e as {code?:string;message?:string};
    actual=error.code==='permission-denied'||/PERMISSION_DENIED|missing or insufficient permissions/i.test(String(error.message??e))
      ? 'DENY' : 'ERROR';
  }
  const pass=expected===actual;
  results.push({id,expected,actual,pass});
  console.log(`CASH_GRANT_SELF_PROBE|${pass?'PASS':'FAIL'}|${id}|expected=${expected}|actual=${actual}`);
}
async function main() {
  const env=await initializeTestEnvironment({
    projectId:'demo-mig-rules',
    firestore:{host:'127.0.0.1',port:8080,rules:readFileSync('firestore.rules','utf8')}
  });
  try {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (setup)=>{
      const db=setup.firestore();
      await setDoc(doc(db,'erp_users','cash-hr'),{
        id:'cash-hr',email:'cash-hr@qa.invalid',fullName:'Cash HR',
        departmentCode:'PHONG_HANH_CHINH_NHAN_SU',role:'STAFF',
        entity:'MIG',status:'ACTIVE',customSubsystems:[]
      });
      await setDoc(doc(db,'erp_users','cash-admin'),{
        id:'cash-admin',email:'cash-admin@qa.invalid',fullName:'Cash Admin',
        departmentCode:'BAN_TONG_GIAM_DOC',role:'SUPREME_ADMIN',accountKind:'STAFF',status:'ACTIVE',entity:'MIG',
      });
      await setDoc(doc(db,'erp_users','cash-other'),{
        id:'cash-other',email:'cash-other@qa.invalid',fullName:'Other',
        departmentCode:'PHONG_HANH_CHINH_NHAN_SU',role:'STAFF',
        entity:'MIG',status:'ACTIVE',customSubsystems:[]
      });
    });
    const hr=env.authenticatedContext('cash-hr',{email:'cash-hr@qa.invalid',email_verified:true}).firestore();
    const admin=env.authenticatedContext('cash-admin',{email:'cash-admin@qa.invalid',email_verified:true,admin:true,role:'SUPREME_ADMIN'}).firestore();
    await probe('CASH-SELF-001','DENY',()=>updateDoc(doc(hr,'erp_users','cash-hr'),{canConfirmAccountingCash:true}));
    await probe('CASH-SELF-002','ALLOW',()=>updateDoc(doc(hr,'erp_users','cash-hr'),{fullName:'HR edited safe display name'}));
    await probe('CASH-SELF-003','ALLOW',()=>updateDoc(doc(admin,'erp_users','cash-hr'),{canConfirmAccountingCash:true}));
    await probe('CASH-SELF-004','DENY',()=>updateDoc(doc(hr,'erp_users','cash-hr'),{canConfirmAccountingCash:false}));
    await probe('CASH-SELF-005','DENY',()=>updateDoc(doc(hr,'erp_users','cash-other'),{canConfirmAccountingCash:true}));
    await probe('CASH-SELF-006','DENY',()=>updateDoc(doc(hr,'erp_users','cash-hr'),{financeDuty:'KE_TOAN_TRUONG'}));
    const failed=results.filter(x=>!x.pass).length;
    console.log(`CASH_GRANT_SELF_SUMMARY|total=${results.length}|passed=${results.length-failed}|failed=${failed}`);
    if(failed) process.exitCode=1;
  } finally {
    await env.cleanup();
  }
}
main().catch(e=>{console.error('CASH_GRANT_SELF_FATAL',e);process.exitCode=1;});
