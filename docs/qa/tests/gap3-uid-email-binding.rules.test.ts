/**
 * Independent P0 Gap3 regression: a persisted erp_users/{auth.uid} record
 * whose email differs from verified Firebase Auth email is NOT this actor.
 * Synthetic Firestore emulator only; never use a real Firebase project.
 *
 * Stacked on #63 (#61 -> #50). Not a production or end-to-end test.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

type Decision = 'ALLOW' | 'DENY';
type Observed = Decision | 'ERROR';
type Finding = {id:string; expected:Decision; actual:Observed; verdict:'PASS'|'FAIL'|'ERROR'; detail?:string};
const results:Finding[] = [];

async function probe(id:string, expected:Decision, action:()=>Promise<unknown>) {
  let actual:Observed='ALLOW';
  let detail='';
  try { await action(); } catch (e) {
    const error=e as {code?:string;message?:string};
    const message=String(error?.message ?? e);
    actual=error?.code==='permission-denied'||/PERMISSION_DENIED|missing or insufficient permissions/i.test(message)
      ? 'DENY' : 'ERROR';
    if(actual==='ERROR') detail=message.slice(0,300);
  }
  const verdict=actual==='ERROR'?'ERROR':actual===expected?'PASS':'FAIL';
  results.push({id,expected,actual,verdict,...(detail?{detail}:{})});
  console.log('GAP3_UID_EMAIL|' + verdict + '|' + id + '|expected=' + expected + '|actual=' + actual);
}

async function main() {
  if (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT!=='demo-mig-rules')
    throw new Error('Synthetic Emulator project demo-mig-rules required');
  const env=await initializeTestEnvironment({
    projectId:'demo-mig-rules',
    firestore:{host:'127.0.0.1',port:8080,rules:readFileSync('firestore.rules','utf8')}
  });
  try {
    await env.clearFirestore();
    const as=(uid:string,email:string,verified=true)=>
      env.authenticatedContext(uid,{email,email_verified:verified}).firestore();
    const badFinance=as('uid-mismatch-finance','current-finance@qa.invalid');
    const badWarehouse=as('uid-mismatch-warehouse','current-warehouse@qa.invalid');
    const badSales=as('uid-mismatch-sales','current-sales@qa.invalid');
    const goodFinance=as('uid-correct-finance','correct-finance@qa.invalid');
    const goodWarehouse=as('uid-correct-warehouse','correct-warehouse@qa.invalid');
    const goodSales=as('uid-correct-sales','correct-sales@qa.invalid');
    const legacyFinance=as('uid-legacy-finance','legacy-finance@qa.invalid');
    const unverifiedFinance=as('uid-correct-finance','correct-finance@qa.invalid',false);

    await env.withSecurityRulesDisabled(async setup => {
      const db=setup.firestore();
      const staff=async(uid:string,email:string,dept:string,custom:string[])=>setDoc(doc(db,'erp_users',uid),{
        id:uid,email,fullName:'Synthetic ' + uid,role:'STAFF',roleCode:'STAFF',
        accountKind:'STAFF',status:'ACTIVE',entity:'MIG',
        departmentCode:dept,customSubsystems:custom
      });
      await staff('uid-mismatch-finance','previous-finance@qa.invalid','PHONG_TAI_CHINH_KE_TOAN',['15_TAI_CHINH']);
      await staff('uid-mismatch-warehouse','previous-warehouse@qa.invalid','PHONG_MUA_HANG_KHO',['09_KHO_TRUY_XUAT']);
      await staff('uid-mismatch-sales','previous-sales@qa.invalid','PHONG_HANH_CHINH_NHAN_SU',['KD08']);
      await staff('uid-correct-finance','correct-finance@qa.invalid','PHONG_TAI_CHINH_KE_TOAN',['15_TAI_CHINH']);
      await staff('uid-correct-warehouse','correct-warehouse@qa.invalid','PHONG_MUA_HANG_KHO',['09_KHO_TRUY_XUAT']);
      await staff('uid-correct-sales','correct-sales@qa.invalid','PHONG_HANH_CHINH_NHAN_SU',['KD08']);
      // Legacy employee: profile ID differs from Auth UID, but verified email-index resolves it.
      await staff('usr-legacy-finance','legacy-finance@qa.invalid','PHONG_TAI_CHINH_KE_TOAN',['15_TAI_CHINH']);
      await setDoc(doc(db,'erp_user_by_email','legacy-finance@qa.invalid'),{
        email:'legacy-finance@qa.invalid',profileId:'usr-legacy-finance'
      });
      await setDoc(doc(db,'erp_departments','dept-perm-tckt'),{
        id:'dept-perm-tckt',code:'PHONG_TAI_CHINH_KE_TOAN',
        allowedSubsystems:['15_TAI_CHINH','KD08']
      });
      await setDoc(doc(db,'erp_departments','dept-perm-mh'),{
        id:'dept-perm-mh',code:'PHONG_MUA_HANG_KHO',
        allowedSubsystems:['09_KHO_TRUY_XUAT']
      });
      await setDoc(doc(db,'erp_finance_entries','LEDGER-MIG'),{
        id:'LEDGER-MIG',entryCode:'KT-BIND-001',entity:'MIG',amount:12000,
        status:'PENDING',description:'Synthetic ledger'
      });
      await setDoc(doc(db,'erp_inventory','STOCK-MIG'),{
        id:'STOCK-MIG',sku:'SYNTH-STOCK',name:'Synthetic stock',
        entity:'MIG',stockQty:8,unitPrice:100
      });
      await setDoc(doc(db,'erp_payments','PAY-MIG'),{
        id:'PAY-MIG',receiptCode:'PAY-MIG',entity:'MIG',amount:3000,
        status:'REQUESTED',contractId:'CONTRACT-SYNTH'
      });
    });

    // 8 direct-SDK NEGATIVE probes: an unrelated current email must not inherit
    // a stored UID row's Finance/Kho/Sales grants, even if the JWT email is verified.
    await probe('UID-001','DENY',()=>getDoc(doc(badFinance,'erp_finance_entries','LEDGER-MIG')));
    await probe('UID-002','DENY',()=>getDocs(query(collection(badFinance,'erp_finance_entries'),where('entity','==','MIG'))));
    await probe('UID-003','DENY',()=>setDoc(doc(badFinance,'erp_finance_entries','FORGED-LEDGER'),{
      id:'FORGED-LEDGER',entryCode:'KT-FORGE',amount:120,status:'PENDING',entity:'MIG'
    }));
    await probe('UID-004','DENY',()=>getDoc(doc(badWarehouse,'erp_inventory','STOCK-MIG')));
    await probe('UID-005','DENY',()=>updateDoc(doc(badWarehouse,'erp_inventory','STOCK-MIG'),{stockQty:10000}));
    await probe('UID-006','DENY',()=>getDoc(doc(badSales,'erp_payments','PAY-MIG')));
    await probe('UID-007','DENY',()=>setDoc(doc(badSales,'erp_payments','FORGED-PAY'),{
      id:'FORGED-PAY',receiptCode:'FORGED-PAY',entity:'MIG',contractId:'C',amount:100,status:'REQUESTED'
    }));
    await probe('UID-008','DENY',()=>updateDoc(doc(badSales,'erp_payments','PAY-MIG'),{description:'forged'}));

    // Positive compatibility: correctly bound UID profiles and genuine legacy email-linked staff.
    await probe('UID-009','ALLOW',()=>getDoc(doc(goodFinance,'erp_finance_entries','LEDGER-MIG')));
    await probe('UID-010','ALLOW',()=>setDoc(doc(goodFinance,'erp_finance_entries','LEGIT-LEDGER'),{
      id:'LEGIT-LEDGER',entryCode:'KT-VALID',entity:'MIG',amount:100,status:'PENDING'
    }));
    await probe('UID-011','ALLOW',()=>getDoc(doc(goodWarehouse,'erp_inventory','STOCK-MIG')));
    await probe('UID-012','ALLOW',()=>updateDoc(doc(goodWarehouse,'erp_inventory','STOCK-MIG'),{stockQty:7}));
    await probe('UID-013','ALLOW',()=>getDoc(doc(goodSales,'erp_payments','PAY-MIG')));
    await probe('UID-014','ALLOW',()=>setDoc(doc(goodSales,'erp_payments','LEGIT-PAY'),{
      id:'LEGIT-PAY',receiptCode:'LEGIT-PAY',entity:'MIG',amount:100,status:'REQUESTED',contractId:'C'
    }));
    await probe('UID-015','ALLOW',()=>getDoc(doc(legacyFinance,'erp_finance_entries','LEDGER-MIG')));
    await probe('UID-016','DENY',()=>getDoc(doc(unverifiedFinance,'erp_finance_entries','LEDGER-MIG')));

    const summary={scope:'Gap3 UID/email-binding; synthetic Firestore Emulator only',
      total:results.length,passed:results.filter(x=>x.verdict==='PASS').length,
      failed:results.filter(x=>x.verdict==='FAIL').length,
      errors:results.filter(x=>x.verdict==='ERROR').length,results};
    mkdirSync('qa-test-results',{recursive:true});
    writeFileSync('qa-test-results/gap3-uid-email-binding.json',JSON.stringify(summary,null,2)+'\n');
    console.log('GAP3_UID_EMAIL_SUMMARY|'+JSON.stringify({
      total:summary.total,passed:summary.passed,failed:summary.failed,errors:summary.errors
    }));
    if(summary.failed||summary.errors)process.exitCode=1;
  } finally {
    await env.cleanup();
  }
}

main().catch(e=>{console.error('GAP3_UID_EMAIL_FATAL',e);process.exitCode=1;});
