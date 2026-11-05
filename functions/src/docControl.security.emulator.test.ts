/**
 * Chạy trong emulator, không đụng Firebase production.
 * npm run test:grant
 */
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { hoChiMinhToday } from './docControl';
import { runActivateDueDocRevisions } from './docControlCallables';

const PROJECT = 'demo-mig-rules';
const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';

const app = initializeApp({ projectId: PROJECT });
const auth = getAuth(app);
const db = getFirestore(app, DATABASE_ID);
const today = hoChiMinhToday();

async function idToken(uid: string): Promise<string> {
  const custom = await auth.createCustomToken(uid);
  const response = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: custom, returnSecureToken: true }),
    }
  );
  const payload = (await response.json()) as { idToken?: string };
  if (!payload.idToken) throw new Error(`Không lấy được token ${uid}`);
  return payload.idToken;
}

async function callFn(name: string, token: string, data: Record<string, unknown>) {
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/${name}`;
  let last = '';
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ data }),
      });
      const text = await response.text();
      const body = text ? JSON.parse(text) as { result?: Record<string, unknown>; error?: { message?: string; status?: string } } : {};
      if (response.status === 404 && !body.error && attempt < 7) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
      return body;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw new Error(`Không gọi được ${name}: ${last}`);
}

async function user(uid: string, email: string) {
  try { await auth.deleteUser(uid); } catch { /* chưa có */ }
  await auth.createUser({ uid, email, emailVerified: true });
  await db.collection('erp_users').doc(uid).set({
    id: uid,
    email,
    fullName: uid,
    status: 'ACTIVE',
    role: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
    accountKind: 'STAFF',
  });
}

function draft(id: string, label: string, authorUid: string) {
  return {
    id,
    docId: 'doc-mig-kh-04',
    code: 'KH-04',
    entity: 'MIG',
    folderGroup: '01',
    label,
    status: 'DRAFT',
    approvalState: 'NONE',
    targetStatus: '',
    approvalId: '',
    changeSummary: 'Phát hành bản vẽ.',
    ecnId: '',
    effectiveFrom: today,
    trialScope: 'Line 1',
    links: { productCodes: ['MIG-4G-C8i'], modelCodes: ['M1'], pcbRevs: ['A'], contractIds: ['hd-1'], planIds: ['plan-1'], lotIds: ['lot-1'] },
    linkKeys: ['p:MIG-4G-C8i', 'm:MIG-4G-C8i:M1', 'pcb:MIG-4G-C8i:A', 'c:hd-1', 'plan:plan-1', 'lot:lot-1'],
    files: [{
      name: 'gerber.zip',
      storagePath: `mig-docs/MIG/doc-mig-kh-04/${id}/${authorUid}/gerber01.zip`,
      contentType: 'application/zip',
      size: 100,
      sha256Client: 'abc',
      uploadedAt: new Date().toISOString(),
      uploaderUid: authorUid,
    }],
    externalRef: '',
    authorUid,
    authorName: 'Người lập',
    submittedAt: '',
    submittedByUid: '',
    decidedAt: '',
    decidedByUid: '',
    decidedByName: '',
    rejectReason: '',
    releasedAt: '',
    obsoletedAt: '',
    obsoleteReason: '',
    supersededByRevId: '',
    supersedesRevId: '',
    history: [{ at: new Date().toISOString(), by: 'Người lập', byUid: authorUid, from: '', to: 'DRAFT', comment: 'Tạo' }],
    updatedAt: new Date().toISOString(),
    updatedByUid: authorUid,
  };
}


const outcomes: Array<{name:string;expected:string;actual:string}>=[];
async function probe(name:string, expected:'ALLOW'|'DENY', op:()=>Promise<{error?:{status?:string;message?:string};result?:Record<string,unknown>}>) {
 const result=await op();
 const actual=result.error ? (['PERMISSION_DENIED','FAILED_PRECONDITION','NOT_FOUND'].includes(result.error.status??'')?'DENY':'ERROR') : result.result?'ALLOW':'ERROR';
 outcomes.push({name,expected,actual});
 console.log('DOC_SECURITY|'+(actual===expected?'PASS':'FAIL')+'|'+name+'|expected='+expected+'|actual='+actual);
}
async function main(){
 if(!process.env.FUNCTIONS_EMULATOR && !process.env.FIRESTORE_EMULATOR_HOST)throw Error('Emulators required');
 const author='sec-author', approver='sec-approver',attacker='sec-attacker',controller='sec-controller';
 for(const uid of [author,approver,attacker,controller])await user(uid,uid+'@qa.invalid');
 await db.collection('erp_settings').doc('doc-control-MIG').set({id:'doc-control-MIG',kind:'DOC_CONTROL',entity:'MIG',controllerProfileIds:[controller],authorDepartments:{'01':['PHONG_KINH_DOANH']},approverProfileIds:{'01':[approver]},approverDeptHeads:{},trialApproverMode:'SAME',reviewIntervalMonths:12});
 const tokens:Record<string,string>={};
 for(const uid of [author,approver,attacker,controller])tokens[uid]=await idToken(uid);
 let seq=0;
 async function pending(status='DRAFT'){
  const n=String(++seq).padStart(2,'0'), docId='doc-mig-sec-'+n,id=docId+'-r-a';
  await db.collection('erp_doc_register').doc(docId).set({id:docId,entity:'MIG',code:'KH-04',folderGroup:'01',title:'Synthetic security test',archived:false,currentRevisionId:status==='TRIAL'?id:'',currentStatus:status});
  await db.collection('erp_doc_revisions').doc(id).set({...draft(id,'A',author),docId,status});
  const submitted=await callFn('submitDocRevision',tokens[author],{revisionId:id,target:'RELEASED',effectiveFrom:today});
  assert.equal(submitted.error,undefined,JSON.stringify(submitted));
  return {id,docId,approvalId:String(submitted.result?.approvalId)};
 }
 let x=await pending();
 const fake='fake-doc-ticket';
 await db.collection('erp_approvals').doc(fake).set({id:fake,title:'Fake generic',kind:'OTHER',sourceType:'erp_projects',sourceId:x.id,moduleCode:'13_DU_AN',entity:'MIG',status:'Chờ phê duyệt',requesterUid:author,approverUids:[attacker],targetStatus:'RELEASED'});
 await probe('B1 generic fake ticket must not release revision','DENY',()=>callFn('decideDocApproval',tokens[attacker],{approvalId:fake,decision:'approve'}));
 x=await pending();
 await db.collection('erp_approvals').doc(x.approvalId).update({sourceType:'erp_projects'});
 await probe('B1 canonical ID with wrong sourceType','DENY',()=>callFn('decideDocApproval',tokens[approver],{approvalId:x.approvalId,decision:'approve'}));
 x=await pending();
 await db.collection('erp_approvals').doc(x.approvalId).update({entity:'MVN'});
 await probe('B1 ticket entity differs from revision','DENY',()=>callFn('decideDocApproval',tokens[approver],{approvalId:x.approvalId,decision:'approve'}));
 x=await pending('TRIAL');
 await callFn('obsoleteDocRevision',tokens[controller],{revisionId:x.id,reason:'Synthetic recall'});
 await probe('B3 obsolete revision must not be approved','DENY',()=>callFn('decideDocApproval',tokens[approver],{approvalId:x.approvalId,decision:'approve'}));
 x=await pending('TRIAL');
 await callFn('obsoleteDocRevision',tokens[controller],{revisionId:x.id,reason:'Synthetic recall'});
 await probe('B3 obsolete revision must not be rejected again','DENY',()=>callFn('decideDocApproval',tokens[approver],{approvalId:x.approvalId,decision:'reject',reason:'Late decision'}));
 x=await pending();
 await probe('Positive canonical configured approver','ALLOW',()=>callFn('decideDocApproval',tokens[approver],{approvalId:x.approvalId,decision:'approve'}));
 x=await pending();
 await probe('Positive canonical rejection','ALLOW',()=>callFn('decideDocApproval',tokens[approver],{approvalId:x.approvalId,decision:'reject',reason:'Synthetic rejection'}));
 x=await pending();
 await probe('Negative self approval','DENY',()=>callFn('decideDocApproval',tokens[author],{approvalId:x.approvalId,decision:'approve'}));
 await auth.setCustomUserClaims(attacker,{admin:true,role:'SUPREME_ADMIN'});
 const staleToken=await idToken(attacker); // live profile remains ordinary staff
 x=await pending();
 await probe('Stale admin must not bypass approver list','DENY',()=>callFn('decideDocApproval',staleToken,{approvalId:x.approvalId,decision:'approve'}));
 const readId=x.id;
 await probe('Stale admin must not read another author draft file','DENY',()=>callFn('grantDocFile',staleToken,{revisionId:readId,mode:'read'}));
 await probe('Stale admin must not obsolete a trial','DENY',async()=>{
  const trial=await pending('TRIAL');
  return callFn('obsoleteDocRevision',staleToken,{revisionId:trial.id,reason:'Unauthorized recall'});
 });

 x=await pending();
 await db.collection('erp_users').doc(approver).update({authPasswordResetRequired:true});
 await probe('Pending reset profile must not approve with old token','DENY',()=>callFn('decideDocApproval',tokens[approver],{approvalId:x.approvalId,decision:'approve'}));
 await db.collection('erp_users').doc(approver).update({authPasswordResetRequired:false});
 await auth.setCustomUserClaims(approver,{passwordResetRequired:true});
 await probe('Live Auth reset claim must block old approval token','DENY',()=>callFn('decideDocApproval',tokens[approver],{approvalId:x.approvalId,decision:'approve'}));
 await auth.setCustomUserClaims(approver,{});
 await db.collection('erp_users').doc(author).update({authPasswordResetRequired:true});
 await probe('Pending reset author must not receive file grant','DENY',()=>callFn('grantDocFile',tokens[author],{revisionId:x.id,mode:'read'}));
 await db.collection('erp_users').doc(author).update({authPasswordResetRequired:false});
 // Independent changed-email identity regression, additional to B1/B2/B3.
 // The Auth UID is unchanged but verified email no longer matches the persisted profile.
 x=await pending();
 await auth.updateUser(approver,{email:'sec-approver-rebound@qa.invalid',emailVerified:true});
 const changedEmailToken=await idToken(approver);
 const claims=await auth.verifyIdToken(changedEmailToken);
 assert.equal(claims.email,'sec-approver-rebound@qa.invalid','Changed Auth email must be observed in real emulator ID token');
 assert.equal(claims.email_verified,true,'Changed-email fixture must stay verified to rule out a trivial deny');
 await probe('FA callable: re-bound Auth UID email cannot approve stale erp_users profile', 'DENY',
   ()=>callFn('decideDocApproval',changedEmailToken,{approvalId:x.approvalId,decision:'approve'}));
 x=await pending();
 await probe('FA callable: old verified ID token must not approve after live Auth email changes', 'DENY',
   ()=>callFn('decideDocApproval',tokens[approver],{approvalId:x.approvalId,decision:'approve'}));
 await auth.updateUser(approver,{email:approver+'@qa.invalid',emailVerified:true});
 const total=outcomes.length,failed=outcomes.filter(x=>x.actual!==x.expected).length;
 console.log('DOC_SECURITY_SUMMARY|'+JSON.stringify({total,passed:total-failed,failed}));
 if(failed)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;});
