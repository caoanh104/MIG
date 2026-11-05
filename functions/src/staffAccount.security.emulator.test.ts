import assert from 'node:assert/strict';
import {initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
const PROJECT='demo-mig-rules',AUTH=process.env.FIREBASE_AUTH_EMULATOR_HOST??'127.0.0.1:9099';
process.env.FIREBASE_AUTH_EMULATOR_HOST=AUTH;process.env.FIRESTORE_EMULATOR_HOST??='127.0.0.1:8080';
initializeApp({projectId:PROJECT});const auth=getAuth(),db=getFirestore('ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156');
const results:Array<{name:string;expected:string;actual:string}>=[];
async function check(name:string,expected:'ALLOW'|'DENY',fn:()=>Promise<boolean>){const actual=await fn()?'ALLOW':'DENY';results.push({name,expected,actual});console.log('AUTH_SECURITY|'+(expected===actual?'PASS':'FAIL')+'|'+name+'|'+actual);}
const initialPassword='SyntheticOnly!Password71';
async function create(uid:string,claims:Record<string,unknown>,profileId=uid,status='ACTIVE'){
 try{await auth.deleteUser(uid);}catch{}
 await auth.createUser({uid,email:uid+'@qa.invalid',emailVerified:true,password:initialPassword});
 await auth.setCustomUserClaims(uid,claims);
 await db.collection('erp_users').doc(profileId).set({id:profileId,email:uid+'@qa.invalid',fullName:'Synthetic',role:claims.role??'STAFF',departmentCode:'PHONG_KINH_DOANH',entity:'MIG',status,accountKind:'STAFF'});
 if(profileId!==uid)await db.collection('erp_user_by_email').doc(uid+'@qa.invalid').set({profileId});
}
async function token(uid:string){const custom=await auth.createCustomToken(uid);const r=await fetch('http://'+AUTH+'/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:custom,returnSecureToken:true})});const d=await r.json() as {idToken?:string};assert.ok(d.idToken);return d.idToken!;}
async function call(name:string,t:string,data:Record<string,unknown>){const r=await fetch('http://127.0.0.1:5001/'+PROJECT+'/asia-southeast1/'+name,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},body:JSON.stringify({data})});return r.json() as Promise<{result?:Record<string,unknown>;error?:{status?:string}}>;}
async function signIn(uid:string,password:string){const r=await fetch('http://'+AUTH+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:uid+'@qa.invalid',password,returnSecureToken:true})});return r.ok;}
async function main(){
 const admin='auth-mig-admin',staff='auth-mig-staff',foreign='auth-foreign',shared='auth-shared-admin',locked='auth-legacy-locked';
 const mig={app:'mig',migStaff:true};
 await create(admin,{...mig,admin:true,role:'SUPREME_ADMIN'});
 await create(staff,{...mig,role:'STAFF',passwordResetRequired:true});
 await create(shared,{app:'foreign',admin:true,role:'SUPREME_ADMIN'});
 await create(foreign,{app:'foreign'},'usr-planted-foreign');
 await create(locked,{...mig,admin:true,role:'SUPREME_ADMIN'},'usr-legacy-locked','LOCKED');
 const a=await token(admin),s=await token(shared),u=await token(staff),k=await token(locked);
 await auth.updateUser(locked,{disabled:true});
 await check('A shared-app admin plus planted MIG profile cannot disable MIG user','DENY',async()=>!!(await call('manageStaffAccount',s,{action:'disable',email:staff+'@qa.invalid'})).result);
 await auth.updateUser(staff,{disabled:false});await db.collection('erp_users').doc(staff).update({status:'ACTIVE'});
 await check('B planted email profile cannot reset foreign Auth user','DENY',async()=>!!(await call('manageStaffAccount',a,{action:'resetPassword',email:foreign+'@qa.invalid'})).result);
 await check('B foreign claims remain untouched','ALLOW',async()=>(await auth.getUser(foreign)).customClaims?.app==='foreign');
 await auth.setCustomUserClaims(foreign,{app:'foreign'});
 await check('C locked legacy admin with old token cannot self-enable','DENY',async()=>!!(await call('manageStaffAccount',k,{action:'enable',email:locked+'@qa.invalid'})).result);
 await check('D empty clearPasswordReset cannot skip real password change','DENY',async()=>!!(await call('clearPasswordReset',u,{})).result);
 await auth.setCustomUserClaims(admin,{...mig,admin:true,role:'SUPREME_ADMIN',passwordResetRequired:true});
 await check('D old admin token cannot bypass current forced rotation','DENY',async()=>!!(await call('manageStaffAccount',a,{action:'enable',email:staff+'@qa.invalid'})).result);
 await auth.setCustomUserClaims(admin,{...mig,admin:true,role:'SUPREME_ADMIN',passwordResetRequired:false});
 const reset=await call('manageStaffAccount',await token(admin),{action:'resetPassword',email:staff+'@qa.invalid'});
 await check('Positive authorized MIG admin resets bound MIG target','ALLOW',async()=>!!reset.result);
 const temp=String(reset.result?.temporaryPassword??'');
 const pending=await token(staff);
 await check('D cannot retain temporary password as new password','DENY',async()=>!!(await call('clearPasswordReset',pending,{currentPassword:temp,newPassword:temp})).result);
 const next='SyntheticOnly!Changed92';
 await check('D old token without temporary credential cannot rotate','DENY',async()=>!!(await call('clearPasswordReset',u,{newPassword:next})).result);
 await check('D wrong temporary credential cannot rotate','DENY',async()=>!!(await call('clearPasswordReset',pending,{currentPassword:initialPassword,newPassword:next})).result);
 await check('Positive server performs real password rotation','ALLOW',async()=>!!(await call('clearPasswordReset',pending,{currentPassword:temp,newPassword:next})).result);
 await check('D old temporary credential stops working','DENY',()=>signIn(staff,temp));
 await check('Positive new credential works','ALLOW',()=>signIn(staff,next));
 const final=await auth.getUser(staff);
 await check('Positive rotation flag clears after credential mutation','ALLOW',async()=>final.customClaims?.passwordResetRequired===false);
 const failed=results.filter(r=>r.expected!==r.actual).length;
 console.log('AUTH_SECURITY_SUMMARY|'+JSON.stringify({total:results.length,passed:results.length-failed,failed}));if(failed)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;});
