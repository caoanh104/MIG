/**
 * QA MIG follow-up after PR #31.
 * Storage Emulator only, fabricated support ticket IDs and UIDs.
 * Checks cross-ticket ownership and email verification boundaries.
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';

type Outcome = 'ALLOW' | 'DENY' | 'ERROR';
type Result = { name:string; expected:'ALLOW'|'DENY'; actual:Outcome; status:'PASS'|'FAIL'|'ERROR'; error?:string };
const results:Result[]=[];
const BUCKET='gs://mig-enterprise-support';

async function check(name:string, expected:'ALLOW'|'DENY', action:()=>Promise<unknown>) {
  let actual:Outcome='ALLOW';
  let error='';
  try { await action(); }
  catch(e) {
    const value=e as { code?:string;message?:string };
    const message=String(value.message??e);
    actual=(value.code==='storage/unauthorized' || value.code==='storage/unauthenticated' || message.includes('storage/unauthorized') || message.includes('storage/unauthenticated'))
      ? 'DENY' : 'ERROR';
    if(actual==='ERROR') error=message.slice(0,300);
  }
  const status=actual==='ERROR'?'ERROR':actual===expected?'PASS':'FAIL';
  results.push({name,expected,actual,status,...(error?{error}:{})});
  console.log(`QA_STORAGE|${status}|${name}|expected=${expected}|actual=${actual}`);
}

async function main() {
  const env=await initializeTestEnvironment({
    projectId:'demo-mig-rules',
    storage:{rules:readFileSync('storage.rules','utf8'),host:'127.0.0.1',port:9199}
  });
  try {
    await env.clearStorage();
    const owner=env.authenticatedContext('ticket-owner',{
      email:'owner@qa.invalid',email_verified:true
    }).storage(BUCKET);
    const outsider=env.authenticatedContext('outsider',{
      email:'other@qa.invalid',email_verified:true
    }).storage(BUCKET);
    const unverified=env.authenticatedContext('unverified',{
      email:'not-verified@qa.invalid',email_verified:false
    }).storage(BUCKET);
    const anonymous=env.unauthenticatedContext().storage(BUCKET);
    const uploaderMeta=(uid:string,ticket:string)=>({
      contentType:'image/png',
      customMetadata:{uploaderUid:uid,ticketId:ticket}
    });

    await check('owner uploads own-ticket attachment','ALLOW',()=>
      owner.ref('mig-support/GY-0042/ownerfile100').putString('fake image bytes','raw',uploaderMeta('ticket-owner','GY-0042')));
    await check('owner can read own-ticket attachment','ALLOW',()=>
      owner.ref('mig-support/GY-0042/ownerfile100').getMetadata());
    await check('outsider cannot read owner attachment','DENY',()=>
      outsider.ref('mig-support/GY-0042/ownerfile100').getMetadata());
    await check('anonymous cannot upload any attachment','DENY',()=>
      anonymous.ref('mig-support/GY-0042/anonfile100').putString('fake bytes','raw',uploaderMeta('guest','GY-0042')));

    // These operations must be rejected by a secure ticket ownership policy.
    await check('unrelated authenticated account cannot upload into another ticket','DENY',()=>
      outsider.ref('mig-support/GY-0042/outsiderfile100').putString('fake bytes','raw',uploaderMeta('outsider','GY-0042')));
    await check('unverified account cannot upload into another ticket','DENY',()=>
      unverified.ref('mig-support/GY-0042/unverifiedfile100').putString('fake bytes','raw',uploaderMeta('unverified','GY-0042')));
    await check('authenticated account cannot create file for nonexistent ticket','DENY',()=>
      outsider.ref('mig-support/GY-98765432/fakefile100').putString('fake bytes','raw',uploaderMeta('outsider','GY-98765432')));

    const summary={baseline:'bb1f41efc3edb48dd808c58cff861668feee8d53',scope:'Storage Emulator, no real tickets or production data',total:results.length,passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length,errors:results.filter(r=>r.status==='ERROR').length,results};
    mkdirSync('qa-test-results',{recursive:true});
    writeFileSync('qa-test-results/mig-storage-ownership-retest.json',JSON.stringify(summary,null,2)+'\n');
    console.log(`QA_STORAGE_SUMMARY|total=${summary.total}|passed=${summary.passed}|failed=${summary.failed}|errors=${summary.errors}`);
    if(summary.failed || summary.errors) process.exitCode=1;
  } finally {await env.cleanup();}
}

main().catch(error=>{console.error('QA_STORAGE_FATAL:',error);process.exitCode=1;});
