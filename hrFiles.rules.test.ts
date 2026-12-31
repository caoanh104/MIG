/**
 * GY-0028: metadata tệp hồ sơ nhân viên. Chạy trong firebase emulators:exec.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, setDoc, where } from 'firebase/firestore';

function user(id: string, email: string, department: string, role = 'STAFF', entity = 'MIG', status = 'ACTIVE') {
  return { id, fullName: id, email, departmentCode: department, role, roleCode: role, entity, status, accountKind: 'STAFF' };
}

function fileDoc(id: string, employeeId: string, entity: string, actor: string) {
  return {
    id,
    employeeId,
    entity,
    kind: 'CCCD',
    name: 'cccd.png',
    storagePath: `mig-hr/${entity}/${employeeId}/${actor}/${id}`,
    contentType: 'image/png',
    size: 1200,
    uploadedAt: '2026-12-28T00:00:00.000Z',
    uploadedByUid: actor,
  };
}

async function main() {
  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
  const expectDeny = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
      throw new Error(`EXPECTED DENY: ${name}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith('EXPECTED DENY')) throw error;
    }
  };
  const expectAllow = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`EXPECTED ALLOW: ${name}\n${message}`);
    }
  };

  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'erp_users', 'hr-mig'), user('hr-mig', 'hr@mig.test', 'PHONG_HANH_CHINH_NHAN_SU'));
    await setDoc(doc(db, 'erp_users', 'fin-mig'), user('fin-mig', 'fin@mig.test', 'PHONG_TAI_CHINH_KE_TOAN'));
    await setDoc(doc(db, 'erp_users', 'sales-mig'), user('sales-mig', 'sales@mig.test', 'PHONG_KINH_DOANH'));
    await setDoc(doc(db, 'erp_users', 'boss-gy'), user('boss-gy', 'boss@mig.test', 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', 'ALL'));
    await setDoc(doc(db, 'erp_users', 'worker-1'), user('worker-1', 'worker@mig.test', 'KHOI_SAN_XUAT_MES'));
    await setDoc(doc(db, 'erp_employees', 'emp-mig'), { id: 'emp-mig', code: 'emp-mig', fullName: 'An', entity: 'MIG', baseSalary: 0, profileId: 'worker-1' });
    await setDoc(doc(db, 'erp_employees', 'emp-mvn'), { id: 'emp-mvn', code: 'emp-mvn', fullName: 'Binh', entity: 'MVN', baseSalary: 0 });
    await setDoc(doc(db, 'erp_employee_files', 'filemig01'), fileDoc('filemig01', 'emp-mig', 'MIG', 'hr-mig'));
    await setDoc(doc(db, 'erp_employee_files', 'filemvn01'), fileDoc('filemvn01', 'emp-mvn', 'MVN', 'hr-mig'));
  });

  const hrDb = testEnv.authenticatedContext('hr-mig', { email: 'hr@mig.test', email_verified: true }).firestore();
  const financeDb = testEnv.authenticatedContext('fin-mig', { email: 'fin@mig.test', email_verified: true }).firestore();
  const salesDb = testEnv.authenticatedContext('sales-mig', { email: 'sales@mig.test', email_verified: true }).firestore();
  const selfDb = testEnv.authenticatedContext('worker-1', { email: 'worker@mig.test', email_verified: true }).firestore();
  const adminDb = testEnv.authenticatedContext('boss-gy', { email: 'boss@mig.test', email_verified: true, admin: true, role: 'SUPREME_ADMIN' }).firestore();
  const guest = testEnv.unauthenticatedContext().firestore();

  await expectAllow('HR reads file metadata', getDoc(doc(hrDb, 'erp_employee_files', 'filemig01')));
  await expectAllow('finance reads file metadata', getDoc(doc(financeDb, 'erp_employee_files', 'filemig01')));
  await expectAllow('admin reads other entity file metadata', getDoc(doc(adminDb, 'erp_employee_files', 'filemvn01')));
  await expectAllow(
    'HR lists files of one employee',
    getDocs(query(collection(hrDb, 'erp_employee_files'), where('employeeId', '==', 'emp-mig'), where('entity', '==', 'MIG'), limit(10))),
  );
  await expectAllow('HR creates file metadata', setDoc(doc(hrDb, 'erp_employee_files', 'filehr002'), fileDoc('filehr002', 'emp-mig', 'MIG', 'hr-mig')));
  await expectDeny('finance cannot write file metadata', setDoc(doc(financeDb, 'erp_employee_files', 'filefin01'), fileDoc('filefin01', 'emp-mig', 'MIG', 'fin-mig')));
  await expectDeny('sales cannot read file metadata', getDoc(doc(salesDb, 'erp_employee_files', 'filemig01')));
  await expectDeny('employee cannot read own dossier metadata', getDoc(doc(selfDb, 'erp_employee_files', 'filemig01')));
  await expectDeny('guest cannot read file metadata', getDoc(doc(guest, 'erp_employee_files', 'filemig01')));
  await expectDeny('HR cannot write another entity file', setDoc(doc(hrDb, 'erp_employee_files', 'filemvn02'), fileDoc('filemvn02', 'emp-mvn', 'MVN', 'hr-mig')));
  await expectDeny('public url is rejected', setDoc(doc(hrDb, 'erp_employee_files', 'filebad01'), { ...fileDoc('filebad01', 'emp-mig', 'MIG', 'hr-mig'), storagePath: 'https://example.com/cccd.png' }));
  await expectAllow('HR deletes file metadata', deleteDoc(doc(hrDb, 'erp_employee_files', 'filehr002')));
  await expectDeny('finance cannot delete file metadata', deleteDoc(doc(financeDb, 'erp_employee_files', 'filemig01')));

  await testEnv.cleanup();
  console.log('hrFiles.rules.test.ts: passed');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
