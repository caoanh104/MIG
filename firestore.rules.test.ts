/**
 * Chạy: npm run test:rules
 * Cần firebase-tools và @firebase/rules-unit-testing (devDependency).
 */
import assert from 'node:assert/strict';
import { customerCodeSlug } from './src/utils/vietnamese';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, limit, where } from 'firebase/firestore';

const TOKEN = 'st_0123456789abcdef0123456789abcdef0123456789abcdef';

async function main() {
  assert.equal(customerCodeSlug('Sao Việt'), 'SAOVIET');
  assert.equal(customerCodeSlug('Công ty Sao Việt'), 'SAOVIET');
  assert.equal(customerCodeSlug('Đồng Nai'), 'DONGNAI');
  assert.equal(customerCodeSlug('đường Điện'), 'DUONGDIEN');

  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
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

  const guest = testEnv.unauthenticatedContext().firestore();
  const staff = testEnv.authenticatedContext('staff-1', {
    email: 'staff@mig.com.vn',
    email_verified: true,
  }).firestore();
  const claimAdmin = testEnv.authenticatedContext('boss-1', {
    email: 'owner@mig.com.vn',
    email_verified: true,
    admin: true,
  }).firestore();
  const legacyEmail = testEnv.authenticatedContext('legacy-1', {
    email: 'admin@mig.com.vn',
    email_verified: true,
  }).firestore();
  const accounting = testEnv.authenticatedContext('acc-other', {
    email: 'ketoan@mig.com.vn',
    email_verified: true,
  }).firestore();
  const sealer = testEnv.authenticatedContext('seal-other', {
    email: 'giamdoc@mig.com.vn',
    email_verified: true,
  }).firestore();
  const hr = testEnv.authenticatedContext('hr-1', {
    email: 'hr@mig.com.vn',
    email_verified: true,
  }).firestore();
  const customerA = testEnv.authenticatedContext('cust-a', {
    email: 'a@khach.vn',
    email_verified: true,
  }).firestore();
  const customerB = testEnv.authenticatedContext('cust-b', {
    email: 'b@khach.vn',
    email_verified: true,
  }).firestore();
  // Token Google có thể giữ chữ hoa trong email; viewerEmails luôn lưu chữ thường
  const customerAMixedCase = testEnv.authenticatedContext('cust-a-google', {
    email: 'A@Khach.VN',
    email_verified: true,
  }).firestore();
  const stranger = testEnv.authenticatedContext('stranger-1', {
    email: 'stranger@example.com',
    email_verified: true,
  }).firestore();

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'erp_users', 'staff-1'), {
      id: 'staff-1',
      fullName: 'Nhan vien',
      email: 'staff@mig.com.vn',
      departmentCode: 'PHONG_KINH_DOANH',
      roleCode: 'STAFF',
      role: 'STAFF',
      status: 'ACTIVE',
    });
    await setDoc(doc(db, 'erp_users', 'other-1'), {
      id: 'other-1',
      fullName: 'Nguoi khac',
      email: 'other@mig.com.vn',
      role: 'STAFF',
      roleCode: 'STAFF',
      departmentCode: 'PHONG_KINH_DOANH',
      status: 'ACTIVE',
    });
    await setDoc(doc(db, 'erp_users', 'norole-1'), {
      id: 'norole-1',
      fullName: 'Thieu role',
      email: 'staff@mig.com.vn',
      status: 'ACTIVE',
    });
    await setDoc(doc(db, 'erp_users', 'usr-ketoan'), {
      id: 'usr-ketoan',
      fullName: 'Ke toan',
      email: 'ketoan@mig.com.vn',
      departmentCode: 'PHONG_TAI_CHINH_KE_TOAN',
      role: 'STAFF',
      roleCode: 'STAFF',
      status: 'ACTIVE',
    });
    await setDoc(doc(db, 'erp_user_by_email', 'ketoan@mig.com.vn'), {
      profileId: 'usr-ketoan',
      email: 'ketoan@mig.com.vn',
    });
    await setDoc(doc(db, 'erp_users', 'usr-seal'), {
      id: 'usr-seal',
      fullName: 'Giam doc',
      email: 'giamdoc@mig.com.vn',
      departmentCode: 'PHONG_KINH_DOANH',
      role: 'STAFF',
      roleCode: 'STAFF',
      canSignSeal: true,
      status: 'ACTIVE',
    });
    await setDoc(doc(db, 'erp_user_by_email', 'giamdoc@mig.com.vn'), {
      profileId: 'usr-seal',
      email: 'giamdoc@mig.com.vn',
    });
    await setDoc(doc(db, 'erp_quotes', 'q-1'), {
      id: 'q-1',
      code: 'BG-01',
      customerName: 'Khach A',
      subtotal: 100,
      taxAmount: 10,
      totalAmount: 110,
      status: 'SENT',
    });
    await setDoc(doc(db, 'erp_contracts', 'ct-1'), {
      id: 'ct-1',
      code: 'HD-01',
      customerName: 'Khach A',
      subtotal: 100,
      taxAmount: 10,
      totalValue: 110,
      paidAmount: 0,
      remainingAmount: 110,
      status: 'pending',
      viewerEmails: [],
    });
    await setDoc(doc(db, 'erp_assets', 'ast-1'), {
      id: 'ast-1',
      code: 'TS-01',
      name: 'May do',
      holderName: 'Nguyen Van A',
      holderDept: 'R&D',
      location: 'Lab 3',
      purchasePrice: 1000,
      currentBookValue: 800,
    });
    await setDoc(doc(db, 'erp_signing_secrets', 'q-1'), {
      id: 'q-1',
      docId: 'q-1',
      docType: 'quote',
      token: TOKEN,
      status: 'ACTIVE',
    });
    await setDoc(doc(db, 'erp_signing_tokens', TOKEN), {
      id: TOKEN,
      token: TOKEN,
      docId: 'q-1',
      docType: 'quote',
      status: 'ACTIVE',
      payload: { id: 'q-1', customerName: 'Khach A' },
    });
    await setDoc(doc(db, 'erp_users', 'hr-1'), {
      id: 'hr-1',
      fullName: 'Nhan su',
      email: 'hr@mig.com.vn',
      departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
      role: 'DEPT_HEAD',
      roleCode: 'DEPT_HEAD',
      status: 'ACTIVE',
    });
    await setDoc(doc(db, 'erp_cms_posts', 'cms-pub'), {
      id: 'cms-pub',
      title: 'Bai da xuat ban',
      status: 'Đã xuất bản',
      cat: 'Tin',
    });
    await setDoc(doc(db, 'erp_cms_posts', 'cms-draft'), {
      id: 'cms-draft',
      title: 'Bai nhap',
      status: 'Bản nháp',
      cat: 'Tin',
    });
    await setDoc(doc(db, 'erp_approvals', 'apr-1'), {
      id: 'apr-1',
      title: 'To trinh mau',
      status: 'Chờ phê duyệt',
      dept: 'Kinh doanh',
      requester: 'Nhan vien',
    });
    await setDoc(doc(db, 'erp_customers', 'cus-a'), {
      id: 'cus-a',
      code: 'KH-A',
      name: 'Khach A',
      taxId: '0100000001',
      email: 'a@khach.vn',
      viewerEmails: ['a@khach.vn'],
    });
    await setDoc(doc(db, 'erp_customers', 'cus-b'), {
      id: 'cus-b',
      code: 'KH-B',
      name: 'Khach B',
      taxId: '0100000002',
      email: 'b@khach.vn',
      viewerEmails: ['b@khach.vn'],
    });
    await setDoc(doc(db, 'erp_contracts', 'ct-a'), {
      id: 'ct-a',
      code: 'HD-A',
      customerName: 'Khach A',
      customerEmail: 'a@khach.vn',
      viewerEmails: ['a@khach.vn'],
      subtotal: 10,
      taxAmount: 1,
      totalValue: 11,
      paidAmount: 0,
      remainingAmount: 11,
      status: 'pending',
    });
    await setDoc(doc(db, 'erp_contracts', 'ct-b'), {
      id: 'ct-b',
      code: 'HD-B',
      customerName: 'Khach B',
      customerEmail: 'b@khach.vn',
      viewerEmails: ['b@khach.vn'],
      subtotal: 10,
      taxAmount: 1,
      totalValue: 11,
      paidAmount: 0,
      remainingAmount: 11,
      status: 'pending',
    });
    await setDoc(doc(db, 'erp_warranty_tickets', 'wt-a'), {
      id: 'wt-a',
      ticketCode: 'BH-A',
      serialNumber: 'SN-A',
      customerName: 'Khach A',
      customerEmail: 'a@khach.vn',
      viewerEmails: ['a@khach.vn'],
      issueDescription: 'Loi A',
    });
    await setDoc(doc(db, 'erp_warranty_tickets', 'wt-b'), {
      id: 'wt-b',
      ticketCode: 'BH-B',
      serialNumber: 'SN-B',
      customerName: 'Khach B',
      customerEmail: 'b@khach.vn',
      viewerEmails: ['b@khach.vn'],
      issueDescription: 'Loi B',
    });
    await setDoc(doc(db, 'erp_signing_secrets', 'acc-a'), {
      id: 'acc-a',
      docId: 'acc-a',
      docType: 'acceptance',
      token: TOKEN,
      status: 'ACTIVE',
    });
    await setDoc(doc(db, 'erp_acceptances', 'acc-a'), {
      id: 'acc-a',
      code: 'BBNT-A',
      acceptedValue: 10,
      customerEmail: 'a@khach.vn',
      viewerEmails: ['a@khach.vn'],
    });
    await setDoc(doc(db, 'erp_acceptances', 'acc-b'), {
      id: 'acc-b',
      code: 'BBNT-B',
      acceptedValue: 10,
      customerEmail: 'b@khach.vn',
      viewerEmails: ['b@khach.vn'],
    });
    await setDoc(doc(db, 'erp_warranty_tickets', 'wt-1'), {
      id: 'wt-1',
      ticketCode: 'BH-1',
      serialNumber: 'SN-1',
      customerName: 'Khach',
      issueDescription: 'Loi',
      viewerEmails: [],
    });
  });

  await expectDeny('guest create admins', setDoc(doc(guest, 'admins', 'guest'), { role: 'SUPREME_ADMIN' }));
  await expectDeny('staff create admins', setDoc(doc(staff, 'admins', 'staff-1'), { id: 'staff-1', role: 'SUPREME_ADMIN' }));
  await expectDeny('claim admin write admins', setDoc(doc(claimAdmin, 'admins', 'boss-1'), { id: 'boss-1', role: 'SUPREME_ADMIN' }));

  await expectDeny('guest get quote', getDoc(doc(guest, 'erp_quotes', 'q-1')));
  await expectDeny('guest get contract', getDoc(doc(guest, 'erp_contracts', 'ct-1')));
  await expectDeny('guest get asset', getDoc(doc(guest, 'erp_assets', 'ast-1')));
  await expectDeny('guest get warranty', getDoc(doc(guest, 'erp_warranty_tickets', 'wt-1')));
  await expectAllow('guest get active token', getDoc(doc(guest, 'erp_signing_tokens', TOKEN)));
  await expectDeny('guest list tokens', getDocs(query(collection(guest, 'erp_signing_tokens'), limit(10))));
  await expectDeny('guest get secret', getDoc(doc(guest, 'erp_signing_secrets', 'q-1')));
  await expectDeny('staff list secrets', getDocs(query(collection(staff, 'erp_signing_secrets'), limit(10))));
  await expectAllow('staff get secret by id', getDoc(doc(staff, 'erp_signing_secrets', 'q-1')));
  await expectDeny(
    'guest update token payload',
    updateDoc(doc(guest, 'erp_signing_tokens', TOKEN), {
      payload: { id: 'q-1', customerName: 'HACKED' },
      updatedAt: 'now',
    })
  );

  await expectDeny(
    'staff self role',
    updateDoc(doc(staff, 'erp_users', 'staff-1'), { role: 'SUPREME_ADMIN', roleCode: 'SUPREME_ADMIN' })
  );
  await expectDeny(
    'staff edit other role',
    updateDoc(doc(staff, 'erp_users', 'other-1'), { role: 'SUPREME_ADMIN' })
  );
  await expectDeny(
    'staff add role when absent',
    updateDoc(doc(staff, 'erp_users', 'norole-1'), { role: 'SUPREME_ADMIN', roleCode: 'SUPREME_ADMIN' })
  );
  await expectDeny(
    'staff add canSignSeal when absent',
    updateDoc(doc(staff, 'erp_users', 'staff-1'), { canSignSeal: true })
  );
  await expectAllow('staff rename self', updateDoc(doc(staff, 'erp_users', 'staff-1'), { fullName: 'Ten moi' }));

  await expectDeny('staff paidAmount', updateDoc(doc(staff, 'erp_contracts', 'ct-1'), { paidAmount: 999 }));
  await expectDeny('legacy email paidAmount', updateDoc(doc(legacyEmail, 'erp_contracts', 'ct-1'), { paidAmount: 999 }));
  await expectDeny(
    'legacy email party B',
    updateDoc(doc(legacyEmail, 'erp_quotes', 'q-1'), { partyBSignature: { signed: true }, updatedAt: 't' })
  );
  await expectAllow('usr-* accounting paidAmount', updateDoc(doc(accounting, 'erp_contracts', 'ct-1'), { paidAmount: 40 }));
  await expectAllow('claim admin paidAmount', updateDoc(doc(claimAdmin, 'erp_contracts', 'ct-1'), { paidAmount: 50 }));

  await expectDeny(
    'staff party B',
    updateDoc(doc(staff, 'erp_quotes', 'q-1'), { partyBSignature: { signed: true }, updatedAt: 't' })
  );
  await expectAllow(
    'usr-* seal signer party B',
    updateDoc(doc(sealer, 'erp_quotes', 'q-1'), { partyBSignature: { signed: true, signerName: 'GD' }, updatedAt: 't2' })
  );

  const partyASignature = { signed: true, signerName: 'Khach A' };
  await expectDeny(
    'guest quote update with signToken and no proof',
    updateDoc(doc(guest, 'erp_quotes', 'q-1'), {
      signToken: TOKEN,
      partyASignature,
      status: 'ACCEPTED',
      updatedAt: 'now',
    })
  );
  await expectDeny(
    'guest proof wrong token',
    setDoc(doc(guest, 'erp_party_a_proofs', 'q-1'), {
      token: 'st_wrong_token_value_000000',
      docId: 'q-1',
      partyASignature,
      status: 'ACCEPTED',
      updatedAt: 'now',
    })
  );
  await expectAllow(
    'guest proof valid token',
    setDoc(doc(guest, 'erp_party_a_proofs', 'q-1'), {
      token: TOKEN,
      docId: 'q-1',
      partyASignature,
      status: 'ACCEPTED',
      updatedAt: 'now',
    })
  );
  await expectAllow(
    'guest party A without storing signToken',
    updateDoc(doc(guest, 'erp_quotes', 'q-1'), {
      partyASignature,
      status: 'ACCEPTED',
      updatedAt: 'now',
    })
  );
  const signed = await getDoc(doc(staff, 'erp_quotes', 'q-1'));
  assert.equal(signed.exists(), true);
  assert.equal(signed.data()?.signToken, undefined);
  assert.equal(signed.data()?.status, 'ACCEPTED');
  await expectAllow(
    'staff internal update after party A',
    updateDoc(doc(staff, 'erp_quotes', 'q-1'), { note: 'sua noi bo' })
  );
  const after = await getDoc(doc(staff, 'erp_quotes', 'q-1'));
  assert.equal(after.data()?.note, 'sua noi bo');
  assert.equal(after.data()?.signToken, undefined);

  await expectAllow(
    'staff contract note does not need accounting',
    updateDoc(doc(staff, 'erp_contracts', 'ct-1'), { note: 'ghi chu noi bo' })
  );
  const unverifiedAccountant = testEnv.authenticatedContext('unverified-acct', {
    email: 'ketoan@mig.com.vn',
    email_verified: false,
  }).firestore();
  const mixedCaseAccountant = testEnv.authenticatedContext('mixed-acct', {
    email: 'Ketoan@mig.com.vn',
    email_verified: true,
  }).firestore();
  await expectDeny(
    'unverified email cannot use usr-* accounting profile',
    updateDoc(doc(unverifiedAccountant, 'erp_contracts', 'ct-1'), { paidAmount: 1 })
  );
  await expectAllow(
    'verified mixed-case email matches lowercase index',
    updateDoc(doc(mixedCaseAccountant, 'erp_contracts', 'ct-1'), { paidAmount: 2 })
  );
  await expectDeny(
    'staff retarget own email index to accountant',
    setDoc(doc(staff, 'erp_user_by_email', 'staff@mig.com.vn'), {
      profileId: 'usr-ketoan',
      email: 'staff@mig.com.vn',
    })
  );
  await expectDeny(
    'staff overwrite accountant index',
    setDoc(doc(staff, 'erp_user_by_email', 'ketoan@mig.com.vn'), {
      profileId: 'usr-staff',
      email: 'ketoan@mig.com.vn',
    })
  );
  await expectDeny(
    'staff delete email index',
    deleteDoc(doc(staff, 'erp_user_by_email', 'ketoan@mig.com.vn'))
  );
  await expectDeny(
    'guest create email index',
    setDoc(doc(guest, 'erp_user_by_email', 'guest@mig.com.vn'), {
      profileId: 'usr-ketoan',
      email: 'guest@mig.com.vn',
    })
  );
  await expectDeny(
    'staff create privileged usr-* profile',
    setDoc(doc(staff, 'erp_users', 'usr-evil'), {
      id: 'usr-evil',
      email: 'staff@mig.com.vn',
      fullName: 'Evil',
      role: 'SUPREME_ADMIN',
      roleCode: 'SUPREME_ADMIN',
      departmentCode: 'PHONG_TAI_CHINH_KE_TOAN',
      canSignSeal: true,
      status: 'ACTIVE',
    })
  );
  await expectDeny(
    'staff change accountant email',
    updateDoc(doc(staff, 'erp_users', 'usr-ketoan'), { email: 'staff@mig.com.vn' })
  );
  await expectAllow(
    'claim admin writes lowercase email index',
    setDoc(doc(claimAdmin, 'erp_user_by_email', 'ketoan@mig.com.vn'), {
      profileId: 'usr-ketoan',
      email: 'ketoan@mig.com.vn',
    })
  );
  await expectDeny(
    'claim admin mixed-case index key',
    setDoc(doc(claimAdmin, 'erp_user_by_email', 'Ketoan@mig.com.vn'), {
      profileId: 'usr-ketoan',
      email: 'Ketoan@mig.com.vn',
    })
  );

  const cmsDraft = {
    id: 'cms-new',
    title: 'Bai moi',
    cat: 'Tin',
    status: 'Bản nháp',
    date: '01/11/2026',
  };
  const unverified = testEnv.authenticatedContext('plain-1', {
    email: 'plain@mig.com.vn',
    email_verified: false,
  }).firestore();
  await expectAllow('sales staff creates cms draft', setDoc(doc(staff, 'erp_cms_posts', 'cms-new'), cmsDraft));
  await expectAllow('verified hr creates cms draft', setDoc(doc(hr, 'erp_cms_posts', 'cms-hr'), { ...cmsDraft, id: 'cms-hr' }));
  await expectDeny(
    'hr cannot publish cms',
    updateDoc(doc(hr, 'erp_cms_posts', 'cms-hr'), { status: 'Đã xuất bản' })
  );
  await expectDeny('guest cannot create cms post', setDoc(doc(guest, 'erp_cms_posts', 'cms-guest'), { ...cmsDraft, id: 'cms-guest' }));
  await expectDeny(
    'unverified user cannot create cms post',
    setDoc(doc(unverified, 'erp_cms_posts', 'cms-plain'), { ...cmsDraft, id: 'cms-plain' })
  );
  await expectDeny(
    'sales staff cannot publish cms',
    updateDoc(doc(staff, 'erp_cms_posts', 'cms-new'), { status: 'Đã xuất bản' })
  );
  await expectAllow(
    'admin publishes cms',
    updateDoc(doc(claimAdmin, 'erp_cms_posts', 'cms-new'), { status: 'Đã xuất bản' })
  );
  await expectAllow('guest reads published cms', getDoc(doc(guest, 'erp_cms_posts', 'cms-pub')));
  await expectDeny('guest reads cms draft', getDoc(doc(guest, 'erp_cms_posts', 'cms-draft')));
  await expectAllow('signed-in reads cms draft', getDoc(doc(staff, 'erp_cms_posts', 'cms-draft')));
  await expectAllow(
    'guest lists published cms with status filter',
    getDocs(query(collection(guest, 'erp_cms_posts'), where('status', 'in', ['Đã xuất bản', 'PUBLISHED']), limit(100)))
  );
  await expectDeny(
    'guest lists cms without status filter',
    getDocs(query(collection(guest, 'erp_cms_posts'), limit(100)))
  );
  await expectAllow(
    'staff submits approval',
    setDoc(doc(staff, 'erp_approvals', 'apr-new'), {
      id: 'apr-new',
      title: 'Trinh duyet bao gia',
      status: 'Chờ phê duyệt',
      dept: 'Kinh doanh',
      requester: 'Nhan vien',
      sourceType: 'erp_quotes',
      sourceId: 'q-1',
    })
  );
  await expectDeny(
    'staff cannot approve',
    updateDoc(doc(staff, 'erp_approvals', 'apr-1'), { status: 'Đã phê duyệt' })
  );
  await expectAllow(
    'admin decides approval',
    updateDoc(doc(claimAdmin, 'erp_approvals', 'apr-1'), { status: 'Đã phê duyệt' })
  );

  await expectAllow('customer A reads own contract', getDoc(doc(customerA, 'erp_contracts', 'ct-a')));
  await expectDeny('customer A reads customer B contract', getDoc(doc(customerA, 'erp_contracts', 'ct-b')));
  await expectDeny('customer B reads customer A contract', getDoc(doc(customerB, 'erp_contracts', 'ct-a')));
  await expectDeny(
    'customer A cannot list every contract',
    getDocs(query(collection(customerA, 'erp_contracts'), limit(10)))
  );
  await expectAllow(
    'customer A lists only own contracts',
    getDocs(query(collection(customerA, 'erp_contracts'), where('viewerEmails', 'array-contains', 'a@khach.vn'), limit(10)))
  );
  // Cổng khách tra hồ sơ đăng nhập theo viewerEmails (src/lib/portalCustomer.ts)
  await expectAllow(
    'customer A finds own customer profile by viewerEmails',
    getDocs(query(collection(customerA, 'erp_customers'), where('viewerEmails', 'array-contains', 'a@khach.vn'), limit(1)))
  );
  await expectDeny(
    'customer A cannot look up customer B profile',
    getDocs(query(collection(customerA, 'erp_customers'), where('viewerEmails', 'array-contains', 'b@khach.vn'), limit(1)))
  );
  await expectDeny(
    'customer A cannot list every customer',
    getDocs(query(collection(customerA, 'erp_customers'), limit(10)))
  );
  await expectDeny('customer A reads customer B profile', getDoc(doc(customerA, 'erp_customers', 'cus-b')));
  await expectAllow(
    'mixed-case token email finds own customer profile',
    getDocs(query(collection(customerAMixedCase, 'erp_customers'), where('viewerEmails', 'array-contains', 'a@khach.vn'), limit(1)))
  );
  await expectAllow(
    'mixed-case token email lists own contracts',
    getDocs(query(collection(customerAMixedCase, 'erp_contracts'), where('viewerEmails', 'array-contains', 'a@khach.vn'), limit(10)))
  );
  await expectAllow('mixed-case token email reads own contract', getDoc(doc(customerAMixedCase, 'erp_contracts', 'ct-a')));
  await expectDeny('mixed-case token email cannot read customer B contract', getDoc(doc(customerAMixedCase, 'erp_contracts', 'ct-b')));
  await expectAllow('staff still lists contracts', getDocs(query(collection(staff, 'erp_contracts'), limit(10))));
  await expectAllow('customer A reads own warranty', getDoc(doc(customerA, 'erp_warranty_tickets', 'wt-a')));
  await expectDeny('customer A reads customer B warranty', getDoc(doc(customerA, 'erp_warranty_tickets', 'wt-b')));
  await expectAllow('staff still reads warranty', getDoc(doc(staff, 'erp_warranty_tickets', 'wt-1')));
  await expectDeny(
    'guest cannot sign acceptance without proof',
    updateDoc(doc(guest, 'erp_acceptances', 'acc-a'), {
      partyASignature: { signed: true, signerName: 'Khach A' },
      status: 'PENDING',
      updatedAt: 'now',
    })
  );
  await expectAllow(
    'guest proof for acceptance',
    setDoc(doc(guest, 'erp_party_a_proofs', 'acc-a'), {
      token: TOKEN,
      docId: 'acc-a',
      partyASignature: { signed: true, signerName: 'Khach A' },
      status: 'PENDING',
      updatedAt: 'now',
    })
  );
  await expectAllow(
    'guest signs acceptance without touching the contract',
    updateDoc(doc(guest, 'erp_acceptances', 'acc-a'), {
      partyASignature: { signed: true, signerName: 'Khach A' },
      status: 'PENDING',
      updatedAt: 'now',
    })
  );
  await expectAllow('customer A reads own acceptance', getDoc(doc(customerA, 'erp_acceptances', 'acc-a')));
  await expectDeny('customer A reads customer B acceptance', getDoc(doc(customerA, 'erp_acceptances', 'acc-b')));

  const internalCollections = [
    'erp_users',
    'erp_login_logs',
    'erp_audit_logs',
    'erp_employees',
    'erp_departments',
    'erp_roles',
    'erp_payments',
    'erp_finance_entries',
    'erp_commissions',
    'erp_sales_targets',
    'erp_payment_requests',
    'erp_liquidations',
    'erp_quotes',
    'erp_leads',
    'erp_sales_activities',
    'erp_price_policies',
    'erp_site_surveys',
    'erp_customer_care',
    'erp_projects',
    'erp_assets',
    'erp_deployment_handovers',
    'erp_maintenance_schedules',
    'erp_annexes',
    'erp_inventory',
    'erp_approvals',
  ];
  for (const name of internalCollections) {
    await expectDeny(
      `stranger cannot read ${name}`,
      getDoc(doc(stranger, name, 'probe-1'))
    );
    await expectAllow(
      `linked staff can read ${name}`,
      getDoc(doc(staff, name, 'probe-1'))
    );
  }
  await expectDeny('stranger cannot read signing secret', getDoc(doc(stranger, 'erp_signing_secrets', 'q-1')));
  await expectDeny('customer cannot read signing secret', getDoc(doc(customerA, 'erp_signing_secrets', 'q-1')));
  await expectDeny('stranger cannot read cms draft', getDoc(doc(stranger, 'erp_cms_posts', 'cms-draft')));
  await expectAllow('stranger can read published cms', getDoc(doc(stranger, 'erp_cms_posts', 'cms-pub')));
  await expectDeny('stranger cannot read payments', getDoc(doc(stranger, 'erp_payments', 'pay-1')));
  await expectDeny('customer cannot read another internal quote', getDoc(doc(customerA, 'erp_quotes', 'q-1')));
  await expectDeny('customer cannot read assets', getDoc(doc(customerA, 'erp_assets', 'ast-1')));
  await expectAllow('customer A still reads only own contract', getDoc(doc(customerA, 'erp_contracts', 'ct-a')));
  await expectDeny('customer A still cannot read contract B', getDoc(doc(customerA, 'erp_contracts', 'ct-b')));

  await expectDeny('guest delete contract', deleteDoc(doc(guest, 'erp_contracts', 'ct-1')));
  await expectDeny('staff delete user', deleteDoc(doc(staff, 'erp_users', 'other-1')));

  const supporter = testEnv.authenticatedContext('support-1', {
    email: 'triage@mig.com.vn',
    email_verified: true,
    support: true,
  }).firestore();
  const deptHead = testEnv.authenticatedContext('head-kd', {
    email: 'truongphong@mig.com.vn',
    email_verified: true,
    role: 'DEPT_HEAD',
    departmentCode: 'PHONG_KINH_DOANH',
  }).firestore();
  const executive = testEnv.authenticatedContext('exec-bgd', {
    email: 'bgd@mig.com.vn',
    email_verified: true,
    role: 'DEPT_HEAD',
    departmentCode: 'BAN_TONG_GIAM_DOC',
  }).firestore();

  const ticket = (uid: string, email: string, overrides: Record<string, unknown> = {}) => ({
    id: 'GY-0001',
    code: 'GY-0001',
    type: 'BUG',
    title: 'Khong luu duoc phieu',
    moduleCode: 'KD08',
    moduleLabel: 'Thanh toan',
    documentCode: '',
    steps: 'Bam luu',
    expected: 'Luu duoc',
    actual: 'Bao loi',
    impact: 'MANY',
    workaround: 'NO',
    reproducible: 'Luon lap lai',
    deadline: '',
    question: '',
    currentState: '',
    desired: '',
    benefit: '',
    userCount: 0,
    status: 'NEW',
    priority: 'P1',
    priorityOverridden: false,
    assigneeUid: '',
    assigneeName: '',
    duplicateOf: '',
    fixVersion: '',
    reopenCount: 0,
    reopenReason: '',
    satisfaction: 0,
    reporterUid: uid,
    reporterName: 'Nhan vien',
    reporterEmail: email,
    reporterDepartment: 'Kinh doanh',
    reporterDepartmentCode: 'PHONG_KINH_DOANH',
    reporterRole: 'STAFF',
    reporterKind: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    route: 'internal_admin/KD08',
    url: 'http://localhost/kd08',
    userAgent: 'test',
    screenSize: '1440x900',
    appVersion: '0.0.0',
    createdAt: '2026-11-03T02:00:00.000Z',
    updatedAt: '2026-11-03T02:00:00.000Z',
    lastMessageAt: '2026-11-03T02:00:00.000Z',
    lastMessageFrom: 'REPORTER',
    firstResponseAt: '',
    closedAt: '',
    slaResponseDueAt: '2026-11-03T03:00:00.000Z',
    slaFixDueAt: '2026-11-04T02:00:00.000Z',
    unreadForReporter: false,
    unreadForVendor: true,
    ...overrides,
  });

  await expectAllow(
    'counter starts at 1',
    setDoc(doc(staff, 'support_counters', 'tickets'), { value: 1 })
  );
  await expectDeny(
    'counter cannot jump',
    updateDoc(doc(staff, 'support_counters', 'tickets'), { value: 3 })
  );
  await expectAllow(
    'counter increments by one',
    updateDoc(doc(staff, 'support_counters', 'tickets'), { value: 2 })
  );
  await expectDeny('staff cannot delete counter', deleteDoc(doc(staff, 'support_counters', 'tickets')));

  await expectDeny(
    'cannot create a ticket for someone else',
    setDoc(doc(staff, 'support_tickets', 'GY-0002'), ticket('other-1', 'staff@mig.com.vn', { id: 'GY-0002', code: 'GY-0002' }))
  );
  await expectDeny(
    'cannot invent priority',
    setDoc(doc(staff, 'support_tickets', 'GY-0003'), ticket('staff-1', 'staff@mig.com.vn', { id: 'GY-0003', code: 'GY-0003', priority: 'P4' }))
  );
  await expectAllow(
    'reporter creates own ticket',
    setDoc(doc(staff, 'support_tickets', 'GY-0001'), ticket('staff-1', 'staff@mig.com.vn'))
  );
  await expectDeny('other staff cannot read the ticket', getDoc(doc(customerA, 'support_tickets', 'GY-0001')));
  await expectAllow('reporter reads own ticket', getDoc(doc(staff, 'support_tickets', 'GY-0001')));
  await expectAllow('department head reads department ticket', getDoc(doc(deptHead, 'support_tickets', 'GY-0001')));
  await expectAllow('executive reads any ticket', getDoc(doc(executive, 'support_tickets', 'GY-0001')));
  await expectAllow(
    'reporter lists only own tickets',
    getDocs(query(collection(staff, 'support_tickets'), where('reporterUid', '==', 'staff-1'), limit(10)))
  );
  await expectDeny(
    'reporter cannot change priority',
    updateDoc(doc(staff, 'support_tickets', 'GY-0001'), { priority: 'P4', updatedAt: 'now' })
  );
  await expectAllow(
    'support claim sets priority',
    updateDoc(doc(supporter, 'support_tickets', 'GY-0001'), { priority: 'P2', priorityOverridden: true, updatedAt: 'now' })
  );
  await expectAllow(
    'named operator email can assign',
    updateDoc(doc(legacyEmail, 'support_tickets', 'GY-0001'), { assigneeName: 'Trien khai', updatedAt: 'now' })
  );
  await expectDeny(
    'department head cannot assign',
    updateDoc(doc(deptHead, 'support_tickets', 'GY-0001'), { assigneeName: 'Truong phong', updatedAt: 'now' })
  );

  const message = {
    id: 'msg-1',
    ticketId: 'GY-0001',
    authorUid: 'staff-1',
    authorName: 'Nhan vien',
    authorRole: 'REPORTER',
    body: 'Them chi tiet',
    internal: false,
    reporterUid: 'staff-1',
    departmentCode: 'PHONG_KINH_DOANH',
    attachments: [],
    createdAt: '2026-11-03T02:05:00.000Z',
  };
  await expectAllow('reporter adds a message', setDoc(doc(staff, 'support_tickets', 'GY-0001', 'messages', 'msg-1'), message));
  await expectDeny(
    'stranger cannot add a message',
    setDoc(doc(customerA, 'support_tickets', 'GY-0001', 'messages', 'msg-x'), { ...message, id: 'msg-x', authorUid: 'cust-a' })
  );
  await expectAllow(
    'vendor reply uses the deployment team name',
    setDoc(doc(supporter, 'support_tickets', 'GY-0001', 'messages', 'msg-2'), {
      ...message,
      id: 'msg-2',
      authorUid: 'support-1',
      authorName: 'Đội ngũ triển khai MIG',
      authorRole: 'VENDOR',
      body: 'Da nhan',
    })
  );
  await expectDeny(
    'vendor cannot use another display name',
    setDoc(doc(supporter, 'support_tickets', 'GY-0001', 'messages', 'msg-3'), {
      ...message,
      id: 'msg-3',
      authorUid: 'support-1',
      authorName: 'Bot',
      authorRole: 'VENDOR',
    })
  );
  await expectAllow(
    'support writes an internal note',
    setDoc(doc(supporter, 'support_tickets', 'GY-0001', 'internal_notes', 'note-1'), {
      id: 'note-1',
      ticketId: 'GY-0001',
      authorUid: 'support-1',
      authorName: 'Đội ngũ triển khai MIG',
      body: 'Noi bo',
      createdAt: '2026-11-03T02:06:00.000Z',
    })
  );
  await expectDeny(
    'reporter cannot read internal notes',
    getDoc(doc(staff, 'support_tickets', 'GY-0001', 'internal_notes', 'note-1'))
  );
  await expectAllow(
    'reporter lists public messages',
    getDocs(query(
      collection(staff, 'support_tickets', 'GY-0001', 'messages'),
      where('internal', '==', false),
      where('reporterUid', '==', 'staff-1'),
      limit(20)
    ))
  );
  await expectDeny('reporter cannot delete a ticket', deleteDoc(doc(staff, 'support_tickets', 'GY-0001')));
  await expectAllow('admin deletes a ticket', deleteDoc(doc(claimAdmin, 'support_tickets', 'GY-0001')));

  // MIG QA P0: users linked to MIG must not be able to read another legal entity's contracts.
  // This is an intentionally adversarial authorization test using only emulator test data.
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const setup = ctx.firestore();
    await updateDoc(doc(setup, 'erp_users', 'staff-1'), { entity: 'MIG' });
    await setDoc(doc(setup, 'erp_contracts', 'contract-mvn-isolation'), {
      id: 'contract-mvn-isolation',
      code: 'HD-MVN-TEST',
      entity: 'MVN',
      customerName: 'Khach hang MVN',
      subtotal: 100,
      taxAmount: 10,
      totalValue: 110,
      paidAmount: 0,
      remainingAmount: 110,
      viewerEmails: [],
      status: 'pending',
    });
  });
  await expectDeny(
    'staff in MIG cannot read contract owned by MVN',
    getDoc(doc(staff, 'erp_contracts', 'contract-mvn-isolation'))
  );

  await testEnv.cleanup();
  console.log('firestore.rules.test.ts: all assertions passed');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
