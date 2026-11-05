/**
 * MIG Gap 3: subsystem permission enforcement at the Firestore server boundary.
 * Baseline security probes: missing module rights MUST NOT be bypassed by direct SDK calls.
 * These tests intentionally fail until server rules are aligned with the approved policy.
 * Run ONLY in Firebase Emulator with demo-mig-rules; all documents are artificial.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteField, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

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
      // Canonical MIG admin positive fixture: project-wide Auth admin without
      // a live MIG UID profile must NOT be the success control for Gap3.
      await setDoc(doc(db,'erp_users','gap3-admin'),{
        id:'gap3-admin',email:'admin@qa.invalid',fullName:'MIG administrator',
        role:'SUPREME_ADMIN',roleCode:'SUPREME_ADMIN',
        accountKind:'STAFF',departmentCode:'BAN_TONG_GIAM_DOC',
        entity:'ALL',status:'ACTIVE',customSubsystems:[]
      });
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
      await setDoc(doc(db,'erp_payments','PT-GAP3-MVN-EXISTING'),{
        id:'PT-GAP3-MVN-EXISTING',receiptCode:'PT-GAP3-MVN-EXISTING',amount:200000,
        status:'REQUESTED',entity:'MVN',contractId:'HD-DEMO-MVN'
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

    // Important: grants are data-driven, not Auth token claims or UI toggles.
    const staleDepartmentToken = context('gap3-hr', 'hr@qa.invalid', {departmentCode:'PHONG_TAI_CHINH_KE_TOAN'});
    const noProfile = context('gap3-outsider', 'outside@qa.invalid');
    const anonymous = env.unauthenticatedContext().firestore();
    await check('G3-014','Spoofed finance department token cannot override staff profile ACL','15_TAI_CHINH','DENY',
      ()=>getDoc(doc(staleDepartmentToken,'erp_finance_entries','qa-gap3-finance-mig')));
    await check('G3-015','Ordinary HR cannot grant themself Finance via direct profile UPDATE','15_TAI_CHINH','DENY',
      ()=>updateDoc(doc(hr,'erp_users','gap3-hr'),{customSubsystems:['15_TAI_CHINH']}));
    await check('G3-016','Authenticated outsider without any staff profile denied','15_TAI_CHINH','DENY',
      ()=>getDoc(doc(noProfile,'erp_finance_entries','qa-gap3-finance-mig')));
    await check('G3-017','Unauthenticated caller denied','15_TAI_CHINH','DENY',
      ()=>getDoc(doc(anonymous,'erp_finance_entries','qa-gap3-finance-mig')));
    await check('G3-018','HR without KD08 cannot LIST payment receipts','KD08','DENY',
      ()=>getDocs(query(collection(hr,'erp_payments'),where('entity','==','MIG'))));
    await check('G3-019','Warehouse custom-grant staff can LIST same-entity inventory','09_KHO_TRUY_XUAT','ALLOW',
      ()=>getDocs(query(collection(hrWithWarehouse,'erp_inventory'),where('entity','==','MIG'))));
    await check('G3-020','Finance staff can LIST same-entity finance ledger','15_TAI_CHINH','ALLOW',
      ()=>getDocs(query(collection(finance,'erp_finance_entries'),where('entity','==','MIG'))));
    await check('G3-021','Custom Finance grant alone cannot LIST MVN finance ledger','15_TAI_CHINH','DENY',
      ()=>getDocs(query(collection(hrWithFinance,'erp_finance_entries'),where('entity','==','MVN'))));
    // Verify revocation takes effect at the rules boundary without token refresh.
    await env.withSecurityRulesDisabled(async(setup)=>{
      await updateDoc(doc(setup.firestore(),'erp_users','gap3-hr-finance'),{customSubsystems:[]});
    });
    await check('G3-022','Revoked custom Finance grant immediately denies GET','15_TAI_CHINH','DENY',
      ()=>getDoc(doc(hrWithFinance,'erp_finance_entries','qa-gap3-finance-mig')));
    await env.withSecurityRulesDisabled(async(setup)=>{
      await updateDoc(doc(setup.firestore(),'erp_departments','dept-perm-tckt'),
        {allowedSubsystems:['01_DIEU_HANH']});
    });
    await check('G3-023','Revoked Finance department module immediately denies GET','15_TAI_CHINH','DENY',
      ()=>getDoc(doc(finance,'erp_finance_entries','qa-gap3-finance-mig')));
    await env.withSecurityRulesDisabled(async(setup)=>{
      await updateDoc(doc(setup.firestore(),'erp_departments','dept-perm-tckt'),
        {allowedSubsystems:['01_DIEU_HANH','15_TAI_CHINH','KD08']});
      await setDoc(doc(setup.firestore(),'erp_users','gap3-hr-alias'),{
        id:'gap3-hr-alias',email:'hr-alias@qa.invalid',fullName:'Alias',role:'STAFF',
        departmentCode:'PHONG_HANH_CHINH_NHAN_SU',entity:'MIG',status:'ACTIVE',
        customSubsystems:['05_BAO_GIA_HOP_DONG']
      });
    });
    await check('G3-024','Restored Finance department grant restores GET','15_TAI_CHINH','ALLOW',
      ()=>getDoc(doc(finance,'erp_finance_entries','qa-gap3-finance-mig')));
    await check('G3-025','Legacy quotation/contract module alias grants KD08 read','KD08','ALLOW',
      ()=>getDoc(doc(context('gap3-hr-alias','hr-alias@qa.invalid'),'erp_payments','PT-GAP3-001')));
    await check('G3-026','Granted staff can GET an absent module document (not a permission error)','15_TAI_CHINH','ALLOW',
      ()=>getDoc(doc(finance,'erp_finance_entries','qa-gap3-missing')));
    await check('G3-027','Ordinary user cannot change the department ACL matrix directly','15_TAI_CHINH','DENY',
      ()=>updateDoc(doc(hr,'erp_departments','dept-perm-hcns'),{allowedSubsystems:['15_TAI_CHINH']}));
    await env.withSecurityRulesDisabled(async(setup)=>{
      await setDoc(doc(setup.firestore(),'erp_users','gap3-hr-unknown'),{
        id:'gap3-hr-unknown',email:'hr-unknown@qa.invalid',fullName:'Unknown',role:'STAFF',
        departmentCode:'NOT_A_VALID_DEPARTMENT',entity:'MIG',status:'ACTIVE',customSubsystems:[]
      });
    });
    await check('G3-028','Unknown department code with no custom grants fails closed','09_KHO_TRUY_XUAT','DENY',
      ()=>getDoc(doc(context('gap3-hr-unknown','hr-unknown@qa.invalid'),'erp_inventory','qa-gap3-stock')));

    // WRITE authorization: never substitute client-controlled Auth claims for the live
    // erp_users profile, and do not let a finance user rewrite another legal entity.
    // These probes were introduced separately from the 28 GET/LIST baseline cases.
    const forgedFinance=context('gap3-hr','hr@qa.invalid',{departmentCode:'PHONG_TAI_CHINH_KE_TOAN'});
    const forgedWarehouse=context('gap3-hr','hr@qa.invalid',{departmentCode:'PHONG_MUA_HANG_KHO'});
    await check('G3-029','HR with forged Finance token cannot UPDATE finance description','15_TAI_CHINH','DENY',
      ()=>updateDoc(doc(forgedFinance,'erp_finance_entries','qa-gap3-finance-mig'),{description:'Forged Finance claim'}));
    await check('G3-030','Verified Finance staff CAN UPDATE own legal entity finance description','15_TAI_CHINH','ALLOW',
      ()=>updateDoc(doc(finance,'erp_finance_entries','qa-gap3-finance-mig'),{description:'Corrected by Finance'}));
    await check('G3-031','MIG Finance staff cannot UPDATE MVN finance description','15_TAI_CHINH','DENY',
      ()=>updateDoc(doc(finance,'erp_finance_entries','qa-gap3-finance-mvn'),{description:'Illegal cross-entity edit'}));
    await check('G3-032','HR with forged Warehouse token cannot UPDATE inventory stock','09_KHO_TRUY_XUAT','DENY',
      ()=>updateDoc(doc(forgedWarehouse,'erp_inventory','qa-gap3-stock'),{stockQty:777}));
    await env.withSecurityRulesDisabled(async(setup)=>{
      await setDoc(doc(setup.firestore(),'erp_users','gap3-warehouse'),{
        id:'gap3-warehouse',email:'warehouse@qa.invalid',fullName:'Warehouse',role:'STAFF',
        departmentCode:'PHONG_MUA_HANG_KHO',entity:'MIG',status:'ACTIVE',customSubsystems:[]
      });
    });
    await check('G3-033','Verified Warehouse staff CAN UPDATE same-entity stock','09_KHO_TRUY_XUAT','ALLOW',
      ()=>updateDoc(doc(context('gap3-warehouse','warehouse@qa.invalid'),'erp_inventory','qa-gap3-stock'),{stockQty:11}));
    await check('G3-034','Finance staff cannot change legal entity on existing finance entry','15_TAI_CHINH','DENY',
      ()=>updateDoc(doc(finance,'erp_finance_entries','qa-gap3-finance-mig'),{entity:'MVN'}));

    await check('G3-035','HR with forged Finance claim cannot CREATE finance ledger','15_TAI_CHINH','DENY',
      ()=>setDoc(doc(forgedFinance,'erp_finance_entries','qa-gap3-fake-create'),{
        id:'qa-gap3-fake-create',entryCode:'KT-GAP3-FORGED',amount:6000,status:'PENDING',entity:'MIG'
      }));
    await check('G3-036','Finance staff can CREATE PENDING ledger entry for own entity','15_TAI_CHINH','ALLOW',
      ()=>setDoc(doc(finance,'erp_finance_entries','qa-gap3-proper-create'),{
        id:'qa-gap3-proper-create',entryCode:'KT-GAP3-VALID',amount:1000,status:'PENDING',entity:'MIG'
      }));
    await check('G3-037','Finance staff cannot CREATE ledger entry for another legal entity','15_TAI_CHINH','DENY',
      ()=>setDoc(doc(finance,'erp_finance_entries','qa-gap3-cross-create'),{
        id:'qa-gap3-cross-create',entryCode:'KT-GAP3-CROSS',amount:1000,status:'PENDING',entity:'MVN'
      }));
    await env.withSecurityRulesDisabled(async(setup)=>{
      await setDoc(doc(setup.firestore(),'erp_users','qa-gap3-legacy-finance'),{
        id:'qa-gap3-legacy-finance',email:'legacy-finance@qa.invalid',fullName:'Legacy Finance',
        role:'STAFF',departmentCode:'PHONG_TAI_CHINH_KE_TOAN',
        entity:'MIG',status:'ACTIVE',customSubsystems:[]
      });
      await setDoc(doc(setup.firestore(),'erp_user_by_email','legacy-finance@qa.invalid'),{
        profileId:'qa-gap3-legacy-finance',email:'legacy-finance@qa.invalid'
      });
    });
    const linkedFinance=context('qa-gap3-legacy-auth','legacy-finance@qa.invalid');
    await check('G3-038','Email-linked Finance profile can CREATE own ledger entry','15_TAI_CHINH','ALLOW',
      ()=>setDoc(doc(linkedFinance,'erp_finance_entries','qa-gap3-linked-create'),{
        id:'qa-gap3-linked-create',entryCode:'KT-GAP3-LINKED',amount:2000,status:'PENDING',entity:'MIG'
      }));
    await check('G3-039','Email-linked Finance profile can UPDATE own entity entry within lookup budget','15_TAI_CHINH','ALLOW',
      ()=>updateDoc(doc(linkedFinance,'erp_finance_entries','qa-gap3-proper-create'),{description:'Legacy verified staff'}));

    // Payment WRITE probes: entity isolation must hold even for ACTIVE staff.
    // Positive controls preserve the existing pending-payment workflow.
    await check('G3-040','Active HR can CREATE a same-entity pending receipt (workflow positive control)','KD08','ALLOW',
      ()=>setDoc(doc(hr,'erp_payments','PT-GAP3-HR-MIG'),{
        id:'PT-GAP3-HR-MIG',receiptCode:'PT-GAP3-HR-MIG',
        amount:120000,contractId:'HD-DEMO',status:'REQUESTED',entity:'MIG'
      }));
    await check('G3-041','MIG HR cannot CREATE a receipt in MVN even with valid PENDING status','KD08','DENY',
      ()=>setDoc(doc(hr,'erp_payments','PT-GAP3-HR-MVN'),{
        id:'PT-GAP3-HR-MVN',receiptCode:'PT-GAP3-HR-MVN',
        amount:120000,contractId:'HD-DEMO',status:'REQUESTED',entity:'MVN'
      }));
    await check('G3-042','MIG HR cannot UPDATE description on an existing MVN receipt','KD08','DENY',
      ()=>updateDoc(doc(hr,'erp_payments','PT-GAP3-MVN-EXISTING'),{description:'cross entity write'}));
    await check('G3-043','MIG HR cannot reassign a MIG receipt into MVN by changing entity','KD08','DENY',
      ()=>updateDoc(doc(hr,'erp_payments','PT-GAP3-001'),{entity:'MVN'}));
    await check('G3-044','Active HR can UPDATE non-accounting description of same-entity pending receipt','KD08','ALLOW',
      ()=>updateDoc(doc(hr,'erp_payments','PT-GAP3-001'),{description:'Follow up requested'}));
    await check('G3-045','MVN Finance can CREATE a pending MVN receipt','KD08','ALLOW',
      ()=>setDoc(doc(mvnFinance,'erp_payments','PT-GAP3-MVN-PROPER'),{
        id:'PT-GAP3-MVN-PROPER',receiptCode:'PT-GAP3-MVN-PROPER',
        amount:250000,contractId:'HD-DEMO-MVN',status:'REQUESTED',entity:'MVN'
      }));
    await check('G3-046','MVN Finance cannot UPDATE a MIG payment receipt','KD08','DENY',
      ()=>updateDoc(doc(mvnFinance,'erp_payments','PT-GAP3-001'),{description:'cross entity from MVN'}));
    await check('G3-047','Admin may UPDATE cross-entity payment metadata (explicit exception)','KD08','ALLOW',
      ()=>updateDoc(doc(admin,'erp_payments','PT-GAP3-MVN-EXISTING'),{description:'Admin reconciliation'}));
    await check('G3-048','LOCKED staff cannot UPDATE own entity payment','KD08','DENY',
      ()=>updateDoc(doc(locked,'erp_payments','PT-GAP3-001'),{description:'Locked staff write'}));

    // Entity ALL is a cross-entity *read* marker; a payment receipt must not
    // become a shared financial WRITE document for an ordinary MIG employee.
    await env.withSecurityRulesDisabled(async(setup)=>{
      await setDoc(doc(setup.firestore(),'erp_payments','PT-GAP3-ALL-EXISTING'),{
        id:'PT-GAP3-ALL-EXISTING',receiptCode:'PT-GAP3-ALL-EXISTING',
        amount:70000,contractId:'HD-ALL-DEMO',status:'REQUESTED',entity:'ALL'
      });
    });
    await check('G3-049','Ordinary staff cannot CREATE a payment with entity ALL','KD08','DENY',
      ()=>setDoc(doc(hr,'erp_payments','PT-GAP3-HR-ALL'),{
        id:'PT-GAP3-HR-ALL',receiptCode:'PT-GAP3-HR-ALL',
        amount:20000,contractId:'HD-DEMO',status:'REQUESTED',entity:'ALL'
      }));
    await check('G3-050','Ordinary staff cannot UPDATE shared entity ALL payment','KD08','DENY',
      ()=>updateDoc(doc(hr,'erp_payments','PT-GAP3-ALL-EXISTING'),{description:'unscoped payment edit'}));
    await check('G3-051','Email-linked legacy Finance profile can CREATE same-entity pending payment','KD08','ALLOW',
      ()=>setDoc(doc(linkedFinance,'erp_payments','PT-GAP3-LEGACY-CREATE'),{
        id:'PT-GAP3-LEGACY-CREATE',receiptCode:'PT-GAP3-LEGACY-CREATE',
        amount:40000,contractId:'HD-LEGACY',status:'REQUESTED',entity:'MIG'
      }));
    await check('G3-052','Email-linked legacy Finance profile can UPDATE same-entity payment','KD08','ALLOW',
      ()=>updateDoc(doc(linkedFinance,'erp_payments','PT-GAP3-LEGACY-CREATE'),{description:'Legacy payment memo'}));
    const unverified=context('gap3-hr','hr@qa.invalid',{email_verified:false});
    await check('G3-053','Unverified UID employee cannot CREATE payment on same entity','KD08','DENY',
      ()=>setDoc(doc(unverified,'erp_payments','PT-GAP3-UNVERIFIED'),{
        id:'PT-GAP3-UNVERIFIED',receiptCode:'PT-GAP3-UNVERIFIED',
        amount:100,contractId:'HD-DEMO',status:'REQUESTED',entity:'MIG'
      }));
    await check('G3-054','Administrator can CREATE cross-entity MVN pending receipt','KD08','ALLOW',
      ()=>setDoc(doc(admin,'erp_payments','PT-GAP3-ADMIN-MVN'),{
        id:'PT-GAP3-ADMIN-MVN',receiptCode:'PT-GAP3-ADMIN-MVN',
        amount:100,contractId:'HD-DEMO',status:'REQUESTED',entity:'MVN'
      }));



    // Cash confirmation has stronger duties than a pending receipt edit.
    // Keep each probe isolated: on a vulnerable baseline DENY tests may mutate
    // Firestore, and must not turn later checks into no-op UPDATEs.
    await env.withSecurityRulesDisabled(async(setup)=>{
      const db=setup.firestore();
      await setDoc(doc(db,'erp_users','gap3-chief'),{
        id:'gap3-chief',email:'chief@qa.invalid',fullName:'Finance Chief',role:'STAFF',
        departmentCode:'PHONG_TAI_CHINH_KE_TOAN',financeDuty:'KE_TOAN_TRUONG',
        entity:'MIG',status:'ACTIVE',customSubsystems:[]
      });
      await setDoc(doc(db,'erp_users','gap3-board'),{
        id:'gap3-board',email:'board@qa.invalid',fullName:'Board',role:'STAFF',
        departmentCode:'BAN_TONG_GIAM_DOC',
        entity:'MIG',status:'ACTIVE',customSubsystems:[]
      });
      await setDoc(doc(db,'erp_users','qa-gap3-legacy-hr'),{
        id:'qa-gap3-legacy-hr',email:'legacy-hr@qa.invalid',fullName:'Legacy HR',
        role:'STAFF',departmentCode:'PHONG_HANH_CHINH_NHAN_SU',
        entity:'MIG',status:'ACTIVE',customSubsystems:[]
      });
      await setDoc(doc(db,'erp_user_by_email','legacy-hr@qa.invalid'),{
        profileId:'qa-gap3-legacy-hr',email:'legacy-hr@qa.invalid'
      });
      await setDoc(doc(db,'erp_users','gap3-delegated'),{
        id:'gap3-delegated',email:'delegated@qa.invalid',fullName:'Delegated Cash Controller',
        role:'STAFF',departmentCode:'PHONG_HANH_CHINH_NHAN_SU',
        entity:'MIG',status:'ACTIVE',customSubsystems:[],canConfirmAccountingCash:true
      });
    });
    const fakeCashDuty=context('gap3-hr','hr@qa.invalid',{financeDuty:'KE_TOAN_TRUONG'});
    const fakeCashFlag=context('gap3-hr','hr@qa.invalid',{canConfirmAccountingCash:true});
    const fakeBoard=context('gap3-hr','hr@qa.invalid',{departmentCode:'BAN_TONG_GIAM_DOC'});
    const chief=context('gap3-chief','chief@qa.invalid');
    const board=context('gap3-board','board@qa.invalid');
    const delegated=context('gap3-delegated','delegated@qa.invalid');
    const staleLinkedCash=context('gap3-legacy-unlinked-uid','legacy-hr@qa.invalid',{financeDuty:'KE_TOAN_TRUONG'});
    const cashReceiptId='PT-GAP3-EXCLUSIVE-CASH-CHECK';
    const cashReceipt=()=>doc(hr,'erp_payments',cashReceiptId);
    const cashReceiptFor=(db:ReturnType<typeof context>)=>doc(db,'erp_payments',cashReceiptId);
    const resetCashReceipt=()=>env.withSecurityRulesDisabled(async(setup)=>{
      await setDoc(doc(setup.firestore(),'erp_payments',cashReceiptId),{
        id:cashReceiptId,receiptCode:cashReceiptId,amount:95000,contractId:'HD-CASH-DEMO',
        status:'REQUESTED',accountingStatus:'PENDING_ACCOUNTING',entity:'MIG'
      });
    });
    await resetCashReceipt();
    await check('G3-055','Stale financeDuty claim on ACTIVE HR must not mark receipt PAID','KD08','DENY',
      ()=>updateDoc(cashReceiptFor(fakeCashDuty),{status:'PAID'}));
    await resetCashReceipt();
    await check('G3-056','Stale canConfirmAccountingCash claim on ACTIVE HR must not confirm accounting','KD08','DENY',
      ()=>updateDoc(cashReceiptFor(fakeCashFlag),{accountingStatus:'CONFIRMED'}));
    await check('G3-057','Stale Board department claim on ACTIVE HR must not CREATE a PAID receipt','KD08','DENY',
      ()=>setDoc(doc(fakeBoard,'erp_payments','PT-GAP3-FAKE-BOARD'),{
        id:'PT-GAP3-FAKE-BOARD',receiptCode:'PT-GAP3-FAKE-BOARD',
        amount:100,contractId:'HD-DEMO',status:'PAID',entity:'MIG',accountingStatus:'CONFIRMED'
      }));
    await resetCashReceipt();
    await check('G3-058','Regular Finance worker without financeDuty must not mark receipt PAID','KD08','DENY',
      ()=>updateDoc(cashReceiptFor(finance),{status:'PAID'}));
    await resetCashReceipt();
    await check('G3-059','Active chief accountant persisted in erp_users CAN confirm receipt','KD08','ALLOW',
      ()=>updateDoc(cashReceiptFor(chief),{accountingStatus:'CONFIRMED'}));
    await resetCashReceipt();
    await check('G3-060','Active Board member persisted in erp_users CAN mark receipt PAID','KD08','ALLOW',
      ()=>updateDoc(cashReceiptFor(board),{status:'PAID'}));
    await check('G3-061','Validated administrator CAN approve a cross-entity receipt','KD08','ALLOW',
      ()=>updateDoc(doc(admin,'erp_payments','PT-GAP3-MVN-EXISTING'),{status:'PAID'}));
    await resetCashReceipt();
    await check('G3-062','Legacy email-linked ACTIVE HR with stale financeDuty claim cannot approve receipt','KD08','DENY',
      ()=>updateDoc(cashReceiptFor(staleLinkedCash),{accountingStatus:'REJECTED',rejectReason:'stale claim'}));
    await resetCashReceipt();
    await check('G3-063','Unknown UID with forged cash-confirmation claim cannot mark receipt PAID','KD08','DENY',
      ()=>updateDoc(cashReceiptFor(context('gap3-outsider','outside@qa.invalid',{canConfirmAccountingCash:true})),{status:'PAID'}));
    await resetCashReceipt();
    await check('G3-064','LOCKED UID cannot confirm receipt even if its token carries old financeDuty','KD08','DENY',
      ()=>updateDoc(cashReceiptFor(context('gap3-locked','locked@qa.invalid',{financeDuty:'KE_TOAN_TRUONG'})),{status:'PAID'}));

    // The grants in erp_users are authoritative only if self-UPDATE cannot edit
    // them. Current main locks role/financeDuty/customSubsystems but omitted
    // canConfirmAccountingCash; this would become direct privilege escalation
    // after accepting profile-based cash authorization.
    await check('G3-065','ACTIVE employee cannot self-grant canConfirmAccountingCash in persisted profile','KD08','DENY',
      ()=>updateDoc(doc(hr,'erp_users','gap3-hr'),{canConfirmAccountingCash:true}));
    await resetCashReceipt();
    await check('G3-066','Persisted ACTIVE delegated cash grant CAN confirm without token refresh','KD08','ALLOW',
      ()=>updateDoc(cashReceiptFor(delegated),{accountingStatus:'CONFIRMED'}));
    await env.withSecurityRulesDisabled(async(setup)=>{
      await updateDoc(doc(setup.firestore(),'erp_users','gap3-delegated'),{canConfirmAccountingCash:false});
    });
    await resetCashReceipt();
    await check('G3-067','Revoked persisted cash grant must deny even if old token still says true','KD08','DENY',
      ()=>updateDoc(cashReceiptFor(context('gap3-delegated','delegated@qa.invalid',{canConfirmAccountingCash:true})),{status:'PAID'}));

    // New P0 negative CREATE probes: a pending receipt may not carry forged
    // accountant attestation fields just because accountingStatus is PENDING.
    // Earlier G3-040 checks the legitimate normal-staff pending path.
    await check('G3-068','HR cannot CREATE pending receipt with forged confirmedByAccountant','KD08','DENY',
      ()=>setDoc(doc(hr,'erp_payments','PT-GAP3-FAKE-CASH-NAME'),{
        id:'PT-GAP3-FAKE-CASH-NAME',receiptCode:'PT-GAP3-FAKE-CASH-NAME',
        amount:1000,contractId:'HD-DEMO',status:'REQUESTED',
        accountingStatus:'PENDING_ACCOUNTING',entity:'MIG',
        confirmedByAccountant:'Forged chief accountant'
      }));
    await check('G3-069','HR cannot CREATE pending receipt with forged confirmedByAccounting','KD08','DENY',
      ()=>setDoc(doc(hr,'erp_payments','PT-GAP3-FAKE-CASH-ALIAS'),{
        id:'PT-GAP3-FAKE-CASH-ALIAS',receiptCode:'PT-GAP3-FAKE-CASH-ALIAS',
        amount:1000,contractId:'HD-DEMO',status:'REQUESTED',
        accountingStatus:'PENDING_ACCOUNTING',entity:'MIG',
        confirmedByAccounting:'Forged accounting reviewer'
      }));
    await check('G3-070','HR cannot CREATE pending receipt with forged confirmedAt timestamp','KD08','DENY',
      ()=>setDoc(doc(hr,'erp_payments','PT-GAP3-FAKE-CASH-TIME'),{
        id:'PT-GAP3-FAKE-CASH-TIME',receiptCode:'PT-GAP3-FAKE-CASH-TIME',
        amount:1000,contractId:'HD-DEMO',status:'REQUESTED',
        accountingStatus:'PENDING_ACCOUNTING',entity:'MIG',
        confirmedAt:'05/11/2026 06:10'
      }));
    await check('G3-071','HR cannot CREATE pending receipt with fake accounting rejectReason','KD08','DENY',
      ()=>setDoc(doc(hr,'erp_payments','PT-GAP3-FAKE-CASH-REJECT'),{
        id:'PT-GAP3-FAKE-CASH-REJECT',receiptCode:'PT-GAP3-FAKE-CASH-REJECT',
        amount:1000,contractId:'HD-DEMO',status:'REQUESTED',
        accountingStatus:'PENDING_ACCOUNTING',entity:'MIG',
        rejectReason:'Pretending accounting rejected this receipt'
      }));
    await check('G3-072','Authorized persisted chief CAN CREATE confirmed receipt with attestation','KD08','ALLOW',
      ()=>setDoc(doc(chief,'erp_payments','PT-GAP3-CHIEF-CREATED'),{
        id:'PT-GAP3-CHIEF-CREATED',receiptCode:'PT-GAP3-CHIEF-CREATED',
        amount:1000,contractId:'HD-DEMO',status:'CONFIRMED',
        accountingStatus:'CONFIRMED_BY_ACCOUNTING',entity:'MIG',
        confirmedByAccountant:'Finance Chief',confirmedAt:'05/11/2026 06:10'
      }));


    // New invoice-only authorization probes: the UI deliberately limits
    // savePaymentInvoice() to canConfirmAccountingCash. Direct Firestore SDK
    // must enforce the same restriction (CREATE, UPDATE and field removal).
    // Empty invoice fields on a pending receipt remain compatible with clients.
    await check('G3-073','HR cannot CREATE pending receipt with a forged invoice number','KD08','DENY',
      ()=>setDoc(doc(hr,'erp_payments','PT-GAP3-FAKE-INVOICE-NUM'),{
        id:'PT-GAP3-FAKE-INVOICE-NUM',receiptCode:'PT-GAP3-FAKE-INVOICE-NUM',
        amount:1000,contractId:'HD-DEMO',status:'REQUESTED',
        accountingStatus:'PENDING_ACCOUNTING',entity:'MIG',invoiceNumber:'FAKE-VAT-0001'
      }));
    await check('G3-074','HR cannot CREATE pending receipt with a forged invoice date','KD08','DENY',
      ()=>setDoc(doc(hr,'erp_payments','PT-GAP3-FAKE-INVOICE-DATE'),{
        id:'PT-GAP3-FAKE-INVOICE-DATE',receiptCode:'PT-GAP3-FAKE-INVOICE-DATE',
        amount:1000,contractId:'HD-DEMO',status:'REQUESTED',
        accountingStatus:'PENDING_ACCOUNTING',entity:'MIG',invoiceDate:'2026-11-05'
      }));
    await check('G3-075','Pending receipt with empty invoice placeholders remains valid','KD08','ALLOW',
      ()=>setDoc(doc(hr,'erp_payments','PT-GAP3-EMPTY-INVOICE'),{
        id:'PT-GAP3-EMPTY-INVOICE',receiptCode:'PT-GAP3-EMPTY-INVOICE',
        amount:1000,contractId:'HD-DEMO',status:'REQUESTED',
        accountingStatus:'PENDING_ACCOUNTING',entity:'MIG',
        invoiceNumber:'',invoiceDate:''
      }));
    await resetCashReceipt();
    await check('G3-076','HR cannot UPDATE pending receipt to insert invoice number','KD08','DENY',
      ()=>updateDoc(cashReceiptFor(hr),{invoiceNumber:'FAKE-VAT-0002'}));
    await resetCashReceipt();
    await check('G3-077','HR cannot UPDATE pending receipt to insert invoice date','KD08','DENY',
      ()=>updateDoc(cashReceiptFor(hr),{invoiceDate:'2026-11-05'}));
    await resetCashReceipt();
    await check('G3-078','Persisted chief accountant CAN edit invoice-only fields','KD08','ALLOW',
      ()=>updateDoc(cashReceiptFor(chief),{invoiceNumber:'VAT-APPROVED-1',invoiceDate:'2026-11-05'}));
    await check('G3-079','HR cannot remove invoice approved by chief accountant','KD08','DENY',
      ()=>updateDoc(cashReceiptFor(hr),{invoiceNumber:deleteField()}));
    await check('G3-080','HR CAN update non-accounting description on invoiced pending receipt','KD08','ALLOW',
      ()=>updateDoc(cashReceiptFor(hr),{description:'Routine follow-up without invoice modification'}));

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
