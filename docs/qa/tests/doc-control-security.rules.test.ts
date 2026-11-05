import {readFileSync} from 'node:fs';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc} from 'firebase/firestore';
const results:Array<boolean>=[];
async function probe(name:string,expected:'ALLOW'|'DENY',op:()=>Promise<unknown>){let actual='ALLOW';try{await op();}catch(e){actual=(e as {code?:string}).code==='permission-denied'?'DENY':'ERROR';}results.push(actual===expected);console.log('DOC_RULE_SECURITY|'+(actual===expected?'PASS':'FAIL')+'|'+name+'|'+actual);}
async function main(){
 const env=await initializeTestEnvironment({projectId:'demo-mig-rules',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync('firestore.rules','utf8')}});
 try{
 await env.clearFirestore();
 const ticket={id:'apr-doc-sec',title:'Synthetic pending',status:'Chờ phê duyệt',sourceType:'erp_doc_revisions',sourceId:'doc-mig-sec-01-r-a',moduleCode:'21_KIEM_SOAT_TAI_LIEU',kind:'DOC_REVISION',entity:'MIG',requesterUid:'other',approverUids:['legit']};
 await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),'erp_users','sec-staff'),{id:'sec-staff',email:'sec-staff@qa.invalid',role:'STAFF',departmentCode:'PHONG_KINH_DOANH',entity:'MIG',status:'ACTIVE'});await setDoc(doc(ctx.firestore(),'erp_approvals',ticket.id),ticket);});
 const db=env.authenticatedContext('sec-staff',{email:'sec-staff@qa.invalid',email_verified:true}).firestore();
 await probe('B2 cannot add self approver','DENY',()=>updateDoc(doc(db,'erp_approvals',ticket.id),{approverUids:['sec-staff']}));
 await probe('B2 cannot retarget pending document source','DENY',()=>updateDoc(doc(db,'erp_approvals',ticket.id),{sourceId:'doc-mig-sec-02-r-a'}));
 await probe('B1 cannot create module-only document ticket','DENY',()=>setDoc(doc(db,'erp_approvals','fake-module'),{...ticket,id:'fake-module',sourceType:'erp_projects'}));
 await probe('B1 cannot create kind-only document ticket','DENY',()=>setDoc(doc(db,'erp_approvals','fake-kind'),{...ticket,id:'fake-kind',sourceType:'erp_projects',moduleCode:'13_DU_AN'}));
 await probe('B1 cannot reserve server doc ticket prefix','DENY',()=>setDoc(doc(db,'erp_approvals','apr-doc-planted'),{...ticket,id:'apr-doc-planted',sourceType:'erp_projects',moduleCode:'13_DU_AN',kind:'OTHER'}));
 await probe('Positive generic request still creates','ALLOW',()=>setDoc(doc(db,'erp_approvals','generic-request'),{id:'generic-request',title:'Ordinary request',status:'Chờ phê duyệt',sourceType:'erp_projects',moduleCode:'13_DU_AN',kind:'OTHER',entity:'MIG',requesterUid:'sec-staff'}));
 await probe('Positive generic metadata still updates','ALLOW',()=>updateDoc(doc(db,'erp_approvals','generic-request'),{brief:'Ordinary metadata'}));
 await probe('B2 admin client cannot delete server doc ticket','DENY',()=>deleteDoc(doc(env.authenticatedContext('sec-admin',{email:'sec-admin@qa.invalid',email_verified:true,admin:true}).firestore(),'erp_approvals',ticket.id)));

 await env.withSecurityRulesDisabled(async ctx=>{
  await setDoc(doc(ctx.firestore(),'erp_users','reset-admin'),{id:'reset-admin',email:'reset-admin@qa.invalid',role:'SUPREME_ADMIN',departmentCode:'BAN_TONG_GIAM_DOC',entity:'ALL',status:'ACTIVE',authPasswordResetRequired:true});
  await setDoc(doc(ctx.firestore(),'erp_doc_register','doc-mig-reset-01'),{id:'doc-mig-reset-01',entity:'MIG'});
 });
 const resetAdminClaims={email:'reset-admin@qa.invalid',email_verified:true,admin:true,role:'SUPREME_ADMIN'};
 await probe('Reset admin old token cannot read controlled register','DENY',()=>getDoc(doc(env.authenticatedContext('reset-admin',resetAdminClaims).firestore(),'erp_doc_register','doc-mig-reset-01')));
 await env.withSecurityRulesDisabled(async ctx=>{await updateDoc(doc(ctx.firestore(),'erp_users','reset-admin'),{authPasswordResetRequired:false});});
 await probe('Reset admin fresh token cannot read controlled register','DENY',()=>getDoc(doc(env.authenticatedContext('reset-admin',{...resetAdminClaims,passwordResetRequired:true}).firestore(),'erp_doc_register','doc-mig-reset-01')));
 await probe('Positive rotated admin can read controlled register','ALLOW',()=>getDoc(doc(env.authenticatedContext('reset-admin',resetAdminClaims).firestore(),'erp_doc_register','doc-mig-reset-01')));
 console.log('DOC_RULE_SECURITY_SUMMARY|'+JSON.stringify({total:results.length,passed:results.filter(Boolean).length,failed:results.filter(x=>!x).length}));if(results.some(x=>!x))process.exitCode=1;
 }finally{await env.cleanup();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
