/**
 * GY-0005: sổ lao động. Chạy trong firebase emulators:exec (xem npm run test:rules).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';

// Trần đo theo bản phát hành (bỏ dòng ghi chú), khớp src/utils/rulesReleaseSize.test.ts sau #150.
const rulesBytes = Buffer.byteLength(readFileSync('firestore.rules', 'utf8').split('\n')
  .filter((line) => !line.trimStart().startsWith('//')).map((l) => l.trimEnd()).join('\n'), 'utf8');
assert.ok(rulesBytes < 251000, `firestore.rules phần phát hành ${rulesBytes} byte`);

function user(id: string, email: string, department: string, role = 'STAFF', entity = 'MIG', status = 'ACTIVE') {
  return {
    id,
    fullName: id,
    email,
    departmentCode: department,
    role,
    roleCode: role,
    entity,
    status,
    accountKind: 'STAFF'
  };
}

function employee(id: string, entity = 'MIG', profileId = '') {
  return {
    id,
    code: id,
    fullName: 'Nguyen Van An',
    entity,
    baseSalary: 0,
    ...(profileId ? { profileId } : {})
  };
}

function priv(id: string, entity = 'MIG', profileId = '', actor = 'hr-mig') {
  return {
    id,
    employeeId: id,
    profileId,
    entity,
    dateOfBirth: '1990-01-02',
    permanentAddress: 'Ha Noi',
    currentAddress: 'Ha Noi',
    cccdNo: '012345678901',
    cccdIssueDate: '2021-01-02',
    cccdIssuePlace: 'Ha Noi',
    taxCode: '0123456789',
    taxRegDate: '2021-02-02',
    taxRegPlace: 'Ha Noi',
    updatedAt: '2026-12-11T00:00:00.000Z',
    updatedByUid: actor
  };
}

function hr(id: string, entity = 'MIG', profileId = '', actor = 'hr-mig', annexes = 1) {
  return {
    id,
    employeeId: id,
    profileId,
    entity,
    serviceContract: { no: '', signDate: '', expiryDate: '' },
    probation: { no: 'TV-1', signDate: '2026-01-01', expiryDate: '2026-03-01' },
    contract1: { type: 'Xác định thời hạn', no: 'HD-1', signDate: '2026-03-02', expiryDate: '2027-03-01' },
    contract2: { type: '', no: '', signDate: '', expiryDate: '' },
    contract3: { type: 'Hợp đồng không xác định thời hạn', no: '', signDate: '', expiryDate: '' },
    annexes: Array.from({ length: annexes }, (_, index) => ({
      no: `PL-${index + 1}`,
      signDate: '2026-04-01',
      content: 'Phu luc'
    })),
    insuranceCode: 'BH-1',
    insuranceStartMonth: '2026-03',
    termination: { date: '', reason: '' },
    updatedAt: '2026-12-11T00:00:00.000Z',
    updatedByUid: actor
  };
}

function pay(id: string, entity = 'MIG', profileId = '', actor = 'hr-mig') {
  return {
    id,
    employeeId: id,
    profileId,
    entity,
    baseSalary: 12000000,
    insuranceSalary: 12000000,
    insuranceFee: 1000000,
    raises: [{ amount: 500000, decision: 'QD-1' }],
    issued: false,
    issuedAt: '',
    issuedBy: '',
    updatedAt: '2026-12-11T00:00:00.000Z',
    updatedByUid: actor
  };
}

async function main() {
  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 }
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
  const hrDb = testEnv.authenticatedContext('hr-mig', { email: 'hr@mig.test', email_verified: true }).firestore();
  const financeDb = testEnv.authenticatedContext('fin-mig', { email: 'fin@mig.test', email_verified: true }).firestore();
  const boardDb = testEnv.authenticatedContext('board-mig', { email: 'board@mig.test', email_verified: true }).firestore();
  const salesDb = testEnv.authenticatedContext('sales-mig', { email: 'sales@mig.test', email_verified: true }).firestore();
  const adminDb = testEnv.authenticatedContext('boss-gy', {
    email: 'boss@mig.test',
    email_verified: true,
    admin: true,
    role: 'SUPREME_ADMIN'
  }).firestore();
  const selfDb = testEnv.authenticatedContext('worker-1', { email: 'worker@mig.test', email_verified: true }).firestore();
  const otherDb = testEnv.authenticatedContext('worker-2', { email: 'other@mig.test', email_verified: true }).firestore();
  const lockedDb = testEnv.authenticatedContext('hr-locked', { email: 'locked@mig.test', email_verified: true }).firestore();
  const customerDb = testEnv.authenticatedContext('cust-gy', { email: 'cust@mig.test', email_verified: true }).firestore();
  const foreignDb = testEnv.authenticatedContext('foreign-app', {
    email: 'foreign@other.test',
    email_verified: true,
    admin: true,
    role: 'SUPREME_ADMIN'
  }).firestore();
  const guest = testEnv.unauthenticatedContext().firestore();
  const mailHr = testEnv.authenticatedContext('auth-hr-mail', { email: 'hr.mail@mig.test', email_verified: true }).firestore();
  const mailWorker = testEnv.authenticatedContext('auth-worker-mail', { email: 'worker.mail@mig.test', email_verified: true }).firestore();

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'erp_users', 'hr-mig'), user('hr-mig', 'hr@mig.test', 'PHONG_HANH_CHINH_NHAN_SU'));
    await setDoc(doc(db, 'erp_users', 'fin-mig'), user('fin-mig', 'fin@mig.test', 'PHONG_TAI_CHINH_KE_TOAN'));
    await setDoc(doc(db, 'erp_users', 'board-mig'), user('board-mig', 'board@mig.test', 'BAN_TONG_GIAM_DOC', 'DEPT_HEAD'));
    await setDoc(doc(db, 'erp_users', 'sales-mig'), user('sales-mig', 'sales@mig.test', 'PHONG_KINH_DOANH'));
    await setDoc(doc(db, 'admins', 'sales-mig'), { id: 'sales-mig' });
    await setDoc(doc(db, 'erp_users', 'boss-gy'), user('boss-gy', 'boss@mig.test', 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', 'ALL'));
    await setDoc(doc(db, 'erp_users', 'worker-1'), user('worker-1', 'worker@mig.test', 'KHOI_SAN_XUAT_MES'));
    await setDoc(doc(db, 'erp_users', 'worker-2'), user('worker-2', 'other@mig.test', 'KHOI_SAN_XUAT_MES'));
    await setDoc(doc(db, 'erp_users', 'hr-locked'), user('hr-locked', 'locked@mig.test', 'PHONG_HANH_CHINH_NHAN_SU', 'STAFF', 'MIG', 'LOCKED'));
    await setDoc(doc(db, 'erp_users', 'cust-gy'), {
      ...user('cust-gy', 'cust@mig.test', 'PHONG_KINH_DOANH'),
      accountKind: 'CUSTOMER'
    });
    await setDoc(doc(db, 'erp_users', 'hr-mail'), user('hr-mail', 'hr.mail@mig.test', 'PHONG_HANH_CHINH_NHAN_SU'));
    await setDoc(doc(db, 'erp_user_by_email', 'hr.mail@mig.test'), { profileId: 'hr-mail', email: 'hr.mail@mig.test' });
    await setDoc(doc(db, 'erp_users', 'worker-mail'), user('worker-mail', 'worker.mail@mig.test', 'KHOI_SAN_XUAT_MES'));
    await setDoc(doc(db, 'erp_user_by_email', 'worker.mail@mig.test'), { profileId: 'worker-mail', email: 'worker.mail@mig.test' });
    await setDoc(doc(db, 'erp_employees', 'emp-mail'), employee('emp-mail', 'MIG', 'worker-mail'));
    await setDoc(doc(db, 'erp_employee_private', 'emp-mail'), priv('emp-mail', 'MIG', 'worker-mail', 'hr-mig'));
    await setDoc(doc(db, 'erp_employees', 'emp-mig'), employee('emp-mig', 'MIG', 'worker-1'));
    await setDoc(doc(db, 'erp_employees', 'emp-mvn'), employee('emp-mvn', 'MVN'));
    await setDoc(doc(db, 'erp_employees', 'emp-batch'), employee('emp-batch', 'MIG'));
    await setDoc(doc(db, 'erp_employee_private', 'emp-mig'), priv('emp-mig', 'MIG', 'worker-1'));
    await setDoc(doc(db, 'erp_employee_private', 'emp-mvn'), priv('emp-mvn', 'MVN', ''));
    await setDoc(doc(db, 'erp_employee_hr', 'emp-mig'), hr('emp-mig', 'MIG', 'worker-1'));
    await setDoc(doc(db, 'erp_employee_hr', 'emp-mvn'), hr('emp-mvn', 'MVN', ''));
    await setDoc(doc(db, 'erp_employee_pay', 'emp-mig'), pay('emp-mig', 'MIG', 'worker-1'));
    await setDoc(doc(db, 'erp_employee_pay', 'emp-mvn'), pay('emp-mvn', 'MVN', ''));
  });

  await expectAllow('HR reads private', getDoc(doc(hrDb, 'erp_employee_private', 'emp-mig')));
  await expectAllow('HR writes private', setDoc(doc(hrDb, 'erp_employee_private', 'emp-new'), priv('emp-new', 'MIG', '', 'hr-mig')));
  await expectAllow('HR reads hr book', getDoc(doc(hrDb, 'erp_employee_hr', 'emp-mig')));
  await expectAllow('HR writes hr book', setDoc(doc(hrDb, 'erp_employee_hr', 'emp-new'), hr('emp-new', 'MIG', '', 'hr-mig')));
  await expectAllow('supreme admin reads private', getDoc(doc(adminDb, 'erp_employee_private', 'emp-mvn')));
  await expectAllow('supreme admin writes hr book', updateDoc(doc(adminDb, 'erp_employee_hr', 'emp-mvn'), { insuranceCode: 'BH-2', updatedByUid: 'boss-gy' }));
  await expectAllow('finance reads private', getDoc(doc(financeDb, 'erp_employee_private', 'emp-mig')));
  await expectAllow('finance reads hr book', getDoc(doc(financeDb, 'erp_employee_hr', 'emp-mig')));
  await expectAllow(
    'finance lists private in its entity',
    getDocs(query(collection(financeDb, 'erp_employee_private'), where('entity', '==', 'MIG'), limit(10)))
  );
  await expectDeny(
    'finance cannot list private without an entity filter',
    getDocs(query(collection(financeDb, 'erp_employee_private'), limit(10)))
  );
  await expectDeny('finance cannot read another entity private', getDoc(doc(financeDb, 'erp_employee_private', 'emp-mvn')));
  await expectDeny('finance cannot write private', setDoc(doc(financeDb, 'erp_employee_private', 'emp-fin'), priv('emp-fin', 'MIG', '', 'fin-mig')));
  await expectDeny('finance cannot write hr book', updateDoc(doc(financeDb, 'erp_employee_hr', 'emp-mig'), { insuranceCode: 'BH-X', updatedByUid: 'fin-mig' }));
  await expectAllow('finance reads salary', getDoc(doc(financeDb, 'erp_employee_pay', 'emp-mig')));
  await expectDeny('finance cannot write salary', updateDoc(doc(financeDb, 'erp_employee_pay', 'emp-mig'), { baseSalary: 1, updatedByUid: 'fin-mig' }));
  await expectAllow('board reads salary in its entity', getDoc(doc(boardDb, 'erp_employee_pay', 'emp-mig')));
  await expectDeny('board cannot read salary of another entity', getDoc(doc(boardDb, 'erp_employee_pay', 'emp-mvn')));
  await expectDeny('sales cannot read salary', getDoc(doc(salesDb, 'erp_employee_pay', 'emp-mig')));
  await expectDeny('employee cannot read a draft salary', getDoc(doc(selfDb, 'erp_employee_pay', 'emp-mig')));
  await expectAllow(
    'HR publishes salary',
    updateDoc(doc(hrDb, 'erp_employee_pay', 'emp-mig'), {
      issued: true,
      issuedAt: '2026-12-15T00:00:00.000Z',
      issuedBy: 'hr-mig',
      updatedAt: '2026-12-15T00:00:00.000Z',
      updatedByUid: 'hr-mig'
    })
  );
  await expectAllow('employee reads own issued salary', getDoc(doc(selfDb, 'erp_employee_pay', 'emp-mig')));
  await expectAllow(
    'HR can relink a published salary record',
    updateDoc(doc(hrDb, 'erp_employee_pay', 'emp-mig'), { profileId: 'worker-2', updatedAt: '2026-12-15T03:00:00.000Z', updatedByUid: 'hr-mig' })
  );
  await expectDeny('employee cannot read a coworker salary', getDoc(doc(selfDb, 'erp_employee_pay', 'emp-mvn')));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_employee_pay', 'emp-blank'), {
      ...pay('emp-blank', 'MIG', '', 'hr-mig'),
      issued: true,
      issuedAt: '2026-12-15T00:00:00.000Z',
      issuedBy: 'hr-mig'
    });
    await setDoc(doc(ctx.firestore(), 'erp_employees', 'emp-legacy'), {
      id: 'emp-legacy',
      code: 'emp-legacy',
      fullName: 'Nguyen Van An',
      baseSalary: 0
    });
  });
  await expectDeny('employee cannot read issued salary with an empty profile link', getDoc(doc(selfDb, 'erp_employee_pay', 'emp-blank')));
  await expectAllow(
    'HR can edit a legacy employee that has no entity',
    updateDoc(doc(hrDb, 'erp_employees', 'emp-legacy'), { fullName: 'Nguyen Van An', baseSalary: 0, phone: '0901000088' })
  );
  await expectDeny('salary cannot be stored on the contract record', updateDoc(doc(hrDb, 'erp_employee_hr', 'emp-mig'), { baseSalary: 1, updatedByUid: 'hr-mig' }));
  await expectAllow('HR writes a salary record', setDoc(doc(hrDb, 'erp_employee_pay', 'emp-new'), pay('emp-new', 'MIG', '', 'hr-mig')));
  await expectAllow('HR can check that a salary record is absent', getDoc(doc(hrDb, 'erp_employee_pay', 'emp-missing')));
  await expectAllow(
    'HR lists salary records for their entity',
    getDocs(query(collection(hrDb, 'erp_employee_pay'), where('entity', '==', 'MIG'), limit(5)))
  );
  await expectAllow(
    'supreme admin lists salary records without an entity filter',
    getDocs(query(collection(adminDb, 'erp_employee_pay'), limit(5)))
  );
  await expectDeny(
    'scoped HR cannot list every salary record',
    getDocs(query(collection(hrDb, 'erp_employee_pay'), limit(5)))
  );
  await expectDeny(
    'board of one entity cannot list every salary record',
    getDocs(query(collection(boardDb, 'erp_employee_pay'), limit(5)))
  );
  await expectDeny('finance cannot delete private', deleteDoc(doc(financeDb, 'erp_employee_private', 'emp-mig')));
  await expectDeny('board cannot read private', getDoc(doc(boardDb, 'erp_employee_private', 'emp-mig')));
  await expectDeny('board cannot read hr book', getDoc(doc(boardDb, 'erp_employee_hr', 'emp-mig')));
  await expectDeny('sales cannot read private', getDoc(doc(salesDb, 'erp_employee_private', 'emp-mig')));
  await expectDeny('legacy admins row cannot read private labour data', getDoc(doc(salesDb, 'erp_employee_private', 'emp-mig')));
  await expectDeny('foreign admin token cannot read private', getDoc(doc(foreignDb, 'erp_employee_private', 'emp-mig')));
  await expectDeny('foreign admin token cannot read salary', getDoc(doc(foreignDb, 'erp_employee_hr', 'emp-mig')));
  await expectDeny('foreign admin token cannot write private', setDoc(doc(foreignDb, 'erp_employee_private', 'emp-foreign'), priv('emp-foreign', 'MIG', '', 'foreign-app')));
  await expectDeny('foreign admin token cannot delete private', deleteDoc(doc(foreignDb, 'erp_employee_private', 'emp-mig')));
  await expectDeny('sales cannot read hr book', getDoc(doc(salesDb, 'erp_employee_hr', 'emp-mig')));
  await expectDeny('customer cannot read private', getDoc(doc(customerDb, 'erp_employee_private', 'emp-mig')));
  await expectDeny('guest cannot read private', getDoc(doc(guest, 'erp_employee_private', 'emp-mig')));
  await expectDeny('locked HR cannot read private', getDoc(doc(lockedDb, 'erp_employee_private', 'emp-mig')));
  await expectAllow('employee reads own private', getDoc(doc(selfDb, 'erp_employee_private', 'emp-mig')));
  await expectAllow('employee reads own hr book', getDoc(doc(selfDb, 'erp_employee_hr', 'emp-mig')));
  await expectDeny('employee cannot read a coworker', getDoc(doc(otherDb, 'erp_employee_private', 'emp-mig')));
  const selfBatch = (logId: string, employeePatch: Record<string, unknown>, privatePatch: Record<string, unknown>) => {
    const batch = writeBatch(selfDb);
    batch.update(doc(selfDb, 'erp_employees', 'emp-mig'), {
      ...employeePatch,
      updatedAt: '2026-12-11T01:00:00.000Z',
      selfLogId: logId
    });
    batch.update(doc(selfDb, 'erp_employee_private', 'emp-mig'), {
      ...privatePatch,
      updatedAt: '2026-12-11T01:00:00.000Z',
      updatedByUid: 'worker-1',
      selfLogId: logId
    });
    batch.set(doc(selfDb, 'erp_employee_change_logs', logId), {
      id: logId,
      employeeId: 'emp-mig',
      profileId: 'worker-1',
      entity: 'MIG',
      actorUid: 'worker-1',
      actorName: 'Worker',
      changes: [{ field: 'phone', label: 'Số điện thoại', oldValue: '', newValue: '0901000009' }],
      createdAt: serverTimestamp()
    });
    return batch.commit();
  };
  await expectDeny(
    'employee cannot update personal fields without a change log',
    updateDoc(doc(selfDb, 'erp_employee_private', 'emp-mig'), {
      currentAddress: 'Da Nang',
      updatedAt: '2026-12-11T01:00:00.000Z',
      updatedByUid: 'worker-1',
      selfLogId: 'ecl-missing-log'
    })
  );
  await expectAllow('employee updates own personal fields with the log', selfBatch('ecl-self-private', {}, { currentAddress: 'Da Nang' }));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'erp_employees', 'emp-mig'), { baseSalary: 15000000 });
  });
  await expectAllow('employee self-edit clears a legacy salary', selfBatch('ecl-self-zero', { baseSalary: 0, phone: '0901000019' }, {}));
  await expectDeny(
    'employee cannot change profileId',
    updateDoc(doc(selfDb, 'erp_employee_private', 'emp-mig'), { profileId: 'worker-2', updatedByUid: 'worker-1' })
  );
  await expectDeny(
    'employee cannot change entity',
    updateDoc(doc(selfDb, 'erp_employee_private', 'emp-mig'), { entity: 'MVN', updatedByUid: 'worker-1' })
  );
  await expectDeny(
    'employee cannot write the hr book',
    updateDoc(doc(selfDb, 'erp_employee_hr', 'emp-mig'), { baseSalary: 99, updatedByUid: 'worker-1' })
  );
  await expectDeny(
    'employee cannot update public fields without a change log',
    updateDoc(doc(selfDb, 'erp_employees', 'emp-mig'), { gender: 'Nam', phone: '0901000009', updatedAt: '2026-12-11T01:00:00.000Z', selfLogId: 'ecl-missing-public' })
  );
  await expectAllow(
    'employee updates the five public fields with the log',
    selfBatch('ecl-self-public', { gender: 'Nam', phone: '0901000009' }, {})
  );
  await expectDeny(
    'employee cannot store a gender outside the list',
    selfBatch('ecl-self-gender', { gender: 'Sai' }, {})
  );
  await expectDeny(
    'employee cannot store a phone longer than 32 characters',
    selfBatch('ecl-self-phone', { phone: '0'.repeat(33) }, {})
  );
  await expectDeny(
    'an older change log cannot authorize another edit',
    updateDoc(doc(selfDb, 'erp_employees', 'emp-mig'), {
      phone: '0901000010',
      updatedAt: '2026-12-11T02:00:00.000Z',
      selfLogId: 'ecl-self-public'
    })
  );
  await expectAllow(
    'a new change log authorizes the next edit',
    selfBatch('ecl-self-again', { phone: '0901000010' }, {})
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'erp_employees', 'emp-mig'), { qualification: 'Q'.repeat(400) });
  });
  await expectAllow('a private-only edit does not rewrite the public profile', (async () => {
    const batch = writeBatch(selfDb);
    const logId = 'ecl-self-long';
    batch.update(doc(selfDb, 'erp_employee_private', 'emp-mig'), {
      currentAddress: 'Hue',
      updatedAt: '2026-12-11T03:00:00.000Z',
      updatedByUid: 'worker-1',
      selfLogId: logId
    });
    batch.set(doc(selfDb, 'erp_employee_change_logs', logId), {
      id: logId,
      employeeId: 'emp-mig',
      profileId: 'worker-1',
      entity: 'MIG',
      actorUid: 'worker-1',
      actorName: 'Worker',
      changes: [{ field: 'currentAddress', label: 'Chỗ ở hiện nay', oldValue: 'Da Nang', newValue: 'Hue' }],
      createdAt: serverTimestamp()
    });
    await batch.commit();
  })());
  await expectAllow(
    'a phone edit is still allowed when an unchanged qualification is longer than 300',
    selfBatch('ecl-self-phone-ok', { phone: '0901000012' }, {})
  );
  await expectDeny(
    'employee cannot change position',
    updateDoc(doc(selfDb, 'erp_employees', 'emp-mig'), { position: 'Giam doc', updatedAt: '2026-12-11T01:00:00.000Z' })
  );
  await expectDeny(
    'employee cannot change own profileId',
    updateDoc(doc(selfDb, 'erp_employees', 'emp-mig'), { profileId: 'worker-2' })
  );
  await expectDeny(
    'finance cannot change profileId',
    updateDoc(doc(financeDb, 'erp_employees', 'emp-mig'), { profileId: 'fin-mig' })
  );
  await expectDeny(
    'MIG HR cannot link an employee in another entity',
    updateDoc(doc(hrDb, 'erp_employees', 'emp-mvn'), { profileId: 'worker-2' })
  );
  await expectDeny(
    'HR cannot link a customer portal account',
    updateDoc(doc(hrDb, 'erp_employees', 'emp-mig'), { profileId: 'cust-gy' })
  );
  await expectDeny(
    'HR cannot move a private record to another entity',
    updateDoc(doc(hrDb, 'erp_employee_private', 'emp-mig'), { entity: 'MVN', updatedByUid: 'hr-mig' })
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_employee_private', 'emp-cust'), priv('emp-cust', 'MIG', 'cust-gy', 'hr-mig'));
    await setDoc(doc(ctx.firestore(), 'erp_employee_hr', 'emp-cust'), hr('emp-cust', 'MIG', 'cust-gy', 'hr-mig'));
  });
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'erp_employee_private', 'emp-mig'), { profileId: 'worker-2' });
  });
  await expectDeny(
    'forged profileId on the private record does not grant access',
    getDoc(doc(otherDb, 'erp_employee_private', 'emp-mig'))
  );
  await expectAllow(
    'owner still reads private data from the employee link',
    getDoc(doc(selfDb, 'erp_employee_private', 'emp-mig'))
  );
  await expectDeny('customer portal account cannot read private labour data', getDoc(doc(customerDb, 'erp_employee_private', 'emp-cust')));
  await expectDeny('customer portal account cannot read salary data', getDoc(doc(customerDb, 'erp_employee_hr', 'emp-cust')));
  await expectAllow('HR can set profileId inside their entity', updateDoc(doc(hrDb, 'erp_employees', 'emp-mig'), { profileId: 'worker-2' }));
  await expectAllow('HR can unlink profileId', updateDoc(doc(hrDb, 'erp_employees', 'emp-mig'), { profileId: '' }));
  await expectAllow(
    'supreme admin can link across entities',
    updateDoc(doc(adminDb, 'erp_employees', 'emp-mvn'), { profileId: 'worker-2' })
  );
  await expectDeny(
    'sales account with a leftover admins row cannot link a profile',
    updateDoc(doc(salesDb, 'erp_employees', 'emp-mig'), { profileId: 'sales-mig' })
  );
  await expectDeny(
    'foreign admin token cannot link a profile',
    updateDoc(doc(foreignDb, 'erp_employees', 'emp-mig'), { profileId: 'worker-2' })
  );
  await expectAllow('finance can still update a public employee field', updateDoc(doc(financeDb, 'erp_employees', 'emp-mig'), { phone: '0901000011' }));
  await expectDeny('CCCD shorter than 9 digits is rejected', updateDoc(doc(hrDb, 'erp_employee_private', 'emp-mig'), { cccdNo: '12345678', updatedByUid: 'hr-mig' }));
  await expectDeny('CCCD with letters is rejected', updateDoc(doc(hrDb, 'erp_employee_private', 'emp-mig'), { cccdNo: '01234567890A', updatedByUid: 'hr-mig' }));
  await expectAllow('12-digit CCCD is accepted', updateDoc(doc(hrDb, 'erp_employee_private', 'emp-mig'), { cccdNo: '012345678901', updatedByUid: 'hr-mig' }));
  await expectDeny('bad date is rejected', updateDoc(doc(hrDb, 'erp_employee_private', 'emp-mig'), { dateOfBirth: '11/12/1990', updatedByUid: 'hr-mig' }));
  await expectAllow('ISO date is accepted', updateDoc(doc(hrDb, 'erp_employee_private', 'emp-mig'), { dateOfBirth: '1990-01-02', updatedByUid: 'hr-mig' }));
  await expectDeny('tax code shorter than 10 digits is rejected', updateDoc(doc(hrDb, 'erp_employee_private', 'emp-mig'), { taxCode: '123456789', updatedByUid: 'hr-mig' }));
  await expectAllow('10-digit tax code is accepted', updateDoc(doc(hrDb, 'erp_employee_private', 'emp-mig'), { taxCode: '0123456789', updatedByUid: 'hr-mig' }));
  await expectAllow('12-digit personal tax code is accepted', updateDoc(doc(hrDb, 'erp_employee_private', 'emp-mig'), { taxCode: '040189001186', updatedByUid: 'hr-mig' }));
  await expectAllow('13-digit tax code is accepted', updateDoc(doc(hrDb, 'erp_employee_private', 'emp-mig'), { taxCode: '0123456789012', updatedByUid: 'hr-mig' }));
  await expectDeny('31 annexes are rejected', setDoc(doc(hrDb, 'erp_employee_hr', 'emp-rows'), hr('emp-rows', 'MIG', '', 'hr-mig', 31)));
  await expectAllow('30 annexes are accepted', setDoc(doc(hrDb, 'erp_employee_hr', 'emp-rows'), hr('emp-rows', 'MIG', '', 'hr-mig', 30)));
  await expectDeny(
    '31 raises are rejected',
    updateDoc(doc(hrDb, 'erp_employee_hr', 'emp-rows'), {
      raises: Array.from({ length: 31 }, () => ({ amount: 1, decision: 'QD' })),
      updatedByUid: 'hr-mig'
    })
  );
  await expectDeny('negative salary is rejected', setDoc(doc(hrDb, 'erp_employee_pay', 'emp-rows'), { ...pay('emp-rows', 'MIG', '', 'hr-mig'), baseSalary: -1 }));
  await expectDeny('bad insurance month is rejected', updateDoc(doc(hrDb, 'erp_employee_hr', 'emp-rows'), { insuranceStartMonth: '2026/03', updatedByUid: 'hr-mig' }));
  await expectDeny('employee cannot delete private', deleteDoc(doc(selfDb, 'erp_employee_private', 'emp-mig')));
  await expectDeny('HR cannot delete private', deleteDoc(doc(hrDb, 'erp_employee_private', 'emp-mig')));
  await expectAllow('supreme admin can delete private', deleteDoc(doc(adminDb, 'erp_employee_private', 'emp-new')));

  await expectDeny(
    'employee cannot create private before the labour profile exists',
    setDoc(doc(selfDb, 'erp_employee_private', 'emp-missing'), priv('emp-missing', 'MIG', 'worker-1', 'worker-1'))
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_employees', 'emp-self'), employee('emp-self', 'MIG', 'worker-1'));
  });
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_employees', 'emp-hr-own'), employee('emp-hr-own', 'MIG', 'hr-mig'));
  });
  await expectAllow(
    'HR creates the private record for their own linked profile',
    setDoc(doc(hrDb, 'erp_employee_private', 'emp-hr-own'), priv('emp-hr-own', 'MIG', 'hr-mig', 'hr-mig'))
  );
  await expectAllow('employee creates private for the linked profile', (async () => {
    const batch = writeBatch(selfDb);
    const logId = 'ecl-self-create';
    batch.set(doc(selfDb, 'erp_employee_private', 'emp-self'), { ...priv('emp-self', 'MIG', 'worker-1', 'worker-1'), selfLogId: logId });
    batch.set(doc(selfDb, 'erp_employee_change_logs', logId), {
      id: logId,
      employeeId: 'emp-self',
      profileId: 'worker-1',
      entity: 'MIG',
      actorUid: 'worker-1',
      actorName: 'Worker',
      changes: [{ field: 'currentAddress', label: 'Chỗ ở hiện nay', oldValue: '', newValue: 'Ha Noi' }],
      createdAt: serverTimestamp()
    });
    await batch.commit();
  })());
  await expectAllow(
    'employee writes a self-edit log with old and new values',
    setDoc(doc(selfDb, 'erp_employee_change_logs', 'ecl-1'), {
      id: 'ecl-1',
      employeeId: 'emp-self',
      profileId: 'worker-1',
      entity: 'MIG',
      actorUid: 'worker-1',
      actorName: 'Nguyen Van An',
      changes: [{ field: 'cccdNo', label: 'Số CCCD', oldValue: '', newValue: '012345678901' }],
      createdAt: serverTimestamp()
    })
  );
  await expectDeny('coworker cannot read the self-edit log', getDoc(doc(otherDb, 'erp_employee_change_logs', 'ecl-1')));
  await expectAllow('HR reads the self-edit log', getDoc(doc(hrDb, 'erp_employee_change_logs', 'ecl-1')));
  await expectAllow('finance reads the self-edit log', getDoc(doc(financeDb, 'erp_employee_change_logs', 'ecl-1')));
  await expectDeny('board cannot read the self-edit log', getDoc(doc(boardDb, 'erp_employee_change_logs', 'ecl-1')));
  await expectDeny('employee cannot edit the log', updateDoc(doc(selfDb, 'erp_employee_change_logs', 'ecl-1'), { actorName: 'Khac' }));
  await expectDeny(
    'self-edit log cannot name another legal entity',
    setDoc(doc(selfDb, 'erp_employee_change_logs', 'ecl-wrong-entity'), {
      id: 'ecl-wrong-entity',
      employeeId: 'emp-self',
      profileId: 'worker-1',
      entity: 'MVN',
      actorUid: 'worker-1',
      actorName: 'Nguyen Van An',
      changes: [{ field: 'cccdNo', label: 'Số CCCD', oldValue: '', newValue: '012345678901' }],
      createdAt: serverTimestamp()
    })
  );
  await expectDeny(
    'self-edit log rejects an extra key and an oversized value',
    setDoc(doc(selfDb, 'erp_employee_change_logs', 'ecl-fat'), {
      id: 'ecl-fat',
      employeeId: 'emp-self',
      profileId: 'worker-1',
      entity: 'MIG',
      actorUid: 'worker-1',
      actorName: 'Nguyen Van An',
      changes: [{ field: 'phone', label: 'Số điện thoại', oldValue: '', newValue: '1'.repeat(501), note: 'extra' }],
      createdAt: serverTimestamp()
    })
  );
  await expectDeny(
    'self-edit log rejects a field outside the personal set',
    setDoc(doc(selfDb, 'erp_employee_change_logs', 'ecl-salary'), {
      id: 'ecl-salary',
      employeeId: 'emp-self',
      profileId: 'worker-1',
      entity: 'MIG',
      actorUid: 'worker-1',
      actorName: 'Nguyen Van An',
      changes: [{ field: 'baseSalary', label: 'Lương', oldValue: '0', newValue: '1' }],
      createdAt: serverTimestamp()
    })
  );

  const batch = writeBatch(mailHr);
  batch.update(doc(mailHr, 'erp_employees', 'emp-batch'), { phone: '0901000022' });
  batch.set(doc(mailHr, 'erp_employee_private', 'emp-batch'), priv('emp-batch', 'MIG', '', 'auth-hr-mail'));
  batch.set(doc(mailHr, 'erp_employee_hr', 'emp-batch'), hr('emp-batch', 'MIG', '', 'auth-hr-mail'));
  await expectAllow('email-linked HR writes employee, private and hr in one batch', batch.commit());

  await expectDeny('HR cannot set employee entity to ALL', updateDoc(doc(hrDb, 'erp_employees', 'emp-mig'), { entity: 'ALL', updatedAt: '2026-12-15T00:00:00.000Z' }));
  await expectDeny('HR cannot move an employee to another entity', updateDoc(doc(hrDb, 'erp_employees', 'emp-mig'), { entity: 'MVN', updatedAt: '2026-12-15T00:00:00.000Z' }));
  await expectDeny(
    'HR cannot write a private record with entity ALL',
    setDoc(doc(hrDb, 'erp_employee_private', 'emp-all'), priv('emp-all', 'ALL', '', 'hr-mig'))
  );
  await expectDeny(
    'HR cannot write another entity private record',
    updateDoc(doc(hrDb, 'erp_employee_private', 'emp-mvn'), { currentAddress: 'Sai Gon', updatedByUid: 'hr-mig' })
  );
  await expectAllow(
    'email-linked HR links an account',
    updateDoc(doc(mailHr, 'erp_employees', 'emp-batch'), { profileId: 'worker-2', updatedAt: '2026-12-15T00:00:00.000Z' })
  );
  await expectAllow(
    'email-linked employee opens their profile',
    getDocs(query(collection(mailWorker, 'erp_employees'), where('profileId', '==', 'worker-mail'), limit(2)))
  );
  await expectAllow('email-linked employee reads own private record', getDoc(doc(mailWorker, 'erp_employee_private', 'emp-mail')));
  const mailBatch = writeBatch(mailWorker);
  mailBatch.update(doc(mailWorker, 'erp_employees', 'emp-mail'), {
    phone: '0901000077',
    updatedAt: '2026-12-15T02:00:00.000Z',
    selfLogId: 'ecl-mail-1'
  });
  mailBatch.update(doc(mailWorker, 'erp_employee_private', 'emp-mail'), {
    currentAddress: 'Da Nang',
    updatedAt: '2026-12-15T02:00:00.000Z',
    updatedByUid: 'auth-worker-mail',
    selfLogId: 'ecl-mail-1'
  });
  mailBatch.set(doc(mailWorker, 'erp_employee_change_logs', 'ecl-mail-1'), {
    id: 'ecl-mail-1',
    employeeId: 'emp-mail',
    profileId: 'worker-mail',
    entity: 'MIG',
    actorUid: 'auth-worker-mail',
    actorName: 'Worker',
    changes: [{ field: 'phone', label: 'Số điện thoại', oldValue: '', newValue: '0901000077' }],
    createdAt: serverTimestamp()
  });
  await expectAllow('email-linked employee saves their own profile', mailBatch.commit());
  await expectAllow(
    'employee lists only the linked profile',
    getDocs(query(collection(selfDb, 'erp_employees'), where('profileId', '==', 'worker-1'), limit(5)))
  );
  await expectDeny(
    'employee cannot list the whole directory',
    getDocs(query(collection(selfDb, 'erp_employees'), limit(5)))
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await deleteDoc(doc(ctx.firestore(), 'erp_users', 'worker-1'));
  });
  await expectDeny('removed account cannot self-edit', selfBatch('ecl-removed', { phone: '0901000099' }, {}));
  await expectDeny(
    'removed account cannot create a self-edit log',
    setDoc(doc(selfDb, 'erp_employee_change_logs', 'ecl-removed-log'), {
      id: 'ecl-removed-log',
      employeeId: 'emp-mig',
      profileId: 'worker-1',
      entity: 'MIG',
      actorUid: 'worker-1',
      actorName: 'Worker',
      changes: [{ field: 'phone', label: 'Số điện thoại', oldValue: '', newValue: '0901000099' }],
      createdAt: serverTimestamp()
    })
  );

  await testEnv.cleanup();
  console.log(`labourBook.rules.test: OK (${rulesBytes} bytes)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
