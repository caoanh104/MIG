import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
type Verdict = 'ALLOW' | 'DENY' | 'ERROR';
const results: Array<{id:string;scenario:string;expected:Verdict;actual:Verdict;pass:boolean}> = [];
async function check(scenario:string, expected:Verdict, action:()=>Promise<unknown>) {
  let actual:Verdict='ALLOW';
  try { await action(); } catch(error) {
    const e=error as {code?:string;message?:string};
    actual=e.code==='permission-denied' && !/maximum of|exceeded.*(access|call|limit)/i.test(String(e.message)) ? 'DENY' : 'ERROR';
  }
  results.push({id:'COM-'+String(results.length+1).padStart(3,'0'),scenario,expected,actual,pass:expected===actual});
  console.log('QA_COM|'+(expected===actual?'PASS':'FAIL')+'|'+scenario+'|expected='+expected+'|actual='+actual);
}
const SALES='PHONG_KINH_DOANH', FINANCE='PHONG_TAI_CHINH_KE_TOAN', BOARD='BAN_TONG_GIAM_DOC';
const actors=[
  {uid:'com-sales',dept:SALES},
  {uid:'com-finance',dept:FINANCE},
  {uid:'com-head',dept:SALES,role:'DEPT_HEAD'},
  {uid:'com-board',dept:BOARD,entity:'ALL'},
  {uid:'com-admin',dept:BOARD,role:'SUPREME_ADMIN',entity:'ALL',token:{admin:true}},
  {uid:'com-stale-finance',dept:SALES,token:{departmentCode:FINANCE}},
  {uid:'com-stale-head',dept:SALES,token:{departmentCode:SALES,role:'DEPT_HEAD'}},
  {uid:'com-legacy-finance',dept:FINANCE,linked:true},
  {uid:'com-legacy-sales',dept:SALES,linked:true},
  {uid:'com-locked',dept:FINANCE,status:'LOCKED',alternate:true,token:{departmentCode:FINANCE}},
  {uid:'com-customer',dept:FINANCE,accountKind:'CUSTOMER'},
  {uid:'com-unverified',dept:FINANCE,verified:false},
  {uid:'com-stale-admin',dept:SALES,token:{admin:true}},
  {uid:'com-locked-admin',dept:BOARD,role:'SUPREME_ADMIN',status:'LOCKED',adminRow:true,token:{admin:true}}
];
const payment=(id:string,entity='MIG',beneficiaryUid='other')=>({id,entity,beneficiaryUid,code:'QA-'+id,commissionAmount:100});
async function main(){
 if(!/^(localhost|127\.0\.0\.1):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST??'')) throw Error('Local demo emulator required');
 const env=await initializeTestEnvironment({projectId:'demo-mig-rules',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync('firestore.rules','utf8')}});
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   for(const a of actors){
    const profileId=a.linked?'usr-'+a.uid:a.uid;
    await setDoc(doc(db,'erp_users',profileId),{id:profileId,email:a.uid+'@qa.invalid',fullName:'Synthetic',role:a.role??'STAFF',departmentCode:a.dept,entity:a.entity??'MIG',status:a.status??'ACTIVE',accountKind:a.accountKind??'STAFF'});
    if(a.linked||a.alternate){
     const linkedId=a.alternate?'usr-'+a.uid:profileId;
     if(a.alternate)await setDoc(doc(db,'erp_users',linkedId),{id:linkedId,role:'STAFF',departmentCode:SALES,entity:'MIG',status:'ACTIVE'});
     await setDoc(doc(db,'erp_user_by_email',a.uid+'@qa.invalid'),{profileId:linkedId});
    }
    if(a.adminRow)await setDoc(doc(db,'admins',a.uid),{testOnly:true});
    await setDoc(doc(db,'erp_commissions','own-'+a.uid),payment('own-'+a.uid,'MIG',a.alternate?'usr-'+a.uid:profileId));
   }
   for(const entity of ['MIG','MVN','MSG'])await setDoc(doc(db,'erp_commissions','other-'+entity),payment('other-'+entity,entity));
  });
  const dbFor=(uid:string)=>{const a=actors.find(x=>x.uid===uid)!;return env.authenticatedContext(uid,{email:uid+'@qa.invalid',email_verified:a.verified!==false,...a.token}).firestore();};
  let seq=0;
  async function exercise(uid:string,read:Verdict,write:Verdict,entity='MIG'){
   const db=dbFor(uid),id='created-'+(++seq);
   await check(uid+' GET '+entity,read,()=>getDoc(doc(db,'erp_commissions','other-'+entity)));
   await check(uid+' LIST '+entity,read,()=>getDocs(query(collection(db,'erp_commissions'),where('entity','==',entity))));
   await check(uid+' CREATE '+entity,write,()=>setDoc(doc(db,'erp_commissions',id),payment(id,entity)));
   await check(uid+' UPDATE '+entity,write,()=>updateDoc(doc(db,'erp_commissions','other-'+entity),{code:'EDIT-'+seq}));
  }
  for(const uid of ['com-stale-finance','com-stale-head','com-sales','com-customer','com-unverified','com-stale-admin'])await exercise(uid,'DENY','DENY');
  for(const uid of ['com-finance','com-board','com-admin','com-legacy-finance'])await exercise(uid,'ALLOW','ALLOW');
  await exercise('com-head','ALLOW','DENY');
  await exercise('com-finance','DENY','DENY','MVN');
  for(const uid of ['com-sales','com-legacy-sales','com-locked','com-locked-admin']){
   const a=actors.find(x=>x.uid===uid)!,db=dbFor(uid),beneficiaryUid=a.linked||a.alternate?'usr-'+uid:uid;
   const expected=a.status==='LOCKED'?'DENY':'ALLOW';
   await check(uid+' reads own commission',expected,()=>getDoc(doc(db,'erp_commissions','own-'+uid)));
   await check(uid+' lists own commission',expected,()=>getDocs(query(collection(db,'erp_commissions'),where('beneficiaryUid','==',beneficiaryUid))));
  }
  await check('Finance cannot change amount','DENY',()=>updateDoc(doc(dbFor('com-finance'),'erp_commissions','other-MIG'),{commissionAmount:200}));
  await check('Finance cannot transfer entity','DENY',()=>updateDoc(doc(dbFor('com-finance'),'erp_commissions','other-MIG'),{entity:'MVN'}));
  await check('Admin can change amount','ALLOW',()=>updateDoc(doc(dbFor('com-admin'),'erp_commissions','other-MIG'),{commissionAmount:200}));
  await check('Sales cannot list everyone','DENY',()=>getDocs(collection(dbFor('com-sales'),'erp_commissions')));
  await check('Board can list all entities','ALLOW',()=>getDocs(collection(dbFor('com-board'),'erp_commissions')));
  const finance=dbFor('com-finance');
  await env.withSecurityRulesDisabled(ctx=>updateDoc(doc(ctx.firestore(),'erp_users','com-finance'),{departmentCode:SALES}));
  await check('Same session loses manager LIST after role revoke','DENY',()=>getDocs(query(collection(finance,'erp_commissions'),where('entity','==','MIG'))));
 } finally{
  await env.cleanup();mkdirSync('qa-test-results',{recursive:true});
  const summary={total:results.length,passed:results.filter(x=>x.pass).length,failed:results.filter(x=>!x.pass).length,errors:results.filter(x=>x.actual==='ERROR').length};
  writeFileSync('qa-test-results/commission-live-access.json',JSON.stringify({summary,results},null,2));
  console.log('COMMISSION_SUMMARY|'+JSON.stringify(summary));
  if(!results.length||summary.failed)process.exitCode=1;
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
