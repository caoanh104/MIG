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
  it('forbids client from creating or updating /admins/{uid}', async () => {
    const staffDb = testEnv.authenticatedContext('staff-1').firestore();
    await assertFails(
      setDoc(doc(staffDb, 'admins/staff-1'), {
        role: 'SUPREME_ADMIN',
      })
    );
  });

  it('denies unauthenticated users and non-admin staff from creating erp_users or escalating role', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'admins/admin-uid'), { role: 'SUPREME_ADMIN' });
      await setDoc(doc(ctx.firestore(), 'erp_users/staff-1'), {
        id: 'staff-1',
        fullName: 'Staff One',
        email: 'staff1@mig.com.vn',
        departmentCode: 'PHONG_KINH_DOANH',
        roleCode: 'NV_KINH_DOANH',
        role: 'STAFF',
        canSignSeal: false,
      });
    });

    const unauthDb = testEnv.unauthenticatedContext().firestore();
    const staffDb = testEnv.authenticatedContext('staff-1').firestore();
    const adminDb = testEnv.authenticatedContext('admin-uid').firestore();

    await assertFails(getDoc(doc(unauthDb, 'erp_users/staff-1')));

    // Non-admin cannot create a new user
    await assertFails(
      setDoc(doc(staffDb, 'erp_users/new-user'), {
        id: 'new-user',
        fullName: 'New User',
        email: 'new@mig.com.vn',
        departmentCode: 'PHONG_KINH_DOANH',
        roleCode: 'NV_KINH_DOANH',
      })
    );

    // Non-admin cannot escalate own role or canSignSeal
    await assertFails(
      updateDoc(doc(staffDb, 'erp_users/staff-1'), {
        role: 'DIRECTOR',
        canSignSeal: true,
      })
    );

    // Admin can create a valid user without password field
    await assertSucceeds(
      setDoc(doc(adminDb, 'erp_users/new-user'), {
        id: 'new-user',
        fullName: 'New User',
        email: 'new@mig.com.vn',
        departmentCode: 'PHONG_KINH_DOANH',
        roleCode: 'NV_KINH_DOANH',
      })
    );
  });

  it('denies public get on erp_quotes and allows external Party A signing only with valid capability token in erp_signing_tokens', async () => {
    const validToken = 'st_0123456789abcdef0123456789abcdef0123456789abcdef';
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'erp_quotes/q-1'), {
        id: 'q-1',
        code: 'BG-2026-001',
        customerName: 'Công ty Khách Hàng',
        subtotal: 10000000,
        taxAmount: 800000,
        totalAmount: 10800000,
        status: 'SENT',
      });
      await setDoc(doc(ctx.firestore(), `erp_signing_tokens/${validToken}`), {
        token: validToken,
        docId: 'q-1',
        docType: 'QUOTE',
        status: 'ACTIVE',
      });
    });

    const unauthDb = testEnv.unauthenticatedContext().firestore();

    // Unauthenticated direct get on erp_quotes is denied
    await assertFails(getDoc(doc(unauthDb, 'erp_quotes/q-1')));

    // Unauthenticated get on active capability token is allowed
    await assertSucceeds(getDoc(doc(unauthDb, `erp_signing_tokens/${validToken}`)));

    // Fails when wrong signToken is provided
    await assertFails(
      updateDoc(doc(unauthDb, 'erp_quotes/q-1'), {
        signToken: 'wrong_token_value_1234567890',
        partyASignature: { signed: true, signerName: 'Khách A' },
        status: 'PARTIALLY_SIGNED',
        updatedAt: '2026-10-31T10:00:00Z',
      })
    );

    // Fails when external visitor tries to alter totalAmount
    await assertFails(
      updateDoc(doc(unauthDb, 'erp_quotes/q-1'), {
        signToken: validToken,
        totalAmount: 1000,
        partyASignature: { signed: true, signerName: 'Khách A' },
        status: 'PARTIALLY_SIGNED',
        updatedAt: '2026-10-31T10:00:00Z',
      })
    );

    // Succeeds when valid capability token is presented and only Party A fields change
    await assertSucceeds(
      updateDoc(doc(unauthDb, 'erp_quotes/q-1'), {
        signToken: validToken,
        partyASignature: { signed: true, signerName: 'Khách A' },
        status: 'PARTIALLY_SIGNED',
        updatedAt: '2026-10-31T10:00:00Z',
      })
    );
  });

  it('enforces canSignSeal for Party B signature and isAccountingOrAdmin for paidAmount', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'erp_users/sales-1'), {
        id: 'sales-1',
        fullName: 'Sales Staff',
        email: 'sales@mig.com.vn',
        departmentCode: 'PHONG_KINH_DOANH',
        roleCode: 'NV_KINH_DOANH',
        role: 'STAFF',
        canSignSeal: false,
      });
      await setDoc(doc(ctx.firestore(), 'erp_users/acct-1'), {
        id: 'acct-1',
        fullName: 'Chief Accountant',
        email: 'acct@mig.com.vn',
        departmentCode: 'PHONG_TAI_CHINH_KE_TOAN',
        roleCode: 'KE_TOAN_TRUONG',
        role: 'ACCOUNTING',
        canSignSeal: false,
      });
      await setDoc(doc(ctx.firestore(), 'erp_contracts/ct-1'), {
        id: 'ct-1',
        code: 'HĐ-2026-001',
        customerName: 'Khách Hàng B2B',
        totalAmount: 50000000,
        paidAmount: 0,
        status: 'PENDING_SEAL',
      });
    });

    const salesDb = testEnv.authenticatedContext('sales-1').firestore();
    const acctDb = testEnv.authenticatedContext('acct-1').firestore();

    // Sales without canSignSeal cannot sign Party B
    await assertFails(
      updateDoc(doc(salesDb, 'erp_contracts/ct-1'), {
        partyBSignature: { signed: true, signerName: 'Sales Staff' },
      })
    );

    // Sales cannot modify paidAmount
    await assertFails(
      updateDoc(doc(salesDb, 'erp_contracts/ct-1'), {
        paidAmount: 25000000,
      })
    );

    // Accounting can modify paidAmount
    await assertSucceeds(
      updateDoc(doc(acctDb, 'erp_contracts/ct-1'), {
        paidAmount: 25000000,
      })
    );
  });
});
