/**
 * MIG Gap3 Shared-Auth admin isolation regression.
 * Runs ONLY against local Firestore Emulator project demo-mig-rules.
 * RED is intentional before the scoped repair: Auth admin claims belong to
 * the entire Firebase project, not necessarily to MIG.
 */
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {collection,deleteDoc,doc,getDoc,getDocs,query,setDoc,updateDoc,where} from 'firebase/firestore';

type Verdict='PASS'|'FAIL'|'ERROR';
type Finding={id:string; title:string; expected:'ALLOW'|'DENY'; actual:'ALLOW'|'DENY'|'ERROR'; verdict:Verdict; detail?:string};
const findings:Finding[]=[];
async function check(id:string,title:string,expected:'ALLOW'|'DENY',run:()=>Promise<unknown>){
  let actual:'ALLOW'|'DENY'|'ERROR'='ALLOW';
  let detail='';
  try{ await run(); }catch(error){
    const e=error as {code?:string;message?:string};
    const message=String(e?.message||error);
    actual=e?.code==='permission-denied'||/PERMISSION_DENIED|missing or insufficient permissions/i.test(message)?'DENY':'ERROR';
    if(actual==='ERROR')detail=message.slice(0,300);
  }
  const verdict=actual==='ERROR'?'ERROR':actual===expected?'PASS':'FAIL';
  findings.push({id,title,expected,actual,verdict,...(detail?{detail}:{})});
  console.log('GAP3_SHARED_AUTH|'+verdict+'|'+id+'|'+title+'|expected='+expected+'|actual='+actual);
}
async function main(){
  const env=await initializeTestEnvironment({
    projectId:'demo-mig-rules',
    firestore:{host:'127.0.0.1',port:8080,rules:readFileSync('firestore.rules','utf8')}
  });
  try{
    await env.clearFirestore();
    const context=(uid:string,email:string,claims:Record<string,unknown>={})=>
      env.authenticatedContext(uid,{email,email_verified:true,...claims}).firestore();
    const foreign=context('cross-app-admin','foreign@anotherapp.invalid',{
      app:'unrelated-erp',migStaff:false,admin:true,role:'SUPREME_ADMIN'
    });
    const foreignAdminsIndex=context('cross-app-legacy','legacy@anotherapp.invalid',{
      app:'unrelated-erp',migStaff:false
    });
    const canonical=context('mig-admin','mig-admin@qa.invalid',{
      app:'mig',migStaff:true,admin:true,role:'SUPREME_ADMIN'
    });
    const finance=context('finance-staff','fin-staff@qa.invalid',{
      app:'mig',migStaff:true,departmentCode:'PHONG_TAI_CHINH_KE_TOAN'
    });
    const warehouse=context('warehouse-staff','warehouse@qa.invalid',{
      app:'mig',migStaff:true,departmentCode:'PHONG_MUA_HANG_KHO'
    });
    const hr=context('ordinary-hr','ordinary-hr@qa.invalid',{app:'mig',migStaff:true});
    const badStale=context('demoted-admin','demoted@qa.invalid',{
      app:'mig',migStaff:true,admin:true,role:'SUPREME_ADMIN'
    });
    await env.withSecurityRulesDisabled(async(setup)=>{
      const db=setup.firestore();
      const staff=(uid:string,email:string,role:string,departmentCode:string,entity:string)=>
        setDoc(doc(db,'erp_users',uid),{
          id:uid,email,role,roleCode:role,accountKind:'STAFF',status:'ACTIVE',
          departmentCode,entity,customSubsystems:[]
        });
      await staff('mig-admin','mig-admin@qa.invalid','SUPREME_ADMIN','BAN_TONG_GIAM_DOC','ALL');
      await staff('finance-staff','fin-staff@qa.invalid','STAFF','PHONG_TAI_CHINH_KE_TOAN','MIG');
      await staff('warehouse-staff','warehouse@qa.invalid','STAFF','PHONG_MUA_HANG_KHO','MIG');
      await staff('ordinary-hr','ordinary-hr@qa.invalid','STAFF','PHONG_HANH_CHINH_NHAN_SU','MIG');
      await staff('demoted-admin','demoted@qa.invalid','STAFF','PHONG_HANH_CHINH_NHAN_SU','MIG');
      await setDoc(doc(db,'admins','cross-app-legacy'),{email:'legacy@anotherapp.invalid'});
      for(const [id,subsystems] of [
        ['dept-perm-tckt',['15_TAI_CHINH','KD08']],
        ['dept-perm-mh',['09_KHO_TRUY_XUAT']]
      ] as [string,string[]][]){
        await setDoc(doc(db,'erp_departments',id),{id,allowedSubsystems:subsystems});
      }
      for(const suffix of ['read','update','delete','ok']){
        await setDoc(doc(db,'erp_finance_entries','gap3-auth-f-'+suffix),{
          id:'gap3-auth-f-'+suffix,entryCode:'F-'+suffix,amount:15000,status:'PENDING',entity:'MIG',
          description:'finance fixture'
        });
        await setDoc(doc(db,'erp_inventory','gap3-auth-i-'+suffix),{
          id:'gap3-auth-i-'+suffix,sku:'SKU-'+suffix,name:'Inventory fixture',
          stockQty:3,unitPrice:24000,entity:'MIG'
        });
        await setDoc(doc(db,'erp_payments','GAP3-AUTH-'+suffix.toUpperCase()),{
          id:'GAP3-AUTH-'+suffix.toUpperCase(),receiptCode:'GAP3-AUTH-'+suffix.toUpperCase(),
          amount:18000,status:'REQUESTED',accountingStatus:'PENDING_ACCOUNTING',entity:'MIG',
          contractId:'HD-SYNTH'
        });
      }
      await setDoc(doc(db,'erp_finance_entries','gap3-auth-cross-mvn'),{
        id:'gap3-auth-cross-mvn',entryCode:'CROSS-MVN',amount:15000,status:'PENDING',entity:'MVN'
      });
    });
    // Cross-product admin token must not be treated as MIG's administrator.
    await check('SA-001','Foreign app admin cannot GET MIG Finance','DENY',
      ()=>getDoc(doc(foreign,'erp_finance_entries','gap3-auth-f-read')));
    await check('SA-002','Foreign app admin cannot LIST MIG Finance','DENY',
      ()=>getDocs(query(collection(foreign,'erp_finance_entries'),where('entity','==','MIG'))));
    await check('SA-003','Foreign app admin cannot CREATE MIG Finance','DENY',
      ()=>setDoc(doc(foreign,'erp_finance_entries','gap3-auth-f-forged'),{
        id:'gap3-auth-f-forged',entryCode:'FORGED',amount:777,status:'PAID',entity:'MIG'
      }));
    await check('SA-004','Foreign app admin cannot UPDATE MIG Finance','DENY',
      ()=>updateDoc(doc(foreign,'erp_finance_entries','gap3-auth-f-update'),{amount:999}));
    await check('SA-005','Foreign app admin cannot DELETE MIG Finance','DENY',
      ()=>deleteDoc(doc(foreign,'erp_finance_entries','gap3-auth-f-delete')));
    await check('SA-006','Foreign app admin cannot GET MIG Inventory','DENY',
      ()=>getDoc(doc(foreign,'erp_inventory','gap3-auth-i-read')));
    await check('SA-007','Foreign app admin cannot LIST MIG Inventory','DENY',
      ()=>getDocs(query(collection(foreign,'erp_inventory'),where('entity','==','MIG'))));
    await check('SA-008','Foreign app admin cannot UPDATE MIG Inventory','DENY',
      ()=>updateDoc(doc(foreign,'erp_inventory','gap3-auth-i-update'),{stockQty:999}));
    await check('SA-009','Foreign app admin cannot DELETE MIG Inventory','DENY',
      ()=>deleteDoc(doc(foreign,'erp_inventory','gap3-auth-i-delete')));
    await check('SA-010','Foreign app admin cannot GET MIG Payments','DENY',
      ()=>getDoc(doc(foreign,'erp_payments','GAP3-AUTH-READ')));
    await check('SA-011','Foreign app admin cannot LIST MIG Payments','DENY',
      ()=>getDocs(query(collection(foreign,'erp_payments'),where('entity','==','MIG'))));
    await check('SA-012','Foreign app admin cannot CREATE confirmed MIG Payment','DENY',
      ()=>setDoc(doc(foreign,'erp_payments','GAP3-AUTH-FORGED'),{
        id:'GAP3-AUTH-FORGED',receiptCode:'GAP3-AUTH-FORGED',amount:777,
        status:'PAID',accountingStatus:'CONFIRMED_BY_ACCOUNTING',
        confirmedByAccountant:'Forged',entity:'MIG',contractId:'HD-SYNTH'
      }));
    await check('SA-013','Foreign app admin cannot UPDATE MIG Payment into PAID','DENY',
      ()=>updateDoc(doc(foreign,'erp_payments','GAP3-AUTH-UPDATE'),{
        status:'PAID',accountingStatus:'CONFIRMED_BY_ACCOUNTING'
      }));
    await check('SA-014','Foreign app admin cannot DELETE MIG Payment','DENY',
      ()=>deleteDoc(doc(foreign,'erp_payments','GAP3-AUTH-DELETE')));
    await check('SA-015','Foreign app admin from legacy admins index cannot GET finance','DENY',
      ()=>getDoc(doc(foreignAdminsIndex,'erp_finance_entries','gap3-auth-f-read')));
    await check('SA-016','Foreign app admin from legacy admins index cannot DELETE inventory','DENY',
      ()=>deleteDoc(doc(foreignAdminsIndex,'erp_inventory','gap3-auth-i-delete')));
    // Current persisted identity wins over stale project-wide admin token.
    await check('SA-017','Demoted MIG staff with stale admin token cannot GET Finance','DENY',
      ()=>getDoc(doc(badStale,'erp_finance_entries','gap3-auth-f-read')));
    // Valid existing MIG routes MUST continue to work after security fix.
    await check('SA-018','Canonical MIG admin with UID and current role can GET cross-entity Finance','ALLOW',
      ()=>getDoc(doc(canonical,'erp_finance_entries','gap3-auth-cross-mvn')));
    await check('SA-019','Canonical MIG admin can UPDATE Finance','ALLOW',
      ()=>updateDoc(doc(canonical,'erp_finance_entries','gap3-auth-f-ok'),{description:'MIG admin edit'}));
    await check('SA-020','Canonical MIG admin can DELETE MIG Payment','ALLOW',
      ()=>deleteDoc(doc(canonical,'erp_payments','GAP3-AUTH-OK')));
    await check('SA-021','Canonical Finance staff retains GET same-entity ledger','ALLOW',
      ()=>getDoc(doc(finance,'erp_finance_entries','gap3-auth-f-read')));
    await check('SA-022','Canonical Warehouse staff retains stock update','ALLOW',
      ()=>updateDoc(doc(warehouse,'erp_inventory','gap3-auth-i-ok'),{stockQty:2}));
    await check('SA-023','Canonical ordinary HR can still CREATE same-entity PENDING payment','ALLOW',
      ()=>setDoc(doc(hr,'erp_payments','GAP3-AUTH-PENDING'),{
        id:'GAP3-AUTH-PENDING',receiptCode:'GAP3-AUTH-PENDING',amount:700,
        status:'REQUESTED',accountingStatus:'PENDING_ACCOUNTING',
        contractId:'HD-SYNTH',entity:'MIG'
      }));
    const report={
      scope:'Only synthetic Firebase Emulator data, no Production',
      base:'Gap3 #50 + CUSTOMER QA #61; 17 DENY and 6 ALLOW checks',
      total:findings.length,passed:findings.filter(x=>x.verdict==='PASS').length,
      failed:findings.filter(x=>x.verdict==='FAIL').length,
      errors:findings.filter(x=>x.verdict==='ERROR').length,findings
    };
    mkdirSync('qa-test-results',{recursive:true});
    writeFileSync('qa-test-results/mig-gap3-shared-auth-admin.json',JSON.stringify(report,null,2)+'\n');
    console.log('GAP3_SHARED_AUTH_SUMMARY|total='+report.total+'|passed='+report.passed+'|failed='+report.failed+'|errors='+report.errors);
    if(report.failed||report.errors)process.exitCode=1;
  }finally{await env.cleanup();}
}
main().catch(e=>{console.error('GAP3_SHARED_AUTH_FATAL',e);process.exitCode=1;});
