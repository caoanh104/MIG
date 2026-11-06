/**
 * Independent Gap3 QA: PARTNER/SUPPLIER account kinds are never MIG employees,
 * regardless of stale financeDuty, department or customSubsystems.
 * Synthetic Firestore Emulator demo-mig-rules ONLY. No Production I/O.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

type Decision='ALLOW'|'DENY';
type Result={id:string;expected:Decision;actual:Decision|'ERROR';verdict:'PASS'|'FAIL'|'ERROR';detail?:string};
const results:Result[]=[];
async function check(id:string,expected:Decision,action:()=>Promise<unknown>){
  let actual:'ALLOW'|'DENY'|'ERROR'='ALLOW';let detail='';
  try{await action();}catch(error){
    const e=error as {code?:string;message?:string};
    const message=String(e?.message??error);
    actual=e?.code==='permission-denied'||/PERMISSION_DENIED|missing or insufficient permissions/i.test(message)
      ? 'DENY':'ERROR';
    if(actual==='ERROR')detail=message.slice(0,300);
  }
  const verdict=actual==='ERROR'?'ERROR':actual===expected?'PASS':'FAIL';
  results.push({id,expected,actual,verdict,...(detail?{detail}:{})});
  console.log('GAP3_NONSTAFF|'+verdict+'|'+id+'|expected='+expected+'|actual='+actual);
}
async function main(){
  if(process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT!=='demo-mig-rules')
    throw new Error('Refusing any non-demo project');
  const env=await initializeTestEnvironment({
    projectId:'demo-mig-rules',
    firestore:{host:'127.0.0.1',port:8080,rules:readFileSync('firestore.rules','utf8')}
  });
  try{
    await env.clearFirestore();
    const as=(uid:string)=>env.authenticatedContext(uid,{email:uid+'@qa.invalid',email_verified:true}).firestore();
    const partner=as('kind-partner');
    const supplier=as('kind-supplier');
    const staffFinance=as('kind-staff-finance');
    const staffWarehouse=as('kind-staff-warehouse');
    const staffSales=as('kind-staff-sales');
    const legacy=as('kind-legacy');
    await env.withSecurityRulesDisabled(async setup=>{
      const db=setup.firestore();
      const staff=async(uid:string,dept:string,grant:string[],kind?:string)=>{
        const profile:Record<string,unknown>={
          id:uid,email:uid+'@qa.invalid',role:'STAFF',roleCode:'STAFF',
          status:'ACTIVE',entity:'MIG',departmentCode:dept,customSubsystems:grant,
          financeDuty:'KE_TOAN_TRUONG'
        };
        if(kind!==undefined)profile.accountKind=kind;
        await setDoc(doc(db,'erp_users',uid),profile);
      };
      // Nonstaff kinds deliberately carry maximal stale internal metadata.
      await staff('kind-partner','PHONG_TAI_CHINH_KE_TOAN',['15_TAI_CHINH','09_KHO_TRUY_XUAT','KD08'],'PARTNER');
      await staff('kind-supplier','PHONG_MUA_HANG_KHO',['15_TAI_CHINH','09_KHO_TRUY_XUAT','KD08'],'SUPPLIER');
      await staff('kind-staff-finance','PHONG_TAI_CHINH_KE_TOAN',['15_TAI_CHINH'],'STAFF');
      await staff('kind-staff-warehouse','PHONG_MUA_HANG_KHO',['09_KHO_TRUY_XUAT'],'STAFF');
      await staff('kind-staff-sales','PHONG_HANH_CHINH_NHAN_SU',['KD08'],'STAFF');
      // Pre-accountKind legacy MIG staff is intentionally supported.
      await staff('kind-legacy','PHONG_TAI_CHINH_KE_TOAN',['15_TAI_CHINH']);
      await setDoc(doc(db,'erp_departments','dept-perm-tckt'),{
        id:'dept-perm-tckt',code:'PHONG_TAI_CHINH_KE_TOAN',allowedSubsystems:['15_TAI_CHINH','KD08']
      });
      await setDoc(doc(db,'erp_departments','dept-perm-mh'),{
        id:'dept-perm-mh',code:'PHONG_MUA_HANG_KHO',allowedSubsystems:['09_KHO_TRUY_XUAT']
      });
      await setDoc(doc(db,'erp_finance_entries','KIND-LEDGER'),{
        id:'KIND-LEDGER',entryCode:'KT-KIND',entity:'MIG',amount:120,status:'PENDING'
      });
      await setDoc(doc(db,'erp_inventory','KIND-STOCK'),{
        id:'KIND-STOCK',entity:'MIG',sku:'KIND-SKU',name:'Synthetic',stockQty:6,unitPrice:50
      });
      await setDoc(doc(db,'erp_payments','KIND-PAY'),{
        id:'KIND-PAY',receiptCode:'KIND-PAY',entity:'MIG',contractId:'SYNTH',amount:150,status:'REQUESTED'
      });
    });

    // Eight distinct direct-SDK paths cover read and mutate gates across all Gap3 collections.
    await check('NK-001','DENY',()=>getDoc(doc(partner,'erp_finance_entries','KIND-LEDGER')));
    await check('NK-002','DENY',()=>getDocs(query(collection(partner,'erp_finance_entries'),where('entity','==','MIG'))));
    await check('NK-003','DENY',()=>setDoc(doc(partner,'erp_finance_entries','KIND-FORGED'),{
      id:'KIND-FORGED',entryCode:'KT-FORGED',entity:'MIG',amount:10,status:'PENDING'
    }));
    await check('NK-004','DENY',()=>getDoc(doc(partner,'erp_inventory','KIND-STOCK')));
    await check('NK-005','DENY',()=>updateDoc(doc(partner,'erp_inventory','KIND-STOCK'),{stockQty:999}));
    await check('NK-006','DENY',()=>getDoc(doc(partner,'erp_payments','KIND-PAY')));
    await check('NK-007','DENY',()=>setDoc(doc(partner,'erp_payments','KIND-PAY-FORGED'),{
      id:'KIND-PAY-FORGED',receiptCode:'KIND-PAY-FORGED',entity:'MIG',
      contractId:'SYNTH',amount:15,status:'REQUESTED'
    }));
    await check('NK-008','DENY',()=>updateDoc(doc(partner,'erp_payments','KIND-PAY'),{description:'tampered'}));
    await check('NK-009','DENY',()=>getDoc(doc(supplier,'erp_inventory','KIND-STOCK')));

    // Positive controls guard ordinary STAFF and old MIG staff with missing kind.
    await check('NK-010','ALLOW',()=>getDoc(doc(staffFinance,'erp_finance_entries','KIND-LEDGER')));
    await check('NK-011','ALLOW',()=>setDoc(doc(staffFinance,'erp_finance_entries','KIND-VALID'),{
      id:'KIND-VALID',entryCode:'KT-VALID',entity:'MIG',amount:10,status:'PENDING'
    }));
    await check('NK-012','ALLOW',()=>getDoc(doc(staffWarehouse,'erp_inventory','KIND-STOCK')));
    await check('NK-013','ALLOW',()=>updateDoc(doc(staffWarehouse,'erp_inventory','KIND-STOCK'),{stockQty:5}));
    await check('NK-014','ALLOW',()=>getDoc(doc(staffSales,'erp_payments','KIND-PAY')));
    await check('NK-015','ALLOW',()=>setDoc(doc(staffSales,'erp_payments','KIND-SALES-OK'),{
      id:'KIND-SALES-OK',receiptCode:'KIND-SALES-OK',entity:'MIG',contractId:'SYNTH',amount:12,status:'REQUESTED'
    }));
    await check('NK-016','ALLOW',()=>getDoc(doc(legacy,'erp_finance_entries','KIND-LEDGER')));

    const summary={scope:'Gap3 nonstaff account kinds; synthetic Firestore Emulator only',
      total:results.length,passed:results.filter(x=>x.verdict==='PASS').length,
      failed:results.filter(x=>x.verdict==='FAIL').length,
      errors:results.filter(x=>x.verdict==='ERROR').length,results};
    mkdirSync('qa-test-results',{recursive:true});
    writeFileSync('qa-test-results/gap3-nonstaff-kind.json',JSON.stringify(summary,null,2)+'\n');
    console.log('GAP3_NONSTAFF_SUMMARY|'+JSON.stringify({
      total:summary.total,passed:summary.passed,failed:summary.failed,errors:summary.errors
    }));
    if(summary.failed||summary.errors)process.exitCode=1;
  }finally{await env.cleanup();}
}
main().catch(e=>{console.error('GAP3_NONSTAFF_FATAL',e);process.exitCode=1;});
