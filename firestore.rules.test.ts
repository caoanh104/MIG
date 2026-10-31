import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { readFileSync } from 'fs';
import { beforeAll, afterAll, beforeEach, describe, it } from 'vitest';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'mig-enterprise-security-test',
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
});

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

describe('MIG Enterprise Firestore Security Rules', () => {
  it('denies unauthenticated users from reading or writing erp_users', async () => {
    const unauthDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(unauthDb, 'erp_users/user-1')));
    await assertFails(
      setDoc(doc(unauthDb, 'erp_users/user-1'), {
        id: 'user-1',
        fullName: 'Test User',
        email: 'test@mig.com.vn',
        departmentCode: 'PHONG_KINH_DOANH',
        roleCode: 'NV_KINH_DOANH',
      })
    );
  });

  it('rejects any erp_users write containing a plaintext password field', async () => {
    const staffDb = testEnv.authenticatedContext('staff-1').firestore();
    await assertFails(
      setDoc(doc(staffDb, 'erp_users/staff-1'), {
        id: 'staff-1',
        fullName: 'Staff One',
        email: 'staff1@mig.com.vn',
        departmentCode: 'PHONG_KINH_DOANH',
        roleCode: 'NV_KINH_DOANH',
        password: 'LeakedPlaintextPassword',
      })
    );
  });

  it('enforces document ID binding (incoming().id == docId)', async () => {
    const staffDb = testEnv.authenticatedContext('staff-1').firestore();
    await assertFails(
      setDoc(doc(staffDb, 'erp_users/staff-1'), {
        id: 'spoofed-id',
        fullName: 'Staff One',
        email: 'staff1@mig.com.vn',
        departmentCode: 'PHONG_KINH_DOANH',
        roleCode: 'NV_KINH_DOANH',
      })
    );
    await assertSucceeds(
      setDoc(doc(staffDb, 'erp_users/staff-1'), {
        id: 'staff-1',
        fullName: 'Staff One',
        email: 'staff1@mig.com.vn',
        departmentCode: 'PHONG_KINH_DOANH',
        roleCode: 'NV_KINH_DOANH',
      })
    );
  });

  it('allows external customer to sign Party A only with matching signToken and unchanged totalAmount', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'erp_quotes/q-1'), {
        id: 'q-1',
        code: 'BG-2026-001',
        customerName: 'Công ty Khách Hàng',
        subtotal: 10000000,
        taxAmount: 800000,
        totalAmount: 10800000,
        status: 'SENT',
        signToken: 'sec_token_987654321',
      });
    });

    const unauthDb = testEnv.unauthenticatedContext().firestore();

    // Fails when wrong signToken is provided
    await assertFails(
      updateDoc(doc(unauthDb, 'erp_quotes/q-1'), {
        id: 'q-1',
        signToken: 'wrong_token',
        partyASignature: { signed: true, signerName: 'Khách A' },
        status: 'PARTIALLY_SIGNED',
      })
    );

    // Fails when external visitor tries to alter totalAmount
    await assertFails(
      updateDoc(doc(unauthDb, 'erp_quotes/q-1'), {
        id: 'q-1',
        signToken: 'sec_token_987654321',
        totalAmount: 1000,
        partyASignature: { signed: true, signerName: 'Khách A' },
        status: 'PARTIALLY_SIGNED',
      })
    );

    // Succeeds when valid signToken and only Party A signature + status are updated
    await assertSucceeds(
      updateDoc(doc(unauthDb, 'erp_quotes/q-1'), {
        id: 'q-1',
        signToken: 'sec_token_987654321',
        partyASignature: { signed: true, signerName: 'Khách A' },
        status: 'PARTIALLY_SIGNED',
      })
    );
  });

  it('restricts document deletion strictly to admins in /admins/{uid}', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'admins/admin-uid'), { role: 'SUPREME_ADMIN' });
      await setDoc(doc(ctx.firestore(), 'erp_quotes/q-del'), {
        id: 'q-del',
        code: 'BG-DEL',
        customerName: 'Test',
        totalAmount: 5000000,
      });
    });

    const staffDb = testEnv.authenticatedContext('staff-1').firestore();
    const adminDb = testEnv.authenticatedContext('admin-uid').firestore();

    await assertFails(deleteDoc(doc(staffDb, 'erp_quotes/q-del')));
    await assertSucceeds(deleteDoc(doc(adminDb, 'erp_quotes/q-del')));
  });
});
