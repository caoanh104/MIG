/**
 * Independent QA edge-case retest of post-PR #25 Firestore rules.
 * Uses only Firebase Emulator, project demo-mig-rules, and fabricated fixtures.
 * This intentionally tests boundaries NOT covered by the original 42-case matrix.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, limit, query, setDoc } from 'firebase/firestore';

type RecordResult = { code:string; scenario:string; expected:'ALLOW'|'DENY'; actual:'ALLOW'|'DENY'|'ERROR'; result:'PASS'|'FAIL'|'ERROR'; details?:string };
const results:RecordResult[]=[];
async function check(code:string,scenario:string,expected:'ALLOW'|'DENY',fn:()=>Promise<unknown>){
  let actual:RecordResult['actual']='ALLOW',details='';
  try { await fn(); } catch(error) {
    const e=error as {code?:string;message?:string};
    const message=String(e?.message??error);
    actual=e?.code==='permission-denied'||/permission.?denied|missing or insufficient permissions/i.test(message)?'DENY':'ERROR';
    if(actual==='ERROR')details=message.slice(0,300);
  }
  const result:RecordResult['result']=actual==='ERROR'?'ERROR':actual===expected?'PASS':'FAIL';
  const row={code,scenario,expected,actual,result,...(details?{details}:{})};
  results.push(row);
  console.log(`QA_EDGE|${result}|${code}|${scenario}|expected=${expected}|actual=${actual}`);
}

async function main(){
 const env=await initializeTestEnvironment({
   projectId:'demo-mig-rules',
   firestore:{rules:readFileSync('firestore.rules','utf8'),host:'127.0.0.1',port:8080}
 });
 try{
  await env.clearFirestore();
  const sales=env.authenticatedContext('edge-sales',{email:'sales@qa.invalid',email_verified:true}).firestore();
  const lockedExec=env.authenticatedContext('edge-locked-exec',{email:'locked-exec@qa.invalid',email_verified:true}).firestore();
  const lockedSales=env.authenticatedContext('edge-locked-sales',{email:'locked-sales@qa.invalid',email_verified:true}).firestore();
  const admin=env.authenticatedContext('edge-admin',{email:'admin@qa.invalid',email_verified:true,admin:true}).firestore();
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    const seed=async (table:string,id:string,values:Record<string,unknown>)=>setDoc(doc(db,table,id),{id,...values});
    await seed('erp_users','edge-sales',{fullName:'QA Sales',email:'sales@qa.invalid',role:'STAFF',roleCode:'STAFF',status:'ACTIVE',departmentCode:'PHONG_KINH_DOANH',entity:'MIG'});
    await seed('erp_users','edge-locked-exec',{fullName:'QA Locked Executive',email:'locked-exec@qa.invalid',role:'DEPT_HEAD',roleCode:'DEPT_HEAD',status:'LOCKED',departmentCode:'BAN_TONG_GIAM_DOC',entity:'ALL'});
    await seed('erp_users','edge-locked-sales',{fullName:'QA Locked Sales',email:'locked-sales@qa.invalid',role:'STAFF',roleCode:'STAFF',status:'LOCKED',departmentCode:'PHONG_KINH_DOANH',entity:'MIG'});
    await seed('erp_users','usr-mvn-hr',{fullName:'MVN HR profile',email:'hr-mvn@qa.invalid',role:'STAFF',roleCode:'STAFF',status:'ACTIVE',departmentCode:'PHONG_HANH_CHINH_NHAN_SU',entity:'MVN'});
    await seed('erp_customers','cus-mvn',{code:'KH-MVN',name:'Fake MVN Customer',taxId:'00000',entity:'MVN',viewerEmails:[]});
    await seed('erp_contracts','ct-mvn',{code:'HD-MVN',customerName:'Fake MVN Customer',totalValue:100,paidAmount:0,remainingAmount:100,status:'SIGNED',entity:'MVN',viewerEmails:[]});
    await seed('erp_approvals','approval-mvn',{title:'MVN approved finance item',status:'Đã phê duyệt',entity:'MVN',requester:'Other',requesterUid:'usr-other',amount:500});
    await seed('erp_login_logs','login-mvn',{entity:'MVN',email:'hr-mvn@qa.invalid',userName:'HR',authMethod:'password',status:'SUCCESS'});
    await seed('erp_audit_logs','audit-mvn',{entity:'MVN',actorUid:'hr-mvn',createdAt:'2026-11-04T00:00:00.000Z',targetCode:'MVN-001',summary:'Sensitive approval history'});
    await seed('erp_commissions','commission-locked',{entity:'MIG',code:'HH-1',beneficiaryUid:'edge-locked-sales',commissionAmount:500});
  });
  await check('MIG-TC-007/MIG-TC-059','Admin can read MVN approval','ALLOW',()=>getDoc(doc(admin,'erp_approvals','approval-mvn')));
  await check('MIG-TC-007/MIG-TC-059','Sales MIG must not read MVN approval','DENY',()=>getDoc(doc(sales,'erp_approvals','approval-mvn')));
  await check('MIG-TC-007/MIG-TC-059','Sales MIG must not read MVN audit trail','DENY',()=>getDoc(doc(sales,'erp_audit_logs','audit-mvn')));
  await check('MIG-TC-007/MIG-TC-059','Sales MIG must not read MVN login log','DENY',()=>getDoc(doc(sales,'erp_login_logs','login-mvn')));
  await check('MIG-TC-007/MIG-TC-059','Sales MIG must not read another legal entity employee profile','DENY',()=>getDoc(doc(sales,'erp_users','usr-mvn-hr')));
  await check('MIG-TC-048/MIG-TC-099','Locked executive cannot GET MVN contract','DENY',()=>getDoc(doc(lockedExec,'erp_contracts','ct-mvn')));
  await check('MIG-TC-048/MIG-TC-099','Locked executive cannot LIST contracts','DENY',()=>getDocs(query(collection(lockedExec,'erp_contracts'),limit(10))));
  await check('MIG-TC-048/MIG-TC-099','Locked executive cannot LIST customers','DENY',()=>getDocs(query(collection(lockedExec,'erp_customers'),limit(10))));
  await check('MIG-TC-048/MIG-TC-090','Locked Sales cannot read own commission after account revocation','DENY',()=>getDoc(doc(lockedSales,'erp_commissions','commission-locked')));
  const summary={scope:'independent post-fix edge cases on Firebase Emulator only',baseCommit:'6077883a2c85c6d740e7ca1d9bf246d10ac4a163',total:results.length,passed:results.filter(x=>x.result==='PASS').length,failed:results.filter(x=>x.result==='FAIL').length,errors:results.filter(x=>x.result==='ERROR').length,results};
  mkdirSync('qa-test-results',{recursive:true});
  writeFileSync('qa-test-results/mig-postfix-edge-probes.json',JSON.stringify(summary,null,2)+'\n');
  console.log(`QA_EDGE_SUMMARY|total=${summary.total}|passed=${summary.passed}|failed=${summary.failed}|errors=${summary.errors}`);
  if(summary.failed||summary.errors)process.exitCode=1;
 }finally{await env.cleanup()}
}
main().catch(err=>{console.error('QA_EDGE_FATAL:',err);process.exitCode=1;});
