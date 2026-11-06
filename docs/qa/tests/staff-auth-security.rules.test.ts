import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {readFileSync} from 'node:fs';
import {doc,getDoc,setDoc,updateDoc} from 'firebase/firestore';
async function main(){
 const env=await initializeTestEnvironment({projectId:'demo-mig-rules',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync('firestore.rules','utf8')}});
 let total=0,failed=0;
 async function probe(name:string,expected:'ALLOW'|'DENY',fn:()=>Promise<unknown>){let actual='ALLOW';try{await fn();}catch(e){actual=(e as {code?:string}).code==='permission-denied'?'DENY':'ERROR';}total++;if(actual!==expected)failed++;console.log('AUTH_RULE_SECURITY|'+(actual===expected?'PASS':'FAIL')+'|'+name+'|'+actual);}
 try{
  await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{
   await setDoc(doc(ctx.firestore(),'erp_users','reset-user'),{id:'reset-user',email:'reset-user@qa.invalid',fullName:'Nhân sự thử',roleCode:'STAFF',role:'STAFF',departmentCode:'PHONG_TAI_CHINH_KE_TOAN',entity:'MIG',status:'ACTIVE',authPasswordResetRequired:true,mustChangePassword:true});
   await setDoc(doc(ctx.firestore(),'erp_users','normal-user'),{id:'normal-user',email:'normal-user@qa.invalid',fullName:'Nhân sự thử',roleCode:'STAFF',role:'STAFF',departmentCode:'PHONG_KINH_DOANH',entity:'MIG',status:'ACTIVE'});
   await setDoc(doc(ctx.firestore(),'erp_employees','payroll-private'),{id:'payroll-private',entity:'MIG',baseSalary:100});
   await setDoc(doc(ctx.firestore(),'erp_auth_security','reset-user'),{required:true,digest:'synthetic-hash',salt:'synthetic-salt'});
  });
  const claims={email:'reset-user@qa.invalid',email_verified:true,departmentCode:'PHONG_TAI_CHINH_KE_TOAN'};
  const old=env.authenticatedContext('reset-user',claims).firestore();
  const pending=env.authenticatedContext('reset-user',{...claims,passwordResetRequired:true}).firestore();
  const normal=env.authenticatedContext('normal-user',{email:'normal-user@qa.invalid',email_verified:true}).firestore();
  await probe('Positive active staff self-edits safe name field','ALLOW',()=>updateDoc(doc(normal,'erp_users','normal-user'),{fullName:'Tên cập nhật'}));
  await probe('Old token cannot read payroll during persisted reset','DENY',()=>getDoc(doc(old,'erp_employees','payroll-private')));
  await probe('Fresh reset token cannot use Finance claims','DENY',()=>setDoc(doc(pending,'erp_finance_entries','blocked-entry'),{id:'blocked-entry',entity:'MIG',amount:1,status:'PENDING'}));
  await probe('Cannot self-clear persisted auth reset flag','DENY',()=>updateDoc(doc(old,'erp_users','reset-user'),{authPasswordResetRequired:false}));
  await probe('Cannot self-clear UI reset flag','DENY',()=>updateDoc(doc(old,'erp_users','reset-user'),{mustChangePassword:false}));
  await probe('Cannot read server password digest','DENY',()=>getDoc(doc(old,'erp_auth_security','reset-user')));
  await probe('Pending user can read own profile for rotation screen','ALLOW',()=>getDoc(doc(pending,'erp_users','reset-user')));
  console.log('AUTH_RULE_SECURITY_SUMMARY|'+JSON.stringify({total,passed:total-failed,failed}));if(failed)process.exitCode=1;
 }finally{await env.cleanup();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
