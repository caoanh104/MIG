/**
 * Chạy: npm run test:rules
 * Cần firebase-tools và @firebase/rules-unit-testing (devDependency).
 */
import assert from 'node:assert/strict';
import { customerCodeSlug } from './src/utils/vietnamese';
import { planOfficeWrites, type OfficeWrite } from './functions/src/officeAdminWrite';
import { planHrWrites, type HrWrite } from './functions/src/hrOfficeWrite';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, limit, where, serverTimestamp, writeBatch } from 'firebase/firestore';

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
  const chief = testEnv.authenticatedContext('chief-1', {
    email: 'chief@mig.com.vn',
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
    // Lưu đồ V10.03 bước IV → V: kế hoạch chỉ trình / duyệt khi Ban TGĐ đã duyệt hợp đồng.
    await setDoc(doc(db, 'erp_contracts', 'ct-plan-ok'), { id: 'ct-plan-ok', code: 'HD-OK', entity: 'MIG', approvalStatus: 'APPROVED' });
    await setDoc(doc(db, 'erp_contracts', 'ct-plan-wait'), { id: 'ct-plan-wait', code: 'HD-CHO', entity: 'MIG', approvalStatus: 'PENDING' });
    // Canonical ACL fixtures (admin-managed real documents; never rely on menu hiding).
    await setDoc(doc(db, 'erp_departments', 'dept-perm-kd'), {
      id:'dept-perm-kd',code:'PHONG_KINH_DOANH',name:'Kinh doanh',
      allowedSubsystems:['01_DIEU_HANH','KD08','05_BAO_GIA_HOP_DONG']
    });
    await setDoc(doc(db, 'erp_departments', 'dept-perm-tckt'), {
      id:'dept-perm-tckt',code:'PHONG_TAI_CHINH_KE_TOAN',name:'Ke toan',
      allowedSubsystems:['01_DIEU_HANH','15_TAI_CHINH','KD08']
    });
    // Verified canonical MIG administrator: a shared-project Auth admin claim
    // without an erp_users/{uid} record must NOT be the positive control.
    await setDoc(doc(db, 'erp_users', 'boss-1'), {
      id: 'boss-1', fullName: 'MIG administrator',
      email: 'owner@mig.com.vn', role: 'SUPREME_ADMIN',
      roleCode: 'SUPREME_ADMIN', accountKind: 'STAFF',
      departmentCode: 'BAN_TONG_GIAM_DOC',
      entity: 'ALL', status: 'ACTIVE', customSubsystems: [],
    });
    await setDoc(doc(db, 'erp_users', 'staff-1'), {
      id: 'staff-1',
      fullName: 'Nhan vien',
      email: 'staff@mig.com.vn',
      departmentCode: 'PHONG_KINH_DOANH',
      roleCode: 'STAFF',
      role: 'STAFF',
      entity: 'MIG',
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
      fullName: 'Ke toan vien',
      email: 'ketoan@mig.com.vn',
      departmentCode: 'PHONG_TAI_CHINH_KE_TOAN',
      role: 'STAFF',
      roleCode: 'STAFF',
      entity: 'MIG',
      financeDuty: 'KE_TOAN_VIEN',
      status: 'ACTIVE',
    });
    await setDoc(doc(db, 'erp_users', 'usr-chief'), {
      id: 'usr-chief',
      fullName: 'Ke toan truong',
      email: 'chief@mig.com.vn',
      departmentCode: 'PHONG_TAI_CHINH_KE_TOAN',
      role: 'DEPT_HEAD',
      roleCode: 'DEPT_HEAD',
      entity: 'MIG',
      financeDuty: 'KE_TOAN_TRUONG',
      status: 'ACTIVE',
    });
    await setDoc(doc(db, 'erp_user_by_email', 'chief@mig.com.vn'), {
      profileId: 'usr-chief',
      email: 'chief@mig.com.vn',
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
    // Cơ hội đã được Ban TGĐ duyệt nhận làm đơn: báo giá mới phải gắn cơ hội này (lưu đồ bước III).
    await setDoc(doc(db, 'erp_approvals', 'apr-feas-lead-ok'), {
      id: 'apr-feas-lead-ok',
      title: 'Duyet nhan lam don',
      kind: 'FEASIBILITY',
      status: 'Đã phê duyệt',
      sourceType: 'erp_leads',
      sourceId: 'lead-ok',
      entity: 'MIG',
    });
    // Cơ hội của báo giá: rules so customerId của cơ hội với báo giá (không mượn cơ hội của khách khác).
    await setDoc(doc(db, 'erp_leads', 'lead-ok'), { id: 'lead-ok', entity: 'MIG' });
    await setDoc(doc(db, 'erp_leads', 'lead-wait'), { id: 'lead-wait', entity: 'MIG' });
    await setDoc(doc(db, 'erp_leads', 'lead-cus-a'), { id: 'lead-cus-a', entity: 'MIG', customerId: 'cus-a' });
    await setDoc(doc(db, 'erp_approvals', 'apr-feas-lead-cus-a'), {
      id: 'apr-feas-lead-cus-a',
      title: 'Duyet nhan lam don khach A',
      kind: 'FEASIBILITY',
      status: 'Đã phê duyệt',
      sourceType: 'erp_leads',
      sourceId: 'lead-cus-a',
      entity: 'MIG',
    });
    // Phiếu duyệt đặt sai id: tên apr-feas-lead-swap nhưng duyệt cơ hội khác.
    await setDoc(doc(db, 'erp_leads', 'lead-swap'), { id: 'lead-swap', entity: 'MIG' });
    await setDoc(doc(db, 'erp_approvals', 'apr-feas-lead-swap'), {
      id: 'apr-feas-lead-swap',
      title: 'Duyet nhan lam don',
      kind: 'FEASIBILITY',
      status: 'Đã phê duyệt',
      sourceType: 'erp_leads',
      sourceId: 'lead-ok',
      entity: 'MIG',
    });
    await setDoc(doc(db, 'erp_approvals', 'apr-feas-lead-wait'), {
      id: 'apr-feas-lead-wait',
      title: 'Duyet nhan lam don',
      kind: 'FEASIBILITY',
      status: 'Chờ phê duyệt',
      sourceType: 'erp_leads',
      sourceId: 'lead-wait',
      entity: 'MIG',
    });
    await setDoc(doc(db, 'erp_approvals', 'apr-feas-lead-fake'), {
      id: 'apr-feas-lead-fake',
      title: 'Phieu khac',
      kind: 'DOC_REVISION',
      status: 'Đã phê duyệt',
      entity: 'MIG',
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
  await expectAllow(
    'admin can store a stale quote token payload',
    updateDoc(doc(claimAdmin, 'erp_signing_tokens', TOKEN), {
      payload: { totalAmount: 1 },
      updatedAt: 't',
    })
  );
  await expectDeny(
    'guest cannot read a quote token whose price differs from the live quote',
    getDoc(doc(guest, 'erp_signing_tokens', TOKEN))
  );
  await expectAllow(
    'admin restores the quote token payload',
    updateDoc(doc(claimAdmin, 'erp_signing_tokens', TOKEN), {
      payload: { id: 'q-1', customerName: 'Khach A' },
      updatedAt: 't2',
    })
  );
  await expectAllow('guest reads the restored quote token', getDoc(doc(guest, 'erp_signing_tokens', TOKEN)));
  await expectDeny('guest list tokens', getDocs(query(collection(guest, 'erp_signing_tokens'), limit(10))));
  await expectDeny('guest get secret', getDoc(doc(guest, 'erp_signing_secrets', 'q-1')));
  await expectDeny('staff list secrets', getDocs(query(collection(staff, 'erp_signing_secrets'), limit(10))));
  await expectDeny('sales staff cannot read signing secret by id', getDoc(doc(staff, 'erp_signing_secrets', 'q-1')));
  await expectAllow('admin reads signing secret', getDoc(doc(claimAdmin, 'erp_signing_secrets', 'q-1')));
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
  await expectDeny('finance clerk cannot change paidAmount', updateDoc(doc(accounting, 'erp_contracts', 'ct-1'), { paidAmount: 40 }));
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
    updateDoc(doc(mixedCaseAccountant, 'erp_contracts', 'ct-1'), { note: 'doi soat email' })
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
  await expectDeny('staff cannot list every legal entity', getDocs(query(collection(staff, 'erp_contracts'), limit(10))));
  await expectAllow(
    'staff lists own entity contracts',
    getDocs(query(collection(staff, 'erp_contracts'), where('entity', '==', 'MIG'), limit(10)))
  );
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
    if (name === 'erp_employees') {
      await expectDeny('sales cannot read payroll directory', getDoc(doc(staff, name, 'probe-1')));
      await expectAllow('finance clerk can read payroll directory', getDoc(doc(accounting, name, 'probe-1')));
    } else if (name === 'erp_finance_entries' || name === 'erp_inventory') {
      // A valid internal login is not, by itself, a grant to money or stock.
      await expectDeny(`sales without module cannot read ${name}`, getDoc(doc(staff, name, 'probe-1')));
    } else {
      await expectAllow(
        `linked staff can read ${name}`,
        getDoc(doc(staff, name, 'probe-1'))
      );
    }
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

  const attachment = (uid: string, ticketId: string, leaf = 'file12345678') => ({
    id: leaf,
    name: 'anh.png',
    contentType: 'image/png',
    size: 12,
    storagePath: `mig-support/${ticketId}/${uid}/${leaf}`,
  });
  const ownFile = attachment('staff-1', 'GY-0001');
  await expectDeny(
    'cannot create a ticket that already lists attachment paths',
    setDoc(doc(staff, 'support_tickets', 'GY-0004'), ticket('staff-1', 'staff@mig.com.vn', {
      id: 'GY-0004',
      code: 'GY-0004',
      attachments: [attachment('staff-1', 'GY-0004')],
    }))
  );
  await expectAllow(
    'reporter links a file under their uid',
    updateDoc(doc(staff, 'support_tickets', 'GY-0001'), {
      attachments: [ownFile],
      unreadForVendor: true,
      lastMessageAt: '2026-11-03T02:10:00.000Z',
      lastMessageFrom: 'REPORTER',
      updatedAt: '2026-11-03T02:10:00.000Z',
    })
  );
  await expectDeny(
    'reporter cannot replace the attachment list',
    updateDoc(doc(staff, 'support_tickets', 'GY-0001'), {
      attachments: [attachment('staff-1', 'GY-0001', 'secondfile1')],
      updatedAt: '2026-11-03T02:11:00.000Z',
    })
  );
  await expectDeny(
    'reporter cannot link a path under another uid',
    updateDoc(doc(staff, 'support_tickets', 'GY-0001'), {
      attachments: [ownFile, attachment('other-1', 'GY-0001', 'otherfile12')],
      updatedAt: '2026-11-03T02:11:00.000Z',
    })
  );
  await expectDeny(
    'reporter cannot link a path for another ticket id',
    updateDoc(doc(staff, 'support_tickets', 'GY-0001'), {
      attachments: [ownFile, attachment('staff-1', 'GY-98765432', 'fakefile100')],
      updatedAt: '2026-11-03T02:11:00.000Z',
    })
  );
  await expectDeny(
    'stranger cannot link an attachment',
    updateDoc(doc(customerA, 'support_tickets', 'GY-0001'), {
      attachments: [ownFile, attachment('cust-a', 'GY-0001', 'strangerfile')],
      updatedAt: '2026-11-03T02:11:00.000Z',
    })
  );
  await expectDeny(
    'department head cannot link an attachment',
    updateDoc(doc(deptHead, 'support_tickets', 'GY-0001'), {
      attachments: [ownFile, attachment('head-kd', 'GY-0001', 'headfile123')],
      updatedAt: '2026-11-03T02:11:00.000Z',
    })
  );
  await expectAllow(
    'support links a file under their own uid',
    updateDoc(doc(supporter, 'support_tickets', 'GY-0001'), {
      attachments: [ownFile, attachment('support-1', 'GY-0001', 'vendorfile1')],
      updatedAt: '2026-11-03T02:12:00.000Z',
    })
  );
  await expectDeny(
    'support cannot link a path under the reporter uid',
    updateDoc(doc(supporter, 'support_tickets', 'GY-0001'), {
      attachments: [ownFile, attachment('support-1', 'GY-0001', 'vendorfile1'), attachment('staff-1', 'GY-0001', 'secondfile1')],
      updatedAt: '2026-11-03T02:13:00.000Z',
    })
  );
  await expectAllow(
    'reporter message may cite their own storage path',
    setDoc(doc(staff, 'support_tickets', 'GY-0001', 'messages', 'msg-file'), {
      ...message,
      id: 'msg-file',
      attachments: [ownFile],
    })
  );
  await expectDeny(
    'reporter message cannot cite another uid path',
    setDoc(doc(staff, 'support_tickets', 'GY-0001', 'messages', 'msg-bad'), {
      ...message,
      id: 'msg-bad',
      attachments: [attachment('other-1', 'GY-0001', 'otherfile12')],
    })
  );
  await expectAllow('support assigns an assignee uid', updateDoc(doc(supporter, 'support_tickets', 'GY-0001'), {
    assigneeUid: 'assignee-1',
    updatedAt: '2026-11-03T02:14:00.000Z',
  }));
  const assignee = testEnv.authenticatedContext('assignee-1', {
    email: 'assignee@mig.com.vn',
    email_verified: true,
  }).firestore();
  await expectAllow(
    'assignee links a file under their uid',
    updateDoc(doc(assignee, 'support_tickets', 'GY-0001'), {
      attachments: [ownFile, attachment('support-1', 'GY-0001', 'vendorfile1'), attachment('assignee-1', 'GY-0001', 'assignfile1')],
      updatedAt: '2026-11-03T02:15:00.000Z',
    })
  );
  const unverifiedReporter = testEnv.authenticatedContext('unverified-reporter', {
    email: 'unverified-reporter@mig.com.vn',
    email_verified: false,
  }).firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'support_tickets', 'GY-0008'), ticket('unverified-reporter', 'unverified-reporter@mig.com.vn', {
      id: 'GY-0008',
      code: 'GY-0008',
    }));
  });
  await expectDeny(
    'unverified reporter cannot link an attachment path',
    updateDoc(doc(unverifiedReporter, 'support_tickets', 'GY-0008'), {
      attachments: [attachment('unverified-reporter', 'GY-0008')],
      updatedAt: '2026-11-03T02:16:00.000Z',
    })
  );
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

  await expectAllow(
    'portal user creates own support ticket',
    setDoc(doc(customerA, 'support_tickets', 'GY-0100'), ticket('cust-a', 'a@khach.vn', {
      id: 'GY-0100',
      code: 'GY-0100',
      reporterKind: 'CUSTOMER',
    }))
  );
  await expectDeny(
    'portal user cannot create an ERP customer',
    setDoc(doc(customerA, 'erp_customers', 'cus-portal'), {
      id: 'cus-portal',
      code: 'KH-P',
      name: 'Portal',
      taxId: '1',
    })
  );

  const websiteLead = {
    id: 'lead-web-1',
    code: 'OPP-WEB-1',
    title: 'Yeu cau bao gia',
    customerId: 'web-1',
    customerName: 'Cong ty A',
    companyName: 'Cong ty A',
    contactPerson: 'An',
    phone: '0900000000',
    email: 'a@congty.vn',
    taxId: '0100000000',
    productInterest: 'MIG-4G-C8i',
    estimatedValue: 1850000,
    stage: 'NEW',
    assignedTo: 'Phong Kinh Doanh',
    notes: 'Khu vuc: Bac Bo',
    leadSource: 'Website Công Khai MIG',
    entity: 'MIG',
    updatedAt: '2026-11-03T00:00:00.000Z',
  };
  await expectAllow('guest submits website quote lead', setDoc(doc(guest, 'erp_leads', 'lead-web-1'), websiteLead));
  await expectDeny(
    'guest cannot add extra lead fields',
    setDoc(doc(guest, 'erp_leads', 'lead-web-2'), { ...websiteLead, id: 'lead-web-2', role: 'SUPREME_ADMIN' })
  );
  await expectDeny(
    'guest cannot update a lead',
    updateDoc(doc(guest, 'erp_leads', 'lead-web-1'), { stage: 'WON' })
  );
  const portalLead = { ...websiteLead, id: 'lead-web-portal', code: 'OPP-WEB-P' };
  await expectAllow(
    'signed-in portal user submits website quote lead',
    setDoc(doc(customerA, 'erp_leads', 'lead-web-portal'), portalLead)
  );
  await expectDeny(
    'signed-in portal user cannot add extra lead fields',
    setDoc(doc(customerA, 'erp_leads', 'lead-web-portal-x'), { ...portalLead, id: 'lead-web-portal-x', role: 'SUPREME_ADMIN' })
  );
  await expectDeny(
    'signed-in portal user cannot update a lead',
    updateDoc(doc(customerA, 'erp_leads', 'lead-web-portal'), { stage: 'WON' })
  );
  const strangerLead = { ...websiteLead, id: 'lead-web-stranger', code: 'OPP-WEB-S' };
  await expectAllow(
    'signed-in stranger submits website quote lead',
    setDoc(doc(stranger, 'erp_leads', 'lead-web-stranger'), strangerLead)
  );
  await expectDeny(
    'signed-in stranger cannot add extra lead fields',
    setDoc(doc(stranger, 'erp_leads', 'lead-web-stranger-x'), { ...strangerLead, id: 'lead-web-stranger-x', role: 'SUPREME_ADMIN' })
  );

  const portalLoginLog = {
    id: 'log-portal-a',
    uid: 'cust-a',
    customerId: 'cus-a',
    email: 'a@khach.vn',
    fullName: 'Khach A',
    userName: 'Khach A',
    role: 'STAFF',
    departmentName: 'Cong khach hang',
    authMethod: 'Firebase Auth (Email & Password)',
    timestamp: '03/11/2026, 10:00:00',
    status: 'SUCCESS',
    updatedAt: '2026-11-03T03:00:00.000Z',
    entity: 'MIG',
  };
  await expectAllow(
    'portal customer writes own login log',
    setDoc(doc(customerA, 'erp_login_logs', 'log-portal-a'), portalLoginLog)
  );
  await expectDeny(
    'portal customer cannot write another uid',
    setDoc(doc(customerA, 'erp_login_logs', 'log-portal-uid'), { ...portalLoginLog, id: 'log-portal-uid', uid: 'cust-b' })
  );
  await expectDeny(
    'portal customer cannot write another email',
    setDoc(doc(customerA, 'erp_login_logs', 'log-portal-mail'), {
      ...portalLoginLog,
      id: 'log-portal-mail',
      email: 'b@khach.vn',
    })
  );
  await expectDeny(
    'portal customer cannot log in against another customer profile',
    setDoc(doc(customerA, 'erp_login_logs', 'log-portal-cus'), {
      ...portalLoginLog,
      id: 'log-portal-cus',
      customerId: 'cus-b',
    })
  );
  await expectDeny(
    'portal customer cannot add extra login-log fields',
    setDoc(doc(customerA, 'erp_login_logs', 'log-portal-extra'), {
      ...portalLoginLog,
      id: 'log-portal-extra',
      roleCode: 'SUPREME_ADMIN',
    })
  );
  await expectDeny(
    'portal customer cannot update a login log',
    updateDoc(doc(customerA, 'erp_login_logs', 'log-portal-a'), { status: 'BLOCKED' })
  );
  await expectDeny(
    'stranger cannot write a portal login log',
    setDoc(doc(stranger, 'erp_login_logs', 'log-stranger'), {
      ...portalLoginLog,
      id: 'log-stranger',
      uid: 'stranger-1',
      email: 'stranger@example.com',
      customerId: 'cus-a',
    })
  );
  await expectDeny(
    'guest cannot open a warranty ticket',
    setDoc(doc(guest, 'erp_warranty_tickets', 'wt-public'), {
      id: 'wt-public',
      ticketCode: 'BH-X',
      serialNumber: 'SN-X',
      customerName: 'Khach',
      issueDescription: 'Loi',
    })
  );
  await expectAllow(
    'staff opens a warranty ticket',
    setDoc(doc(staff, 'erp_warranty_tickets', 'wt-staff'), {
      id: 'wt-staff',
      ticketCode: 'BH-S',
      serialNumber: 'SN-S',
      customerName: 'Khach',
      issueDescription: 'Loi',
    })
  );

  await expectAllow(
    'staff writes audit log as themselves',
    setDoc(doc(staff, 'erp_audit_logs', 'aud-live'), {
      id: 'aud-live',
      actorUid: 'staff-1',
      createdAt: serverTimestamp(),
      targetCode: 'HD-01',
      summary: 'Nhan vien ghi nhat ky',
    })
  );
  await expectDeny(
    'staff cannot forge audit actor',
    setDoc(doc(staff, 'erp_audit_logs', 'aud-forge'), {
      id: 'aud-forge',
      actorUid: 'boss-1',
      createdAt: serverTimestamp(),
      targetCode: 'HD-01',
      summary: 'Gia mao',
    })
  );
  await expectDeny(
    'audit log cannot be edited',
    updateDoc(doc(staff, 'erp_audit_logs', 'aud-live'), { summary: 'Sua' })
  );

  await expectAllow(
    'staff creates a payment request receipt',
    setDoc(doc(staff, 'erp_payments', 'PT-NEW'), {
      id: 'PT-NEW',
      receiptCode: 'PT-NEW',
      amount: 1000,
      accountingStatus: 'PENDING_ACCOUNTING',
      status: 'REQUESTED',
      entity: 'MIG',
    })
  );
  await expectDeny(
    'staff cannot change payment amount',
    updateDoc(doc(staff, 'erp_payments', 'PT-NEW'), { amount: 5 })
  );
  await expectDeny(
    'staff cannot confirm cash',
    updateDoc(doc(staff, 'erp_payments', 'PT-NEW'), {
      accountingStatus: 'CONFIRMED_BY_ACCOUNTING',
      status: 'CONFIRMED',
    })
  );
  await expectDeny(
    'accounting cannot change payment amount',
    updateDoc(doc(accounting, 'erp_payments', 'PT-NEW'), { amount: 5 })
  );
  await expectDeny(
    'finance clerk cannot confirm cash',
    updateDoc(doc(accounting, 'erp_payments', 'PT-NEW'), {
      accountingStatus: 'CONFIRMED_BY_ACCOUNTING',
      status: 'CONFIRMED',
    })
  );
  await expectDeny(
    'finance clerk cannot reject cash without a reason',
    updateDoc(doc(accounting, 'erp_payments', 'PT-NEW'), {
      accountingStatus: 'REJECTED',
      status: 'REJECTED',
    })
  );
  await expectAllow(
    'chief accountant confirms cash without changing amount',
    updateDoc(doc(chief, 'erp_payments', 'PT-NEW'), {
      accountingStatus: 'CONFIRMED_BY_ACCOUNTING',
      status: 'CONFIRMED',
    })
  );
  await expectAllow('chief accountant can change paidAmount', updateDoc(doc(chief, 'erp_contracts', 'ct-1'), { paidAmount: 40 }));

  const staffCreates: Array<[string, string, Record<string, unknown>]> = [
    ['erp_customers', 'cus-new', { id: 'cus-new', code: 'KH-9', name: 'Moi', taxId: '0109' }],
    ['erp_quotes', 'q-new', { id: 'q-new', code: 'BG-9', customerName: 'Moi', opportunityId: 'lead-ok' }],
    ['erp_contracts', 'ct-new', { id: 'ct-new', code: 'HD-9', customerName: 'Moi', paidAmount: 0, totalValue: 10 }],
    ['erp_annexes', 'anx-new', { id: 'anx-new', code: 'PL-9', parentContractId: 'ct-1' }],
    ['erp_acceptances', 'acc-new', { id: 'acc-new', code: 'BB-9', acceptedValue: 10 }],
    ['erp_payment_requests', 'pr-new', { id: 'pr-new', code: 'DN-9', requestedAmount: 10 }],
    ['erp_liquidations', 'liq-new', { id: 'liq-new', code: 'TL-9', totalContractValue: 10, totalPaidAmount: 0, remainingObligation: 10 }],
    ['erp_assets', 'ast-new', { id: 'ast-new', code: 'TS-9', name: 'May', purchasePrice: 10, currentBookValue: 10 }],
    ['erp_leads', 'lead-staff', { id: 'lead-staff', companyName: 'Noi bo', contactPerson: 'An', estimatedValue: 10 }],
    ['erp_sales_activities', 'act-new', { id: 'act-new', code: 'HD-9', title: 'Goi dien' }],
    ['erp_site_surveys', 'sv-new', { id: 'sv-new', code: 'KS-9', customerName: 'Moi' }],
    ['erp_deployment_handovers', 'hd-new', { id: 'hd-new', code: 'BG-9', customerName: 'Moi' }],
    ['erp_customer_care', 'care-new', { id: 'care-new', code: 'CS-9', customerName: 'Moi' }],
    ['erp_sales_targets', 'tgt-new', { id: 'tgt-new', periodLabel: '2026', targetRevenue: 10 }],
    ['erp_maintenance_schedules', 'bt-new', { id: 'bt-new', code: 'BT-9', customerName: 'Moi' }],
    ['erp_projects', 'prj-new', { id: 'prj-new', code: 'DA-9', name: 'Du an', budget: 10 }],
    ['erp_login_logs', 'log-new', { id: 'log-new', email: 'staff@mig.com.vn', userName: 'Nhan vien' }],
    ['erp_signing_secrets', 'sec-new', { id: 'sec-new', token: TOKEN, docId: 'q-new', docType: 'quote', status: 'ACTIVE', createdByUid: 'staff-1' }],
    ['erp_signing_tokens', 'st_staff_token_0001', { id: 'st_staff_token_0001', docId: 'q-1', docType: 'quote', status: 'ACTIVE' }],
  ];
  for (const [collectionName, id, data] of staffCreates) {
    await expectDeny(`stranger cannot create ${collectionName}`, setDoc(doc(stranger, collectionName, id), data));
    await expectDeny(`portal cannot create ${collectionName}`, setDoc(doc(customerA, collectionName, id), data));
    await expectAllow(`staff can create ${collectionName}`, setDoc(doc(staff, collectionName, id), data));
    await expectDeny(`stranger cannot delete ${collectionName}`, deleteDoc(doc(stranger, collectionName, id)));
    await expectDeny(`portal cannot delete ${collectionName}`, deleteDoc(doc(customerA, collectionName, id)));
    await expectDeny(`staff cannot delete ${collectionName}`, deleteDoc(doc(staff, collectionName, id)));
  }
  await expectAllow(
    'sales staff corrects an existing b2b customer including a PM contact',
    updateDoc(doc(staff, 'erp_customers', 'cus-new'), {
      name: 'Khach da sua',
      industry: 'Dien luc',
      leadSource: 'Gioi thieu',
      assignedTo: 'Tran Quoc Bao',
      pointOfContact: 'PM',
      pmContact: { fullName: 'Le Minh', email: 'pm@congty.vn' },
      updatedBy: 'Nhan vien',
    })
  );
  await expectDeny(
    'sales staff cannot move a customer to another legal entity',
    updateDoc(doc(staff, 'erp_customers', 'cus-new'), { entity: 'MVN' })
  );
  await expectDeny(
    'portal customer cannot update a b2b customer profile',
    updateDoc(doc(customerA, 'erp_customers', 'cus-new'), { name: 'Sua trai phep' })
  );
  await expectAllow('admin can delete a customer record', deleteDoc(doc(claimAdmin, 'erp_customers', 'cus-new')));
  await expectAllow(
    'sales refreshes the signing token after the issued quote price is current',
    updateDoc(doc(staff, 'erp_signing_tokens', 'st_staff_token_0001'), {
      payload: { totalAmount: 110, items: [] },
      updatedAt: '2026-12-02T00:00:00.000Z',
    })
  );
  // Gửi lại báo giá thì thay hẳn payload (src/lib/firebase.ts saveSigningCapabilityToken).
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'erp_signing_tokens', 'st_staff_token_0001'), { 'payload.costTotal': 60, 'payload.marginPercent': 45 });
  });
  const resend = {
    id: 'st_staff_token_0001', docId: 'q-1', docType: 'quote', status: 'ACTIVE', payload: { totalAmount: 110, items: [] }, updatedAt: '2026-12-03T00:00:00.000Z',
  };
  await expectAllow(
    'sales resends the quote link without internal cost',
    setDoc(doc(staff, 'erp_signing_tokens', 'st_staff_token_0001'), resend, { mergeFields: Object.keys(resend) })
  );
  const resent = await getDoc(doc(staff, 'erp_signing_tokens', 'st_staff_token_0001'));
  if ('costTotal' in (resent.data()?.payload || {})) throw new Error('quote link still carries internal cost');
  await expectDeny(
    'sales cannot put different payment terms on a quote signing token',
    updateDoc(doc(staff, 'erp_signing_tokens', 'st_staff_token_0001'), {
      payload: { totalAmount: 110, items: [], paymentTerms: 'Tra sau 90 ngay' },
      updatedAt: '2026-12-02T00:00:00.000Z',
    })
  );
  await expectDeny(
    'sales cannot publish a stale price into an existing signing token',
    updateDoc(doc(staff, 'erp_signing_tokens', 'st_staff_token_0001'), {
      payload: { totalAmount: 1 },
      updatedAt: '2026-12-02T00:00:00.000Z',
    })
  );
  await expectDeny(
    'staff cannot publish a signing token for a quote that is not issued',
    setDoc(doc(staff, 'erp_signing_tokens', 'st_staff_token_pending'), {
      id: 'st_staff_token_pending',
      docId: 'q-new',
      docType: 'quote',
      status: 'ACTIVE',
    })
  );
  await expectDeny(
    'staff cannot publish a quote token when the quote document is missing',
    setDoc(doc(staff, 'erp_signing_tokens', 'st_staff_token_missing'), {
      id: 'st_staff_token_missing',
      docId: 'q-does-not-exist',
      docType: 'quote',
      status: 'ACTIVE',
      payload: { totalAmount: 999, items: [{ id: 'x', description: 'Gia ao', quantity: 1, unitPrice: 999 }] },
    })
  );
  await expectDeny(
    'staff cannot publish quote lines in a token with no document type',
    setDoc(doc(staff, 'erp_signing_tokens', 'st_staff_token_notype'), {
      id: 'st_staff_token_notype',
      docId: 'q-not-a-real-quote',
      docType: '',
      status: 'ACTIVE',
      payload: { items: [{ id: '1', description: 'Hang', quantity: 1 }], subtotal: 9, customerName: 'Ao' },
    })
  );
  await expectDeny(
    'staff cannot publish an unapproved price as a token for a missing quote',
    setDoc(doc(staff, 'erp_signing_tokens', 'st_staff_token_mask2'), {
      id: 'st_staff_token_mask2',
      docId: 'q-not-a-real-quote',
      docType: 'contract',
      status: 'ACTIVE',
      payload: { totalAmount: 999, items: [], customerName: 'Gia ao' },
    })
  );
  await expectDeny(
    'staff cannot hide an unissued quote behind another document type',
    setDoc(doc(staff, 'erp_signing_tokens', 'st_staff_token_mask'), {
      id: 'st_staff_token_mask',
      docId: 'q-new',
      docType: 'contract',
      status: 'ACTIVE',
      payload: { totalAmount: 999, items: [] },
    })
  );
  await expectDeny(
    'staff cannot publish a token whose price differs from the issued quote',
    setDoc(doc(staff, 'erp_signing_tokens', 'st_staff_token_drift'), {
      id: 'st_staff_token_drift',
      docId: 'q-1',
      docType: 'quote',
      status: 'ACTIVE',
      payload: { totalAmount: 1, customerName: 'Gia ao' },
    })
  );

  await expectDeny(
    'sales cannot create a finance ledger',
    setDoc(doc(staff, 'erp_finance_entries', 'fin-new'), { id: 'fin-new', entryCode: 'PC-9', amount: 10, status: 'PENDING', entity: 'MIG' })
  );
  await expectAllow(
    'chief creates a pending expense',
    setDoc(doc(chief, 'erp_finance_entries', 'fin-new'), { id: 'fin-new', entryCode: 'PC-9', amount: 10, status: 'PENDING', entity: 'MIG' })
  );
  await expectDeny(
    'sales cannot overwrite finance amount',
    updateDoc(doc(staff, 'erp_finance_entries', 'fin-new'), { amount: 99 })
  );
  await expectDeny(
    'finance clerk cannot approve an expense',
    updateDoc(doc(accounting, 'erp_finance_entries', 'fin-new'), { status: 'APPROVED' })
  );
  await expectAllow(
    'chief approves an expense',
    updateDoc(doc(chief, 'erp_finance_entries', 'fin-new'), { status: 'APPROVED' })
  );
  await expectDeny(
    'sales cannot create inventory',
    setDoc(doc(staff, 'erp_inventory', 'inv-new'), { id: 'inv-new', sku: 'SKU-9', name: 'Linh kien', stockQty: 1, unitPrice: 10, entity: 'MIG' })
  );
  await expectAllow(
    'admin creates inventory',
    setDoc(doc(claimAdmin, 'erp_inventory', 'inv-new'), { id: 'inv-new', sku: 'SKU-9', name: 'Linh kien', stockQty: 1, unitPrice: 10, entity: 'MIG' })
  );
  await expectDeny(
    'sales cannot change stock quantity',
    updateDoc(doc(staff, 'erp_inventory', 'inv-new'), { stockQty: 999 })
  );
  await expectDeny(
    'sales cannot create payroll record',
    setDoc(doc(staff, 'erp_employees', 'emp-new'), { id: 'emp-new', code: 'NV-9', fullName: 'An', baseSalary: 10, entity: 'MIG' })
  );
  await expectDeny(
    'finance clerk cannot store salary on the employee profile',
    setDoc(doc(accounting, 'erp_employees', 'emp-salary'), { id: 'emp-salary', code: 'NV-8', fullName: 'An', baseSalary: 10, entity: 'MIG' })
  );
  await expectAllow(
    'finance clerk creates an employee profile with salary held at zero',
    setDoc(doc(accounting, 'erp_employees', 'emp-new'), { id: 'emp-new', code: 'NV-9', fullName: 'An', baseSalary: 0, entity: 'MIG' })
  );
  await expectDeny(
    'sales cannot create a commission',
    setDoc(doc(staff, 'erp_commissions', 'hh-new'), { id: 'hh-new', code: 'HH-9', commissionAmount: 10, entity: 'MIG' })
  );
  await expectAllow(
    'chief creates a commission',
    setDoc(doc(chief, 'erp_commissions', 'hh-new'), { id: 'hh-new', code: 'HH-9', commissionAmount: 10, entity: 'MIG' })
  );
  await expectDeny(
    'sales cannot change commission amount',
    updateDoc(doc(staff, 'erp_commissions', 'hh-new'), { commissionAmount: 99999 })
  );
  await expectDeny(
    'sales cannot write a price policy',
    setDoc(doc(staff, 'erp_price_policies', 'pol-new'), { id: 'pol-new', code: 'GIA-9', productName: 'C8i', basePrice: 10, costPrice: 1, entity: 'MIG' })
  );
  await expectAllow(
    'chief writes cost price',
    setDoc(doc(chief, 'erp_price_policies', 'pol-new'), { id: 'pol-new', code: 'GIA-9', productName: 'C8i', basePrice: 0, costPrice: 4, entity: 'MIG' })
  );
  await expectDeny(
    'chief cannot set list price',
    setDoc(doc(chief, 'erp_price_policies', 'pol-chief-list'), { id: 'pol-chief-list', code: 'GIA-9', productName: 'C8i', basePrice: 10, costPrice: 4, entity: 'MIG' })
  );
  await expectDeny(
    'sales cannot create an already approved payment request',
    setDoc(doc(staff, 'erp_payment_requests', 'pr-approved'), { id: 'pr-approved', code: 'DN-A', requestedAmount: 10, status: 'APPROVED' })
  );
  await expectDeny(
    'negative BOM cost is rejected',
    setDoc(doc(staff, 'erp_deployment_handovers', 'hd-bom'), {
      id: 'hd-bom',
      code: 'BG-BOM',
      customerName: 'Moi',
      entity: 'MIG',
      financials: { hardwareBomCost: -5 },
    })
  );

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const setup = ctx.firestore();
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
      status: 'SIGNED',
    });
    await setDoc(doc(setup, 'erp_contracts', 'contract-mig-signed'), {
      id: 'contract-mig-signed',
      code: 'HD-MIG-SIGNED',
      entity: 'MIG',
      customerName: 'Khach MIG',
      subtotal: 100,
      taxAmount: 10,
      totalValue: 110,
      paidAmount: 0,
      remainingAmount: 110,
      status: 'SIGNED',
    });
  });
  await expectDeny(
    'staff in MIG cannot read contract owned by MVN',
    getDoc(doc(staff, 'erp_contracts', 'contract-mvn-isolation'))
  );
  await expectDeny(
    'sales cannot change total value after signature',
    updateDoc(doc(staff, 'erp_contracts', 'contract-mig-signed'), { totalValue: 700 })
  );
  await expectDeny(
    'sales cannot overwrite remainingAmount directly',
    updateDoc(doc(staff, 'erp_contracts', 'contract-mig-signed'), { remainingAmount: 1 })
  );
  await expectDeny(
    'sales cannot overwrite total value of a signed contract',
    updateDoc(doc(staff, 'erp_contracts', 'contract-mvn-isolation'), { totalValue: 1 })
  );
  await expectAllow(
    'admin reads another legal entity',
    getDoc(doc(claimAdmin, 'erp_contracts', 'contract-mvn-isolation'))
  );

  const salesHead = testEnv.authenticatedContext('sales-head-mig', {
    email: 'truongkd.mig@mig.com.vn',
    email_verified: true,
  }).firestore();
  const hrMig = testEnv.authenticatedContext('hr-mig', {
    email: 'nhansu.mig@mig.com.vn',
    email_verified: true,
  }).firestore();
  const salesProfile = testEnv.authenticatedContext('auth-sales-uid', {
    email: 'sale.profile@mig.com.vn',
    email_verified: true,
  }).firestore();
  const claimedClerk = testEnv.authenticatedContext('claim-clerk', {
    email: 'ketoan@mig.com.vn',
    email_verified: true,
    canConfirmAccountingCash: true,
  }).firestore();

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const setup = ctx.firestore();
    await setDoc(doc(setup, 'erp_users', 'sales-head-mig'), {
      id: 'sales-head-mig',
      fullName: 'Truong KD MIG',
      email: 'truongkd.mig@mig.com.vn',
      departmentCode: 'PHONG_KINH_DOANH',
      role: 'DEPT_HEAD',
      roleCode: 'DEPT_HEAD',
      entity: 'MIG',
      status: 'ACTIVE',
    });
    await setDoc(doc(setup, 'erp_users', 'hr-mig'), {
      id: 'hr-mig',
      fullName: 'Nhan su MIG',
      email: 'nhansu.mig@mig.com.vn',
      departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
      role: 'STAFF',
      roleCode: 'STAFF',
      entity: 'MIG',
      status: 'ACTIVE',
    });
    await setDoc(doc(setup, 'erp_users', 'usr-sale'), {
      id: 'usr-sale',
      fullName: 'Sale MIG',
      email: 'sale.profile@mig.com.vn',
      departmentCode: 'PHONG_KINH_DOANH',
      role: 'STAFF',
      roleCode: 'STAFF',
      entity: 'MIG',
      status: 'ACTIVE',
    });
    await setDoc(doc(setup, 'erp_user_by_email', 'sale.profile@mig.com.vn'), {
      profileId: 'usr-sale',
      email: 'sale.profile@mig.com.vn',
    });
    await setDoc(doc(setup, 'erp_commissions', 'hh-mig'), {
      id: 'hh-mig',
      code: 'HH-MIG',
      commissionAmount: 20,
      entity: 'MIG',
      beneficiaryUid: 'usr-sale',
    });
    await setDoc(doc(setup, 'erp_commissions', 'hh-mvn'), {
      id: 'hh-mvn',
      code: 'HH-MVN',
      commissionAmount: 20,
      entity: 'MVN',
      beneficiaryUid: 'usr-other',
    });
    await setDoc(doc(setup, 'erp_employees', 'emp-mig'), {
      id: 'emp-mig',
      code: 'NV-MIG',
      fullName: 'Nhan vien MIG',
      baseSalary: 10,
      entity: 'MIG',
    });
    await setDoc(doc(setup, 'erp_employees', 'emp-mvn'), {
      id: 'emp-mvn',
      code: 'NV-MVN',
      fullName: 'Nhan vien MVN',
      baseSalary: 10,
      entity: 'MVN',
    });
    await setDoc(doc(setup, 'erp_payments', 'legacy-pay'), {
      id: 'legacy-pay',
      amount: 500,
      contractId: 'ct-1',
      status: 'REQUESTED',
      accountingStatus: 'PENDING_ACCOUNTING',
      entity: 'MIG',
    });
    await setDoc(doc(setup, 'erp_payments', 'claim-pay'), {
      id: 'claim-pay',
      amount: 80,
      contractId: 'ct-1',
      status: 'REQUESTED',
      accountingStatus: 'PENDING_ACCOUNTING',
      entity: 'MIG',
    });
  });

  await expectDeny(
    'sales head MIG cannot list commissions without an entity filter',
    getDocs(query(collection(salesHead, 'erp_commissions'), limit(10)))
  );
  await expectAllow(
    'sales head MIG lists commissions in their entity',
    getDocs(query(collection(salesHead, 'erp_commissions'), where('entity', '==', 'MIG'), limit(10)))
  );
  await expectAllow('sales head MIG reads a MIG commission', getDoc(doc(salesHead, 'erp_commissions', 'hh-mig')));
  await expectDeny('sales head MIG cannot read an MVN commission', getDoc(doc(salesHead, 'erp_commissions', 'hh-mvn')));

  await expectDeny(
    'HR MIG cannot list employees without an entity filter',
    getDocs(query(collection(hrMig, 'erp_employees'), limit(10)))
  );
  await expectAllow(
    'HR MIG lists employees in their entity',
    getDocs(query(collection(hrMig, 'erp_employees'), where('entity', '==', 'MIG'), limit(10)))
  );
  await expectAllow('HR MIG reads a MIG employee', getDoc(doc(hrMig, 'erp_employees', 'emp-mig')));
  await expectDeny('HR MIG cannot read an MVN employee', getDoc(doc(hrMig, 'erp_employees', 'emp-mvn')));

  await expectAllow(
    'salesperson lists commissions stored under their profile id',
    getDocs(query(collection(salesProfile, 'erp_commissions'), where('beneficiaryUid', '==', 'usr-sale'), limit(10)))
  );
  await expectAllow(
    'salesperson reads their own commission by profile id',
    getDoc(doc(salesProfile, 'erp_commissions', 'hh-mig'))
  );
  await expectDeny(
    'salesperson cannot read another person commission',
    getDoc(doc(salesProfile, 'erp_commissions', 'hh-mvn'))
  );

  await expectAllow(
    'chief sets receiptCode on a legacy payment while confirming',
    updateDoc(doc(chief, 'erp_payments', 'legacy-pay'), {
      accountingStatus: 'CONFIRMED_BY_ACCOUNTING',
      status: 'CONFIRMED',
      receiptCode: 'PT-LEGACY',
    })
  );
  await expectDeny(
    'chief cannot change receiptCode after it is set',
    updateDoc(doc(chief, 'erp_payments', 'legacy-pay'), { receiptCode: 'PT-OTHER' })
  );
  // Cash confirmation must not rely on an arbitrary/stale JWT claim when
  // there is no current ACTIVE persisted staff profile. This old positive
  // control was intentionally revised as part of Gap3 claim hardening.
  await expectDeny(
    'cash Auth claim alone without persisted ACTIVE profile cannot confirm',
    updateDoc(doc(claimedClerk, 'erp_payments', 'claim-pay'), {
      accountingStatus: 'CONFIRMED_BY_ACCOUNTING',
      status: 'CONFIRMED',
      receiptCode: 'PT-CLAIM',
    })
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_users', 'claim-clerk'), {
      id: 'claim-clerk',
      fullName: 'Delegated cash control',
      email: 'ketoan@mig.com.vn',
      role: 'STAFF',
      departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
      entity: 'MIG',
      status: 'ACTIVE',
      canConfirmAccountingCash: true,
      customSubsystems: [],
    });
  });
  await expectAllow(
    'persisted cash grant permits active delegated staff without financeDuty',
    updateDoc(doc(claimedClerk, 'erp_payments', 'claim-pay'), {
      accountingStatus: 'CONFIRMED_BY_ACCOUNTING',
      status: 'CONFIRMED',
      receiptCode: 'PT-CLAIM',
    })
  );

  const imported = testEnv.authenticatedContext('imported-1', {
    email: 'new.staff@mig.com.vn',
    email_verified: true,
  }).firestore();
  const legacyStaff = testEnv.authenticatedContext('legacy-uid', {
    email: 'legacy.staff@mig.com.vn',
    email_verified: true,
  }).firestore();
  const lockedStaff = testEnv.authenticatedContext('locked-1', {
    email: 'locked.staff@mig.com.vn',
    email_verified: true,
  }).firestore();
  const unverifiedStaff = testEnv.authenticatedContext('imported-unverified', {
    email: 'new.staff@mig.com.vn',
    email_verified: false,
  }).firestore();

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'erp_users', 'imported-1'), {
      id: 'imported-1',
      email: 'new.staff@mig.com.vn',
      name: 'Nhân sự mới',
      role: 'STAFF',
      departmentCode: 'PHONG_KINH_DOANH',
      entity: 'MIG',
      status: 'ACTIVE',
    });
    await setDoc(doc(db, 'erp_user_by_email', 'new.staff@mig.com.vn'), {
      profileId: 'imported-1',
      email: 'new.staff@mig.com.vn',
    });
    await setDoc(doc(db, 'erp_users', 'usr-dept-legacy'), {
      email: 'legacy.staff@mig.com.vn',
      name: 'Hồ sơ cũ',
      role: 'DEPT_HEAD',
      departmentCode: 'PHONG_KINH_DOANH',
      entity: 'MVN',
      status: 'ACTIVE',
      mustChangePassword: true,
    });
    await setDoc(doc(db, 'erp_user_by_email', 'legacy.staff@mig.com.vn'), {
      profileId: 'usr-dept-legacy',
      email: 'legacy.staff@mig.com.vn',
    });
    await setDoc(doc(db, 'erp_users', 'locked-1'), {
      id: 'locked-1',
      email: 'locked.staff@mig.com.vn',
      role: 'STAFF',
      status: 'LOCKED',
      mustChangePassword: true,
    });
    await setDoc(doc(db, 'erp_user_by_email', 'locked.staff@mig.com.vn'), {
      profileId: 'locked-1',
      email: 'locked.staff@mig.com.vn',
    });
    await setDoc(doc(db, 'erp_users', 'deleted-1'), {
      id: 'deleted-1',
      email: 'deleted.staff@mig.com.vn',
      role: 'STAFF',
      status: 'DELETED',
    });
  });

  const ownProfile = await getDoc(doc(imported, 'erp_users', 'imported-1'));
  assert.equal(ownProfile.exists(), true);
  assert.equal(ownProfile.data()?.name, 'Nhân sự mới');
  const ownIndex = await getDoc(doc(imported, 'erp_user_by_email', 'new.staff@mig.com.vn'));
  assert.equal(ownIndex.data()?.profileId, 'imported-1');
  await expectAllow('uid staff reads own profile', getDoc(doc(imported, 'erp_users', 'imported-1')));
  await expectAllow('uid staff reads own email index', getDoc(doc(imported, 'erp_user_by_email', 'new.staff@mig.com.vn')));

  const legacyProfile = await getDoc(doc(legacyStaff, 'erp_users', 'usr-dept-legacy'));
  assert.equal(legacyProfile.exists(), true);
  await expectAllow(
    'legacy staff reads email index',
    getDoc(doc(legacyStaff, 'erp_user_by_email', 'legacy.staff@mig.com.vn'))
  );
  await expectAllow('chief still reads linked usr-* profile', getDoc(doc(chief, 'erp_users', 'usr-chief')));
  await expectAllow(
    'chief still reads own email index',
    getDoc(doc(chief, 'erp_user_by_email', 'chief@mig.com.vn'))
  );

  await expectAllow('locked staff reads own profile to see status', getDoc(doc(lockedStaff, 'erp_users', 'locked-1')));
  await expectDeny('locked staff cannot list users', getDocs(query(collection(lockedStaff, 'erp_users'), limit(10))));
  await expectDeny('locked staff cannot read another profile', getDoc(doc(lockedStaff, 'erp_users', 'staff-1')));
  await expectAllow(
    'locked staff reads own email index',
    getDoc(doc(lockedStaff, 'erp_user_by_email', 'locked.staff@mig.com.vn'))
  );
  const deletedStaff = testEnv.authenticatedContext('deleted-1', {
    email: 'deleted.staff@mig.com.vn',
    email_verified: true,
  }).firestore();
  await expectAllow('deleted staff reads own profile', getDoc(doc(deletedStaff, 'erp_users', 'deleted-1')));
  await expectDeny('deleted staff cannot read another profile', getDoc(doc(deletedStaff, 'erp_users', 'imported-1')));

  await expectDeny(
    'unverified staff cannot read own uid profile',
    getDoc(doc(unverifiedStaff, 'erp_users', 'imported-1'))
  );
  await expectDeny(
    'unverified staff cannot read own email index',
    getDoc(doc(unverifiedStaff, 'erp_user_by_email', 'new.staff@mig.com.vn'))
  );
  await expectDeny('stranger cannot read imported profile', getDoc(doc(stranger, 'erp_users', 'imported-1')));
  await expectDeny(
    'stranger cannot read staff email index',
    getDoc(doc(stranger, 'erp_user_by_email', 'new.staff@mig.com.vn'))
  );

  await expectDeny(
    'staff cannot set mustChangePassword',
    updateDoc(doc(staff, 'erp_users', 'staff-1'), { mustChangePassword: true })
  );
  await expectAllow(
    'claim admin sets mustChangePassword',
    updateDoc(doc(claimAdmin, 'erp_users', 'staff-1'), { mustChangePassword: true })
  );
  await expectAllow(
    'staff still renames self while the flag is set',
    updateDoc(doc(staff, 'erp_users', 'staff-1'), { fullName: 'Van giu ten' })
  );
  await expectDeny(
    'staff cannot clear the flag together with another field',
    updateDoc(doc(staff, 'erp_users', 'staff-1'), { mustChangePassword: false, fullName: 'Doi ten' })
  );
  await expectDeny(
    'staff cannot clear server-owned mustChangePassword',
    updateDoc(doc(staff, 'erp_users', 'staff-1'), { mustChangePassword: false })
  );
  const cleared = await getDoc(doc(staff, 'erp_users', 'staff-1'));
  assert.equal(cleared.data()?.mustChangePassword, true);
  await testEnv.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), 'erp_users', 'staff-1'), { mustChangePassword: false }));
  assert.equal(cleared.data()?.fullName, 'Van giu ten');
  await expectDeny(
    'staff cannot set mustChangePassword back to true',
    updateDoc(doc(staff, 'erp_users', 'staff-1'), { mustChangePassword: true })
  );

  await expectDeny(
    'other staff cannot clear a legacy profile flag',
    updateDoc(doc(staff, 'erp_users', 'usr-dept-legacy'), { mustChangePassword: false })
  );
  await expectDeny(
    'legacy profile cannot clear server-owned mustChangePassword',
    updateDoc(doc(legacyStaff, 'erp_users', 'usr-dept-legacy'), { mustChangePassword: false })
  );
  await expectDeny(
    'locked staff cannot clear server-owned mustChangePassword',
    updateDoc(doc(lockedStaff, 'erp_users', 'locked-1'), { mustChangePassword: false })
  );
  await expectDeny(
    'unverified staff cannot clear mustChangePassword',
    updateDoc(doc(unverifiedStaff, 'erp_users', 'imported-1'), { mustChangePassword: false })
  );

  const mesMvn = testEnv.authenticatedContext('mes-mvn', {
    email: 'khsx@meritronics.vn',
    email_verified: true,
  }).firestore();
  const mvnSales = testEnv.authenticatedContext('mvn-kd', {
    email: 'kd@meritronics.vn',
    email_verified: true,
  }).firestore();
  const mvnHead = testEnv.authenticatedContext('mvn-kh-sx-kd', {
    email: 'tp.khsxkd@meritronics.vn',
    email_verified: true,
  }).firestore();
  const msgSales = testEnv.authenticatedContext('msg-kd', {
    email: 'kd@msg.example',
    email_verified: true,
  }).firestore();
  const rdTech = testEnv.authenticatedContext('rd-tech-1', {
    email: 'congnghe@mig.com.vn',
    email_verified: true,
  }).firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const setup = ctx.firestore();
    await setDoc(doc(setup, 'erp_users', 'rd-tech-1'), {
      id: 'rd-tech-1',
      fullName: 'Ky su Ban Cong nghe',
      email: 'congnghe@mig.com.vn',
      departmentCode: 'KHOI_RD_CONG_NGHE',
      role: 'STAFF',
      entity: 'MIG',
      status: 'ACTIVE',
    });
    // Đánh giá phân hệ 06 giữ lại như dữ liệu tham khảo. Duyệt nhận làm đơn không còn bắt buộc có bản này.
    await setDoc(doc(setup, 'erp_ecn', 'ptech-lead-mvn-other'), {
      id: 'ptech-lead-mvn-other',
      recordKind: 'PRODUCTION_COST',
      costSource: 'CONG_NGHE',
      feasible: true,
      costVnd: 1000,
      leadId: 'lead-mvn-other',
      entity: 'MVN',
      status: 'DRAFT',
    });
    for (const [leadId, feasible] of [['lead-flow', true], ['lead-infeasible', false]] as const) {
      await setDoc(doc(setup, 'erp_ecn', `ptech-${leadId}`), {
        id: `ptech-${leadId}`,
        recordKind: 'PRODUCTION_COST',
        costSource: 'CONG_NGHE',
        feasible,
        costVnd: 1000,
        leadId,
        entity: 'MIG',
        status: 'DRAFT',
      });
    }
    await setDoc(doc(setup, 'erp_users', 'exec-bgd'), {
      id: 'exec-bgd',
      fullName: 'Ban TGĐ',
      email: 'bgd@mig.com.vn',
      departmentCode: 'BAN_TONG_GIAM_DOC',
      role: 'DEPT_HEAD',
      entity: 'ALL',
      status: 'ACTIVE',
    });
    await setDoc(doc(setup, 'erp_users', 'mes-mvn'), {
      id: 'mes-mvn',
      fullName: 'Khoi san xuat MVN',
      email: 'khsx@meritronics.vn',
      departmentCode: 'KHOI_SAN_XUAT_MES',
      role: 'DEPT_HEAD',
      entity: 'MVN',
      status: 'ACTIVE',
    });
    await setDoc(doc(setup, 'erp_users', 'mvn-kd'), {
      id: 'mvn-kd',
      fullName: 'Kinh doanh MVN',
      email: 'kd@meritronics.vn',
      departmentCode: 'PHONG_KINH_DOANH',
      role: 'STAFF',
      entity: 'MVN',
      status: 'ACTIVE',
    });
    await setDoc(doc(setup, 'erp_users', 'mvn-kh-sx-kd'), {
      id: 'mvn-kh-sx-kd',
      fullName: 'Truong phong KH-SX-KD',
      email: 'tp.khsxkd@meritronics.vn',
      departmentCode: 'PHONG_KINH_DOANH',
      role: 'DEPT_HEAD',
      entity: 'MVN',
      status: 'ACTIVE',
    });
    await setDoc(doc(setup, 'erp_users', 'msg-kd'), {
      id: 'msg-kd',
      fullName: 'Kinh doanh MSG',
      email: 'kd@msg.example',
      departmentCode: 'PHONG_KINH_DOANH',
      role: 'STAFF',
      entity: 'MSG',
      status: 'ACTIVE',
    });
    await setDoc(doc(setup, 'erp_approvals', 'apr-mvn-low'), {
      id: 'apr-mvn-low',
      title: 'Nhan don MVN',
      status: 'Chờ phê duyệt',
      entity: 'MVN',
      kind: 'FEASIBILITY',
      routeTo: 'TRUONG_PHONG_KD',
      amountVnd: 1000,
      orderType: 'GIA_CONG_MOI',
      requesterUid: 'mvn-sale',
      dueAt: '2026-12-01T00:00:00.000Z',
    });
  });

  const lowFeas = {
    id: 'apr-feas-low',
    title: 'Duyet nhan lam don',
    status: 'Chờ phê duyệt',
    entity: 'MIG',
    kind: 'FEASIBILITY',
    routeTo: 'BAN_TONG_GIAM_DOC',
    amountVnd: 1000000,
    orderType: 'SAN_PHAM_MOI',
    requesterUid: 'staff-1',
    createdByUid: 'staff-1',
    dueAt: '2026-12-01T00:00:00.000Z',
    dept: 'Kinh doanh',
    requester: 'Nhan vien',
    sourceType: 'erp_leads',
    sourceId: 'lead-flow',
  };
  await expectAllow(
    'sales files a feasibility approval without a tech assessment',
    setDoc(doc(staff, 'erp_approvals', 'apr-feas-noassess'), { ...lowFeas, id: 'apr-feas-noassess', sourceId: 'lead-none' })
  );
  await expectAllow(
    'a feasibility approval does not need an assessment from another legal entity',
    setDoc(doc(staff, 'erp_approvals', 'apr-feas-other-entity'), { ...lowFeas, id: 'apr-feas-other-entity', sourceId: 'lead-mvn-other' })
  );
  await expectAllow(
    'an infeasible tech note does not block filing',
    setDoc(doc(staff, 'erp_approvals', 'apr-feas-infeasible'), { ...lowFeas, id: 'apr-feas-infeasible', sourceId: 'lead-infeasible' })
  );
  await expectDeny(
    'a stranger cannot file a feasibility approval',
    setDoc(doc(stranger, 'erp_approvals', 'apr-feas-stranger'), { ...lowFeas, id: 'apr-feas-stranger' })
  );
  await expectDeny(
    'a portal customer cannot file a feasibility approval',
    setDoc(doc(customerA, 'erp_approvals', 'apr-feas-customer'), { ...lowFeas, id: 'apr-feas-customer' })
  );
  const techCost = {
    recordKind: 'PRODUCTION_COST',
    costSource: 'CONG_NGHE',
    feasible: true,
    costVnd: 5000,
    leadId: 'lead-new',
    entity: 'MIG',
    status: 'DRAFT',
    code: 'KT-1',
    title: 'Danh gia kha thi',
    description: 'Mo ta',
    history: [{ at: '2026-11-30', by: 'x', byUid: 'staff-1', from: '', to: 'DRAFT', comment: 'x' }],
    requestedByUid: 'staff-1',
  };
  await expectDeny(
    'sales cannot forge a Ban Cong nghe assessment',
    setDoc(doc(staff, 'erp_ecn', 'ptech-lead-new'), { ...techCost, id: 'ptech-lead-new' })
  );
  await expectDeny(
    'sales cannot tag another cost record as a Ban Cong nghe assessment',
    setDoc(doc(staff, 'erp_ecn', 'pcost-lead-new'), { ...techCost, id: 'pcost-lead-new' })
  );
  await expectDeny(
    'sales cannot overwrite an existing assessment',
    updateDoc(doc(staff, 'erp_ecn', 'ptech-lead-infeasible'), { feasible: true })
  );
  await expectAllow(
    'Ban Cong nghe records a feasibility assessment',
    setDoc(doc(rdTech, 'erp_ecn', 'ptech-lead-new'), {
      ...techCost,
      id: 'ptech-lead-new',
      history: [{ at: '2026-11-30', by: 'x', byUid: 'rd-tech-1', from: '', to: 'DRAFT', comment: 'x' }],
      requestedByUid: 'rd-tech-1',
    })
  );
  await expectDeny(
    'MIG feasibility below the threshold cannot use the department route',
    setDoc(doc(staff, 'erp_approvals', 'apr-feas-bad-route'), {
      ...lowFeas,
      id: 'apr-feas-bad-route',
      routeTo: 'TRUONG_PHONG_KD',
    })
  );
  await expectAllow('sales files a MIG feasibility on the board route', setDoc(doc(staff, 'erp_approvals', 'apr-feas-low'), lowFeas));
  await expectDeny(
    'finance cannot decide a sales feasibility gate',
    updateDoc(doc(chief, 'erp_approvals', 'apr-feas-low'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Khong dung tuyen',
    })
  );
  await expectAllow(
    'MVN sales files a below-threshold feasibility to KH-SX-KD',
    setDoc(doc(mvnSales, 'erp_approvals', 'apr-cover'), {
      ...lowFeas,
      id: 'apr-cover',
      entity: 'MVN',
      routeTo: 'TRUONG_PHONG_KD',
      orderType: 'GIA_CONG_MOI',
      requesterUid: 'mvn-kd',
      createdByUid: 'mvn-kd',
    })
  );
  await expectDeny(
    'MVN feasibility below the threshold cannot go straight to the board',
    setDoc(doc(mvnSales, 'erp_approvals', 'apr-mvn-board-low'), {
      ...lowFeas,
      id: 'apr-mvn-board-low',
      entity: 'MVN',
      routeTo: 'BAN_TONG_GIAM_DOC',
      orderType: 'GIA_CONG_MOI',
      requesterUid: 'mvn-kd',
      createdByUid: 'mvn-kd',
    })
  );
  await expectAllow(
    'MVN feasibility at the threshold goes to the board',
    setDoc(doc(mvnSales, 'erp_approvals', 'apr-mvn-high'), {
      ...lowFeas,
      id: 'apr-mvn-high',
      entity: 'MVN',
      amountVnd: 200000000,
      routeTo: 'BAN_TONG_GIAM_DOC',
      orderType: 'GIA_CONG_MOI',
      requesterUid: 'mvn-kd',
      createdByUid: 'mvn-kd',
    })
  );
  await expectDeny(
    'MVN feasibility at the threshold cannot use the department route',
    setDoc(doc(mvnSales, 'erp_approvals', 'apr-mvn-high-dept'), {
      ...lowFeas,
      id: 'apr-mvn-high-dept',
      entity: 'MVN',
      amountVnd: 200000000,
      routeTo: 'TRUONG_PHONG_KD',
      orderType: 'GIA_CONG_MOI',
      requesterUid: 'mvn-kd',
      createdByUid: 'mvn-kd',
    })
  );
  await expectDeny(
    'MSG feasibility cannot use the department route',
    setDoc(doc(msgSales, 'erp_approvals', 'apr-msg-dept'), {
      ...lowFeas,
      id: 'apr-msg-dept',
      entity: 'MSG',
      routeTo: 'TRUONG_PHONG_KD',
      requesterUid: 'msg-kd',
      createdByUid: 'msg-kd',
    })
  );
  await expectAllow(
    'MSG feasibility goes to the board',
    setDoc(doc(msgSales, 'erp_approvals', 'apr-msg-board'), {
      ...lowFeas,
      id: 'apr-msg-board',
      entity: 'MSG',
      routeTo: 'BAN_TONG_GIAM_DOC',
      requesterUid: 'msg-kd',
      createdByUid: 'msg-kd',
    })
  );
  await expectAllow(
    'board may cover a department-routed gate',
    updateDoc(doc(executive, 'erp_approvals', 'apr-cover'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Duyet thay truong phong',
    })
  );
  await expectAllow(
    'board files their own feasibility gate',
    setDoc(doc(executive, 'erp_approvals', 'apr-bgd-self'), {
      ...lowFeas,
      id: 'apr-bgd-self',
      requesterUid: 'exec-bgd',
    })
  );
  await expectDeny(
    'board cannot approve a gate they filed',
    updateDoc(doc(executive, 'erp_approvals', 'apr-bgd-self'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Tu duyet',
    })
  );
  await expectDeny(
    'sales gate rejects a zero amount',
    setDoc(doc(staff, 'erp_approvals', 'apr-zero'), { ...lowFeas, id: 'apr-zero', amountVnd: 0 })
  );
  await expectDeny(
    'price sheet amount cannot sit below the declared selling total',
    setDoc(doc(staff, 'erp_approvals', 'apr-under'), {
      ...lowFeas,
      id: 'apr-under', createdByUid: 'staff-1',
      kind: 'PRICE_SHEET',
      amountVnd: 1000,
      sellingTotal: 500000000,
      routeTo: 'TRUONG_PHONG_KD',
      priceLines: [{ id: '1', description: 'May', quantity: 1, costUnit: 1, sellUnit: 500000000 }],
    })
  );
  await expectDeny(
    'requester cannot approve their own gate',
    updateDoc(doc(staff, 'erp_approvals', 'apr-feas-low'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Tu duyet',
    })
  );
  await expectDeny(
    'MIG sales head cannot approve a board-routed feasibility',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-feas-low'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Vuot tham quyen',
    })
  );
  await expectAllow(
    'board approves a MIG feasibility with a comment',
    updateDoc(doc(executive, 'erp_approvals', 'apr-feas-low'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Don kha thi',
    })
  );

  // Lưu đồ V10.03 bước II, đơn R&D: Ban Công nghệ đánh giá → Trưởng phòng KD đánh giá khả thi/rủi ro → Ban TGĐ.
  const rdFeas = { ...lowFeas, orderType: 'NGHIEN_CUU_PHAT_TRIEN', sourceId: 'lead-flow', headReview: null };
  const headAgree = (byUid: string, agree = true) => ({
    headReview: { by: 'Truong KD', byUid, at: '2026-12-17T03:00:00.000Z', agree, note: 'Rui ro thap, kha thi', role: 'TRUONG_PHONG_KD' },
    updatedAt: '2026-12-17T03:00:00.000Z',
  });
  await expectDeny(
    'R&D feasibility cannot be filed before Ban Cong nghe assesses it',
    setDoc(doc(staff, 'erp_approvals', 'apr-rd-noassess'), { ...rdFeas, id: 'apr-rd-noassess', sourceId: 'lead-none' })
  );
  await expectDeny(
    'R&D feasibility cannot be filed with a forged head review',
    setDoc(doc(staff, 'erp_approvals', 'apr-rd-forged'), { ...rdFeas, id: 'apr-rd-forged', ...headAgree('sales-head-mig') })
  );
  await expectAllow(
    'sales files an R&D feasibility after Ban Cong nghe assessed it',
    setDoc(doc(staff, 'erp_approvals', 'apr-rd-1'), { ...rdFeas, id: 'apr-rd-1' })
  );
  await expectDeny(
    'board cannot approve an R&D feasibility before the sales head reviews it',
    updateDoc(doc(executive, 'erp_approvals', 'apr-rd-1'), { status: 'Đã phê duyệt', decisionComment: 'Duyet som' })
  );
  await expectDeny(
    'the requester (not a sales head) cannot record the head review',
    updateDoc(doc(staff, 'erp_approvals', 'apr-rd-1'), headAgree('staff-1'))
  );
  await expectDeny(
    'a sales head of another legal entity cannot record the head review',
    updateDoc(doc(mvnHead, 'erp_approvals', 'apr-rd-1'), headAgree('mvn-kh-sx-kd'))
  );
  await expectDeny(
    'the head review must carry the reviewer uid',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-rd-1'), headAgree('staff-1'))
  );
  await expectDeny(
    'the head review cannot change the amount',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-rd-1'), { ...headAgree('sales-head-mig'), amountVnd: 5 })
  );
  await expectDeny(
    'an agreeing head review keeps the ticket pending',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-rd-1'), { ...headAgree('sales-head-mig'), status: 'Từ chối', rejectReason: 'x' })
  );
  await expectAllow(
    'MIG sales head records agreement and risk notes',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-rd-1'), headAgree('sales-head-mig'))
  );
  await expectDeny(
    'board cannot rewrite the head review while approving',
    updateDoc(doc(executive, 'erp_approvals', 'apr-rd-1'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Dong y',
      headReview: { by: 'BGD', byUid: 'exec-bgd', at: 'x', agree: true, note: 'sua', role: 'BAN_TGD' },
    })
  );
  await expectAllow(
    'board approves an R&D feasibility after the sales head agreed',
    updateDoc(doc(executive, 'erp_approvals', 'apr-rd-1'), { status: 'Đã phê duyệt', decisionComment: 'Dong y nhan don' })
  );
  await expectAllow('sales files a second R&D feasibility', setDoc(doc(staff, 'erp_approvals', 'apr-rd-2'), { ...rdFeas, id: 'apr-rd-2' }));
  await expectDeny(
    'the head review cannot close the ticket itself',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-rd-2'), {
      ...headAgree('sales-head-mig', false),
      status: 'Từ chối',
      rejectReason: 'Rui ro cao',
    })
  );
  await expectAllow(
    'sales head disagrees; the ticket waits for sales to revise',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-rd-2'), headAgree('sales-head-mig', false))
  );
  await expectDeny(
    'the head cannot overwrite a recorded review',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-rd-2'), headAgree('sales-head-mig', true))
  );
  await expectDeny(
    'board cannot approve after the sales head disagreed',
    updateDoc(doc(executive, 'erp_approvals', 'apr-rd-2'), { status: 'Đã phê duyệt', decisionComment: 'Van duyet' })
  );
  await expectDeny(
    'sales cannot re-file while keeping the old head review',
    updateDoc(doc(staff, 'erp_approvals', 'apr-rd-2'), { brief: 'Da sua', reworkCount: 1 })
  );
  await expectAllow(
    'sales revises and re-files; the head review starts over',
    updateDoc(doc(staff, 'erp_approvals', 'apr-rd-2'), { brief: 'Da sua', reworkCount: 1, headReview: null })
  );
  await expectAllow(
    'sales head files their own R&D feasibility',
    setDoc(doc(salesHead, 'erp_approvals', 'apr-rd-self'), {
      ...rdFeas,
      id: 'apr-rd-self',
      requesterUid: 'sales-head-mig',
      createdByUid: 'sales-head-mig',
    })
  );
  await expectAllow(
    'a sales head who filed the ticket still records the head review step',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-rd-self'), headAgree('sales-head-mig'))
  );
  await expectAllow(
    'board records the head review step themselves when covering',
    updateDoc(doc(executive, 'erp_approvals', 'apr-rd-2'), {
      ...headAgree('exec-bgd'),
      headReview: { ...headAgree('exec-bgd').headReview, by: 'Ban TGD', role: 'BAN_TGD' },
    })
  );
  await expectDeny(
    'a non-R&D feasibility has no head review step',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-feas-noassess'), headAgree('sales-head-mig'))
  );

  await expectDeny(
    'old product at or above threshold cannot use the department route',
    setDoc(doc(staff, 'erp_approvals', 'apr-old-high'), {
      ...lowFeas,
      id: 'apr-old-high',
      amountVnd: 900000000,
      orderType: 'SAN_PHAM_CU',
      routeTo: 'TRUONG_PHONG_KD',
    })
  );
  await expectDeny(
    'legacy price sheet at the threshold cannot use the department route',
    setDoc(doc(staff, 'erp_approvals', 'apr-old-price-dept'), {
      ...lowFeas,
      id: 'apr-old-price-dept', createdByUid: 'staff-1',
      kind: 'PRICE_SHEET',
      amountVnd: 200000000,
      orderType: 'SAN_PHAM_CU',
      routeTo: 'TRUONG_PHONG_KD',
    })
  );
  await expectAllow(
    'legacy price sheet at the threshold goes to the board',
    setDoc(doc(staff, 'erp_approvals', 'apr-old-price-board'), {
      ...lowFeas,
      id: 'apr-old-price-board', createdByUid: 'staff-1',
      kind: 'PRICE_SHEET',
      amountVnd: 200000000,
      orderType: 'SAN_PHAM_CU',
      routeTo: 'BAN_TONG_GIAM_DOC',
    })
  );
  await expectAllow(
    'without a settings document, 199999999 uses the department route',
    setDoc(doc(staff, 'erp_approvals', 'apr-old-price-low'), {
      ...lowFeas,
      id: 'apr-old-price-low', createdByUid: 'staff-1',
      kind: 'PRICE_SHEET',
      amountVnd: 199999999,
      orderType: 'GIA_CONG_CU',
      routeTo: 'TRUONG_PHONG_KD',
    })
  );
  const legacyPlan = {
    id: 'plan-old-dept',
    contractId: 'ct-plan-ok',
    code: 'KH-CU',
    title: 'Ke hoach don cu',
    entity: 'MIG',
    planKind: 'THUC_HIEN',
    status: 'PENDING',
    requesterUid: 'staff-1',
    routeTo: 'TRUONG_PHONG_KD',
    amountVnd: 200000000,
    orderType: 'GIA_CONG_CU',
    milestones: [{ id: '1', title: 'Giao hang', owner: 'KD', startDate: '2026-11-05', dueDate: '2026-11-20' }],
  };
  await expectDeny(
    'legacy execution plan at the threshold cannot use the department route',
    setDoc(doc(staff, 'erp_execution_plans', 'plan-old-dept'), legacyPlan)
  );
  await expectAllow(
    'legacy execution plan at the threshold goes to the board',
    setDoc(doc(staff, 'erp_execution_plans', 'plan-old-board'), {
      ...legacyPlan,
      id: 'plan-old-board',
      orderType: 'SAN_PHAM_CU',
      routeTo: 'BAN_TONG_GIAM_DOC',
    })
  );
  await expectDeny(
    'without a settings document, 200000000 cannot use the department route',
    setDoc(doc(staff, 'erp_approvals', 'apr-high-bad'), {
      ...lowFeas,
      id: 'apr-high-bad',
      amountVnd: 200000000,
      routeTo: 'TRUONG_PHONG_KD',
    })
  );
  await expectAllow(
    'without a settings document, 200000000 goes to the board',
    setDoc(doc(staff, 'erp_approvals', 'apr-high'), {
      ...lowFeas,
      id: 'apr-high', createdByUid: 'staff-1',
      kind: 'PRICE_SHEET',
      amountVnd: 200000000,
      routeTo: 'BAN_TONG_GIAM_DOC',
      priceLines: [{ id: '1', description: 'Linh kien', quantity: 1, costUnit: 10, sellUnit: 20 }],
      marginPercent: 50,
      costTotal: 10,
      sellingTotal: 20,
    })
  );
  await expectDeny(
    'sales head cannot approve a board-routed price sheet',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-high'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Vuot tham quyen',
    })
  );
  // Lưu đồ V10.03 bước II: Kế toán xác nhận giá bán trước, Ban TGĐ mới duyệt.
  await expectDeny(
    'board cannot approve a price sheet before finance confirms the selling price',
    updateDoc(doc(executive, 'erp_approvals', 'apr-high'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Dong y gia',
    })
  );
  await expectDeny(
    'sales cannot file a price sheet that already carries a finance confirmation',
    setDoc(doc(staff, 'erp_approvals', 'apr-preconfirmed'), {
      ...lowFeas,
      id: 'apr-preconfirmed',
      kind: 'PRICE_SHEET',
      amountVnd: 200000000,
      routeTo: 'BAN_TONG_GIAM_DOC',
      financeConfirm: { by: 'Gia', byUid: 'staff-1', at: '2026-11-30T01:00:00.000Z', note: '' },
    })
  );
  await expectDeny(
    'a price sheet must record the signed-in user as its maker',
    setDoc(doc(chief, 'erp_approvals', 'apr-price-nomaker'), {
      ...lowFeas, id: 'apr-price-nomaker', kind: 'PRICE_SHEET', amountVnd: 200000000, routeTo: 'BAN_TONG_GIAM_DOC',
      requesterUid: 'staff-1', createdByUid: 'staff-1',
    })
  );
  await expectDeny(
    'the requester cannot confirm the selling price',
    updateDoc(doc(staff, 'erp_approvals', 'apr-high'), {
      financeConfirm: { by: 'Nhan vien', byUid: 'staff-1', at: '2026-11-30T01:00:00.000Z', note: '' },
    })
  );
  await expectDeny(
    'the sales head cannot confirm the selling price',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-high'), {
      financeConfirm: { by: 'TP KD', byUid: 'sales-head-mig', at: '2026-11-30T01:00:00.000Z', note: '' },
    })
  );
  await expectDeny(
    'finance cannot confirm in someone else\'s name',
    updateDoc(doc(chief, 'erp_approvals', 'apr-high'), {
      financeConfirm: { by: 'Ke toan truong', byUid: 'exec-bgd', at: '2026-11-30T01:00:00.000Z', note: '' },
    })
  );
  await expectDeny(
    'finance confirmation cannot change the price sheet',
    updateDoc(doc(chief, 'erp_approvals', 'apr-high'), {
      financeConfirm: { by: 'Ke toan truong', byUid: 'chief-1', at: '2026-11-30T01:00:00.000Z', note: 'Bien loi nhuan dat' },
      amountVnd: 300000000,
    })
  );
  await expectDeny(
    'finance cannot approve the price sheet itself',
    updateDoc(doc(chief, 'erp_approvals', 'apr-high'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Ke toan duyet',
    })
  );
  await expectAllow(
    'finance confirms the selling price on a pending price sheet',
    updateDoc(doc(chief, 'erp_approvals', 'apr-high'), {
      financeConfirm: { by: 'Ke toan truong', byUid: 'chief-1', at: '2026-11-30T01:00:00.000Z', note: 'Bien loi nhuan dat' },
      updatedAt: '2026-11-30T01:00:00.000Z',
    })
  );
  await expectDeny(
    'finance cannot confirm twice',
    updateDoc(doc(chief, 'erp_approvals', 'apr-high'), {
      financeConfirm: { ...{ by: 'Ke toan truong', byUid: 'chief-1', at: '2026-11-30T01:00:00.000Z', note: 'Bien loi nhuan dat' }, note: 'Lan hai' },
    })
  );
  await expectDeny(
    'the board cannot change the confirmed amounts while approving',
    updateDoc(doc(executive, 'erp_approvals', 'apr-high'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Dong y gia',
      amountVnd: 900000000,
      sellingTotal: 900000000,
    })
  );
  await expectDeny(
    'the board cannot rewrite the finance confirmation while deciding',
    updateDoc(doc(executive, 'erp_approvals', 'apr-high'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Dong y gia',
      financeConfirm: null,
    })
  );
  await expectAllow(
    'board approves the combined price sheet',
    updateDoc(doc(executive, 'erp_approvals', 'apr-high'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Dong y gia',
    })
  );

  // Lưu đồ MIG bước III: KD không gửi báo giá khi chưa có TCKT xác nhận và phiếu giá đã duyệt.
  const issuedQuote = (id: string, total: number, status: string, entity = 'MIG') => ({
    id,
    code: id,
    opportunityId: 'lead-ok',
    customerName: 'Khach gia',
    entity,
    status,
    subtotal: total,
    taxAmount: 0,
    totalAmount: total,
    items: [{ id: '1', description: 'Hang', quantity: 1, unitPrice: total, amount: total }],
    costLines: [{ id: '1', description: 'Hang', quantity: 1, costUnit: 10, sellUnit: total }],
    costTotal: 10,
    marginPercent: 1,
  });
  const issueSheet = (id: string, total: number, route: string) => ({
    id,
    title: 'To trinh gia',
    dept: 'Kinh doanh',
    requester: 'Nhan vien',
    requesterUid: 'staff-1',
    createdByUid: 'staff-1',
    entity: 'MIG',
    status: 'Chờ phê duyệt',
    createdAt: '02/12/2026',
    sourceType: 'erp_quotes',
    sourceId: id.replace('apr-quote-', ''),
    moduleCode: 'KD05',
    kind: 'PRICE_SHEET',
    amountVnd: total,
    sellingTotal: total,
    costTotal: 10,
    marginPercent: 1,
    orderType: 'NGHIEN_CUU_PHAT_TRIEN',
    routeTo: route,
    dueAt: '2026-12-08T00:00:00.000Z',
    priceLines: [{ id: '1', description: 'Hang', quantity: 1, costUnit: 10, sellUnit: total }],
    quoteItems: [{ id: '1', description: 'Hang', quantity: 1, unitPrice: total, amount: total }],
    financeConfirm: null,
  });
  await expectDeny(
    'sales cannot file a MIG quote price sheet without the customer line snapshot',
    setDoc(doc(staff, 'erp_approvals', 'apr-quote-q-nosnap'), (() => {
      const sheet = issueSheet('apr-quote-q-nosnap', 1000, 'TRUONG_PHONG_KD');
      delete (sheet as { quoteItems?: unknown }).quoteItems;
      return sheet;
    })())
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const oldSheet = issueSheet('apr-quote-q-oldsheet', 1000, 'TRUONG_PHONG_KD');
    delete (oldSheet as { quoteItems?: unknown }).quoteItems;
    await setDoc(doc(db, 'erp_approvals', 'apr-quote-q-oldsheet'), {
      ...oldSheet,
      status: 'Đã phê duyệt',
      financeConfirm: { by: 'Ke toan truong', byUid: 'chief-1', at: '2026-12-02T00:00:00.000Z', note: '' },
    });
    await setDoc(doc(db, 'erp_quotes', 'q-oldsheet'), issuedQuote('q-oldsheet', 1000, 'PENDING_APPROVAL'));
  });
  await expectAllow(
    'an approved sheet from before quoteItems can still authorize send',
    updateDoc(doc(staff, 'erp_quotes', 'q-oldsheet'), { status: 'SENT' })
  );
  await expectAllow(
    'sales prepares a MIG quote that is not yet sent',
    setDoc(doc(staff, 'erp_quotes', 'q-issue'), issuedQuote('q-issue', 200000000, 'PENDING_APPROVAL'))
  );
  await expectDeny(
    'sales cannot create a MIG quote that is already sent',
    setDoc(doc(staff, 'erp_quotes', 'q-born-sent'), issuedQuote('q-born-sent', 200000000, 'SENT'))
  );
  await expectDeny(
    'sales cannot mark the quote sent before the price sheet is approved',
    updateDoc(doc(staff, 'erp_quotes', 'q-issue'), { status: 'SENT' })
  );
  await expectAllow(
    'sales files the R&D price sheet',
    setDoc(doc(staff, 'erp_approvals', 'apr-quote-q-issue'), issueSheet('apr-quote-q-issue', 200000000, 'BAN_TONG_GIAM_DOC'))
  );
  await expectDeny(
    'sales cannot reject the price in the name of finance',
    updateDoc(doc(staff, 'erp_approvals', 'apr-quote-q-issue'), {
      status: 'Từ chối',
      rejectReason: 'Tu cho',
      decisionComment: 'Tu cho',
    })
  );
  await expectAllow(
    'finance returns the MIG price sheet to sales',
    updateDoc(doc(chief, 'erp_approvals', 'apr-quote-q-issue'), {
      status: 'Từ chối',
      rejectReason: 'Bien thap',
      decisionComment: 'Bien thap',
      updatedAt: '2026-12-02T00:00:00.000Z',
    })
  );
  await expectAllow(
    'sales resubmits the returned price sheet',
    updateDoc(doc(staff, 'erp_approvals', 'apr-quote-q-issue'), {
      status: 'Chờ phê duyệt',
      reworkCount: 1,
      financeConfirm: null,
      brief: 'Da sua gia',
    })
  );
  await expectDeny(
    'board still cannot approve before finance confirms again',
    updateDoc(doc(executive, 'erp_approvals', 'apr-quote-q-issue'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Som',
    })
  );
  await expectAllow(
    'finance confirms the refiled selling price',
    updateDoc(doc(chief, 'erp_approvals', 'apr-quote-q-issue'), {
      financeConfirm: { by: 'Ke toan truong', byUid: 'chief-1', at: '2026-12-02T01:00:00.000Z', note: 'Dat' },
      updatedAt: '2026-12-02T01:00:00.000Z',
    })
  );
  await expectDeny(
    'sales cannot send the quote after finance confirms but before the board approves',
    updateDoc(doc(staff, 'erp_quotes', 'q-issue'), { status: 'SENT' })
  );
  await expectAllow(
    'board approves the confirmed MIG price',
    updateDoc(doc(executive, 'erp_approvals', 'apr-quote-q-issue'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Dong y gia ban',
    })
  );
  await expectDeny(
    'sales cannot send a different total than the approved sheet',
    updateDoc(doc(staff, 'erp_quotes', 'q-issue'), { status: 'SENT', totalAmount: 1 })
  );
  await expectDeny(
    'sales cannot send a quote whose line items differ from the approved sheet',
    updateDoc(doc(staff, 'erp_quotes', 'q-issue'), {
      status: 'SENT',
      items: [{ id: '9', description: 'Hang khac', quantity: 1, unitPrice: 200000000, amount: 200000000 }],
    })
  );
  await expectDeny(
    'sales cannot send a quote whose cost lines differ from the approved sheet',
    updateDoc(doc(staff, 'erp_quotes', 'q-issue'), {
      status: 'SENT',
      costLines: [{ id: '9', description: 'Von khac', quantity: 1, costUnit: 10, sellUnit: 200000000 }],
    })
  );
  await expectAllow(
    'sales marks the quote sent after finance and the board',
    updateDoc(doc(staff, 'erp_quotes', 'q-issue'), { status: 'SENT' })
  );
  await expectDeny(
    'sales cannot keep the sent quote after changing the selling price',
    updateDoc(doc(staff, 'erp_quotes', 'q-issue'), { totalAmount: 210000000, subtotal: 210000000 })
  );
  await expectAllow(
    'sales drops the sent quote back to pending when the price changes',
    updateDoc(doc(staff, 'erp_quotes', 'q-issue'), {
      status: 'PENDING_APPROVAL',
      totalAmount: 210000000,
      subtotal: 210000000,
    })
  );
  await expectAllow(
    'sales reopens the approved price sheet after the price change',
    updateDoc(doc(staff, 'erp_approvals', 'apr-quote-q-issue'), {
      status: 'Chờ phê duyệt',
      financeConfirm: null,
      reworkCount: 2,
      amountVnd: 210000000,
      sellingTotal: 210000000,
      priceLines: [{ id: '1', description: 'RD', quantity: 1, costUnit: 10, sellUnit: 210000000 }],
    })
  );
  await expectDeny(
    'sales cannot send again until the new price is confirmed and approved',
    updateDoc(doc(staff, 'erp_quotes', 'q-issue'), { status: 'SENT', totalAmount: 210000000 })
  );

  await expectDeny(
    'MVN quote can no longer be created already sent (gate applies to every legal entity)',
    setDoc(doc(executive, 'erp_quotes', 'q-mvn-sent'), issuedQuote('q-mvn-sent', 1000, 'SENT', 'MVN'))
  );
  await expectDeny(
    'MSG quote can no longer be created already sent',
    setDoc(doc(executive, 'erp_quotes', 'q-msg-sent'), issuedQuote('q-msg-sent', 1000, 'SENT', 'MSG'))
  );
  await expectDeny(
    'a new quote without an opportunity is refused',
    setDoc(doc(staff, 'erp_quotes', 'q-no-opp'), (() => {
      const quote = issuedQuote('q-no-opp', 1000, 'PENDING_APPROVAL');
      delete (quote as { opportunityId?: string }).opportunityId;
      return quote;
    })())
  );
  await expectDeny(
    'a new quote on an opportunity still waiting for acceptance is refused',
    setDoc(doc(staff, 'erp_quotes', 'q-opp-wait'), { ...issuedQuote('q-opp-wait', 1000, 'PENDING_APPROVAL'), opportunityId: 'lead-wait' })
  );
  await expectDeny(
    'a new quote cannot point at a non-feasibility approval',
    setDoc(doc(staff, 'erp_quotes', 'q-opp-fake'), { ...issuedQuote('q-opp-fake', 1000, 'PENDING_APPROVAL'), opportunityId: 'lead-fake' })
  );
  // Lưu đồ bước III, chặn ở máy chủ: phiếu duyệt phải đúng cơ hội, cơ hội phải cùng khách với báo giá.
  await expectDeny(
    'a new quote cannot borrow an accepted opportunity of another customer',
    setDoc(doc(staff, 'erp_quotes', 'q-opp-other-cus'), { ...issuedQuote('q-opp-other-cus', 1000, 'PENDING_APPROVAL'), opportunityId: 'lead-cus-a', customerId: 'cus-b' })
  );
  await expectAllow(
    'a new quote on the accepted opportunity of the same customer',
    setDoc(doc(staff, 'erp_quotes', 'q-opp-cus-a'), { ...issuedQuote('q-opp-cus-a', 1000, 'PENDING_APPROVAL'), opportunityId: 'lead-cus-a', customerId: 'cus-a' })
  );
  await expectAllow(
    'a new quote may be typed as gia cong',
    setDoc(doc(staff, 'erp_quotes', 'q-type-gc'), { ...issuedQuote('q-type-gc', 1000, 'PENDING_APPROVAL'), opportunityId: 'lead-cus-a', customerId: 'cus-a', quoteType: 'GIA_CONG' })
  );
  await expectAllow(
    'a new quote may be typed as FTK',
    setDoc(doc(staff, 'erp_quotes', 'q-type-ftk'), { ...issuedQuote('q-type-ftk', 1000, 'PENDING_APPROVAL'), opportunityId: 'lead-cus-a', customerId: 'cus-a', quoteType: 'FTK' })
  );
  await expectAllow(
    'a new quote may keep the old technical type',
    setDoc(doc(staff, 'erp_quotes', 'q-type-kt'), { ...issuedQuote('q-type-kt', 1000, 'PENDING_APPROVAL'), opportunityId: 'lead-cus-a', customerId: 'cus-a', quoteType: 'KY_THUAT' })
  );
  await expectDeny(
    'a new quote cannot use an unknown quote type',
    setDoc(doc(staff, 'erp_quotes', 'q-type-bad'), { ...issuedQuote('q-type-bad', 1000, 'PENDING_APPROVAL'), opportunityId: 'lead-cus-a', customerId: 'cus-a', quoteType: 'KY_THUAT_MOI' })
  );
  await expectAllow(
    'an old quote without quoteType can still be edited',
    updateDoc(doc(staff, 'erp_quotes', 'q-opp-cus-a'), { subject: 'Sua bao gia cu khong loai' })
  );
  await expectAllow(
    'an old quote can receive a new quote type',
    updateDoc(doc(staff, 'erp_quotes', 'q-opp-cus-a'), { quoteType: 'GIA_CONG' })
  );
  await expectDeny(
    'an existing quote cannot be saved with an unknown quote type',
    updateDoc(doc(staff, 'erp_quotes', 'q-opp-cus-a'), { quoteType: 'NOPE' })
  );
  await expectDeny(
    'a new quote cannot use an approval whose id names another opportunity',
    setDoc(doc(staff, 'erp_quotes', 'q-opp-swap'), { ...issuedQuote('q-opp-swap', 1000, 'PENDING_APPROVAL'), opportunityId: 'lead-swap' })
  );
  await expectDeny(
    'an existing quote cannot be moved to an opportunity still waiting for acceptance',
    updateDoc(doc(staff, 'erp_quotes', 'q-opp-cus-a'), { opportunityId: 'lead-wait', customerId: '' })
  );
  await expectDeny(
    'an existing quote cannot be moved to another customer',
    updateDoc(doc(staff, 'erp_quotes', 'q-opp-cus-a'), { customerId: 'cus-b' })
  );
  await expectAllow(
    'an existing quote can still be edited when opportunity and customer stay the same',
    updateDoc(doc(staff, 'erp_quotes', 'q-opp-cus-a'), { subject: 'Sua tieu de' })
  );
  await expectAllow(
    'an existing quote may move to another accepted opportunity of the same customer',
    updateDoc(doc(staff, 'erp_quotes', 'q-opp-cus-a'), { opportunityId: 'lead-ok', customerId: '' })
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    // Báo giá cũ trên production không có cơ hội: vẫn sửa được (không bị cổng mới làm hỏng).
    await setDoc(doc(ctx.firestore(), 'erp_quotes', 'q-old-no-opp'), (() => {
      const quote = issuedQuote('q-old-no-opp', 1000, 'DRAFT');
      delete (quote as { opportunityId?: string }).opportunityId;
      return quote;
    })());
  });
  await expectAllow(
    'a legacy quote without an opportunity stays editable',
    updateDoc(doc(staff, 'erp_quotes', 'q-old-no-opp'), { subject: 'Sua bao gia cu' })
  );
  await expectAllow(
    'a legacy approved MIG quote with no price sheet can still be marked sent',
    setDoc(doc(claimAdmin, 'erp_quotes', 'q-legacy-approved'), issuedQuote('q-legacy-approved', 5000, 'APPROVED')).then(() =>
      updateDoc(doc(staff, 'erp_quotes', 'q-legacy-approved'), { status: 'SENT' })
    )
  );
  await expectDeny(
    'a legacy sent quote cannot change price while becoming a contract',
    updateDoc(doc(staff, 'erp_quotes', 'q-legacy-approved'), { status: 'CONVERTED', totalAmount: 1 })
  );
  await expectAllow(
    'a legacy sent MIG quote with no price sheet can become a contract',
    updateDoc(doc(staff, 'erp_quotes', 'q-legacy-approved'), { status: 'CONVERTED' })
  );

  await expectAllow(
    'sales prepares a quote under the department threshold',
    setDoc(doc(staff, 'erp_quotes', 'q-low-issue'), issuedQuote('q-low-issue', 1000000, 'PENDING_APPROVAL'))
  );
  await expectAllow(
    'sales files the under-threshold price sheet on the department route',
    setDoc(doc(staff, 'erp_approvals', 'apr-quote-q-low-issue'), issueSheet('apr-quote-q-low-issue', 1000000, 'TRUONG_PHONG_KD'))
  );
  await expectAllow(
    'finance confirms the under-threshold price',
    updateDoc(doc(chief, 'erp_approvals', 'apr-quote-q-low-issue'), {
      financeConfirm: { by: 'Ke toan truong', byUid: 'chief-1', at: '2026-12-02T02:00:00.000Z', note: '' },
      updatedAt: '2026-12-02T02:00:00.000Z',
    })
  );
  await expectAllow(
    'sales head approves the under-threshold price sheet',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-quote-q-low-issue'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Duoi nguong',
    })
  );
  await expectAllow(
    'sales sends the under-threshold quote after the department approval',
    updateDoc(doc(staff, 'erp_quotes', 'q-low-issue'), { status: 'APPROVED' })
  );
  // Lưu đồ III→IV: báo giá có tờ trình, hai bên đã ký, khách chấp thuận, Kinh doanh chuyển sang hợp đồng.
  // Trước đây nhánh báo giá cũ không tờ trình đứng trước làm phép ghi vượt trần 1000 biểu thức.
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const signature = (who: string) => ({
      signed: true, signerName: who, signerTitle: 'Giam doc', signedAt: '17/12/2026',
      signatureDataUrl: 'data:image/svg+xml;utf8,' + 'x'.repeat(4000), method: 'DRAW', hasRedSeal: who === 'B', ipOrDevice: 'test',
    });
    const fs = ctx.firestore();
    const base = (await getDoc(doc(fs, 'erp_quotes', 'q-low-issue'))).data() || {};
    const sheet = (await getDoc(doc(fs, 'erp_approvals', 'apr-quote-q-low-issue'))).data() || {};
    await setDoc(doc(fs, 'erp_approvals', 'apr-quote-q-conv'), { ...sheet, id: 'apr-quote-q-conv', sourceId: 'q-conv' });
    await setDoc(doc(fs, 'erp_quotes', 'q-conv'), {
      ...base, id: 'q-conv', code: 'q-conv',
      status: 'ACCEPTED', customerId: 'cust-ok', customerTaxId: '0101', customerAddress: 'Ha Noi', customerRep: 'Ong A',
      paymentTerms: 'Thanh toan 2 dot', deliveryTerms: 'Giao tai kho', warrantyTerms: '24 thang', subject: 'Bao gia',
      partyASignature: signature('A'), partyBSignature: signature('B'),
    });
  });
  await expectAllow(
    'sales converts an accepted, price-sheet-backed quote into a contract',
    updateDoc(doc(staff, 'erp_quotes', 'q-conv'), { status: 'CONVERTED', convertedContractId: 'ct-from-q-conv' })
  );
  await expectDeny(
    'sales cannot jump a pending MIG quote to accepted and skip the price sheet',
    updateDoc(doc(staff, 'erp_quotes', 'q-issue'), { status: 'ACCEPTED' })
  );
  await expectDeny(
    'sales cannot jump a pending MIG quote to converted and skip the price sheet',
    updateDoc(doc(staff, 'erp_quotes', 'q-issue'), { status: 'CONVERTED' })
  );
  await expectDeny(
    'sales cannot create a MIG quote that is already accepted',
    setDoc(doc(staff, 'erp_quotes', 'q-born-accepted'), issuedQuote('q-born-accepted', 1000, 'ACCEPTED'))
  );
  await expectDeny(
    'sales cannot expire a pending MIG quote without the price sheet',
    updateDoc(doc(staff, 'erp_quotes', 'q-issue'), { status: 'EXPIRED' })
  );
  await expectDeny(
    'sales cannot mark a pending MIG quote approved without the price sheet',
    updateDoc(doc(staff, 'erp_quotes', 'q-issue'), { status: 'APPROVED' })
  );
  await expectDeny(
    'sales cannot create a MIG quote that is already converted',
    setDoc(doc(staff, 'erp_quotes', 'q-born-converted'), issuedQuote('q-born-converted', 1000, 'CONVERTED'))
  );
  await expectDeny(
    'sales cannot create a MIG quote that is already expired',
    setDoc(doc(staff, 'erp_quotes', 'q-born-expired'), issuedQuote('q-born-expired', 1000, 'EXPIRED'))
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const setup = ctx.firestore();
    await setDoc(doc(setup, 'erp_quotes', 'q-old-expired'), issuedQuote('q-old-expired', 4000, 'EXPIRED'));
    await setDoc(doc(setup, 'erp_quotes', 'q-old-accepted'), issuedQuote('q-old-accepted', 4000, 'ACCEPTED'));
    await setDoc(doc(setup, 'erp_quotes', 'q-legacy-open'), issuedQuote('q-legacy-open', 4000, 'APPROVED'));
    await setDoc(doc(setup, 'erp_quotes', 'q-legacy-flip'), issuedQuote('q-legacy-flip', 5000, 'SENT'));
    await setDoc(doc(setup, 'erp_users', 'mvn-close'), {
      id: 'mvn-close',
      fullName: 'Kinh doanh MVN',
      email: 'kd.mvn@mig.com.vn',
      departmentCode: 'PHONG_KINH_DOANH',
      role: 'STAFF',
      roleCode: 'STAFF',
      entity: 'MVN',
      accountKind: 'STAFF',
      status: 'ACTIVE',
    });
    await setDoc(doc(setup, 'erp_quotes', 'q-mismatch'), issuedQuote('q-mismatch', 5000, 'SENT'));
    await setDoc(doc(setup, 'erp_quotes', 'q-no-sheet'), issuedQuote('q-no-sheet', 3000, 'PENDING_APPROVAL'));
    const mismatch = issueSheet('apr-quote-q-mismatch', 9999, 'BAN_TONG_GIAM_DOC');
    await setDoc(doc(setup, 'erp_approvals', 'apr-quote-q-mismatch'), {
      ...mismatch,
      status: 'Đã phê duyệt',
      financeConfirm: { by: 'Ke toan truong', byUid: 'chief-1', at: '2026-12-02T00:00:00.000Z', note: '' },
    });
    await setDoc(doc(setup, 'erp_users', 'tckt-all'), {
      id: 'tckt-all',
      fullName: 'TCKT lien phap nhan',
      email: 'tckt.all@mig.com.vn',
      departmentCode: 'PHONG_TAI_CHINH_KE_TOAN',
      role: 'STAFF',
      entity: 'ALL',
      accountKind: 'STAFF',
      status: 'ACTIVE',
    });
  });
  await expectDeny(
    'an already expired quote cannot become approved without a sheet',
    updateDoc(doc(staff, 'erp_quotes', 'q-old-expired'), { status: 'APPROVED' })
  );
  await expectDeny(
    'an already expired quote cannot become sent without a sheet',
    updateDoc(doc(staff, 'erp_quotes', 'q-old-expired'), { status: 'SENT' })
  );
  await expectDeny(
    'an expired quote cannot keep EXPIRED after the selling price changes',
    updateDoc(doc(staff, 'erp_quotes', 'q-old-expired'), { totalAmount: 5000, subtotal: 5000 })
  );
  await expectDeny(
    'an accepted quote cannot become sent without a sheet',
    updateDoc(doc(staff, 'erp_quotes', 'q-old-accepted'), { status: 'SENT' })
  );
  await expectAllow(
    'a legacy accepted MIG quote with no price sheet can expire',
    updateDoc(doc(staff, 'erp_quotes', 'q-old-accepted'), { status: 'EXPIRED' })
  );
  await expectAllow(
    'a legacy approved MIG quote with no price sheet can become a contract',
    updateDoc(doc(staff, 'erp_quotes', 'q-legacy-open'), { status: 'CONVERTED' })
  );
  const mvnClose = testEnv.authenticatedContext('mvn-close', {
    email: 'kd.mvn@mig.com.vn',
    email_verified: true,
  }).firestore();
  await expectDeny(
    'MVN staff cannot convert a legacy MIG quote',
    updateDoc(doc(mvnClose, 'erp_quotes', 'q-legacy-flip'), { status: 'CONVERTED' })
  );
  await expectDeny(
    'legacy close cannot flip entity and change the price',
    updateDoc(doc(staff, 'erp_quotes', 'q-legacy-flip'), { status: 'CONVERTED', entity: 'MVN', totalAmount: 1 })
  );
  await expectDeny(
    'legacy close cannot change the party B seal',
    updateDoc(doc(staff, 'erp_quotes', 'q-legacy-flip'), {
      status: 'CONVERTED',
      partyBSignature: { signed: true, signerName: 'X' },
    })
  );
  await expectAllow(
    'a legacy sent MIG quote can still convert after those blocked writes',
    updateDoc(doc(staff, 'erp_quotes', 'q-legacy-flip'), { status: 'CONVERTED' })
  );
  await expectDeny(
    'a sent quote cannot convert when its price sheet does not match',
    updateDoc(doc(staff, 'erp_quotes', 'q-mismatch'), { status: 'CONVERTED' })
  );
  const tcktAll = testEnv.authenticatedContext('tckt-all', {
    email: 'tckt.all@mig.com.vn',
    email_verified: true,
  }).firestore();
  await expectDeny(
    'finance cannot reject a MIG quote that has no pending price sheet',
    updateDoc(doc(tcktAll, 'erp_quotes', 'q-no-sheet'), { status: 'REJECTED', updatedAt: '2026-12-02T03:00:00.000Z' })
  );
  await expectDeny(
    'finance cannot reject a MIG quote whose price sheet is already approved',
    updateDoc(doc(tcktAll, 'erp_quotes', 'q-low-issue'), { status: 'REJECTED', updatedAt: '2026-12-02T03:00:00.000Z' })
  );
  await expectAllow(
    'finance with entity ALL can return a pending MIG quote',
    updateDoc(doc(tcktAll, 'erp_quotes', 'q-issue'), { status: 'REJECTED', updatedAt: '2026-12-02T03:00:00.000Z' })
  );
  // Danh bạ nhà cung cấp (bước II): nhân sự nội bộ đọc, ghi; khách vãng lai không đọc được.
  await expectAllow(
    'sales adds a supplier to the directory',
    setDoc(doc(staff, 'erp_suppliers', 'sup-1'), {
      id: 'sup-1',
      name: 'Linh kien ABC',
      items: 'IC, tu dien',
      contact: 'Anh B 0900',
      entity: 'MIG',
    })
  );
  await expectAllow('sales reads the supplier', getDoc(doc(staff, 'erp_suppliers', 'sup-1')));
  await expectDeny('guest cannot read suppliers', getDoc(doc(guest, 'erp_suppliers', 'sup-1')));
  await expectDeny(
    'supplier id must match the document',
    setDoc(doc(staff, 'erp_suppliers', 'sup-2'), { id: 'sup-x', name: 'Sai ma' })
  );
  await expectDeny('guest cannot add a supplier', setDoc(doc(guest, 'erp_suppliers', 'sup-3'), { id: 'sup-3', name: 'Khach' }));
  await expectDeny('sales cannot delete a supplier', deleteDoc(doc(staff, 'erp_suppliers', 'sup-1')));

  // Cổng duyệt giá trước khi gửi khách áp cho cả MVN và MSG (Ban TGĐ duyệt mọi đơn).
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_approvals', 'apr-feas-lead-mvn'), {
      id: 'apr-feas-lead-mvn',
      title: 'Duyet nhan lam don MVN',
      kind: 'FEASIBILITY',
      status: 'Đã phê duyệt',
      sourceType: 'erp_leads',
      sourceId: 'lead-mvn',
      entity: 'MVN',
    });
    await setDoc(doc(ctx.firestore(), 'erp_leads', 'lead-mvn'), { id: 'lead-mvn', entity: 'MVN' });
  });
  const mvnQuote = { ...issuedQuote('q-mvn-gate', 1000, 'PENDING_APPROVAL', 'MVN'), opportunityId: 'lead-mvn' };
  await expectAllow(
    'MVN sales prepares a quote on an accepted opportunity',
    setDoc(doc(mvnClose, 'erp_quotes', 'q-mvn-gate'), mvnQuote)
  );
  await expectDeny(
    'MVN sales cannot send the quote before the price sheet is approved',
    updateDoc(doc(mvnClose, 'erp_quotes', 'q-mvn-gate'), { status: 'SENT' })
  );
  const mvnSheet = {
    ...issueSheet('apr-quote-q-mvn-gate', 1000, 'TRUONG_PHONG_KD'),
    entity: 'MVN',
    requesterUid: 'mvn-close',
    createdByUid: 'mvn-close',
  };
  await expectAllow(
    'MVN sales files the price sheet',
    setDoc(doc(mvnClose, 'erp_approvals', 'apr-quote-q-mvn-gate'), mvnSheet)
  );
  await expectAllow(
    'finance returns the MVN price sheet to sales',
    updateDoc(doc(tcktAll, 'erp_approvals', 'apr-quote-q-mvn-gate'), {
      status: 'Từ chối',
      rejectReason: 'Bien thap',
      decisionComment: 'Bien thap',
      updatedAt: '2026-12-03T00:00:00.000Z',
    })
  );
  await expectAllow(
    'MVN sales resubmits the returned price sheet',
    updateDoc(doc(mvnClose, 'erp_approvals', 'apr-quote-q-mvn-gate'), {
      status: 'Chờ phê duyệt',
      reworkCount: 1,
      financeConfirm: null,
    })
  );
  await expectAllow(
    'finance confirms the MVN selling price',
    updateDoc(doc(tcktAll, 'erp_approvals', 'apr-quote-q-mvn-gate'), {
      financeConfirm: { by: 'TCKT', byUid: 'tckt-all', at: '2026-12-03T01:00:00.000Z', note: 'Dat' },
      updatedAt: '2026-12-03T01:00:00.000Z',
    })
  );
  await expectDeny(
    'MVN sales still cannot send before the board approves',
    updateDoc(doc(mvnClose, 'erp_quotes', 'q-mvn-gate'), { status: 'SENT' })
  );
  await expectAllow(
    'board approves the MVN price',
    updateDoc(doc(executive, 'erp_approvals', 'apr-quote-q-mvn-gate'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Dong y',
    })
  );
  await expectAllow(
    'MVN sales sends the quote after finance and the board',
    updateDoc(doc(mvnClose, 'erp_quotes', 'q-mvn-gate'), { status: 'SENT' })
  );
  // Bước III, nhánh khách không đồng ý giá: ghi đề nghị của khách, giữ giá thì gửi lại, đổi giá thì trình lại.
  const round1 = { round: 1, requestedAt: '2026-12-04T00:00:00.000Z', requestedBy: 'KD MVN', customerRequest: 'Giam 5%', previousTotal: 1000 };
  await expectAllow(
    'sales records the customer asking for a price change',
    updateDoc(doc(mvnClose, 'erp_quotes', 'q-mvn-gate'), { status: 'NEGOTIATING', negotiationRounds: [round1] })
  );
  await expectDeny(
    'the customer request cannot change the price while keeping the quote sent',
    updateDoc(doc(mvnClose, 'erp_quotes', 'q-mvn-gate'), { status: 'SENT', totalAmount: 950, subtotal: 950 })
  );
  await expectAllow(
    'customer keeps the approved price: sales sends the same quote again',
    updateDoc(doc(mvnClose, 'erp_quotes', 'q-mvn-gate'), { status: 'SENT' })
  );
  await expectAllow(
    'customer asks again',
    updateDoc(doc(mvnClose, 'erp_quotes', 'q-mvn-gate'), {
      status: 'NEGOTIATING',
      negotiationRounds: [round1, { ...round1, round: 2, customerRequest: 'Giam 3%' }],
    })
  );
  await expectAllow(
    'sales lowers the price: the quote goes back to pending',
    updateDoc(doc(mvnClose, 'erp_quotes', 'q-mvn-gate'), { status: 'PENDING_APPROVAL', totalAmount: 970, subtotal: 970 })
  );
  await expectAllow(
    'sales reopens the approved MVN price sheet with the new price',
    updateDoc(doc(mvnClose, 'erp_approvals', 'apr-quote-q-mvn-gate'), {
      status: 'Chờ phê duyệt',
      financeConfirm: null,
      reworkCount: 2,
      amountVnd: 970,
      sellingTotal: 970,
      priceLines: [{ id: '1', description: 'Hang', quantity: 1, costUnit: 10, sellUnit: 970 }],
    })
  );
  await expectDeny(
    'the lowered price cannot go out before finance and the board approve again',
    updateDoc(doc(mvnClose, 'erp_quotes', 'q-mvn-gate'), { status: 'SENT' })
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const setup = ctx.firestore();
    await setDoc(doc(setup, 'erp_quotes', 'q-msg-draft'), { ...issuedQuote('q-msg-draft', 2000, 'DRAFT', 'MSG'), opportunityId: 'lead-ok' });
    await setDoc(doc(setup, 'erp_signing_tokens', 'tok-msg-draft-0000000000000001'), {
      id: 'tok-msg-draft-0000000000000001',
      token: 'tok-msg-draft-0000000000000001',
      docId: 'q-msg-draft',
      docType: 'quote',
      status: 'ACTIVE',
      payload: { id: 'q-msg-draft', customerName: 'Khach gia' },
    });
  });
  await expectDeny(
    'guest cannot open the signing link of an MSG quote that was never sent',
    getDoc(doc(guest, 'erp_signing_tokens', 'tok-msg-draft-0000000000000001'))
  );

  await expectDeny(
    'admin cannot mark a quote sent on update without a price sheet',
    updateDoc(doc(claimAdmin, 'erp_quotes', 'q-issue'), { status: 'SENT' })
  );
  await expectDeny(
    'an approved quote cannot keep that status after the cost changes',
    updateDoc(doc(staff, 'erp_quotes', 'q-low-issue'), { costTotal: 999, marginPercent: 1 })
  );
  await expectDeny(
    'a sent legacy quote cannot keep SENT after cost lines change',
    updateDoc(doc(staff, 'erp_quotes', 'q-legacy-approved'), {
      costTotal: 50,
      marginPercent: 99,
      costLines: [{ id: '1', quantity: 1, costUnit: 50, sellUnit: 5000, description: 'Von' }],
    })
  );
  await expectAllow(
    'sales returns the approved quote to pending before editing cost',
    updateDoc(doc(staff, 'erp_quotes', 'q-low-issue'), { status: 'PENDING_APPROVAL', costTotal: 999 })
  );
  await expectDeny(
    'sales cannot reissue after changing cost on the old confirmed sheet',
    updateDoc(doc(staff, 'erp_quotes', 'q-low-issue'), { status: 'ACCEPTED' })
  );
  await expectAllow(
    'sales prepares a quote the customer must not accept early',
    setDoc(doc(staff, 'erp_quotes', 'q-hop'), issuedQuote('q-hop', 3000, 'PENDING_APPROVAL'))
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_signing_secrets', 'q-hop'), {
      id: 'q-hop',
      docId: 'q-hop',
      docType: 'quote',
      token: TOKEN,
      status: 'ACTIVE',
    });
  });
  const hopSig = { signed: true, signerName: 'Khach' };
  await expectAllow(
    'customer files a signature proof for a quote that is still pending',
    setDoc(doc(guest, 'erp_party_a_proofs', 'q-hop'), {
      token: TOKEN,
      docId: 'q-hop',
      partyASignature: hopSig,
      status: 'ACCEPTED',
      updatedAt: 'now',
    })
  );
  await expectDeny(
    'the customer cannot turn an accepted quote into a sent quote',
    updateDoc(doc(guest, 'erp_quotes', 'q-1'), {
      partyASignature,
      status: 'SENT',
      updatedAt: 'now',
    })
  );
  await expectDeny(
    'the customer cannot accept a MIG quote that was never sent',
    updateDoc(doc(guest, 'erp_quotes', 'q-hop'), {
      partyASignature: hopSig,
      status: 'ACCEPTED',
      updatedAt: 'now',
    })
  );

  // Lưu đồ V10.03 bước IV: hợp đồng do Ban TGĐ duyệt; Kế toán không duyệt thay.
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_approvals', 'apr-contract-ct-flow'), {
      id: 'apr-contract-ct-flow',
      title: 'Trinh duyet hop dong',
      dept: 'Kinh doanh',
      requester: 'Nhan vien',
      requesterUid: 'staff-1',
      entity: 'MIG',
      status: 'Chờ phê duyệt',
      createdAt: '30/11/2026',
      sourceType: 'erp_contracts',
      sourceId: 'ct-flow',
      moduleCode: 'KD06',
    });
  });
  await expectDeny(
    'finance cannot reroute a contract approval to a type finance may decide',
    updateDoc(doc(chief, 'erp_approvals', 'apr-contract-ct-flow'), { sourceType: 'erp_tasks', moduleCode: '19_CONG_VIEC_PHE_DUYET' })
  );
  await expectDeny(
    'a plain approval cannot be turned into a sales price sheet with a forged finance confirmation',
    updateDoc(doc(chief, 'erp_approvals', 'apr-contract-ct-flow'), {
      kind: 'PRICE_SHEET',
      financeConfirm: { by: 'Ke toan truong', byUid: 'chief-1', at: '2026-11-30T01:00:00.000Z', note: '' },
    })
  );
  await expectDeny(
    'a plain approval cannot change its kind',
    updateDoc(doc(staff, 'erp_approvals', 'apr-contract-ct-flow'), { kind: 'FEASIBILITY' })
  );
  await expectDeny(
    'finance cannot create a contract that is already approved',
    setDoc(doc(chief, 'erp_contracts', 'ct-born-approved'), {
      id: 'ct-born-approved', code: 'HD-X', customerName: 'Khach', entity: 'MIG', status: 'pending',
      approvalStatus: 'APPROVED', subtotal: 0, taxAmount: 0, totalValue: 0, paidAmount: 0, remainingAmount: 0,
    })
  );
  await expectAllow(
    'the same contract may be created while pending',
    setDoc(doc(chief, 'erp_contracts', 'ct-born-approved'), {
      id: 'ct-born-approved', code: 'HD-X', customerName: 'Khach', entity: 'MIG', status: 'pending',
      approvalStatus: 'PENDING', subtotal: 0, taxAmount: 0, totalValue: 0, paidAmount: 0, remainingAmount: 0,
    })
  );
  await expectDeny(
    'finance cannot mark a contract approved directly',
    updateDoc(doc(chief, 'erp_contracts', 'ct-1'), { approvalStatus: 'APPROVED' })
  );
  await expectDeny(
    'finance cannot approve a contract approval',
    updateDoc(doc(chief, 'erp_approvals', 'apr-contract-ct-flow'), { status: 'Đã phê duyệt' })
  );
  await expectAllow(
    'the board approves a contract approval',
    updateDoc(doc(executive, 'erp_approvals', 'apr-contract-ct-flow'), { status: 'Đã phê duyệt' })
  );

  await expectAllow(
    'sales files a gate that will be returned',
    setDoc(doc(staff, 'erp_approvals', 'apr-rework'), { ...lowFeas, id: 'apr-rework' })
  );
  await expectDeny(
    'sales head cannot return a board-routed feasibility',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-rework'), {
      status: 'Từ chối',
      decisionComment: 'Thieu spec',
      rejectReason: 'Thieu spec',
    })
  );
  await expectAllow(
    'board returns a MIG feasibility with a comment',
    updateDoc(doc(executive, 'erp_approvals', 'apr-rework'), {
      status: 'Từ chối',
      decisionComment: 'Thieu spec',
      rejectReason: 'Thieu spec',
    })
  );
  await expectDeny(
    'another salesperson cannot resubmit',
    updateDoc(doc(salesProfile, 'erp_approvals', 'apr-rework'), {
      status: 'Chờ phê duyệt',
      reworkCount: 1,
      brief: 'Sua ho',
    })
  );
  await expectAllow(
    'requester edits and resubmits the returned gate',
    updateDoc(doc(staff, 'erp_approvals', 'apr-rework'), {
      status: 'Chờ phê duyệt',
      reworkCount: 1,
      brief: 'Da bo sung spec',
      dueAt: '2026-12-08T00:00:00.000Z',
    })
  );

  await expectDeny('sales head cannot read an MVN gate', getDoc(doc(salesHead, 'erp_approvals', 'apr-mvn-low')));
  await expectDeny(
    'MIG sales head cannot decide an MVN gate',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-mvn-low'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Sai phap nhan',
    })
  );
  await expectDeny(
    'MVN production head cannot approve a feasibility gate',
    updateDoc(doc(mesMvn, 'erp_approvals', 'apr-mvn-low'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Khong dung phong',
    })
  );
  await expectAllow(
    'MVN KH-SX-KD head approves an MVN department feasibility',
    updateDoc(doc(mvnHead, 'erp_approvals', 'apr-mvn-low'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Nhan don gia cong',
    })
  );

  const setting = {
    id: 'sales-approval-MIG',
    entity: 'MIG',
    kind: 'SALES_APPROVAL',
    amountThresholdVnd: 150000000,
    slaWorkingDays: 2,
    updatedAt: '2026-11-04T00:00:00.000Z',
  };
  await expectDeny('sales staff cannot write the approval threshold', setDoc(doc(staff, 'erp_settings', 'sales-approval-MIG'), setting));
  await expectDeny(
    'sales head cannot write the approval threshold',
    setDoc(doc(salesHead, 'erp_settings', 'sales-approval-MIG'), setting)
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const setup = ctx.firestore();
    await setDoc(doc(setup, 'erp_settings', 'sales-approval-MVN'), {
      id: 'sales-approval-MVN',
      entity: 'MVN',
      kind: 'SALES_APPROVAL',
      amountThresholdVnd: 0,
      slaWorkingDays: 2
    });
    await setDoc(doc(setup, 'erp_leads', 'lead-dangling'), {
      id: 'lead-dangling',
      companyName: 'Khach treo',
      contactPerson: 'An',
      phone: '0901',
      email: 'a@khach.vn',
      estimatedValue: 1000000,
      entity: 'MIG',
      feasibilityStatus: 'PENDING',
      feasibilityApprovalId: 'apr-feas-lead-dangling'
    });
  });
  await expectDeny(
    'MVN feasibility with a production threshold of 0 cannot use the department route',
    setDoc(doc(mvnSales, 'erp_approvals', 'apr-mvn-zero-dept'), {
      ...lowFeas,
      id: 'apr-mvn-zero-dept',
      entity: 'MVN',
      amountVnd: 1000,
      routeTo: 'TRUONG_PHONG_KD',
      orderType: 'GIA_CONG_MOI',
      requesterUid: 'mvn-kd',
      createdByUid: 'mvn-kd'
    })
  );
  await expectAllow(
    'MVN feasibility with a production threshold of 0 goes to the board',
    setDoc(doc(mvnSales, 'erp_approvals', 'apr-mvn-zero-board'), {
      ...lowFeas,
      id: 'apr-mvn-zero-board',
      entity: 'MVN',
      amountVnd: 1000,
      routeTo: 'BAN_TONG_GIAM_DOC',
      orderType: 'GIA_CONG_MOI',
      requesterUid: 'mvn-kd',
      createdByUid: 'mvn-kd'
    })
  );
  const resubmit = writeBatch(staff);
  resubmit.set(doc(staff, 'erp_approvals', 'apr-feas-lead-dangling'), {
    ...lowFeas,
    id: 'apr-feas-lead-dangling',
    sourceId: 'lead-dangling'
  });
  resubmit.update(doc(staff, 'erp_leads', 'lead-dangling'), {
    feasibilityStatus: 'PENDING',
    feasibilityApprovalId: 'apr-feas-lead-dangling',
    estimatedValue: 1000000,
    orderType: 'SAN_PHAM_MOI',
    updatedAt: '2026-12-02T00:00:00.000Z'
  });
  await expectAllow(
    'a pending lead whose feasibility ticket is missing can be resubmitted in one batch',
    resubmit.commit()
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await deleteDoc(doc(ctx.firestore(), 'erp_settings', 'sales-approval-MVN'));
  });
  await expectAllow('board writes the MIG threshold', setDoc(doc(executive, 'erp_settings', 'sales-approval-MIG'), setting));
  await expectAllow(
    'admin writes the MVN threshold',
    setDoc(doc(claimAdmin, 'erp_settings', 'sales-approval-MVN'), {
      ...setting,
      id: 'sales-approval-MVN',
      entity: 'MVN',
    })
  );
  await expectDeny(
    'board cannot put an MVN threshold on the MIG document',
    updateDoc(doc(executive, 'erp_settings', 'sales-approval-MIG'), { entity: 'MVN' })
  );
  await expectAllow(
    'sales head reads the threshold of their entity',
    getDocs(query(collection(salesHead, 'erp_settings'), where('entity', '==', 'MIG'), limit(5)))
  );

  const plan = {
    id: 'plan-mig-1',
    contractId: 'ct-plan-ok',
    code: 'KH-001',
    title: 'Ke hoach thuc hien',
    entity: 'MIG',
    planKind: 'THUC_HIEN',
    status: 'PENDING',
    requesterUid: 'staff-1',
    routeTo: 'TRUONG_PHONG_KD',
    amountVnd: 1000,
    milestones: [{ id: '1', title: 'Giao hang', owner: 'KD', startDate: '2026-11-05', dueDate: '2026-11-20' }],
  };
  await expectDeny(
    'sales cannot approve their own plan on create',
    setDoc(doc(staff, 'erp_execution_plans', 'plan-self'), { ...plan, id: 'plan-self', status: 'APPROVED' })
  );
  await expectAllow('sales submits an execution plan', setDoc(doc(staff, 'erp_execution_plans', 'plan-mig-1'), plan));
  await expectDeny(
    'sales cannot submit a plan before the board approves the contract',
    setDoc(doc(staff, 'erp_execution_plans', 'plan-ct-wait'), { ...plan, id: 'plan-ct-wait', contractId: 'ct-plan-wait' })
  );
  await expectDeny(
    'sales cannot submit a plan without a contract',
    setDoc(doc(staff, 'erp_execution_plans', 'plan-no-ct'), { ...plan, id: 'plan-no-ct', contractId: '' })
  );
  await expectAllow(
    'sales may keep a draft plan while the contract waits for the board',
    setDoc(doc(staff, 'erp_execution_plans', 'plan-ct-wait'), { ...plan, id: 'plan-ct-wait', contractId: 'ct-plan-wait', status: 'DRAFT' })
  );
  await expectDeny(
    'sales cannot move the draft to pending while the contract waits',
    updateDoc(doc(staff, 'erp_execution_plans', 'plan-ct-wait'), { status: 'PENDING' })
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_execution_plans', 'plan-ct-old'), {
      ...plan,
      id: 'plan-ct-old',
      contractId: 'ct-plan-wait',
    });
  });
  await expectDeny(
    'sales head cannot approve a pending plan whose contract is not board approved',
    updateDoc(doc(salesHead, 'erp_execution_plans', 'plan-ct-old'), { status: 'APPROVED' })
  );
  await expectAllow(
    'sales head may still return that plan',
    updateDoc(doc(salesHead, 'erp_execution_plans', 'plan-ct-old'), { status: 'REJECTED', rejectReason: 'Cho duyet hop dong' })
  );
  await expectDeny(
    'sales cannot mark the plan approved',
    updateDoc(doc(staff, 'erp_execution_plans', 'plan-mig-1'), { status: 'APPROVED' })
  );
  await expectAllow(
    'sales head approves the execution plan',
    updateDoc(doc(salesHead, 'erp_execution_plans', 'plan-mig-1'), { status: 'APPROVED' })
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_execution_plans', 'plan-mvn-1'), {
      ...plan,
      id: 'plan-mvn-1',
      entity: 'MVN',
      planKind: 'SAN_XUAT',
      status: 'PENDING',
      requesterUid: 'mvn-sale',
    });
  });
  await expectDeny('MIG staff cannot read an MVN production plan', getDoc(doc(staff, 'erp_execution_plans', 'plan-mvn-1')));
  await expectAllow('MVN planning head reads the production plan', getDoc(doc(mesMvn, 'erp_execution_plans', 'plan-mvn-1')));
  await expectAllow(
    'MVN production head still approves a department production plan',
    updateDoc(doc(mesMvn, 'erp_execution_plans', 'plan-mvn-1'), { status: 'APPROVED' })
  );
  await expectDeny(
    'cannot reject a plan that is already approved',
    updateDoc(doc(salesHead, 'erp_execution_plans', 'plan-mig-1'), {
      status: 'REJECTED',
      rejectReason: 'Doi y',
    })
  );
  await expectAllow(
    'sales saves a draft plan',
    setDoc(doc(staff, 'erp_execution_plans', 'plan-draft'), {
      ...plan,
      id: 'plan-draft',
      status: 'DRAFT',
      milestones: [],
    })
  );
  await expectDeny(
    'sales head cannot approve a draft plan',
    updateDoc(doc(salesHead, 'erp_execution_plans', 'plan-draft'), { status: 'APPROVED' })
  );
  await expectDeny(
    'pending plan at the threshold cannot use the department route',
    setDoc(doc(staff, 'erp_execution_plans', 'plan-bad-route'), {
      ...plan,
      id: 'plan-bad-route',
      amountVnd: 200000000,
      routeTo: 'TRUONG_PHONG_KD',
    })
  );
  await expectDeny(
    'pending plan rejects a zero amount',
    setDoc(doc(staff, 'erp_execution_plans', 'plan-zero'), { ...plan, id: 'plan-zero', amountVnd: 0 })
  );
  await expectAllow(
    'board covers a department-routed plan',
    setDoc(doc(staff, 'erp_execution_plans', 'plan-cover'), { ...plan, id: 'plan-cover' }).then(() =>
      updateDoc(doc(executive, 'erp_execution_plans', 'plan-cover'), { status: 'APPROVED' })
    )
  );

  // Lưu đồ bước IV → V, chặn ở máy chủ: tờ trình kế hoạch (erp_approvals EXECUTION_PLAN) chỉ trình / duyệt
  // khi Ban TGĐ đã duyệt hợp đồng của kế hoạch.
  const planSheet = {
    id: 'apr-plan-plan-mig-1',
    title: 'Ke hoach thuc hien HD',
    status: 'Chờ phê duyệt',
    entity: 'MIG',
    kind: 'EXECUTION_PLAN',
    routeTo: 'TRUONG_PHONG_KD',
    amountVnd: 1000,
    requesterUid: 'staff-1',
    createdByUid: 'staff-1',
    dueAt: '2026-12-01T00:00:00.000Z',
    dept: 'Kinh doanh',
    requester: 'Nhan vien',
    moduleCode: 'KD07',
    sourceType: 'erp_execution_plans',
    sourceId: 'plan-mig-1',
    milestones: plan.milestones,
  };
  await expectDeny(
    'sales cannot file a plan sheet while the contract waits for the board',
    setDoc(doc(staff, 'erp_approvals', 'apr-plan-plan-ct-wait'), { ...planSheet, id: 'apr-plan-plan-ct-wait', sourceId: 'plan-ct-wait' })
  );
  await expectDeny(
    'sales cannot file a plan sheet for a plan that does not exist',
    setDoc(doc(staff, 'erp_approvals', 'apr-plan-plan-none'), { ...planSheet, id: 'apr-plan-plan-none', sourceId: 'plan-none' })
  );
  await expectAllow(
    'sales files a plan sheet once the board approved the contract',
    setDoc(doc(staff, 'erp_approvals', 'apr-plan-plan-mig-1'), planSheet)
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    // Tờ trình cũ (trước cổng này) của kế hoạch có hợp đồng chưa được Ban TGĐ duyệt.
    await setDoc(doc(ctx.firestore(), 'erp_approvals', 'apr-plan-plan-ct-old'), { ...planSheet, id: 'apr-plan-plan-ct-old', sourceId: 'plan-ct-old' });
  });
  await expectDeny(
    'sales head cannot approve a plan sheet whose contract is not board approved',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-plan-plan-ct-old'), { status: 'Đã phê duyệt', decisionComment: 'Dong y' })
  );
  await expectAllow(
    'sales head may still return that plan sheet',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-plan-plan-ct-old'), {
      status: 'Từ chối', decisionComment: 'Cho duyet hop dong', rejectReason: 'Cho duyet hop dong'
    })
  );
  await expectAllow(
    'sales head approves a plan sheet whose contract is board approved',
    updateDoc(doc(salesHead, 'erp_approvals', 'apr-plan-plan-mig-1'), { status: 'Đã phê duyệt', decisionComment: 'Dong y' })
  );

  const price150 = {
    ...lowFeas,
    kind: 'PRICE_SHEET',
    amountVnd: 149000000,
    sellingTotal: 140000000,
    routeTo: 'TRUONG_PHONG_KD',
    priceLines: [{ id: '1', description: 'Linh kien', quantity: 1, costUnit: 80000000, sellUnit: 140000000 }],
  };
  await expectAllow(
    'uid-keyed board covers a department-routed price sheet',
    setDoc(doc(staff, 'erp_approvals', 'apr-price-uid'), { ...price150, id: 'apr-price-uid', createdByUid: 'staff-1' })
      .then(() =>
        updateDoc(doc(chief, 'erp_approvals', 'apr-price-uid'), {
          financeConfirm: { by: 'Ke toan truong', byUid: 'chief-1', at: '2026-11-30T01:00:00.000Z', note: '' },
        })
      )
      .then(() =>
        updateDoc(doc(executive, 'erp_approvals', 'apr-price-uid'), {
          status: 'Đã phê duyệt',
          decisionComment: 'Duyet thay gia',
        })
      )
  );

  const boardMail = testEnv.authenticatedContext('board-mail', {
    email: 'minh.board@mig.com.vn',
    email_verified: true,
  }).firestore();
  const salesMail = testEnv.authenticatedContext('sales-mail', {
    email: 'truong.mail@mig.com.vn',
    email_verified: true,
  }).firestore();
  const khMail = testEnv.authenticatedContext('kh-mail', {
    email: 'tp.mail@meritronics.vn',
    email_verified: true,
  }).firestore();
  const mesMail = testEnv.authenticatedContext('mes-mail', {
    email: 'khsx.mail@meritronics.vn',
    email_verified: true,
  }).firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const setup = ctx.firestore();
    await setDoc(doc(setup, 'erp_users', 'usr-board-mail'), {
      id: 'usr-board-mail',
      fullName: 'Ban TGĐ email',
      email: 'minh.board@mig.com.vn',
      departmentCode: 'BAN_TONG_GIAM_DOC',
      role: 'DEPT_HEAD',
      entity: 'ALL',
      status: 'ACTIVE',
    });
    await setDoc(doc(setup, 'erp_user_by_email', 'minh.board@mig.com.vn'), {
      profileId: 'usr-board-mail',
      email: 'minh.board@mig.com.vn',
    });
    await setDoc(doc(setup, 'erp_users', 'usr-sales-mail'), {
      id: 'usr-sales-mail',
      fullName: 'Truong KD email',
      email: 'truong.mail@mig.com.vn',
      departmentCode: 'PHONG_KINH_DOANH',
      role: 'DEPT_HEAD',
      entity: 'MIG',
      status: 'ACTIVE',
    });
    await setDoc(doc(setup, 'erp_user_by_email', 'truong.mail@mig.com.vn'), {
      profileId: 'usr-sales-mail',
      email: 'truong.mail@mig.com.vn',
    });
    await setDoc(doc(setup, 'erp_users', 'usr-mes-mail'), {
      id: 'usr-mes-mail',
      fullName: 'Khoi san xuat email',
      email: 'khsx.mail@meritronics.vn',
      departmentCode: 'KHOI_SAN_XUAT_MES',
      role: 'DEPT_HEAD',
      entity: 'MVN',
      status: 'ACTIVE',
    });
    await setDoc(doc(setup, 'erp_users', 'usr-kh-mail'), {
      id: 'usr-kh-mail',
      fullName: 'Truong phong KH-SX-KD email',
      email: 'tp.mail@meritronics.vn',
      departmentCode: 'PHONG_KINH_DOANH',
      role: 'DEPT_HEAD',
      entity: 'MVN',
      status: 'ACTIVE',
    });
    await setDoc(doc(setup, 'erp_user_by_email', 'tp.mail@meritronics.vn'), {
      profileId: 'usr-kh-mail',
      email: 'tp.mail@meritronics.vn',
    });
    await setDoc(doc(setup, 'erp_user_by_email', 'khsx.mail@meritronics.vn'), {
      profileId: 'usr-mes-mail',
      email: 'khsx.mail@meritronics.vn',
    });
    await setDoc(doc(setup, 'erp_approvals', 'apr-mail-feas'), {
      ...lowFeas,
      id: 'apr-mail-feas',
      amountVnd: 150000000,
    });
    await setDoc(doc(setup, 'erp_approvals', 'apr-mail-dept'), {
      ...lowFeas,
      id: 'apr-mail-dept',
      amountVnd: 150000000,
      routeTo: 'TRUONG_PHONG_KD',
    });
    await setDoc(doc(setup, 'erp_approvals', 'apr-mail-price'), {
      ...price150,
      id: 'apr-mail-price',
      financeConfirm: { by: 'Ke toan truong', byUid: 'chief-1', at: '2026-11-30T01:00:00.000Z', note: '' },
    });
    await setDoc(doc(setup, 'erp_approvals', 'apr-mail-board'), {
      ...lowFeas,
      id: 'apr-mail-board',
      amountVnd: 200000000,
      routeTo: 'BAN_TONG_GIAM_DOC',
    });
    await setDoc(doc(setup, 'erp_approvals', 'apr-mail-self'), {
      ...lowFeas,
      id: 'apr-mail-self',
      amountVnd: 150000000,
      requesterUid: 'usr-board-mail',
      createdByUid: 'board-mail',
    });
    await setDoc(doc(setup, 'erp_approvals', 'apr-mail-mvn'), {
      ...lowFeas,
      id: 'apr-mail-mvn',
      entity: 'MVN',
      amountVnd: 1000000,
      routeTo: 'TRUONG_PHONG_KD',
      orderType: 'GIA_CONG_MOI',
    });
    await setDoc(doc(setup, 'erp_execution_plans', 'plan-mail'), {
      ...plan,
      id: 'plan-mail',
      amountVnd: 150000000,
    });
  });
  await expectAllow(
    'email-linked board covers a feasibility request',
    updateDoc(doc(boardMail, 'erp_approvals', 'apr-mail-feas'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Duyet thay nhan don',
    })
  );
  await expectAllow(
    'email-linked board covers a price sheet',
    updateDoc(doc(boardMail, 'erp_approvals', 'apr-mail-price'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Duyet thay gia',
    })
  );
  await expectAllow(
    'email-linked board covers an execution plan',
    updateDoc(doc(boardMail, 'erp_execution_plans', 'plan-mail'), { status: 'APPROVED' })
  );
  await expectDeny(
    'email-linked board cannot approve a request they filed',
    updateDoc(doc(boardMail, 'erp_approvals', 'apr-mail-self'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Tu duyet',
    })
  );
  await expectAllow(
    'email-linked sales head approves the department tier',
    updateDoc(doc(salesMail, 'erp_approvals', 'apr-mail-dept'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Truong phong duyet',
    })
  );
  await expectDeny(
    'email-linked sales head cannot approve another entity',
    updateDoc(doc(salesMail, 'erp_approvals', 'apr-mail-mvn'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Sai phap nhan',
    })
  );
  await expectDeny(
    'email-linked sales head cannot approve the board tier',
    updateDoc(doc(salesMail, 'erp_approvals', 'apr-mail-board'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Vuot tuyen',
    })
  );
  await expectDeny(
    'email-linked MVN production head cannot approve a feasibility gate',
    updateDoc(doc(mesMail, 'erp_approvals', 'apr-mail-mvn'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Khong dung phong',
    })
  );
  await expectAllow(
    'email-linked MVN KH-SX-KD head approves an MVN department feasibility',
    updateDoc(doc(khMail, 'erp_approvals', 'apr-mail-mvn'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Nhan don MVN',
    })
  );
  await expectDeny(
    'email-linked MVN planning head cannot approve a MIG gate',
    updateDoc(doc(mesMail, 'erp_approvals', 'apr-mail-board'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Sai phap nhan',
    })
  );

  const lockedMail = testEnv.authenticatedContext('locked-mail', {
    email: 'locked.mail@mig.com.vn',
    email_verified: true,
  }).firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const setup = ctx.firestore();
    await setDoc(doc(setup, 'erp_users', 'usr-locked-mail'), {
      id: 'usr-locked-mail',
      email: 'locked.mail@mig.com.vn',
      departmentCode: 'PHONG_KINH_DOANH',
      role: 'STAFF',
      entity: 'MIG',
      status: 'LOCKED',
    });
    await setDoc(doc(setup, 'erp_user_by_email', 'locked.mail@mig.com.vn'), {
      profileId: 'usr-locked-mail',
      email: 'locked.mail@mig.com.vn',
    });
    await setDoc(doc(setup, 'erp_approvals', 'apr-locked-edit'), {
      ...lowFeas,
      id: 'apr-locked-edit',
      requesterUid: 'usr-locked-mail',
      createdByUid: 'locked-mail',
    });
    await setDoc(doc(setup, 'erp_approvals', 'apr-locked-rework'), {
      ...lowFeas,
      id: 'apr-locked-rework',
      status: 'Từ chối',
      reworkCount: 0,
      requesterUid: 'usr-locked-mail',
      createdByUid: 'locked-mail',
    });
    await setDoc(doc(setup, 'erp_execution_plans', 'plan-locked'), {
      ...plan,
      id: 'plan-locked',
      status: 'DRAFT',
      requesterUid: 'locked-mail',
      createdByUid: 'locked-mail',
    });
  });
  await expectDeny(
    'locked email-linked requester cannot edit a pending approval',
    updateDoc(doc(lockedMail, 'erp_approvals', 'apr-locked-edit'), { brief: 'Sua khi bi khoa' })
  );
  await expectDeny(
    'locked email-linked requester cannot resubmit',
    updateDoc(doc(lockedMail, 'erp_approvals', 'apr-locked-rework'), {
      status: 'Chờ phê duyệt',
      reworkCount: 1,
      brief: 'Trinh lai khi bi khoa',
    })
  );
  await expectDeny(
    'locked email-linked requester cannot move a plan to pending',
    updateDoc(doc(lockedMail, 'erp_execution_plans', 'plan-locked'), { status: 'PENDING' })
  );

  await expectAllow(
    'board lowers the MIG threshold to 100M',
    updateDoc(doc(executive, 'erp_settings', 'sales-approval-MIG'), { amountThresholdVnd: 100000000 })
  );
  await expectDeny(
    '150M create on the department route is denied after the threshold drop',
    setDoc(doc(staff, 'erp_approvals', 'apr-below-lowered'), {
      ...lowFeas,
      id: 'apr-below-lowered',
      amountVnd: 150000000,
      orderType: 'SAN_PHAM_MOI',
      routeTo: 'TRUONG_PHONG_KD',
    })
  );
  await expectDeny(
    'MIG feasibility cannot use the department route even under the threshold',
    setDoc(doc(staff, 'erp_approvals', 'apr-feas-dept-low'), {
      ...lowFeas,
      id: 'apr-feas-dept-low',
      amountVnd: 90000000,
      orderType: 'SAN_PHAM_MOI',
      routeTo: 'TRUONG_PHONG_KD',
    })
  );
  await expectAllow(
    'MIG feasibility uses the board route under the threshold',
    setDoc(doc(staff, 'erp_approvals', 'apr-feas-board-low'), {
      ...lowFeas,
      id: 'apr-feas-board-low',
      amountVnd: 90000000,
      orderType: 'SAN_PHAM_MOI',
      routeTo: 'BAN_TONG_GIAM_DOC',
    })
  );
  await expectAllow(
    '90M price sheet on the department route stays allowed under a 100M threshold',
    setDoc(doc(staff, 'erp_approvals', 'apr-under-lowered'), {
      ...lowFeas,
      id: 'apr-under-lowered',
      kind: 'PRICE_SHEET',
      amountVnd: 90000000,
      orderType: 'SAN_PHAM_MOI',
      routeTo: 'TRUONG_PHONG_KD',
    })
  );
  await expectDeny(
    'exactly 100M cannot use the department route when the saved threshold is 100M',
    setDoc(doc(staff, 'erp_approvals', 'apr-exact-100-dept'), {
      ...lowFeas,
      id: 'apr-exact-100-dept',
      amountVnd: 100000000,
      routeTo: 'TRUONG_PHONG_KD',
    })
  );
  await expectAllow(
    'exactly 100M goes to the board when the saved threshold is 100M',
    setDoc(doc(staff, 'erp_approvals', 'apr-exact-100-board'), {
      ...lowFeas,
      id: 'apr-exact-100-board',
      amountVnd: 100000000,
      routeTo: 'BAN_TONG_GIAM_DOC',
    })
  );
  await expectAllow(
    '150M goes to the board when the saved threshold is 100M',
    setDoc(doc(staff, 'erp_approvals', 'apr-150-board'), {
      ...lowFeas,
      id: 'apr-150-board',
      kind: 'PRICE_SHEET',
      amountVnd: 150000000,
      sellingTotal: 140000000,
      routeTo: 'BAN_TONG_GIAM_DOC',
      priceLines: [{ id: '1', description: 'Linh kien', quantity: 1, costUnit: 80000000, sellUnit: 140000000 }],
    })
  );
  await expectAllow(
    'board raises the MIG threshold to 300M',
    updateDoc(doc(executive, 'erp_settings', 'sales-approval-MIG'), { amountThresholdVnd: 300000000 })
  );
  await expectAllow(
    '250M uses the department route when the saved threshold is 300M',
    setDoc(doc(staff, 'erp_approvals', 'apr-250-dept'), {
      ...lowFeas,
      id: 'apr-250-dept',
      kind: 'PRICE_SHEET',
      amountVnd: 250000000,
      sellingTotal: 200000000,
      routeTo: 'TRUONG_PHONG_KD',
      priceLines: [{ id: '1', description: 'Linh kien', quantity: 1, costUnit: 100000000, sellUnit: 200000000 }],
    })
  );
  await expectAllow(
    'MIG feasibility uses the board route even when the saved threshold is higher',
    setDoc(doc(staff, 'erp_approvals', 'apr-250-board'), {
      ...lowFeas,
      id: 'apr-250-board',
      amountVnd: 250000000,
      routeTo: 'BAN_TONG_GIAM_DOC',
    })
  );
  await expectDeny(
    'a price sheet cannot use the board route when the saved threshold is 300M',
    setDoc(doc(staff, 'erp_approvals', 'apr-250-price-board'), {
      ...lowFeas,
      id: 'apr-250-price-board',
      kind: 'PRICE_SHEET',
      amountVnd: 250000000,
      sellingTotal: 200000000,
      routeTo: 'BAN_TONG_GIAM_DOC',
      priceLines: [{ id: '1', description: 'Linh kien', quantity: 1, costUnit: 100000000, sellUnit: 200000000 }],
    })
  );

  await expectDeny(
    'sales create rejects a title over 300 characters',
    setDoc(doc(staff, 'erp_approvals', 'apr-long-title'), {
      ...lowFeas,
      id: 'apr-long-title',
      title: 'A'.repeat(301),
    })
  );
  await expectDeny(
    'sales create rejects a missing due date',
    setDoc(doc(staff, 'erp_approvals', 'apr-no-due'), {
      ...lowFeas,
      id: 'apr-no-due',
      dueAt: '',
    })
  );
  await expectDeny(
    'sales create rejects a brief over 2000 characters',
    setDoc(doc(staff, 'erp_approvals', 'apr-long-brief'), {
      ...lowFeas,
      id: 'apr-long-brief',
      brief: 'B'.repeat(2001),
    })
  );
  await expectDeny(
    'sales create rejects more than 80 price lines',
    setDoc(doc(staff, 'erp_approvals', 'apr-too-many-lines'), {
      ...lowFeas,
      id: 'apr-too-many-lines',
      priceLines: Array.from({ length: 81 }, (_, index) => ({
        id: `l-${index}`,
        description: 'Hang',
        quantity: 1,
        costUnit: 1,
        sellUnit: 1,
      })),
    })
  );
  const tooManyKeys: Record<string, unknown> = { ...lowFeas, id: 'apr-too-many-keys' };
  for (let index = 0; index < 80; index += 1) tooManyKeys[`extra${index}`] = 'x';
  await expectDeny(
    'sales create rejects more than 80 fields',
    setDoc(doc(staff, 'erp_approvals', 'apr-too-many-keys'), tooManyKeys)
  );

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'erp_users', 'locked-claim-admin'), {
      id: 'locked-claim-admin',
      email: 'locked.claim.admin@mig.com.vn',
      role: 'SUPREME_ADMIN',
      departmentCode: 'BAN_TONG_GIAM_DOC',
      entity: 'ALL',
      status: 'LOCKED',
    });
    await setDoc(doc(db, 'erp_users', 'active-claim-admin'), {
      id: 'active-claim-admin',
      email: 'active.claim.admin@mig.com.vn',
      role: 'SUPREME_ADMIN',
      departmentCode: 'BAN_TONG_GIAM_DOC',
      entity: 'ALL',
      status: 'ACTIVE',
    });
    await setDoc(doc(db, 'erp_contracts', 'contract-lock-probe'), {
      id: 'contract-lock-probe',
      entity: 'MIG',
      code: 'HD-LOCK',
      customerName: 'Khach',
      totalValue: 1,
      updatedAt: '2026-11-04',
    });
  });
  const lockedClaimAdmin = testEnv.authenticatedContext('locked-claim-admin', {
    email: 'locked.claim.admin@mig.com.vn',
    email_verified: true,
    admin: true,
    role: 'SUPREME_ADMIN',
    departmentCode: 'BAN_TONG_GIAM_DOC',
  }).firestore();
  const activeClaimAdmin = testEnv.authenticatedContext('active-claim-admin', {
    email: 'active.claim.admin@mig.com.vn',
    email_verified: true,
    admin: true,
    role: 'SUPREME_ADMIN',
    departmentCode: 'BAN_TONG_GIAM_DOC',
  }).firestore();
  const lockedSupport = testEnv.authenticatedContext('locked-support', {
    email: 'locked.support@mig.com.vn',
    email_verified: true,
    support: true,
    role: 'SUPPORT',
  }).firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_users', 'locked-support'), {
      id: 'locked-support',
      email: 'locked.support@mig.com.vn',
      role: 'SUPPORT',
      departmentCode: 'BAN_TONG_GIAM_DOC',
      entity: 'ALL',
      status: 'LOCKED',
    });
  });
  await expectDeny(
    'locked profile with admin claim cannot delete a contract',
    deleteDoc(doc(lockedClaimAdmin, 'erp_contracts', 'contract-lock-probe'))
  );
  await expectDeny(
    'locked profile with department claim cannot write a finance entry',
    setDoc(doc(lockedClaimAdmin, 'erp_finance_entries', 'fin-locked-claim'), {
      id: 'fin-locked-claim',
      entryCode: 'PC-L',
      amount: 10,
      status: 'PENDING',
      entity: 'MIG',
    })
  );
  await expectAllow(
    'active profile with admin claim can delete a contract',
    deleteDoc(doc(activeClaimAdmin, 'erp_contracts', 'contract-lock-probe'))
  );
  await expectDeny(
    'locked profile with support claim cannot update a ticket',
    updateDoc(doc(lockedSupport, 'support_tickets', 'GY-0001'), { assigneeName: 'Khoa', updatedAt: 'now' })
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_users', 'demoted-claim-admin'), {
      id: 'demoted-claim-admin',
      email: 'demoted.claim.admin@mig.com.vn',
      role: 'STAFF',
      departmentCode: 'PHONG_KINH_DOANH',
      entity: 'MIG',
      status: 'ACTIVE',
    });
    await setDoc(doc(ctx.firestore(), 'erp_contracts', 'contract-demote-probe'), {
      id: 'contract-demote-probe',
      entity: 'MIG',
      code: 'HD-DEMOTE',
      customerName: 'Khach',
      totalValue: 1,
      updatedAt: '2026-11-04',
    });
  });
  const demotedClaimAdmin = testEnv.authenticatedContext('demoted-claim-admin', {
    email: 'demoted.claim.admin@mig.com.vn',
    email_verified: true,
    admin: true,
    role: 'SUPREME_ADMIN',
    departmentCode: 'BAN_TONG_GIAM_DOC',
  }).firestore();
  await expectDeny(
    'demoted profile ignores a stale admin claim',
    deleteDoc(doc(demotedClaimAdmin, 'erp_contracts', 'contract-demote-probe'))
  );
  const staleSupreme = testEnv.authenticatedContext('stale-supreme', {
    email: 'stale.supreme@mig.com.vn',
    email_verified: true,
    admin: true,
    role: 'SUPREME_ADMIN',
  }).firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'erp_users', 'stale-supreme'), {
      id: 'stale-supreme',
      email: 'stale.supreme@mig.com.vn',
      role: 'STAFF',
      departmentCode: 'PHONG_KINH_DOANH',
      entity: 'MIG',
      status: 'ACTIVE',
    });
    await setDoc(doc(db, 'erp_approvals', 'apr-stale-admin'), {
      id: 'apr-stale-admin',
      title: 'Don cho claim cu',
      status: 'Chờ phê duyệt',
      entity: 'MIG',
      kind: 'FEASIBILITY',
      routeTo: 'BAN_TONG_GIAM_DOC',
      amountVnd: 250000000,
      orderType: 'SAN_PHAM_MOI',
      requesterUid: 'staff-1',
      dueAt: '2026-12-01T00:00:00.000Z',
      dept: 'Kinh doanh',
      requester: 'Nhan vien',
    });
    await setDoc(doc(db, 'erp_approvals', 'apr-live-admin'), {
      id: 'apr-live-admin',
      title: 'Don cho admin con quyen',
      status: 'Chờ phê duyệt',
      entity: 'MIG',
      kind: 'FEASIBILITY',
      routeTo: 'BAN_TONG_GIAM_DOC',
      amountVnd: 250000000,
      orderType: 'SAN_PHAM_MOI',
      requesterUid: 'staff-1',
      dueAt: '2026-12-01T00:00:00.000Z',
      dept: 'Kinh doanh',
      requester: 'Nhan vien',
    });
  });
  const staleBoardDept = testEnv.authenticatedContext('stale-board-dept', {
    email: 'stale.board.dept@mig.com.vn',
    email_verified: true,
    role: 'STAFF',
    departmentCode: 'BAN_TONG_GIAM_DOC',
  }).firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_users', 'stale-board-dept'), {
      id: 'stale-board-dept',
      email: 'stale.board.dept@mig.com.vn',
      role: 'STAFF',
      departmentCode: 'PHONG_KINH_DOANH',
      entity: 'MIG',
      status: 'ACTIVE',
    });
  });
  await expectDeny(
    'sales profile with a stale board department claim cannot write the approval threshold',
    setDoc(doc(staleBoardDept, 'erp_settings', 'sales-approval-MIG'), {
      id: 'sales-approval-MIG',
      entity: 'MIG',
      kind: 'SALES_APPROVAL',
      amountThresholdVnd: 150000000,
      slaWorkingDays: 2,
      updatedAt: '2026-11-04T00:00:00.000Z',
    })
  );
  await expectDeny(
    'demoted staff with stale supreme token cannot write the approval threshold',
    setDoc(doc(staleSupreme, 'erp_settings', 'sales-approval-MIG'), {
      id: 'sales-approval-MIG',
      entity: 'MIG',
      kind: 'SALES_APPROVAL',
      amountThresholdVnd: 150000000,
      slaWorkingDays: 2,
      updatedAt: '2026-11-04T00:00:00.000Z',
    })
  );
  await expectDeny(
    'demoted staff with stale admin token cannot decide a sales gate',
    updateDoc(doc(staleSupreme, 'erp_approvals', 'apr-stale-admin'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Claim cu',
    })
  );
  await expectAllow(
    'profile that is still supreme admin can decide a sales gate',
    updateDoc(doc(activeClaimAdmin, 'erp_approvals', 'apr-live-admin'), {
      status: 'Đã phê duyệt',
      decisionComment: 'Con quyen',
    })
  );

  // --- erp_shipments: theo dõi lô hàng xuất nhập khẩu ---
  const shipUser = (uid: string, email: string) => testEnv.authenticatedContext(uid, { email, email_verified: true }).firestore();
  const xnkMvn = shipUser('xnk-mvn', 'xnk.mvn@mig.com.vn');
  const xnkMig = shipUser('xnk-mig', 'xnk.mig@mig.com.vn');
  const ketoanMvn = shipUser('kt-mvn', 'kt.mvn@mig.com.vn');
  const salesMvn = shipUser('kd-mvn', 'kd.mvn@mig.com.vn');
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'erp_departments', 'dept-perm-mh'), {
      id: 'dept-perm-mh', code: 'PHONG_MUA_HANG_KHO', name: 'Mua hang', allowedSubsystems: ['08_MUA_HANG_GIA_CONG', '09_KHO_TRUY_XUAT'],
    });
    const person = (id: string, email: string, departmentCode: string, entity: string) =>
      setDoc(doc(db, 'erp_users', id), { id, email, fullName: id, role: 'STAFF', roleCode: 'STAFF', accountKind: 'STAFF', departmentCode, entity, status: 'ACTIVE' });
    await person('xnk-mvn', 'xnk.mvn@mig.com.vn', 'PHONG_MUA_HANG_KHO', 'MVN');
    await person('xnk-mig', 'xnk.mig@mig.com.vn', 'PHONG_MUA_HANG_KHO', 'MIG');
    await person('kt-mvn', 'kt.mvn@mig.com.vn', 'PHONG_TAI_CHINH_KE_TOAN', 'MVN');
    await person('kd-mvn', 'kd.mvn@mig.com.vn', 'PHONG_KINH_DOANH', 'MVN');
  });
  const shipment = (over: Record<string, unknown> = {}) => ({
    id: 'shp-nk-2026-abc123', kind: 'SHIPMENT', code: 'NK-2026-ABC123', direction: 'NHAP', entity: 'MVN',
    title: 'IC STM32 (gia dinh)', partner: 'NCC gia dinh', poRefs: 'PO-01', carrier: 'DHL', mode: 'EXPRESS',
    billNo: '', etd: '', eta: '2026-12-05', stage: 'CHO_SHIP', currentLocation: '', declarationNo: '',
    taxVnd: 0, freightVnd: 0, otherCostVnd: 0, warehouse: '', owner: 'xnk-mvn',
    docs: {}, issues: [], log: [{ at: '2026-11-30T00:00:00Z', stage: 'CHO_SHIP', by: 'xnk-mvn' }],
    createdBy: 'xnk-mvn', createdByUid: 'xnk-mvn', createdAt: '2026-11-30T00:00:00Z', updatedAt: '2026-11-30T00:00:00Z',
    ...over,
  });
  const shipRef = (db: ReturnType<typeof shipUser>) => doc(db, 'erp_shipments', 'shp-nk-2026-abc123');
  await expectDeny('sales staff cannot create a shipment', setDoc(shipRef(salesMvn), shipment({ createdByUid: 'kd-mvn' })));
  await expectDeny('accounting cannot create a shipment', setDoc(shipRef(ketoanMvn), shipment({ createdByUid: 'kt-mvn' })));
  await expectDeny('MIG purchasing cannot create an MVN shipment', setDoc(shipRef(xnkMig), shipment({ createdByUid: 'xnk-mig' })));
  await expectDeny('creator uid must be the caller', setDoc(shipRef(xnkMvn), shipment({ createdByUid: 'someone-else' })));
  await expectDeny('unknown stage is rejected', setDoc(shipRef(xnkMvn), shipment({ stage: 'BAY_RA_NGOAI' })));
  await expectDeny('empty title is rejected', setDoc(shipRef(xnkMvn), shipment({ title: '' })));
  await expectDeny('negative tax is rejected', setDoc(shipRef(xnkMvn), shipment({ taxVnd: -5 })));
  await expectAllow('MVN purchasing creates an MVN shipment', setDoc(shipRef(xnkMvn), shipment()));
  await expectAllow('MVN purchasing moves it to shipped with a bill', updateDoc(shipRef(xnkMvn), {
    stage: 'DA_SHIP', billNo: '1234567890', currentLocation: 'Memphis, US', updatedAt: '2026-12-01T00:00:00Z',
  }));
  await expectDeny('entity cannot be moved by staff', updateDoc(shipRef(xnkMvn), { entity: 'MIG' }));
  await expectDeny('code cannot change', updateDoc(shipRef(xnkMvn), { code: 'NK-2026-ZZZZZZ' }));
  await expectDeny('direction cannot change', updateDoc(shipRef(xnkMvn), { direction: 'XUAT' }));
  await expectDeny('MIG purchasing cannot update an MVN shipment', updateDoc(shipRef(xnkMig), { currentLocation: 'Ha Noi' }));
  await expectDeny('accounting cannot update a shipment', updateDoc(shipRef(ketoanMvn), { taxVnd: 1 }));
  await expectAllow('MVN accounting reads the MVN shipment', getDoc(shipRef(ketoanMvn)));
  await expectAllow('MVN accounting lists MVN shipments', getDocs(query(collection(ketoanMvn, 'erp_shipments'),
    where('entity', '==', 'MVN'), where('kind', '==', 'SHIPMENT'))));
  await expectAllow('MVN purchasing lists MVN shipments', getDocs(query(collection(xnkMvn, 'erp_shipments'),
    where('entity', '==', 'MVN'), where('kind', '==', 'SHIPMENT'))));
  await expectDeny('sales staff cannot read shipments', getDoc(shipRef(salesMvn)));
  await expectDeny('MIG purchasing cannot read MVN shipments', getDoc(shipRef(xnkMig)));
  await expectDeny('unfiltered list by entity staff is rejected', getDocs(query(collection(xnkMig, 'erp_shipments'), where('kind', '==', 'SHIPMENT'))));
  await expectDeny('MIG purchasing cannot list with an MVN filter', getDocs(query(collection(xnkMig, 'erp_shipments'), where('entity', '==', 'MVN'))));
  await expectAllow('MIG purchasing lists its own entity', getDocs(query(collection(xnkMig, 'erp_shipments'), where('entity', '==', 'MIG'))));
  await expectAllow('canonical admin lists all shipments', getDocs(query(collection(claimAdmin, 'erp_shipments'), where('kind', '==', 'SHIPMENT'))));
  await expectDeny('guest cannot read shipments', getDoc(shipRef(guest)));
  await expectDeny('staff cannot delete a shipment', deleteDoc(shipRef(xnkMvn)));
  await expectAllow('canonical admin can delete a shipment', deleteDoc(shipRef(claimAdmin)));

  // --- erp_library_files: thư viện tài liệu chung (Văn thư & Lưu trữ) ---
  const libUser = (uid: string) => testEnv.authenticatedContext(uid, { email: `${uid}@mig.com.vn`, email_verified: true }).firestore();
  const vtMig = libUser('lib-vt');
  const kdMig = libUser('lib-kd');
  const kdHead = libUser('lib-kdhead');
  const ktMig = libUser('lib-kt');
  const mvnKd = libUser('lib-mvn');
  const ceoLib = libUser('lib-ceo');
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const person = (id: string, departmentCode: string, entity: string, role = 'STAFF') =>
      setDoc(doc(db, 'erp_users', id), { id, email: `${id}@mig.com.vn`, fullName: id, role, roleCode: role, accountKind: 'STAFF', departmentCode, entity, status: 'ACTIVE' });
    await person('lib-vt', 'PHONG_HANH_CHINH_NHAN_SU', 'MIG');
    await person('lib-kd', 'PHONG_KINH_DOANH', 'MIG');
    await person('lib-kdhead', 'PHONG_KINH_DOANH', 'MIG', 'DEPT_HEAD');
    await person('lib-kt', 'PHONG_TAI_CHINH_KE_TOAN', 'MIG');
    await person('lib-mvn', 'PHONG_KINH_DOANH', 'MVN');
    await person('lib-ceo', 'BAN_TONG_GIAM_DOC', 'ALL', 'DEPT_HEAD');
  });
  const libFile = (id: string, over: Record<string, unknown> = {}) => ({
    id, kind: 'LIBRARY_FILE', entity: 'MIG', ownerDept: 'PHONG_HANH_CHINH_NHAN_SU', folder: 'Hành chính tổng hợp / Biểu mẫu',
    title: 'Mẫu công văn (giả định)', note: '', viewLevel: 'NOI_BO', deptCodes: [], viewerUids: [], viewerNames: [],
    versions: [{ rev: 1, path: `library/MIG/${id}/v1-mau.docx`, name: 'mau.docx', size: 10, contentType: 'application/msword', note: '', by: 'lib-vt', byUid: 'lib-vt', at: '2026-11-30T00:00:00Z' }],
    currentRev: 1, status: 'ACTIVE', createdBy: 'lib-vt', createdByUid: 'lib-vt', createdAt: '2026-11-30T00:00:00Z',
    updatedBy: 'lib-vt', updatedAt: '2026-11-30T00:00:00Z', ...over,
  });
  const libRef = (db: ReturnType<typeof libUser>, id: string) => doc(db, 'erp_library_files', id);
  await expectAllow('văn thư tải lên tài liệu nội bộ', setDoc(libRef(vtMig, 'lib-noibo0001'), libFile('lib-noibo0001')));
  await expectAllow('văn thư tải lên tài liệu theo phòng', setDoc(libRef(vtMig, 'lib-phong0001'), libFile('lib-phong0001', { viewLevel: 'PHONG_BAN', ownerDept: 'PHONG_KINH_DOANH', deptCodes: ['PHONG_TAI_CHINH_KE_TOAN'] })));
  await expectAllow('văn thư tải lên tài liệu mật chỉ định kế toán', setDoc(libRef(vtMig, 'lib-mat00001'), libFile('lib-mat00001', { viewLevel: 'MAT', viewerUids: ['lib-kt'] })));
  await expectDeny('nhân viên kinh doanh không tải lên', setDoc(libRef(kdMig, 'lib-kd000001'), libFile('lib-kd000001', { ownerDept: 'PHONG_KINH_DOANH', createdByUid: 'lib-kd' })));
  await expectAllow('trưởng phòng kinh doanh tải lên mục phòng mình', setDoc(libRef(kdHead, 'lib-kdh00001'), libFile('lib-kdh00001', { ownerDept: 'PHONG_KINH_DOANH', createdByUid: 'lib-kdhead' })));
  await expectDeny('trưởng phòng không tải lên mục phòng khác', setDoc(libRef(kdHead, 'lib-kdh00002'), libFile('lib-kdh00002', { createdByUid: 'lib-kdhead' })));
  await expectDeny('văn thư MIG không tải lên cho MVN', setDoc(libRef(vtMig, 'lib-mvn00001'), libFile('lib-mvn00001', { entity: 'MVN' })));
  await expectDeny('người tạo phải là chính mình', setDoc(libRef(vtMig, 'lib-fake0001'), libFile('lib-fake0001', { createdByUid: 'lib-kd' })));
  await expectDeny('mức xem lạ bị chặn', setDoc(libRef(vtMig, 'lib-bad00001'), libFile('lib-bad00001', { viewLevel: 'CONG_KHAI' })));
  await expectDeny('tài liệu mới phải bắt đầu bản 1', setDoc(libRef(vtMig, 'lib-bad00002'), libFile('lib-bad00002', { currentRev: 2 })));

  await expectAllow('nhân viên cùng pháp nhân đọc tài liệu nội bộ', getDoc(libRef(kdMig, 'lib-noibo0001')));
  await expectDeny('nhân sự MVN không đọc tài liệu MIG', getDoc(libRef(mvnKd, 'lib-noibo0001')));
  await expectAllow('phòng quản lý đọc tài liệu phòng ban', getDoc(libRef(kdMig, 'lib-phong0001')));
  await expectAllow('phòng được chọn đọc tài liệu phòng ban', getDoc(libRef(ktMig, 'lib-phong0001')));
  await expectDeny('nhân viên kinh doanh không đọc tài liệu mật', getDoc(libRef(kdMig, 'lib-mat00001')));
  await expectAllow('kế toán được chỉ định đọc tài liệu mật', getDoc(libRef(ktMig, 'lib-mat00001')));
  await expectAllow('Ban TGĐ đọc tài liệu mật', getDoc(libRef(ceoLib, 'lib-mat00001')));
  await expectDeny('khách chưa đăng nhập không đọc', getDoc(libRef(guest, 'lib-noibo0001')));

  const libList = (db: ReturnType<typeof libUser>, ...cs: ReturnType<typeof where>[]) => getDocs(query(collection(db, 'erp_library_files'), ...cs));
  await expectAllow('list nội bộ theo pháp nhân', libList(kdMig, where('entity', '==', 'MIG'), where('viewLevel', '==', 'NOI_BO')));
  await expectDeny('list nội bộ thiếu lọc pháp nhân bị chặn', libList(kdMig, where('viewLevel', '==', 'NOI_BO')));
  await expectDeny('MVN list nội bộ của MIG bị chặn', libList(mvnKd, where('entity', '==', 'MIG'), where('viewLevel', '==', 'NOI_BO')));
  await expectAllow('list phòng ban theo phòng được chọn', libList(ktMig, where('entity', '==', 'MIG'), where('viewLevel', '==', 'PHONG_BAN'), where('deptCodes', 'array-contains', 'PHONG_TAI_CHINH_KE_TOAN')));
  await expectAllow('list phòng ban theo phòng quản lý', libList(kdMig, where('entity', '==', 'MIG'), where('viewLevel', '==', 'PHONG_BAN'), where('ownerDept', '==', 'PHONG_KINH_DOANH')));
  await expectDeny('list phòng ban không lọc phòng bị chặn', libList(kdMig, where('entity', '==', 'MIG'), where('viewLevel', '==', 'PHONG_BAN')));
  await expectAllow('văn thư list mọi tài liệu phòng ban', libList(vtMig, where('entity', '==', 'MIG'), where('viewLevel', '==', 'PHONG_BAN')));
  await expectAllow('list tài liệu được chỉ định', libList(ktMig, where('kind', '==', 'LIBRARY_FILE'), where('viewerUids', 'array-contains', 'lib-kt')));
  await expectAllow('list tài liệu mình tạo', libList(kdHead, where('createdByUid', '==', 'lib-kdhead')));
  await expectDeny('list tài liệu mật không lọc bị chặn', libList(kdMig, where('entity', '==', 'MIG'), where('viewLevel', '==', 'MAT')));
  await expectAllow('Ban TGĐ list toàn bộ', libList(ceoLib, where('kind', '==', 'LIBRARY_FILE')));

  // Tài khoản quản trị đăng nhập qua chỉ mục email (hồ sơ dùng email bí danh, không có erp_users/{uid}).
  const linkedAdmin = testEnv.authenticatedContext('lib-linked-uid', { email: 'chu.app@gmail.com', email_verified: true }).firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'erp_users', 'lib-admin-profile'), { id: 'lib-admin-profile', email: 'quantri@mig.com.vn', fullName: 'Quan tri', role: 'SUPREME_ADMIN', roleCode: 'SUPREME_ADMIN', accountKind: 'STAFF', departmentCode: '', entity: 'ALL', status: 'ACTIVE' });
    await setDoc(doc(db, 'erp_user_by_email', 'chu.app@gmail.com'), { profileId: 'lib-admin-profile', email: 'chu.app@gmail.com' });
  });
  await expectAllow('quản trị liên kết email list toàn bộ thư viện', libList(linkedAdmin, where('kind', '==', 'LIBRARY_FILE')));
  await expectAllow('quản trị liên kết email đọc tài liệu mật', getDoc(libRef(linkedAdmin, 'lib-mat00001')));
  await expectAllow('quản trị liên kết email tải lên', setDoc(libRef(linkedAdmin, 'lib-admin0001'), libFile('lib-admin0001', { entity: 'MSG', createdByUid: 'lib-linked-uid' })));

  const libV2 = { versions: [...libFile('lib-noibo0001').versions, { rev: 2, path: 'library/MIG/lib-noibo0001/v2-mau.docx', name: 'mau.docx', size: 12, contentType: 'application/msword', note: 'sửa', by: 'lib-vt', byUid: 'lib-vt', at: '2026-12-01T00:00:00Z' }], currentRev: 2 };
  await expectAllow('văn thư thay bản mới', updateDoc(libRef(vtMig, 'lib-noibo0001'), libV2));
  await expectDeny('không xóa được bản cũ', updateDoc(libRef(vtMig, 'lib-noibo0001'), { versions: libFile('lib-noibo0001').versions, currentRev: 2 }));
  await expectDeny('không lùi số phiên bản', updateDoc(libRef(vtMig, 'lib-noibo0001'), { currentRev: 1 }));
  await expectDeny('không đổi pháp nhân', updateDoc(libRef(vtMig, 'lib-noibo0001'), { entity: 'MVN' }));
  await expectDeny('nhân viên không sửa tài liệu', updateDoc(libRef(kdMig, 'lib-noibo0001'), { title: 'Sửa' }));
  await expectDeny('trưởng phòng không chuyển tài liệu sang phòng mình', updateDoc(libRef(kdHead, 'lib-noibo0001'), { ownerDept: 'PHONG_KINH_DOANH' }));
  // Sắp xếp thư mục: chuyển tài liệu / đổi tên thư mục chỉ đổi trường folder.
  const libMove = (folder: string) => ({ folder, updatedBy: 'x', updatedAt: '2026-12-17T00:00:00Z' });
  await expectAllow('văn thư chuyển tài liệu sang thư mục khác', updateDoc(libRef(vtMig, 'lib-noibo0001'), libMove('Hành chính tổng hợp / Mẫu biểu')));
  await expectDeny('nhân viên không chuyển thư mục tài liệu', updateDoc(libRef(kdMig, 'lib-noibo0001'), libMove('Linh tinh')));
  await expectAllow('trưởng phòng chuyển thư mục tài liệu phòng mình', updateDoc(libRef(kdHead, 'lib-kdh00001'), libMove('Kinh doanh / Biểu mẫu')));
  await expectDeny('trưởng phòng không chuyển thư mục tài liệu phòng khác', updateDoc(libRef(kdHead, 'lib-noibo0001'), libMove('Kinh doanh / Biểu mẫu')));
  await expectDeny('thư mục rỗng bị chặn', updateDoc(libRef(vtMig, 'lib-noibo0001'), libMove('')));
  await expectDeny('thư mục dài quá 200 ký tự bị chặn', updateDoc(libRef(vtMig, 'lib-noibo0001'), libMove('x'.repeat(201))));
  {
    // Đổi tên thư mục theo lô: một tài liệu không có quyền thì cả lô không ghi.
    const mixed = writeBatch(kdHead);
    mixed.update(libRef(kdHead, 'lib-kdh00001'), libMove('Kinh doanh / Lô'));
    mixed.update(libRef(kdHead, 'lib-noibo0001'), libMove('Kinh doanh / Lô'));
    await expectDeny('lô đổi thư mục có tài liệu không có quyền bị chặn cả lô', mixed.commit());
    let afterFolder: unknown = null;
    await testEnv.withSecurityRulesDisabled(async (ctx) => { afterFolder = (await getDoc(doc(ctx.firestore(), 'erp_library_files', 'lib-kdh00001'))).data()?.folder; });
    assert.equal(afterFolder, 'Kinh doanh / Biểu mẫu', 'lô bị chặn không được ghi nửa chừng');
    const ok = writeBatch(vtMig);
    ok.update(libRef(vtMig, 'lib-noibo0001'), libMove('Văn thư / Lô'));
    ok.update(libRef(vtMig, 'lib-phong0001'), libMove('Văn thư / Lô / Con'));
    await expectAllow('văn thư đổi thư mục theo lô', ok.commit());
  }
  await expectAllow('văn thư chuyển vào lưu trữ', updateDoc(libRef(vtMig, 'lib-noibo0001'), { status: 'ARCHIVED' }));
  await expectDeny('văn thư không xóa hẳn', deleteDoc(libRef(vtMig, 'lib-noibo0001')));
  await expectAllow('quản trị xóa được', deleteDoc(libRef(claimAdmin, 'lib-noibo0001')));

  // --- erp_work_plans: kế hoạch công việc cá nhân (HD-HC-KHCV-01) ---
  const wpEng = libUser('wp-eng');
  const wpEng2 = libUser('wp-eng2');
  const wpHead = libUser('wp-head');
  const wpOtherHead = libUser('wp-head-kd');
  const wpMigHead = libUser('wp-head-mig');
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const person = (id: string, departmentCode: string, entity: string, role = 'STAFF') =>
      setDoc(doc(db, 'erp_users', id), { id, email: `${id}@mig.com.vn`, fullName: id, role, roleCode: role, accountKind: 'STAFF', departmentCode, entity, status: 'ACTIVE' });
    await person('wp-eng', 'KHOI_RD_CONG_NGHE', 'MVN');
    await person('wp-eng2', 'KHOI_RD_CONG_NGHE', 'MVN');
    await person('wp-head', 'KHOI_RD_CONG_NGHE', 'MVN', 'DEPT_HEAD');
    await person('wp-head-kd', 'PHONG_KINH_DOANH', 'MVN', 'DEPT_HEAD');
    await person('wp-head-mig', 'KHOI_RD_CONG_NGHE', 'MIG', 'DEPT_HEAD');
  });
  const wpRef = (db: ReturnType<typeof libUser>, id: string) => doc(db, 'erp_work_plans', id);
  const week = (uid: string, over: Record<string, unknown> = {}) => ({
    id: `wp-${uid}-2026-W49`, kind: 'WEEK', ownerUid: uid, ownerName: uid, departmentCode: 'KHOI_RD_CONG_NGHE', entity: 'MVN',
    weekId: '2026-W49', weekStart: '2026-11-30', dayHours: [8, 8, 8, 8, 8, 0], tasks: [], days: {},
    report: { deliverables: '', completion: '', risks: '', tradeoffs: '', nextWeek: '', support: '', submittedAt: '' },
    review: { note: '', by: '', byUid: '', at: '' }, createdAt: '2026-11-30T00:00:00Z', updatedAt: '2026-11-30T00:00:00Z', ...over,
  });
  const book = (uid: string, over: Record<string, unknown> = {}) => ({
    id: `wb-${uid}`, kind: 'BOTTLENECKS', ownerUid: uid, ownerName: uid, departmentCode: 'KHOI_RD_CONG_NGHE', entity: 'MVN', rows: [], updatedAt: '2026-11-30T00:00:00Z', ...over,
  });
  await expectAllow('kỹ sư tạo kế hoạch tuần của mình', setDoc(wpRef(wpEng, 'wp-wp-eng-2026-W49'), week('wp-eng')));
  await expectAllow('kỹ sư tạo sổ nút thắt của mình', setDoc(wpRef(wpEng, 'wb-wp-eng'), book('wp-eng')));
  await expectDeny('không tạo kế hoạch cho người khác', setDoc(wpRef(wpEng, 'wp-wp-eng2-2026-W49'), week('wp-eng2')));
  await expectDeny('mã kế hoạch phải khớp tuần', setDoc(wpRef(wpEng, 'wp-wp-eng-2026-W50'), week('wp-eng', { id: 'wp-wp-eng-2026-W50' })));
  await expectDeny('không tự khai sang phòng khác', setDoc(wpRef(wpEng2, 'wp-wp-eng2-2026-W49'), week('wp-eng2', { departmentCode: 'PHONG_KINH_DOANH' })));
  await expectDeny('không tự khai sang pháp nhân khác', setDoc(wpRef(wpEng2, 'wp-wp-eng2-2026-W49'), week('wp-eng2', { entity: 'MIG' })));
  await expectDeny('không tạo sẵn nhận xét của quản lý', setDoc(wpRef(wpEng2, 'wp-wp-eng2-2026-W49'), week('wp-eng2', { review: { note: 'Tốt', by: 'x', byUid: 'wp-head', at: '2026-12-01' } })));
  await expectDeny('không cài sẵn nhận xét với mã người viết trống', setDoc(wpRef(wpEng2, 'wp-wp-eng2-2026-W49'), week('wp-eng2', { review: { note: 'Đã duyệt', by: 'Trưởng phòng', byUid: '', at: '2026-12-01T00:00:00Z' } })));
  await expectDeny('nhận xét lúc tạo không có thêm trường', setDoc(wpRef(wpEng2, 'wp-wp-eng2-2026-W49'), week('wp-eng2', { review: { note: '', by: '', byUid: '', at: '', ok: true } })));
  await expectAllow('kỹ sư 2 tạo kế hoạch', setDoc(wpRef(wpEng2, 'wp-wp-eng2-2026-W49'), week('wp-eng2')));

  await expectAllow('chủ đọc kế hoạch của mình', getDoc(wpRef(wpEng, 'wp-wp-eng-2026-W49')));
  await expectDeny('đồng nghiệp không đọc kế hoạch người khác', getDoc(wpRef(wpEng2, 'wp-wp-eng-2026-W49')));
  await expectAllow('trưởng phòng đọc kế hoạch người trong phòng', getDoc(wpRef(wpHead, 'wp-wp-eng-2026-W49')));
  await expectDeny('trưởng phòng khác không đọc', getDoc(wpRef(wpOtherHead, 'wp-wp-eng-2026-W49')));
  await expectDeny('trưởng phòng cùng tên phòng ở pháp nhân khác không đọc', getDoc(wpRef(wpMigHead, 'wb-wp-eng')));
  await expectAllow('Ban TGĐ đọc kế hoạch', getDoc(wpRef(ceoLib, 'wp-wp-eng-2026-W49')));
  await expectDeny('khách chưa đăng nhập không đọc kế hoạch', getDoc(wpRef(guest, 'wp-wp-eng-2026-W49')));

  const wpList = (db: ReturnType<typeof libUser>, ...cs: ReturnType<typeof where>[]) => getDocs(query(collection(db, 'erp_work_plans'), ...cs));
  await expectAllow('chủ list kế hoạch của mình', wpList(wpEng, where('ownerUid', '==', 'wp-eng'), where('weekId', '==', '2026-W49')));
  await expectDeny('list kế hoạch của người khác bị chặn', wpList(wpEng2, where('ownerUid', '==', 'wp-eng')));
  await expectAllow('trưởng phòng list kế hoạch phòng mình', wpList(wpHead, where('kind', '==', 'WEEK'), where('weekId', '==', '2026-W49'), where('departmentCode', '==', 'KHOI_RD_CONG_NGHE'), where('entity', '==', 'MVN')));
  await expectDeny('trưởng phòng list thiếu lọc pháp nhân bị chặn', wpList(wpHead, where('kind', '==', 'WEEK'), where('departmentCode', '==', 'KHOI_RD_CONG_NGHE')));
  await expectDeny('trưởng phòng list phòng khác bị chặn', wpList(wpOtherHead, where('kind', '==', 'WEEK'), where('departmentCode', '==', 'KHOI_RD_CONG_NGHE'), where('entity', '==', 'MVN')));
  await expectAllow('Ban TGĐ list cả công ty', wpList(ceoLib, where('kind', '==', 'WEEK'), where('weekId', '==', '2026-W49')));
  await expectDeny('nhân viên list cả công ty bị chặn', wpList(wpEng, where('kind', '==', 'WEEK'), where('weekId', '==', '2026-W49')));

  await expectAllow('chủ cập nhật việc trong tuần', updateDoc(wpRef(wpEng, 'wp-wp-eng-2026-W49'), { tasks: [{ id: 't-1', title: 'Datasheet' }], updatedAt: '2026-11-30T01:00:00Z' }));
  await expectDeny('chủ không tự ghi nhận xét quản lý', updateDoc(wpRef(wpEng, 'wp-wp-eng-2026-W49'), { review: { note: 'Tốt', by: 'x', byUid: 'wp-eng', at: '2026-12-01' } }));
  await expectDeny('chủ không đổi người sở hữu', updateDoc(wpRef(wpEng, 'wp-wp-eng-2026-W49'), { ownerUid: 'wp-eng2' }));
  await expectDeny('đồng nghiệp không sửa kế hoạch', updateDoc(wpRef(wpEng2, 'wp-wp-eng-2026-W49'), { tasks: [] }));
  await expectAllow('trưởng phòng ghi nhận xét', updateDoc(wpRef(wpHead, 'wp-wp-eng-2026-W49'), { review: { note: 'Đã xem, ưu tiên datasheet', by: 'wp-head', byUid: 'wp-head', at: '2026-12-05T10:00:00Z' } }));
  await expectDeny('trưởng phòng không sửa nội dung kế hoạch', updateDoc(wpRef(wpHead, 'wp-wp-eng-2026-W49'), { tasks: [] }));
  await expectDeny('nhận xét phải ghi đúng người viết', updateDoc(wpRef(wpHead, 'wp-wp-eng-2026-W49'), { review: { note: 'x', by: 'wp-head', byUid: 'wp-ceo', at: '2026-12-05' } }));
  await expectDeny('trưởng phòng khác không ghi nhận xét', updateDoc(wpRef(wpOtherHead, 'wp-wp-eng-2026-W49'), { review: { note: 'x', by: 'k', byUid: 'wp-head-kd', at: '2026-12-05' } }));
  await expectDeny('không ghi nhận xét vào sổ nút thắt', updateDoc(wpRef(wpHead, 'wb-wp-eng'), { review: { note: 'x', by: 'h', byUid: 'wp-head', at: '2026-12-05' } }));
  await expectAllow('chủ vẫn sửa kế hoạch sau khi có nhận xét', updateDoc(wpRef(wpEng, 'wp-wp-eng-2026-W49'), { updatedAt: '2026-12-05T11:00:00Z' }));
  await expectDeny('chủ không xóa kế hoạch', deleteDoc(wpRef(wpEng, 'wp-wp-eng-2026-W49')));

  // Nhân sự đăng nhập qua chỉ mục email (không có erp_users/{uid}).
  const wpLinked = testEnv.authenticatedContext('wp-linked-uid', { email: 'ky.su.mvn@gmail.com', email_verified: true }).firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'erp_users', 'wp-linked-profile'), { id: 'wp-linked-profile', email: 'ky.su.mvn@gmail.com', fullName: 'Ky su lien ket', role: 'STAFF', roleCode: 'STAFF', accountKind: 'STAFF', departmentCode: 'KHOI_RD_CONG_NGHE', entity: 'MVN', status: 'ACTIVE' });
    await setDoc(doc(db, 'erp_user_by_email', 'ky.su.mvn@gmail.com'), { profileId: 'wp-linked-profile', email: 'ky.su.mvn@gmail.com' });
  });
  await expectAllow('nhân sự liên kết email tạo kế hoạch', setDoc(wpRef(wpLinked, 'wp-wp-linked-uid-2026-W49'), week('wp-linked-uid')));
  await expectAllow('nhân sự liên kết email sửa kế hoạch', updateDoc(wpRef(wpLinked, 'wp-wp-linked-uid-2026-W49'), { tasks: [{ id: 't-1', title: 'Mẫu in 3D' }] }));
  await expectAllow('nhân sự liên kết email list kế hoạch của mình', wpList(wpLinked, where('ownerUid', '==', 'wp-linked-uid'), where('weekId', '==', '2026-W49')));
  await expectAllow('trưởng phòng nhận xét kế hoạch nhân sự liên kết', updateDoc(wpRef(wpHead, 'wp-wp-linked-uid-2026-W49'), { review: { note: 'Ok', by: 'wp-head', byUid: 'wp-head', at: '2026-12-05T10:00:00Z' } }));
  await expectAllow('quản trị liên kết email list kế hoạch cả công ty', wpList(linkedAdmin, where('kind', '==', 'WEEK'), where('weekId', '==', '2026-W49')));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'erp_users', 'wp-eng'), { status: 'LOCKED' });
  });
  await expectDeny('tài khoản bị khóa không đọc kế hoạch', getDoc(wpRef(wpEng, 'wp-wp-eng-2026-W49')));
  await expectDeny('tài khoản bị khóa không sửa kế hoạch', updateDoc(wpRef(wpEng, 'wp-wp-eng-2026-W49'), { updatedAt: '2026-12-06T00:00:00Z' }));
  await expectAllow('quản trị xóa kế hoạch', deleteDoc(wpRef(claimAdmin, 'wp-wp-eng-2026-W49')));

  // --- erp_office_admin: họp, phòng, xe, công tác (phân hệ 24) ---
  const oaStaffDb = libUser('oa-staff');
  const oaPeerDb = libUser('oa-peer');
  const oaHcnsDb = libUser('oa-hcns');
  const oaClerkDb = libUser('oa-hcns-nv');
  const oaMvnDb = libUser('oa-mvn');
  const oaBgdDb = libUser('oa-bgd');
  const oaKdDb = libUser('oa-kd-head');
  const oaRdDb = libUser('oa-rd-head');
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const person = (id: string, departmentCode: string, entity: string, role = 'STAFF') =>
      setDoc(doc(db, 'erp_users', id), { id, email: `${id}@mig.com.vn`, fullName: 'An Thu', role, roleCode: role, accountKind: 'STAFF', departmentCode, entity, status: 'ACTIVE' });
    await person('oa-staff', 'PHONG_KINH_DOANH', 'MIG');
    await person('oa-peer', 'PHONG_KINH_DOANH', 'MIG');
    await person('oa-hcns', 'PHONG_HANH_CHINH_NHAN_SU', 'MIG', 'DEPT_HEAD');
    await person('oa-hcns-nv', 'PHONG_HANH_CHINH_NHAN_SU', 'MIG');
    await person('oa-mvn', 'KHOI_RD_CONG_NGHE', 'MVN');
    await person('oa-bgd', 'BAN_TONG_GIAM_DOC', 'ALL', 'DEPT_HEAD');
    await person('oa-kd-head', 'PHONG_KINH_DOANH', 'MIG', 'DEPT_HEAD');
    await person('oa-rd-head', 'KHOI_RD_CONG_NGHE', 'MIG', 'DEPT_HEAD');
  });
  const oaRef = (db: ReturnType<typeof libUser>, id: string) => doc(db, 'erp_office_admin', id);
  const oaDoc = (id: string, uid: string, over: Record<string, unknown> = {}) => ({
    id, kind: 'MEETING', entity: 'MIG', ownerUid: uid, title: 'Hop giao ban', status: 'SCHEDULED',
    departmentCode: 'PHONG_KINH_DOANH', participantUids: [uid], totalVnd: 0, confidential: false,
    createdAt: '2026-12-15T01:00:00.000Z', updatedAt: '2026-12-15T01:00:00.000Z', ...over,
  });
  // Ghi erp_office_admin đi qua đúng lõi xét quyền của hàm writeOfficeAdmin, rồi ghi bằng quyền máy chủ.
  const oaW = (uid: string, writes: OfficeWrite[]) =>
    testEnv.withSecurityRulesDisabled(async (ctx) => {
      const fs = ctx.firestore();
      const read = async (path: string) => {
        const snap = await getDoc(doc(fs, path));
        return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
      };
      const email = `${uid}@mig.com.vn`;
      const planned = await planOfficeWrites({ uid, email, emailVerified: true, claims: { email, email_verified: true } }, writes, read);
      if (!planned.ok) throw new Error(`${planned.code}: ${planned.message}`);
      const batch = writeBatch(fs);
      for (const w of planned.plan) batch.set(doc(fs, 'erp_office_admin', w.id), w.data, { merge: w.merge });
      await batch.commit();
    });
  await expectDeny('trình duyệt không ghi thẳng hồ sơ hành chính', setDoc(oaRef(oaStaffDb, 'oa-direct'), oaDoc('oa-direct', 'oa-staff')));
  await expectAllow('nhân sự tạo cuộc họp của mình', oaW('oa-staff', [{ id: 'oa-meet-1', data: oaDoc('oa-meet-1', 'oa-staff', { participantUids: ['oa-staff', 'oa-peer'] }), merge: false }]));
  await expectDeny('không tạo cuộc họp cho người khác', oaW('oa-staff', [{ id: 'oa-meet-x', data: oaDoc('oa-meet-x', 'oa-peer'), merge: false }]));
  await expectDeny('không tạo họp sang pháp nhân khác', oaW('oa-staff', [{ id: 'oa-meet-mvn', data: oaDoc('oa-meet-mvn', 'oa-staff', { entity: 'MVN' }), merge: false }]));
  await expectDeny('không tự ghi phòng họp', oaW('oa-staff', [{ id: 'oa-room-x', data: oaDoc('oa-room-x', 'oa-staff', { kind: 'ROOM', title: 'Phong A', status: 'ACTIVE' }), merge: false }]));
  await expectDeny('không tạo phiếu đã duyệt', oaW('oa-staff', [{ id: 'oa-req-hot', data: oaDoc('oa-req-hot', 'oa-staff', { kind: 'VEHICLE_REQ', status: 'APPROVED', title: 'Xe sang' }), merge: false }]));
  await expectAllow('hành chính thêm phòng', oaW('oa-hcns', [{ id: 'oa-room-1', data: oaDoc('oa-room-1', 'oa-hcns', { kind: 'ROOM', title: 'Phong giao ban', status: 'ACTIVE', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' }), merge: false }]));
  await expectAllow('nhân viên hành chính thêm xe', oaW('oa-hcns-nv', [{ id: 'oa-car-1', data: oaDoc('oa-car-1', 'oa-hcns-nv', { kind: 'VEHICLE', title: 'Xe 16 cho', status: 'ACTIVE', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', plate: '30A-0001' }), merge: false }]));
  {
    await expectAllow('đăng ký xe cùng ô giờ trong một batch', oaW('oa-staff', [
      { id: 'vs-oa-car-1-20261215T0800', data: oaDoc('vs-oa-car-1-20261215T0800', 'oa-staff', {
        kind: 'VSLOT', title: 'Giữ xe', status: 'HELD', vehicleId: 'oa-car-1', slotKey: '20261215T0800', bookingId: 'oa-req-1', note: '',
      }), merge: false },
      { id: 'oa-req-1', data: oaDoc('oa-req-1', 'oa-staff', {
        kind: 'VEHICLE_REQ', status: 'PENDING', title: 'Xe di cong tac', approvalId: 'apr-oa-req-1', vehicleId: 'oa-car-1', slotKey: '20261215T0800', slotIds: ['vs-oa-car-1-20261215T0800'],
      }), merge: false },
    ]));
  }
  {
    await expectDeny('ô giờ đã giữ thì xe không đặt trùng', oaW('oa-staff', [{ id: 'vs-oa-car-1-20261215T0800', data: oaDoc('vs-oa-car-1-20261215T0800', 'oa-peer', {
      kind: 'VSLOT', title: 'Giữ xe', status: 'HELD', vehicleId: 'oa-car-1', slotKey: '20261215T0800', bookingId: 'oa-req-2', note: '', departmentCode: 'PHONG_KINH_DOANH',
    }), merge: false }]));
  }
  await expectDeny('không giữ giờ xe khi không có phiếu', oaW('oa-staff', [{ id: 'vs-oa-car-1-20261215T0900', data: oaDoc('vs-oa-car-1-20261215T0900', 'oa-staff', {
    kind: 'VSLOT', title: 'Giữ xe', status: 'HELD', vehicleId: 'oa-car-1', slotKey: '20261215T0900', bookingId: 'oa-req-missing', note: '',
  }), merge: false }]));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_office_admin', 'oa-req-rej'), oaDoc('oa-req-rej', 'oa-staff', {
      kind: 'VEHICLE_REQ', status: 'REJECTED', title: 'Xe bi tu choi', vehicleId: 'oa-car-1', slotKey: '20261215T1100', slotIds: ['vs-oa-car-1-20261215T1100'],
    }));
  });
  await expectDeny('không trình lại xe khi thiếu ô giờ', oaW('oa-staff', [{ id: 'oa-req-rej', data: { status: 'PENDING' }, merge: true }]));
  await expectDeny('không đăng ký xe khi thiếu ô giờ', oaW('oa-staff', [{ id: 'oa-req-noslot', data: oaDoc('oa-req-noslot', 'oa-staff', {
    kind: 'VEHICLE_REQ', status: 'PENDING', title: 'Xe thieu gio', vehicleId: 'oa-car-1', slotKey: '20261215T1000', slotIds: ['vs-oa-car-1-20261215T1000'],
  }), merge: false }]));
  await expectAllow('chủ đọc cuộc họp', getDoc(oaRef(oaStaffDb, 'oa-meet-1')));
  await expectAllow('người được mời đọc cuộc họp', getDoc(oaRef(oaPeerDb, 'oa-meet-1')));
  await expectDeny('đồng nghiệp không được mời không đọc', getDoc(oaRef(oaMvnDb, 'oa-meet-1')));
  await expectDeny('khách chưa đăng nhập không đọc', getDoc(oaRef(guest, 'oa-meet-1')));
  await expectAllow('nhân sự đọc phòng trong pháp nhân', getDoc(oaRef(oaStaffDb, 'oa-room-1')));
  await expectAllow('nhân sự list chỗ giữ trong pháp nhân', getDocs(query(collection(oaStaffDb, 'erp_office_admin'), where('kind', '==', 'ROOM'), where('entity', '==', 'MIG'))));
  await expectDeny('nhân sự list cả pháp nhân bị chặn', getDocs(query(collection(oaStaffDb, 'erp_office_admin'), where('entity', '==', 'MIG'))));
  await expectAllow('chủ list hồ sơ của mình', getDocs(query(collection(oaStaffDb, 'erp_office_admin'), where('ownerUid', '==', 'oa-staff'))));
  await expectAllow('người được mời list theo thành phần', getDocs(query(collection(oaPeerDb, 'erp_office_admin'), where('participantUids', 'array-contains', 'oa-peer'))));
  await expectDeny('không list thành phần của người khác', getDocs(query(collection(oaStaffDb, 'erp_office_admin'), where('participantUids', 'array-contains', 'oa-peer'))));
  await expectAllow('hành chính list theo pháp nhân', getDocs(query(collection(oaHcnsDb, 'erp_office_admin'), where('entity', '==', 'MIG'))));
  await expectAllow('Ban giám đốc list pháp nhân khác', getDocs(query(collection(oaBgdDb, 'erp_office_admin'), where('entity', '==', 'MIG'))));
  await expectDeny('nhân sự không tự duyệt', oaW('oa-staff', [{ id: 'oa-req-1', data: { status: 'APPROVED' }, merge: true }]));
  await expectDeny('hành chính không duyệt khi Mục 19 chưa chốt', oaW('oa-hcns', [{ id: 'oa-req-1', data: { status: 'APPROVED' }, merge: true }]));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_approvals', 'apr-oa-req-1'), { id: 'apr-oa-req-1', status: 'Đã phê duyệt', entity: 'MSG', title: 'Xe', requesterUid: 'oa-peer', sourceId: 'khac', sourceType: 'erp_office_admin', kind: 'VEHICLE_REQ' });
  });
  await expectDeny('không duyệt bằng phiếu của hồ sơ khác', oaW('oa-hcns', [{ id: 'oa-req-1', data: { status: 'APPROVED' }, merge: true }]));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_approvals', 'apr-oa-req-1'), { id: 'apr-oa-req-1', status: 'Đã phê duyệt', entity: 'MIG', title: 'Xe', requesterUid: 'oa-staff', sourceId: 'oa-req-1', sourceType: 'erp_office_admin', kind: 'VEHICLE_REQ' });
  });
  await expectAllow('hành chính duyệt khi phiếu khớp hồ sơ', oaW('oa-hcns', [{ id: 'oa-req-1', data: { status: 'APPROVED' }, merge: true }]));
  await expectDeny('chủ không sửa nội dung sau khi duyệt', oaW('oa-staff', [{ id: 'oa-req-1', data: { totalVnd: 9, status: 'APPROVED' }, merge: true }]));
  await expectDeny('chủ không kéo trạng thái đã duyệt về chờ', oaW('oa-staff', [{ id: 'oa-req-1', data: { status: 'PENDING' }, merge: true }]));
  await expectDeny('không đổi chủ hồ sơ', oaW('oa-staff', [{ id: 'oa-meet-1', data: { ownerUid: 'oa-peer' }, merge: true }]));
  await expectDeny('không đổi pháp nhân', oaW('oa-staff', [{ id: 'oa-meet-1', data: { entity: 'MSG' }, merge: true }]));
  await expectDeny('nhân sự không xóa', deleteDoc(oaRef(oaStaffDb, 'oa-meet-1')));
  await expectAllow('quản trị xóa hồ sơ hành chính', deleteDoc(oaRef(claimAdmin, 'oa-meet-1')));
  await expectAllow('chủ giữ phòng', oaW('oa-staff', [{ id: 'hold-oa-meet-1', data: oaDoc('hold-oa-meet-1', 'oa-staff', {
    kind: 'HOLD', title: 'Đặt phòng', status: 'BOOKED', note: '', sourceId: 'oa-meet-1', roomId: 'oa-room-1',
    startsAt: '2026-12-15T08:00', endsAt: '2026-12-15T09:00',
  }), merge: false }]));
  await expectAllow('chủ dời giờ giữ phòng', oaW('oa-staff', [{ id: 'hold-oa-meet-1', data: { startsAt: '2026-12-15T10:00', endsAt: '2026-12-15T11:00' }, merge: true }]));
  await expectAllow('chủ hủy chỗ giữ', oaW('oa-staff', [{ id: 'hold-oa-meet-1', data: { status: 'CANCELLED' }, merge: true }]));
  await expectAllow('chủ giữ lại phòng đã hủy', oaW('oa-staff', [{ id: 'hold-oa-meet-1', data: { status: 'BOOKED', startsAt: '2026-12-15T13:00', endsAt: '2026-12-15T14:00' }, merge: true }]));
  await expectDeny('không ghi tiêu đề cuộc họp vào chỗ giữ', oaW('oa-staff', [{ id: 'hold-oa-meet-1', data: { title: 'Hop giao ban' }, merge: true }]));
  await expectAllow('chủ tạo chuyến nháp', oaW('oa-staff', [{ id: 'oa-trip-draft', data: oaDoc('oa-trip-draft', 'oa-staff', { kind: 'TRIP', status: 'DRAFT', title: 'Di Nha Trang', departmentCode: 'PHONG_KINH_DOANH' }), merge: false }]));
  await expectDeny('không đổi phòng khi sửa nháp', oaW('oa-staff', [{ id: 'oa-trip-draft', data: { departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' }, merge: true }]));
  await expectAllow('chủ tạo cuộc họp để hủy', oaW('oa-staff', [{ id: 'oa-meet-2', data: oaDoc('oa-meet-2', 'oa-staff', { participantUids: ['oa-staff'] }), merge: false }]));
  await expectAllow('hành chính hủy cuộc họp của người khác', oaW('oa-hcns', [{ id: 'oa-meet-2', data: { status: 'CANCELLED' }, merge: true }]));
  await expectAllow('hành chính gán lái xe', oaW('oa-hcns-nv', [{ id: 'oa-req-1', data: { driverUid: 'oa-hcns-nv', driverName: 'An Thu' }, merge: true }]));
  await expectDeny('chủ không gán lái xe sau khi duyệt', oaW('oa-staff', [{ id: 'oa-req-1', data: { driverUid: 'oa-staff', driverName: 'An Thu' }, merge: true }]));
  await expectAllow('hành chính xóa ô giờ', deleteDoc(oaRef(oaHcnsDb, 'vs-oa-car-1-20261215T0800')));
  await expectAllow('chủ tạo thông báo nội bộ', oaW('oa-staff', [{ id: 'oa-note-1', data: oaDoc('oa-note-1', 'oa-staff', {
    kind: 'NOTICE', status: 'NEW', title: 'Lịch họp nội bộ', confidential: true, participantUids: ['oa-peer'],
  }), merge: false }]));
  await expectDeny('nhân viên hành chính không đọc thông báo nội bộ', getDoc(oaRef(oaClerkDb, 'oa-note-1')));
  await expectAllow('người được mời đọc thông báo nội bộ', getDoc(oaRef(oaPeerDb, 'oa-note-1')));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'erp_office_admin', 'oa-trip-1'), oaDoc('oa-trip-1', 'oa-staff', { kind: 'TRIP', status: 'APPROVED', title: 'Di Da Nang', departmentCode: 'PHONG_KINH_DOANH', participantUids: ['oa-staff'] }));
    await setDoc(doc(db, 'erp_office_admin', 'oa-trip-2'), oaDoc('oa-trip-2', 'oa-staff', { kind: 'TRIP', status: 'APPROVED', title: 'Di Hue', departmentCode: 'PHONG_KINH_DOANH', participantUids: ['oa-staff'] }));
    await setDoc(doc(db, 'erp_approvals', 'apr-oa-slip'), {
      id: 'apr-oa-slip', status: 'Chờ phê duyệt', entity: 'MIG', title: 'Xe', requesterUid: 'oa-staff',
      sourceId: 'oa-req-1', sourceType: 'erp_office_admin', moduleCode: '27_HANH_CHINH', kind: 'VEHICLE_REQ', brief: '', departmentCode: 'PHONG_KINH_DOANH',
    });
  });
  await expectDeny('trưởng phòng kinh doanh không chốt phiếu xe', updateDoc(doc(oaKdDb, 'erp_approvals', 'apr-oa-slip'), { status: 'Đã phê duyệt' }));
  await expectAllow('trưởng phòng hành chính chốt phiếu xe', updateDoc(doc(oaHcnsDb, 'erp_approvals', 'apr-oa-slip'), { status: 'Đã phê duyệt' }));
  await expectAllow('trưởng phòng hành chính đặt ngưỡng', oaW('oa-hcns', [{ id: 'oa-limit-MIG', data: oaDoc('oa-limit-MIG', 'oa-hcns', {
    kind: 'THRESHOLD', status: 'ACTIVE', title: 'Nguong MIG', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', limitVnd: 8000000, confidential: false,
  }), merge: false }]));
  await expectAllow('nhân sự đọc ngưỡng của pháp nhân', getDoc(oaRef(oaStaffDb, 'oa-limit-MIG')));
  await expectDeny('không gắn phiếu xe thành công tác phí', setDoc(doc(oaStaffDb, 'erp_approvals', 'apr-oa-spoof'), {
    id: 'apr-oa-spoof', status: 'Chờ phê duyệt', entity: 'MIG', title: 'Xe', requesterUid: 'oa-staff',
    sourceId: 'oa-req-1', sourceType: 'erp_office_admin', moduleCode: '27_HANH_CHINH', kind: 'VEHICLE_REQ', brief: 'CLAIM', departmentCode: 'PHONG_KINH_DOANH',
  }));
  await expectAllow('chủ lập đề nghị dưới ngưỡng', oaW('oa-staff', [{ id: 'claim-oa-trip-1', data: oaDoc('claim-oa-trip-1', 'oa-staff', {
    kind: 'TRIP_CLAIM', status: 'PENDING', title: 'Cong tac phi', departmentCode: 'PHONG_KINH_DOANH', tripId: 'oa-trip-1', limitVnd: 8000000,
    approvalId: 'apr-oa-claim-1', lines: [{ id: 'l1', label: 'Ve', amountVnd: 1000000 }], totalVnd: 1000000, participantUids: ['oa-staff'],
  }), merge: false }]));
  await expectAllow('trưởng phòng đọc đề nghị của phòng mình', getDoc(oaRef(oaKdDb, 'claim-oa-trip-1')));
  await expectDeny('trưởng phòng khác không đọc đề nghị', getDoc(oaRef(oaRdDb, 'claim-oa-trip-1')));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_approvals', 'apr-oa-claim-1'), {
      id: 'apr-oa-claim-1', status: 'Đã phê duyệt', entity: 'MIG', title: 'Phi', requesterUid: 'oa-staff',
      sourceId: 'claim-oa-trip-1', sourceType: 'erp_office_admin', kind: 'TRIP_CLAIM', brief: 'CLAIM', departmentCode: 'PHONG_KINH_DOANH',
    });
  });
  await expectDeny('hành chính không duyệt đề nghị của phòng khác', oaW('oa-hcns', [{ id: 'claim-oa-trip-1', data: { status: 'APPROVED' }, merge: true }]));
  await expectAllow('trưởng phòng duyệt đề nghị dưới ngưỡng', oaW('oa-kd-head', [{ id: 'claim-oa-trip-1', data: { status: 'APPROVED' }, merge: true }]));
  await expectAllow('chủ lập đề nghị vượt ngưỡng', oaW('oa-staff', [{ id: 'claim-oa-trip-2', data: oaDoc('claim-oa-trip-2', 'oa-staff', {
    kind: 'TRIP_CLAIM', status: 'PENDING', title: 'Cong tac phi lon', departmentCode: 'PHONG_KINH_DOANH', tripId: 'oa-trip-2', limitVnd: 8000000,
    approvalId: 'apr-oa-claim-2', lines: [{ id: 'l1', label: 'Ve', amountVnd: 9000000 }], totalVnd: 9000000, participantUids: ['oa-staff'],
  }), merge: false }]));
  await expectDeny('Ban giám đốc không duyệt vượt ngưỡng khi phòng chưa duyệt', oaW('oa-bgd', [{ id: 'claim-oa-trip-2', data: { status: 'APPROVED' }, merge: true }]));
  await expectAllow('trưởng phòng xác nhận đề nghị vượt ngưỡng', oaW('oa-kd-head', [{ id: 'claim-oa-trip-2', data: { status: 'DEPT_OK' }, merge: true }]));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_approvals', 'apr-oa-claim-2'), {
      id: 'apr-oa-claim-2', status: 'Đã phê duyệt', entity: 'MIG', title: 'Phi lon', requesterUid: 'oa-staff',
      sourceId: 'claim-oa-trip-2', sourceType: 'erp_office_admin', kind: 'TRIP_CLAIM', brief: 'BOARD', departmentCode: 'PHONG_KINH_DOANH',
    });
  });
  await expectAllow('Ban giám đốc duyệt sau bước phòng', oaW('oa-bgd', [{ id: 'claim-oa-trip-2', data: { status: 'APPROVED' }, merge: true }]));

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'erp_users', 'oa-staff'), { status: 'LOCKED' });
  });
  await expectDeny('tài khoản khóa không đọc phòng', getDoc(oaRef(oaStaffDb, 'oa-room-1')));

  // --- erp_hr_office: tuyển dụng, quyết định, đào tạo, KPI ---
  const hro = (uid: string) => testEnv.authenticatedContext(uid, { email: `${uid}@mig.com.vn`, email_verified: true }).firestore();
  const hroHc = hro('hro-hc');
  const hroHead = hro('hro-hch');
  const hroMvn = hro('hro-mvn');
  const hroKdHead = hro('hro-kdh');
  const hroQa = hro('hro-qa');
  const hroKt = hro('hro-kt');
  const hroBgd = hro('hro-bgd');
  const hroBgm = hro('hro-bgm');
  const officeKinds = ['REQ', 'CAN', 'INT', 'DEC', 'CAS', 'PLN', 'CRS', 'ENR', 'ONB', 'SET', 'REV'];
  const ownKinds = ['REQ', 'ENR', 'ONB', 'REV', 'PLN', 'SET'];
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const person = (id: string, departmentCode: string, entity: string, role = 'STAFF') =>
      setDoc(doc(db, 'erp_users', id), { id, email: `${id}@mig.com.vn`, fullName: id, role, roleCode: role, accountKind: 'STAFF', departmentCode, entity, status: 'ACTIVE' });
    await person('hro-hc', 'PHONG_HANH_CHINH_NHAN_SU', 'MIG');
    await person('hro-hch', 'PHONG_HANH_CHINH_NHAN_SU', 'MIG', 'DEPT_HEAD');
    await person('hro-mvn', 'PHONG_KINH_DOANH', 'MVN');
    await person('hro-kdh', 'PHONG_KINH_DOANH', 'MIG', 'DEPT_HEAD');
    await person('hro-qa', 'PHONG_QA_QC', 'MIG', 'DEPT_HEAD');
    await person('hro-kt', 'PHONG_TAI_CHINH_KE_TOAN', 'MIG');
    await person('hro-bgd', 'BAN_TONG_GIAM_DOC', 'ALL');
    await person('hro-bgm', 'BAN_TONG_GIAM_DOC', 'MIG');
  });
  const hroRef = (db: ReturnType<typeof hro>, id: string) => doc(db, 'erp_hr_office', id);
  const stamp = '2026-12-01T00:00:00.000Z';
  const req = (id: string, over: Record<string, unknown> = {}) => ({
    id, kind: 'REQ', entity: 'MIG', status: 'D', dept: 'PHONG_KINH_DOANH', owner: 'staff-1', viewers: [],
    body: { title: 'Kỹ sư thử nghiệm', note: 'Mô tả vị trí', qty: 1, reason: 'Thiếu người' },
    by: 'staff-1', at: stamp, up: stamp, ...over
  });
  // Ghi erp_hr_office đi qua đúng lõi xét quyền của hàm writeHrOffice, rồi ghi bằng quyền máy chủ.
  const hrW = (who: { uid: string; email: string; admin?: boolean }, writes: HrWrite[]) =>
    testEnv.withSecurityRulesDisabled(async (ctx) => {
      const fs = ctx.firestore();
      const read = async (path: string) => {
        const snap = await getDoc(doc(fs, path));
        return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
      };
      const claims = { email: who.email, email_verified: true, ...(who.admin ? { admin: true } : {}) };
      const planned = await planHrWrites({ uid: who.uid, email: who.email, emailVerified: true, claims }, writes, read);
      if (!planned.ok) throw new Error(`${planned.code}: ${planned.message}`);
      const batch = writeBatch(fs);
      for (const w of planned.plan) batch.set(doc(fs, 'erp_hr_office', w.id), w.data, { merge: w.merge });
      await batch.commit();
    });
  await expectDeny('trình duyệt không ghi thẳng hồ sơ nhân sự', setDoc(hroRef(staff, 'hro-direct'), req('hro-direct')));
  await expectAllow('phòng ban tạo yêu cầu tuyển của mình', hrW({ uid: 'staff-1', email: 'staff@mig.com.vn' }, [{ id: 'hro-req-1', data: req('hro-req-1'), merge: false }]));
  await expectDeny('không tạo yêu cầu cho phòng khác', hrW({ uid: 'staff-1', email: 'staff@mig.com.vn' }, [{ id: 'hro-req-x', data: req('hro-req-x', { dept: 'PHONG_QA_QC' }), merge: false }]));
  await expectDeny('nhân viên không tạo hồ sơ ứng viên', hrW({ uid: 'staff-1', email: 'staff@mig.com.vn' }, [{ id: 'hro-can-x', data: req('hro-can-x', { kind: 'CAN', owner: '', status: 'N' }), merge: false }]));
  await expectDeny('yêu cầu mới phải là nháp', hrW({ uid: 'staff-1', email: 'staff@mig.com.vn' }, [{ id: 'hro-req-p', data: req('hro-req-p', { status: 'P' }), merge: false }]));
  await expectDeny('khách chưa đăng nhập không đọc yêu cầu', getDoc(hroRef(guest, 'hro-req-1')));
  await expectDeny('nhân sự MVN không đọc yêu cầu MIG', getDoc(hroRef(hroMvn, 'hro-req-1')));
  await expectAllow('HC-NS đọc yêu cầu cùng pháp nhân', getDoc(hroRef(hroHc, 'hro-req-1')));
  await expectAllow('chủ list yêu cầu của mình', getDocs(query(collection(staff, 'erp_hr_office'), where('owner', '==', 'staff-1'), where('kind', 'in', ownKinds))));
  await expectDeny('nhân viên không list cả pháp nhân', getDocs(query(collection(staff, 'erp_hr_office'), where('entity', '==', 'MIG'))));
  await expectAllow('HC-NS list hồ sơ pháp nhân mình', getDocs(query(collection(hroHc, 'erp_hr_office'), where('entity', '==', 'MIG'), where('kind', 'in', officeKinds))));
  await expectDeny('HC-NS MIG không list MVN', getDocs(query(collection(hroHc, 'erp_hr_office'), where('entity', '==', 'MVN'))));

  const candidate = {
    id: 'hro-can-1', kind: 'CAN', entity: 'MIG', status: 'N', dept: 'PHONG_KINH_DOANH', owner: '', viewers: ['staff-1'],
    body: { title: 'Nguyễn Thử', note: '', contact: '0900000001', cvLink: 'https://files.example.test/cv.pdf' },
    by: 'hro-hc', at: stamp, up: stamp
  };
  await expectAllow('HC-NS tạo hồ sơ ứng viên', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-can-1', data: candidate, merge: false }]));
  await expectDeny('liên kết CV phải là http', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-can-js', data: { ...candidate, id: 'hro-can-js', body: { ...candidate.body, cvLink: 'javascript:alert(1)' } }, merge: false }]));
  await expectDeny('đồng nghiệp không được gán thì không đọc ứng viên', getDoc(hroRef(hroKdHead, 'hro-can-1')));
  await expectAllow('người phỏng vấn đọc hồ sơ ứng viên', getDoc(hroRef(staff, 'hro-can-1')));
  await expectAllow('người phỏng vấn list hồ sơ được gán', getDocs(query(collection(staff, 'erp_hr_office'), where('viewers', 'array-contains', 'staff-1'))));
  await expectDeny('nhân viên không sửa hồ sơ ứng viên', hrW({ uid: 'staff-1', email: 'staff@mig.com.vn' }, [{ id: 'hro-can-1', data: { ...candidate, body: { ...candidate.body, contact: '099' } }, merge: false }]));

  const interview = {
    id: 'hro-int-1', kind: 'INT', entity: 'MIG', status: 'O', dept: 'PHONG_KINH_DOANH', owner: '', viewers: ['staff-1'],
    body: { title: 'Phỏng vấn Nguyễn Thử', note: '', ref: 'hro-can-1', score: 0, comment: '' },
    by: 'hro-hc', at: stamp, up: stamp
  };
  await expectAllow('HC-NS tạo lịch phỏng vấn', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-int-1', data: interview, merge: false }]));
  await expectAllow('người phỏng vấn ghi điểm', hrW({ uid: 'staff-1', email: 'staff@mig.com.vn' }, [{ id: 'hro-int-1', data: { ...interview, up: '2026-12-02T00:00:00.000Z', body: { ...interview.body, score: 8, comment: 'Đạt' } }, merge: false }]));
  await expectDeny('người phỏng vấn không đổi phòng', hrW({ uid: 'staff-1', email: 'staff@mig.com.vn' }, [{ id: 'hro-int-1', data: { ...interview, dept: 'PHONG_QA_QC' }, merge: false }]));

  const pay = {
    id: 'pay-hro-dec-1', kind: 'PAY', entity: 'MIG', status: 'D', dept: 'PHONG_KINH_DOANH', owner: '', viewers: [],
    ref: 'hro-dec-1', body: { amount: 1500000, subject: 'staff-1' }, by: 'hro-hc', at: stamp, up: stamp
  };
  const payMvn = { ...pay, id: 'pay-mvn-1', entity: 'MVN', owner: '', ref: 'hro-dec-mvn', by: 'boss-1', body: { amount: 900000, subject: 'hro-mvn' } };
  await expectDeny('nhân viên không ghi mức lương', hrW({ uid: 'staff-1', email: 'staff@mig.com.vn' }, [{ id: 'pay-hro-dec-1', data: { ...pay, by: 'staff-1' }, merge: false }]));
  await expectDeny('kế toán không ghi lương', hrW({ uid: 'hro-kt', email: 'hro-kt@mig.com.vn' }, [{ id: 'pay-hro-dec-1', data: { ...pay, by: 'hro-kt' }, merge: false }]));
  await expectAllow('HC-NS ghi mức lương nháp', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'pay-hro-dec-1', data: pay, merge: false }]));
  await expectAllow('quản trị ghi lương pháp nhân khác', hrW({ uid: 'boss-1', email: 'owner@mig.com.vn', admin: true }, [{ id: 'pay-mvn-1', data: payMvn, merge: false }]));
  await expectDeny('nhân viên không đọc mức lương nháp', getDoc(hroRef(staff, 'pay-hro-dec-1')));
  await expectDeny('trưởng phòng chuyên môn không đọc mức lương', getDoc(hroRef(hroKdHead, 'pay-hro-dec-1')));
  await expectAllow('trưởng phòng HC-NS đọc mức lương', getDoc(hroRef(hroHead, 'pay-hro-dec-1')));
  await expectAllow('kế toán MIG đọc lương MIG', getDoc(hroRef(hroKt, 'pay-hro-dec-1')));
  await expectDeny('kế toán MIG không đọc lương MVN', getDoc(hroRef(hroKt, 'pay-mvn-1')));
  await expectDeny('HC-NS MIG không đọc lương MVN', getDoc(hroRef(hroHc, 'pay-mvn-1')));
  await expectDeny('Ban TGĐ MIG không đọc lương MVN', getDoc(hroRef(hroBgm, 'pay-mvn-1')));
  await expectAllow('Ban TGĐ pháp nhân ALL đọc lương MVN', getDoc(hroRef(hroBgd, 'pay-mvn-1')));
  await expectAllow('kế toán list lương pháp nhân mình', getDocs(query(collection(hroKt, 'erp_hr_office'), where('kind', '==', 'PAY'), where('entity', '==', 'MIG'))));
  await expectDeny('trưởng phòng không list lương', getDocs(query(collection(hroKdHead, 'erp_hr_office'), where('kind', '==', 'PAY'), where('entity', '==', 'MIG'))));
  await expectDeny('mức lương không kèm ghi chú', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'pay-hro-bad', data: { ...pay, id: 'pay-hro-bad', body: { amount: 1, subject: 'staff-1', note: 'lộ' } }, merge: false }]));

  const decision = {
    id: 'hro-dec-1', kind: 'DEC', entity: 'MIG', status: 'D', dept: 'PHONG_KINH_DOANH', owner: 'staff-1', viewers: [],
    body: { title: 'Điều chuyển Trần Mẫu', note: 'Nội dung', code: 'QĐ-MIG-2026-001', seq: 1, year: 2026, decisionType: 'DIEU_CHUYEN' },
    by: 'hro-hc', at: stamp, up: stamp
  };
  await expectAllow('HC-NS lập quyết định nháp', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-dec-1', data: decision, merge: false }]));
  await hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-dec-1', data: decision, merge: false, ifMatch: '' }]).then(
    () => { throw new Error('EXPECTED DENY: số quyết định đã dùng thì không tạo lại'); },
    (error: Error) => { if (!String(error.message).startsWith('aborted:')) throw error; }
  );
  await expectDeny('nhân sự không đọc quyết định nháp', getDoc(hroRef(staff, 'hro-dec-1')));
  await expectDeny('chuyên viên HC-NS không tự ban hành', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-dec-1', data: { ...decision, status: 'I', up: '2026-12-02T00:00:00.000Z' }, merge: false }]));
  await expectAllow('trưởng phòng HC-NS ban hành', hrW({ uid: 'hro-hch', email: 'hro-hch@mig.com.vn' }, [{ id: 'hro-dec-1', data: { ...decision, status: 'I', up: '2026-12-02T00:00:00.000Z' }, merge: false }]));
  await expectDeny('không sửa quyết định đã ban hành', hrW({ uid: 'hro-hch', email: 'hro-hch@mig.com.vn' }, [{ id: 'hro-dec-1', data: { ...decision, status: 'I', up: '2026-12-03T00:00:00.000Z', body: { ...decision.body, note: 'Sửa' } }, merge: false }]));
  await expectDeny('nội dung quyết định không chứa số tiền', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-dec-leak', data: { ...decision, id: 'hro-dec-leak', body: { ...decision.body, note: 'Lương 1500000' } }, merge: false }]));
  await expectDeny('quyết định không có khóa lương', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-dec-amt', data: { ...decision, id: 'hro-dec-amt', body: { ...decision.body, amount: 1500000 } }, merge: false }]));
  await expectAllow('nhân sự đọc quyết định của mình', getDoc(hroRef(staff, 'hro-dec-1')));
  await expectDeny('nhân sự không đọc mức lương khi quyết định chưa công bố', getDoc(hroRef(staff, 'pay-hro-dec-1')));
  const issuedPay = { ...pay, status: 'I', up: '2026-12-02T00:00:00.000Z' };
  await expectDeny('chuyên viên không tự công bố lương', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'pay-hro-dec-1', data: issuedPay, merge: false }]));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_hr_office', 'hro-dec-mvn'), { ...decision, id: 'hro-dec-mvn', entity: 'MVN', owner: 'hro-mvn', status: 'D' });
  });
  await expectDeny('không công bố lương khi chưa có quyết định ban hành', hrW({ uid: 'boss-1', email: 'owner@mig.com.vn', admin: true }, [{ id: 'pay-mvn-1', data: { ...payMvn, status: 'I', up: '2026-12-02T00:00:00.000Z' }, merge: false }]));
  await expectAllow('trưởng phòng công bố lương khi quyết định đã ban hành', hrW({ uid: 'hro-hch', email: 'hro-hch@mig.com.vn' }, [{ id: 'pay-hro-dec-1', data: issuedPay, merge: false }]));
  await expectAllow('nhân sự đọc mức lương đã ban hành của mình', getDoc(hroRef(staff, 'pay-hro-dec-1')));
  await expectDeny('nhân sự không đọc lương người khác', getDoc(hroRef(staff, 'pay-mvn-1')));
  await expectDeny('không sửa mức lương sau khi ban hành', hrW({ uid: 'hro-hch', email: 'hro-hch@mig.com.vn' }, [{ id: 'pay-hro-dec-1', data: { ...issuedPay, up: '2026-12-04T00:00:00.000Z', body: { ...issuedPay.body, amount: 9 } }, merge: false }]));
  await expectAllow('nhân sự list lương đã ban hành của mình', getDocs(query(collection(staff, 'erp_hr_office'), where('kind', '==', 'PAY'), where('status', '==', 'I'), where('body.subject', '==', 'staff-1'))));
  // Kế toán cần thấy quyết định ĐÃ BAN HÀNH có lương để chi trả; nhân viên thường và người ngoài thì không.
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const fs = ctx.firestore();
    const base = { ...decision, owner: 'hro-hc', status: 'I', body: { ...decision.body, hasPay: true } };
    await setDoc(doc(fs, 'erp_hr_office', 'hro-dec-kt1'), { ...base, id: 'hro-dec-kt1' });
    await setDoc(doc(fs, 'erp_hr_office', 'hro-dec-kt-mvn'), { ...base, id: 'hro-dec-kt-mvn', entity: 'MVN' });
    await setDoc(doc(fs, 'erp_hr_office', 'hro-dec-kt-nopay'), { ...base, id: 'hro-dec-kt-nopay', body: { ...decision.body, hasPay: false } });
    await setDoc(doc(fs, 'erp_hr_office', 'hro-dec-kt-draft'), { ...base, id: 'hro-dec-kt-draft', status: 'D' });
  });
  const ktDec = [where('kind', '==', 'DEC'), where('status', '==', 'I'), where('entity', '==', 'MIG'), where('body.hasPay', '==', true)];
  await expectAllow('kế toán đọc quyết định có lương đã ban hành', getDoc(hroRef(hroKt, 'hro-dec-kt1')));
  await expectAllow('kế toán list quyết định có lương đã ban hành', getDocs(query(collection(hroKt, 'erp_hr_office'), ...ktDec)));
  await expectDeny('kế toán không đọc quyết định không có lương', getDoc(hroRef(hroKt, 'hro-dec-kt-nopay')));
  await expectDeny('kế toán không đọc quyết định nháp', getDoc(hroRef(hroKt, 'hro-dec-kt-draft')));
  await expectDeny('kế toán MIG không đọc quyết định có lương của MVN', getDoc(hroRef(hroKt, 'hro-dec-kt-mvn')));
  await expectDeny('kế toán không list quyết định thiếu điều kiện có lương', getDocs(query(collection(hroKt, 'erp_hr_office'), where('kind', '==', 'DEC'), where('entity', '==', 'MIG'))));
  await expectDeny('nhân viên thường không đọc quyết định có lương của người khác', getDoc(hroRef(hroKdHead, 'hro-dec-kt1')));
  await expectDeny('nhân viên thường không list quyết định có lương', getDocs(query(collection(hroKdHead, 'erp_hr_office'), ...ktDec)));
  await expectDeny('khách chưa đăng nhập không đọc quyết định có lương', getDoc(hroRef(guest, 'hro-dec-kt1')));
  await expectDeny('kế toán không ghi quyết định', setDoc(hroRef(hroKt, 'hro-dec-kt1'), { ...decision, id: 'hro-dec-kt1' }));
  const caseFile = {
    id: 'hro-cas-1', kind: 'CAS', entity: 'MIG', status: 'O', dept: 'PHONG_KINH_DOANH', owner: 'staff-1', viewers: [],
    body: { title: 'Khiếu nại Trần Mẫu', note: 'Đang xem xét', caseKind: 'KHIEU_NAI', minutes: 'Biên bản thử', conclusion: '' },
    by: 'hro-hc', at: stamp, up: stamp
  };
  await expectAllow('HC-NS mở vụ việc', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-cas-1', data: caseFile, merge: false }]));
  await expectDeny('nhân sự không đọc vụ việc đang mở', getDoc(hroRef(staff, 'hro-cas-1')));
  await expectAllow('HC-NS đóng vụ việc', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-cas-1', data: { ...caseFile, status: 'C', up: '2026-12-02T00:00:00.000Z' }, merge: false }]));
  await expectAllow('nhân sự đọc vụ việc đã đóng', getDoc(hroRef(staff, 'hro-cas-1')));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_approvals', 'apr-hro-gate'), {
      id: 'apr-hro-gate', title: 'Trình quyết định thử', status: 'Chờ phê duyệt', brief: '',
      sourceType: 'erp_hr_office', moduleCode: '25_TUYEN_DUNG_KPI', sourceId: 'hro-dec-1',
      requesterUid: 'hro-hc', entity: 'MIG'
    });
  });
  const hroApproval = (db: ReturnType<typeof hro>) => doc(db, 'erp_approvals', 'apr-hro-gate');
  await expectDeny('trưởng phòng khác không duyệt tờ trình nhân sự', updateDoc(hroApproval(hroKdHead), { status: 'Đã phê duyệt' }));
  await expectDeny('chuyên viên HC-NS không duyệt tờ trình nhân sự', updateDoc(hroApproval(hroHc), { status: 'Đã phê duyệt' }));
  await expectAllow('trưởng phòng HC-NS duyệt tờ trình nhân sự', updateDoc(hroApproval(hroHead), { status: 'Đã phê duyệt' }));
  // Quyết định không lương (Tiếp nhận) không có pay-<id>: đọc thử bị từ chối, nên decideApproval không được đọc
  // phiếu lương khi body.hasPay khác true (src/utils/hrDecisionPay.ts), nếu không tờ trình kẹt "Chờ phê duyệt".
  await expectDeny('Ban TGĐ đọc phiếu lương không tồn tại bị từ chối', getDoc(hroRef(hroBgm, 'pay-hro-dec-khong-luong')));
  await expectAllow('Ban TGĐ đọc quyết định cần duyệt', getDoc(hroRef(hroBgm, 'hro-dec-1')));
  await expectAllow('Ban TGĐ đọc phiếu lương có thật của quyết định Tăng lương', getDoc(hroRef(hroBgm, 'pay-hro-dec-1')));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_approvals', 'apr-hro-tgd'), {
      id: 'apr-hro-tgd', title: 'Trình quyết định tiếp nhận', status: 'Chờ phê duyệt', brief: '',
      sourceType: 'erp_hr_office', moduleCode: '25_TUYEN_DUNG_KPI', sourceId: 'hro-dec-1',
      requesterUid: 'hro-hc', entity: 'MIG'
    });
  });
  await expectAllow('Ban TGĐ chốt tờ trình quyết định nhân sự', updateDoc(doc(hroBgm, 'erp_approvals', 'apr-hro-tgd'), { status: 'Đã phê duyệt' }));

  const review = {
    id: 'hro-rev-1', kind: 'REV', entity: 'MIG', status: 'S', dept: 'PHONG_KINH_DOANH', owner: 'staff-1', viewers: ['hro-kdh'],
    body: { title: 'Trần Mẫu', note: '', s: [], m: [], g: '' },
    by: 'staff-1', at: stamp, up: stamp
  };
  await expectDeny('không tự ghi sẵn xếp loại', hrW({ uid: 'staff-1', email: 'staff@mig.com.vn' }, [{ id: 'hro-rev-x', data: { ...review, id: 'hro-rev-x', body: { ...review.body, g: 'Tốt' } }, merge: false }]));
  await expectAllow('nhân viên mở phiếu tự đánh giá', hrW({ uid: 'staff-1', email: 'staff@mig.com.vn' }, [{ id: 'hro-rev-1', data: review, merge: false }]));
  await expectDeny('nhân viên không tự ghi điểm quản lý', hrW({ uid: 'staff-1', email: 'staff@mig.com.vn' }, [{ id: 'hro-rev-1', data: { ...review, body: { ...review.body, m: [{ id: 'a', score: 100 }] } }, merge: false }]));
  await expectAllow('trưởng phòng ghi đánh giá', hrW({ uid: 'hro-kdh', email: 'hro-kdh@mig.com.vn' }, [{ id: 'hro-rev-1', data: { ...review, status: 'M', up: '2026-12-02T00:00:00.000Z', body: { ...review.body, m: [{ id: 'a', score: 80 }] } }, merge: false }]));
  await expectDeny('trưởng phòng không sửa điểm tự đánh giá', hrW({ uid: 'hro-kdh', email: 'hro-kdh@mig.com.vn' }, [{ id: 'hro-rev-1', data: { ...review, status: 'M', body: { ...review.body, s: [{ id: 'a', score: 100 }], m: [{ id: 'a', score: 80 }] } }, merge: false }]));
  await expectDeny('trưởng phòng khác không đánh giá', hrW({ uid: 'hro-qa', email: 'hro-qa@mig.com.vn' }, [{ id: 'hro-rev-1', data: { ...review, status: 'M', up: '2026-12-03T00:00:00.000Z', body: { ...review.body, m: [{ id: 'a', score: 10 }] } }, merge: false }]));
  const selfGraded = {
    id: 'hro-rev-hc', kind: 'REV', entity: 'MIG', status: 'H', dept: 'PHONG_HANH_CHINH_NHAN_SU', owner: 'hro-hc', viewers: [],
    body: { title: 'Nguyễn Thử HC', note: '', s: [], m: [{ id: 'a', score: 100 }], g: 'Tốt', hn: '' },
    by: 'hro-hc', at: stamp, up: stamp
  };
  await expectDeny('HC-NS không tự tạo phiếu đã xếp loại', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-rev-hc', data: selfGraded, merge: false }]));
  await expectAllow('HC-NS mở phiếu tự đánh giá của mình', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-rev-hc', data: { ...selfGraded, status: 'S', body: { ...selfGraded.body, m: [], g: '' } }, merge: false }]));
  await expectDeny('HC-NS không tự ghi điểm quản lý', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-rev-hc', data: { ...selfGraded, status: 'S', up: '2026-12-02T00:00:00.000Z', body: { ...selfGraded.body, m: [{ id: 'a', score: 90 }], g: '' } }, merge: false }]));
  await expectAllow('HC-NS lưu điểm tự đánh giá của mình', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-rev-hc', data: { ...selfGraded, status: 'S', up: '2026-12-02T00:00:00.000Z', body: { ...selfGraded.body, s: [{ id: 'a', score: 70 }], m: [], g: '' } }, merge: false }]));
  await expectDeny('HC-NS không đổi phòng phiếu của mình', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-rev-hc', data: { ...selfGraded, status: 'S', dept: 'PHONG_KINH_DOANH', up: '2026-12-02T00:00:00.000Z', body: { ...selfGraded.body, s: [{ id: 'a', score: 70 }], m: [], g: '' } }, merge: false }]));
  await expectDeny('HC-NS không đổi người xem phiếu của mình', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-rev-hc', data: { ...selfGraded, status: 'S', viewers: ['hro-kdh'], up: '2026-12-02T00:00:00.000Z', body: { ...selfGraded.body, s: [{ id: 'a', score: 70 }], m: [], g: '' } }, merge: false }]));
  const adminRev = {
    id: 'hro-rev-admin', kind: 'REV', entity: 'MIG', status: 'S', dept: 'BAN_TONG_GIAM_DOC', owner: 'boss-1', viewers: [],
    body: { title: 'Quản trị', note: '', s: [], m: [], g: '', hn: '' },
    by: 'boss-1', at: stamp, up: stamp
  };
  await expectAllow('quản trị mở phiếu tự đánh giá', hrW({ uid: 'boss-1', email: 'owner@mig.com.vn', admin: true }, [{ id: 'hro-rev-admin', data: adminRev, merge: false }]));
  await expectAllow('quản trị lưu điểm tự đánh giá', hrW({ uid: 'boss-1', email: 'owner@mig.com.vn', admin: true }, [{ id: 'hro-rev-admin', data: { ...adminRev, up: '2026-12-02T00:00:00.000Z', body: { ...adminRev.body, s: [{ id: 'a', score: 80 }] } }, merge: false }]));
  await expectDeny('quản trị không đổi phòng phiếu của mình', hrW({ uid: 'boss-1', email: 'owner@mig.com.vn', admin: true }, [{ id: 'hro-rev-admin', data: { ...adminRev, dept: 'PHONG_KINH_DOANH', up: '2026-12-02T00:00:00.000Z', body: { ...adminRev.body, s: [{ id: 'a', score: 80 }] } }, merge: false }]));
  await expectDeny('quản trị không đổi người xem phiếu của mình', hrW({ uid: 'boss-1', email: 'owner@mig.com.vn', admin: true }, [{ id: 'hro-rev-admin', data: { ...adminRev, viewers: ['hro-kdh'], up: '2026-12-02T00:00:00.000Z', body: { ...adminRev.body, s: [{ id: 'a', score: 80 }] } }, merge: false }]));
  await expectDeny('quản trị không tự xếp loại', hrW({ uid: 'boss-1', email: 'owner@mig.com.vn', admin: true }, [{ id: 'hro-rev-admin', data: { ...adminRev, status: 'H', up: '2026-12-03T00:00:00.000Z', body: { ...adminRev.body, g: 'Tốt' } }, merge: false }]));
  const bgdRev = {
    id: 'hro-rev-bgd', kind: 'REV', entity: 'MIG', status: 'S', dept: 'BAN_TONG_GIAM_DOC', owner: 'hro-bgm', viewers: [],
    body: { title: 'Ban TGĐ', note: '', s: [], m: [], g: '', hn: '' },
    by: 'hro-bgm', at: stamp, up: stamp
  };
  await expectAllow('Ban TGĐ mở phiếu tự đánh giá', hrW({ uid: 'hro-bgm', email: 'hro-bgm@mig.com.vn' }, [{ id: 'hro-rev-bgd', data: bgdRev, merge: false }]));
  await expectAllow('Ban TGĐ lưu điểm tự đánh giá', hrW({ uid: 'hro-bgm', email: 'hro-bgm@mig.com.vn' }, [{ id: 'hro-rev-bgd', data: { ...bgdRev, up: '2026-12-02T00:00:00.000Z', body: { ...bgdRev.body, s: [{ id: 'a', score: 75 }] } }, merge: false }]));
  await expectDeny('Ban TGĐ không đổi phòng phiếu của mình', hrW({ uid: 'hro-bgm', email: 'hro-bgm@mig.com.vn' }, [{ id: 'hro-rev-bgd', data: { ...bgdRev, dept: 'PHONG_KINH_DOANH', up: '2026-12-02T00:00:00.000Z', body: { ...bgdRev.body, s: [{ id: 'a', score: 75 }] } }, merge: false }]));
  await expectDeny('Ban TGĐ không đổi người xem phiếu của mình', hrW({ uid: 'hro-bgm', email: 'hro-bgm@mig.com.vn' }, [{ id: 'hro-rev-bgd', data: { ...bgdRev, viewers: ['hro-kdh'], up: '2026-12-02T00:00:00.000Z', body: { ...bgdRev.body, s: [{ id: 'a', score: 75 }] } }, merge: false }]));
  await expectAllow('HC-NS xếp loại phiếu người khác', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-rev-1', data: { ...review, status: 'H', up: '2026-12-04T00:00:00.000Z', body: { ...review.body, m: [{ id: 'a', score: 80 }], g: 'Tốt' } }, merge: false }]));

  const kpiSet = {
    id: 'hro-set-1', kind: 'SET', entity: 'MIG', status: 'Y', dept: 'PHONG_KINH_DOANH', owner: 'hro-hc', viewers: [],
    body: { title: 'KPI kinh doanh', note: '', criteria: [{ id: 'a', name: 'Tiến độ', weight: 100, target: 'Đúng hạn' }] },
    by: 'hro-hc', at: stamp, up: stamp
  };
  await expectAllow('HC-NS tạo bộ KPI', hrW({ uid: 'hro-hc', email: 'hro-hc@mig.com.vn' }, [{ id: 'hro-set-1', data: kpiSet, merge: false }]));
  await expectAllow('nhân viên phòng đọc bộ KPI', getDocs(query(collection(staff, 'erp_hr_office'), where('kind', '==', 'SET'), where('dept', '==', 'PHONG_KINH_DOANH'), where('entity', '==', 'MIG'))));
  await expectDeny('phòng khác không đọc bộ KPI', getDocs(query(collection(hroMvn, 'erp_hr_office'), where('kind', '==', 'SET'), where('dept', '==', 'PHONG_KINH_DOANH'), where('entity', '==', 'MIG'))));
  await expectDeny('nhân viên không xóa hồ sơ', deleteDoc(hroRef(staff, 'hro-req-1')));
  await expectAllow('quản trị xóa hồ sơ nhân sự', deleteDoc(hroRef(claimAdmin, 'hro-req-1')));

  // Phân hệ 19 duyệt phiếu 26_CONG_VAN: Từ chối từng vượt trần 1000 biểu thức (Duyệt thì vừa lọt).
  const cvPerson = (id: string, email: string, departmentCode: string, role = 'STAFF') => ({
    id, fullName: 'Người thử', email, departmentCode, role, roleCode: role, accountKind: 'STAFF', entity: 'MIG', status: 'ACTIVE', customSubsystems: []
  });
  const cvTicket = (id: string) => ({
    id, title: 'Công văn đi: Trích yếu thử (2026-03-02)', dept: 'Phòng Kinh doanh', requester: 'Kinh doanh thử',
    requesterUid: 'cv-kd', createdByUid: 'cv-kd', entity: 'MIG', status: 'Chờ phê duyệt', createdAt: '15/12/2026',
    sourceType: 'erp_office_registers', sourceId: 'cvout-x', moduleCode: '26_CONG_VAN', kind: 'OUT', updatedAt: '2026-12-15T01:00:00.000Z'
  });
  const cvIds = ['apr-cv-ok', 'apr-cv-no', 'apr-cv-mail', 'apr-cv-deny', 'apr-cv-self', 'apr-cv-empty', 'apr-cv-swap', 'apr-cv-seal'];
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const root = ctx.firestore();
    await setDoc(doc(root, 'erp_users', 'cv-kd'), cvPerson('cv-kd', 'cv-kd@mig.com.vn', 'PHONG_KINH_DOANH'));
    await setDoc(doc(root, 'erp_users', 'cv-kd2'), cvPerson('cv-kd2', 'cv-kd2@mig.com.vn', 'PHONG_KINH_DOANH'));
    await setDoc(doc(root, 'erp_users', 'cv-tgd'), cvPerson('cv-tgd', 'cv-tgd@mig.com.vn', 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN'));
    // Tổng GĐ chỉ gắn hồ sơ qua email (mã hồ sơ khác uid).
    await setDoc(doc(root, 'erp_users', 'prof-cv-tgd2'), cvPerson('prof-cv-tgd2', 'cv-tgd2@mig.com.vn', 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN'));
    await setDoc(doc(root, 'erp_user_by_email', 'cv-tgd2@mig.com.vn'), { profileId: 'prof-cv-tgd2', email: 'cv-tgd2@mig.com.vn' });
    for (const id of cvIds) await setDoc(doc(root, 'erp_approvals', id), id === 'apr-cv-seal' ? { ...cvTicket(id), kind: 'REQ', title: 'Đề nghị đóng dấu thử' } : cvTicket(id));
  });
  const cvDb = (uid: string, email: string) => testEnv.authenticatedContext(uid, { email, email_verified: true }).firestore();
  const cvBoard = cvDb('cv-tgd', 'cv-tgd@mig.com.vn');
  const cvBoardMail = cvDb('uid-cv-tgd2', 'cv-tgd2@mig.com.vn');
  // Đúng dạng ghi của decideApproval (ERPContext): setDoc merge cả phiếu.
  const cvDecide = (fs: ReturnType<typeof cvDb>, id: string, uid: string, decision: string, reason: string, extra: Record<string, unknown> = {}) =>
    setDoc(doc(fs, 'erp_approvals', id), {
      ...cvTicket(id), ...extra, status: decision,
      ...(decision === 'Từ chối' ? { rejectReason: reason } : {}),
      decisionComment: reason, approvedBy: 'Tổng Giám đốc', approvedByUid: uid, approverEntity: 'MIG', approverDept: 'BAN_TONG_GIAM_DOC',
      approvedAt: '16/12/2026', decidedByUid: uid, updatedAt: '2026-12-16T01:00:00.000Z'
    }, { merge: true });
  await expectAllow('Tổng GĐ duyệt công văn đi', cvDecide(cvBoard, 'apr-cv-ok', 'cv-tgd', 'Đã phê duyệt', ''));
  await expectAllow('Tổng GĐ từ chối công văn đi có lý do', cvDecide(cvBoard, 'apr-cv-no', 'cv-tgd', 'Từ chối', 'Sai số liệu ở mục 2'));
  await expectAllow('Tổng GĐ từ chối đề nghị đóng dấu', cvDecide(cvBoard, 'apr-cv-seal', 'cv-tgd', 'Từ chối', 'Chưa đủ hồ sơ', { kind: 'REQ', title: 'Đề nghị đóng dấu thử' }));
  await expectAllow('Tổng GĐ gắn hồ sơ qua email từ chối công văn đi', cvDecide(cvBoardMail, 'apr-cv-mail', 'uid-cv-tgd2', 'Từ chối', 'Trả lại'));
  await expectDeny('nhân viên không liên quan không từ chối được', cvDecide(cvDb('cv-kd2', 'cv-kd2@mig.com.vn'), 'apr-cv-deny', 'cv-kd2', 'Từ chối', 'Không đồng ý'));
  await expectDeny('nhân viên không liên quan không duyệt được', cvDecide(cvDb('cv-kd2', 'cv-kd2@mig.com.vn'), 'apr-cv-deny', 'cv-kd2', 'Đã phê duyệt', ''));
  await expectDeny('người trình không tự từ chối phiếu', cvDecide(cvDb('cv-kd', 'cv-kd@mig.com.vn'), 'apr-cv-self', 'cv-kd', 'Từ chối', 'Rút lại'));
  await expectDeny('từ chối thiếu lý do bị chặn', cvDecide(cvBoard, 'apr-cv-empty', 'cv-tgd', 'Từ chối', ''));
  await expectDeny('không đổi nguồn phiếu khi từ chối', cvDecide(cvBoard, 'apr-cv-swap', 'cv-tgd', 'Từ chối', 'Lý do', { sourceType: 'erp_contracts' }));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const root = ctx.firestore();
    assert.equal((await getDoc(doc(root, 'erp_approvals', 'apr-cv-no'))).get('status'), 'Từ chối');
    assert.equal((await getDoc(doc(root, 'erp_approvals', 'apr-cv-no'))).get('rejectReason'), 'Sai số liệu ở mục 2');
    assert.equal((await getDoc(doc(root, 'erp_approvals', 'apr-cv-ok'))).get('status'), 'Đã phê duyệt');
    assert.equal((await getDoc(doc(root, 'erp_approvals', 'apr-cv-deny'))).get('status'), 'Chờ phê duyệt');
  });

  // Kiêm nhiệm có quyền thao tác: erp_users.extraDeptUntil = { mã phòng: hạn (ms) } do máy chủ ghi (functions/src/extraDepartments.ts).
  {
    const FAR = Date.UTC(9999, 11, 31);
    const PAST = Date.now() - 60 * 1000;
    const secUser = (id: string, extra: Record<string, unknown>) => ({
      id, fullName: id, email: `${id}@mig.com.vn`, role: 'STAFF', roleCode: 'STAFF', accountKind: 'STAFF',
      departmentCode: 'PHONG_CSKH_BAO_HANH', entity: 'MIG', status: 'ACTIVE', ...extra,
    });
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'erp_users', 'sec-tung'), secUser('sec-tung', { extraDeptUntil: { PHONG_MUA_HANG_KHO: FAR, KHOI_RD_CONG_NGHE: FAR } }));
      await setDoc(doc(db, 'erp_users', 'sec-old'), secUser('sec-old', { extraDeptUntil: { PHONG_MUA_HANG_KHO: PAST, KHOI_RD_CONG_NGHE: PAST } }));
      await setDoc(doc(db, 'erp_users', 'sec-plain'), secUser('sec-plain', {}));
      await setDoc(doc(db, 'erp_users', 'sec-head'), secUser('sec-head', { role: 'DEPT_HEAD', roleCode: 'DEPT_HEAD', departmentCode: 'PHONG_QA_QC', extraDeptUntil: { PHONG_KINH_DOANH: FAR } }));
      await setDoc(doc(db, 'erp_users', 'sec-kdhead'), secUser('sec-kdhead', { role: 'DEPT_HEAD', roleCode: 'DEPT_HEAD', departmentCode: 'PHONG_KINH_DOANH' }));
      await setDoc(doc(db, 'erp_users', 'sec-admin'), secUser('sec-admin', { role: 'SUPREME_ADMIN', roleCode: 'SUPREME_ADMIN', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' }));
      // Trưởng phòng kiêm nhiệm (extraDeptHeadUntil do máy chủ ghi): còn hạn / hết hạn.
      await setDoc(doc(db, 'erp_users', 'sec-kdhead-kn'), secUser('sec-kdhead-kn', { extraDeptUntil: { PHONG_KINH_DOANH: FAR }, extraDeptHeadUntil: { PHONG_KINH_DOANH: FAR } }));
      await setDoc(doc(db, 'erp_users', 'sec-kdhead-old'), secUser('sec-kdhead-old', { extraDeptUntil: { PHONG_KINH_DOANH: PAST }, extraDeptHeadUntil: { PHONG_KINH_DOANH: PAST } }));
      await setDoc(doc(db, 'erp_users', 'sec-kdhead-locked'), secUser('sec-kdhead-locked', { status: 'LOCKED', extraDeptHeadUntil: { PHONG_KINH_DOANH: FAR } }));
    });
    const as = (uid: string, extra: Record<string, unknown> = {}) =>
      testEnv.authenticatedContext(uid, { email: `${uid}@mig.com.vn`, email_verified: true, ...extra }).firestore();
    const tung = as('sec-tung');
    const old = as('sec-old');
    const plain = as('sec-plain');
    const secAdmin = as('sec-admin', { admin: true });
    const inv = (id: string, entity = 'MIG') => ({ id, sku: 'SKU-K', name: 'Linh kien', stockQty: 1, unitPrice: 10, entity });

    // Thao tác thật ở phòng kiêm nhiệm (Mua hàng – Kho: kho hàng)
    await expectAllow('kiêm nhiệm Mua hàng – Kho ghi kho', setDoc(doc(tung, 'erp_inventory', 'inv-sec-1'), inv('inv-sec-1')));
    await expectAllow('kiêm nhiệm Mua hàng – Kho sửa kho', updateDoc(doc(tung, 'erp_inventory', 'inv-sec-1'), { stockQty: 5 }));
    await expectDeny('không kiêm nhiệm thì không ghi kho', setDoc(doc(plain, 'erp_inventory', 'inv-sec-2'), inv('inv-sec-2')));
    await expectDeny('kiêm nhiệm vẫn đúng pháp nhân', setDoc(doc(tung, 'erp_inventory', 'inv-sec-3'), inv('inv-sec-3', 'MVN')));
    await expectDeny('kiêm nhiệm hết hạn thì mất quyền', setDoc(doc(old, 'erp_inventory', 'inv-sec-4'), inv('inv-sec-4')));
    await expectDeny('kiêm nhiệm hết hạn không sửa kho', updateDoc(doc(old, 'erp_inventory', 'inv-sec-1'), { stockQty: 7 }));
    // Ban Công nghệ: người kiêm nhiệm ghi phiếu đánh giá khả thi
    const tech = (uid: string, id: string) => ({
      recordKind: 'PRODUCTION_COST', costSource: 'CONG_NGHE', feasible: true, costVnd: 5000, leadId: id, entity: 'MIG',
      status: 'DRAFT', code: 'KT-K', title: 'Danh gia kha thi', description: 'Mo ta', id: `ptech-${id}`,
      history: [{ at: '2026-12-17', by: 'x', byUid: uid, from: '', to: 'DRAFT', comment: 'x' }], requestedByUid: uid,
    });
    await expectAllow('kiêm nhiệm Ban Công nghệ ghi phiếu đánh giá', setDoc(doc(tung, 'erp_ecn', 'ptech-lead-sec'), tech('sec-tung', 'lead-sec')));
    await expectDeny('hết hạn kiêm nhiệm Ban Công nghệ thì không ghi', setDoc(doc(old, 'erp_ecn', 'ptech-lead-old'), tech('sec-old', 'lead-old')));
    await expectDeny('không kiêm nhiệm Ban Công nghệ thì không ghi', setDoc(doc(plain, 'erp_ecn', 'ptech-lead-plain'), tech('sec-plain', 'lead-plain')));

    // Không thành trưởng phòng qua kiêm nhiệm: trưởng QA kiêm Kinh doanh không làm được việc của Trưởng phòng KD
    const pol = (id: string) => ({ id, code: 'GIA-K', productName: 'C8i', basePrice: 0, entity: 'MIG' });
    await expectAllow('đối chứng: Trưởng phòng KD tạo chính sách giá', setDoc(doc(as('sec-kdhead'), 'erp_price_policies', 'pol-sec-1'), pol('pol-sec-1')));
    await expectDeny('trưởng phòng khác kiêm KD không thành Trưởng phòng KD', setDoc(doc(as('sec-head'), 'erp_price_policies', 'pol-sec-2'), pol('pol-sec-2')));
    // Chức danh trưởng phòng ở phòng kiêm nhiệm (extraDeptHeadUntil): có quyền trưởng phòng ở phòng đó
    await expectAllow('trưởng phòng KD kiêm nhiệm tạo chính sách giá', setDoc(doc(as('sec-kdhead-kn'), 'erp_price_policies', 'pol-sec-3'), pol('pol-sec-3')));
    await expectAllow('trưởng phòng KD kiêm nhiệm sửa trần chiết khấu', updateDoc(doc(as('sec-kdhead-kn'), 'erp_price_policies', 'pol-sec-3'), { maxDiscountPercentWithoutApproval: 12, maxAutoDiscountPercent: 12 }));
    await expectDeny('trưởng phòng KD kiêm nhiệm không sửa đơn giá', updateDoc(doc(as('sec-kdhead-kn'), 'erp_price_policies', 'pol-sec-3'), { basePrice: 12 }));
    await expectDeny('trưởng phòng kiêm nhiệm vẫn không sửa giá vốn', setDoc(doc(as('sec-kdhead-kn'), 'erp_price_policies', 'pol-sec-6'), { ...pol('pol-sec-6'), costPrice: 1 }));
    await expectDeny('hết hạn trưởng phòng kiêm nhiệm thì mất quyền', setDoc(doc(as('sec-kdhead-old'), 'erp_price_policies', 'pol-sec-4'), pol('pol-sec-4')));
    await expectDeny('tài khoản khóa không dùng quyền trưởng phòng kiêm nhiệm', setDoc(doc(as('sec-kdhead-locked'), 'erp_price_policies', 'pol-sec-5'), pol('pol-sec-5')));

    // Không ai ghi extraDeptUntil từ ứng dụng
    await expectDeny('tự thêm phòng kiêm nhiệm', updateDoc(doc(plain, 'erp_users', 'sec-plain'), { extraDeptUntil: { PHONG_TAI_CHINH_KE_TOAN: FAR } }));
    await expectDeny('tự gia hạn phòng kiêm nhiệm', updateDoc(doc(old, 'erp_users', 'sec-old'), { extraDeptUntil: { PHONG_MUA_HANG_KHO: FAR } }));
    await expectDeny('tự xóa rồi đặt lại phòng kiêm nhiệm', updateDoc(doc(tung, 'erp_users', 'sec-tung'), { extraDeptUntil: { PHONG_KINH_DOANH: FAR } }));
    await expectDeny('tự cấp quyền trưởng phòng kiêm nhiệm', updateDoc(doc(plain, 'erp_users', 'sec-plain'), { extraDeptHeadUntil: { PHONG_KINH_DOANH: FAR } }));
    await expectDeny('tự gia hạn trưởng phòng kiêm nhiệm', updateDoc(doc(as('sec-kdhead-old'), 'erp_users', 'sec-kdhead-old'), { extraDeptHeadUntil: { PHONG_KINH_DOANH: FAR } }));
    await expectAllow('trưởng phòng kiêm nhiệm tự đổi tên vẫn được', updateDoc(doc(as('sec-kdhead-kn'), 'erp_users', 'sec-kdhead-kn'), { fullName: 'Trang' }));
    await expectDeny('admin ứng dụng không cấp trưởng phòng kiêm nhiệm', updateDoc(doc(secAdmin, 'erp_users', 'sec-plain'), { extraDeptHeadUntil: { PHONG_QA_QC: FAR } }));
    await expectDeny('admin không tạo hồ sơ kèm trưởng phòng kiêm nhiệm', setDoc(doc(secAdmin, 'erp_users', 'sec-new2'), { ...secUser('sec-new2', {}), extraDeptHeadUntil: { PHONG_QA_QC: FAR } }));
    await expectAllow('tự đổi tên vẫn được khi có phòng kiêm nhiệm', updateDoc(doc(tung, 'erp_users', 'sec-tung'), { fullName: 'Tùng' }));
    await expectAllow('ghi gộp giữ nguyên phòng kiêm nhiệm vẫn được', setDoc(doc(tung, 'erp_users', 'sec-tung'), { id: 'sec-tung', fullName: 'Tùng 2' }, { merge: true }));
    await expectDeny('admin ứng dụng cũng không sửa phòng kiêm nhiệm', updateDoc(doc(secAdmin, 'erp_users', 'sec-plain'), { extraDeptUntil: { PHONG_QA_QC: FAR } }));
    await expectAllow('đối chứng: admin sửa trường khác của hồ sơ có phòng kiêm nhiệm', updateDoc(doc(secAdmin, 'erp_users', 'sec-tung'), { title: 'Nhân viên' }));
    await expectDeny('admin không tạo hồ sơ kèm phòng kiêm nhiệm', setDoc(doc(secAdmin, 'erp_users', 'sec-new'), { ...secUser('sec-new', {}), extraDeptUntil: { PHONG_QA_QC: FAR } }));
    await expectAllow('đối chứng: admin tạo hồ sơ thường', setDoc(doc(secAdmin, 'erp_users', 'sec-new'), secUser('sec-new', {})));

    // Máy chủ cập nhật hết hạn (trường bị xóa): mất quyền
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'erp_users', 'sec-tung'), { extraDeptUntil: {} });
    });
    await expectDeny('máy chủ gỡ phòng kiêm nhiệm thì mất quyền', setDoc(doc(tung, 'erp_inventory', 'inv-sec-5'), inv('inv-sec-5')));
  }

  // ---- Trung tâm Nghiên cứu PTSP: nhóm quyền riêng TT_NC_PTSP (12/2026)
  {
    const FAR = Date.UTC(9999, 11, 31);
    const ttUser = (id: string, extra: Record<string, unknown>) => ({
      id, fullName: id, email: `${id}@mig.com.vn`, role: 'STAFF', roleCode: 'STAFF', accountKind: 'STAFF',
      departmentCode: 'TT_NC_PTSP', departmentName: 'Trung tâm nghiên cứu phát triển sản phẩm', entity: 'MIG', status: 'ACTIVE', ...extra,
    });
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'erp_users', 'tt-staff'), ttUser('tt-staff', {}));
      await setDoc(doc(db, 'erp_users', 'tt-head'), ttUser('tt-head', { role: 'DEPT_HEAD', roleCode: 'DEPT_HEAD' }));
      await setDoc(doc(db, 'erp_users', 'tt-kn'), ttUser('tt-kn', { departmentCode: 'PHONG_CSKH_BAO_HANH', extraDeptUntil: { TT_NC_PTSP: FAR } }));
      await setDoc(doc(db, 'erp_users', 'tt-board'), ttUser('tt-board', { departmentCode: 'BAN_TONG_GIAM_DOC', role: 'DEPT_HEAD', roleCode: 'DEPT_HEAD' }));
      await setDoc(doc(db, 'erp_payments', 'pay-tt'), { id: 'pay-tt', receiptCode: 'pay-tt', entity: 'MIG', amount: 1 });
    });
    const as = (uid: string) =>
      testEnv.authenticatedContext(uid, { email: `${uid}@mig.com.vn`, email_verified: true }).firestore();
    const ttStaff = as('tt-staff');
    const ttHead = as('tt-head');
    // Ban TGĐ có claim departmentCode như tài khoản cấp bằng provision-login (không có claim thì duyệt erp_ecn
    // chạm trần 1000 biểu thức, có từ trước, xem branch1.rules.test.ts).
    const ttBoard = testEnv.authenticatedContext('tt-board', { email: 'tt-board@mig.com.vn', email_verified: true, departmentCode: 'BAN_TONG_GIAM_DOC' }).firestore();

    // Quyền phân hệ đọc từ erp_departments/dept-perm-ttptsp; chưa có bản ghi thì đóng.
    await expectDeny('TT PTSP chưa có cấu hình quyền phòng: không đọc phân hệ KD08', getDoc(doc(ttStaff, 'erp_payments', 'pay-tt')));
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'erp_departments', 'dept-perm-ttptsp'), {
        id: 'dept-perm-ttptsp', code: 'TT_NC_PTSP', name: 'Trung tâm nghiên cứu phát triển sản phẩm', allowedSubsystems: ['KD08'],
      });
    });
    await expectAllow('TT PTSP đọc phân hệ có trong cấu hình phòng', getDoc(doc(ttStaff, 'erp_payments', 'pay-tt')));

    // Đánh giá khả thi kỹ thuật (ptech-*): Trung tâm vẫn ghi được như khi còn chung nhóm quyền Ban Công nghệ.
    const tech = (uid: string, id: string, entity = 'MIG') => ({
      recordKind: 'PRODUCTION_COST', costSource: 'CONG_NGHE', feasible: true, costVnd: 5000, leadId: id, entity,
      status: 'DRAFT', code: 'KT-TT', title: 'Danh gia kha thi', description: 'Mo ta', id: `ptech-${id}`,
      history: [{ at: '2026-12-18', by: 'x', byUid: uid, from: '', to: 'DRAFT', comment: 'x' }], requestedByUid: uid,
    });
    await expectAllow('TT PTSP ghi phiếu đánh giá khả thi', setDoc(doc(ttStaff, 'erp_ecn', 'ptech-lead-tt'), tech('tt-staff', 'lead-tt')));
    await expectAllow('kiêm nhiệm TT PTSP ghi phiếu đánh giá khả thi', setDoc(doc(as('tt-kn'), 'erp_ecn', 'ptech-lead-ttkn'), tech('tt-kn', 'lead-ttkn')));
    await expectDeny('TT PTSP không ghi phiếu khác pháp nhân', setDoc(doc(ttStaff, 'erp_ecn', 'ptech-lead-ttmvn'), tech('tt-staff', 'lead-ttmvn', 'MVN')));

    // Đợt đánh giá quý (erp_ecn, PRODUCT_REVIEW_ROUND): TT lập và trình; chỉ Ban TGĐ chốt.
    const hist = (uid: string, from: string, to: string) => ({ at: '2027-01-05', by: uid, byUid: uid, from, to, comment: '' });
    const round = {
      id: 'prr-MIG-2027-Q1', code: 'DGSP-2027-Q1', recordKind: 'PRODUCT_REVIEW_ROUND', title: 'Đợt đánh giá đề xuất sản phẩm Q1/2027',
      description: '', productCode: '', status: 'DRAFT', entity: 'MIG', quarter: '2027-Q1', criteria: [], items: [],
      requestedBy: 'tt-head', requestedByUid: 'tt-head', history: [hist('tt-head', '', 'DRAFT')],
    };
    await expectAllow('TT PTSP lập đợt đánh giá quý', setDoc(doc(ttHead, 'erp_ecn', round.id), round));
    const submitted = { ...round, status: 'PENDING_APPROVAL', history: [...round.history, hist('tt-head', 'DRAFT', 'PENDING_APPROVAL')] };
    await expectAllow('Trưởng TT trình đợt', setDoc(doc(ttHead, 'erp_ecn', round.id), submitted));
    const closed = (uid: string) => ({ ...submitted, status: 'APPROVED', history: [...submitted.history, hist(uid, 'PENDING_APPROVAL', 'APPROVED')] });
    await expectDeny('Trưởng TT không tự chốt đợt', setDoc(doc(ttHead, 'erp_ecn', round.id), closed('tt-head')));
    await expectAllow('Ban TGĐ chốt đợt', setDoc(doc(ttBoard, 'erp_ecn', round.id), closed('tt-board')));

    // Ý tưởng sản phẩm: Trưởng TT không quyết định chủ trương (không phải Trưởng Ban Công nghệ).
    const idea = {
      id: 'idea-tt-1', code: 'YT-TT-1', recordKind: 'PRODUCT_IDEA', title: 'Y tuong', description: 'Mo ta', productCode: '',
      status: 'DRAFT', entity: 'MIG', requestedByUid: 'tt-staff', history: [hist('tt-staff', '', 'DRAFT')],
    };
    await expectAllow('TT PTSP ghi nhận ý tưởng', setDoc(doc(ttStaff, 'erp_ecn', idea.id), idea));
    const pendingIdea = { ...idea, status: 'PENDING_APPROVAL', reviewRoundId: round.id, history: [...idea.history, hist('tt-staff', 'DRAFT', 'PENDING_APPROVAL')] };
    await expectAllow('TT PTSP trình ý tưởng trong đợt', setDoc(doc(ttStaff, 'erp_ecn', idea.id), pendingIdea));
    const goIdea = (uid: string) => ({ ...pendingIdea, status: 'APPROVED', history: [...pendingIdea.history, hist(uid, 'PENDING_APPROVAL', 'APPROVED')] });
    await expectDeny('Trưởng TT không duyệt Go', setDoc(doc(ttHead, 'erp_ecn', idea.id), goIdea('tt-head')));
    await expectAllow('Ban TGĐ duyệt Go', setDoc(doc(ttBoard, 'erp_ecn', idea.id), goIdea('tt-board')));
  }

  // KD04 B2: R&D ghi đơn giá, TCKT chỉ ghi giá vốn, Trưởng phòng KD không đổi giá vốn.
  {
    const kd04User = (id: string, extra: Record<string, unknown>) => ({
      id, fullName: id, email: `${id}@mig.com.vn`, role: 'STAFF', roleCode: 'STAFF', accountKind: 'STAFF',
      entity: 'MIG', status: 'ACTIVE', ...extra,
    });
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'erp_users', 'kd04-rd'), kd04User('kd04-rd', { departmentCode: 'KHOI_RD_CONG_NGHE' }));
      await setDoc(doc(db, 'erp_users', 'kd04-head'), kd04User('kd04-head', { role: 'DEPT_HEAD', roleCode: 'DEPT_HEAD', departmentCode: 'PHONG_KINH_DOANH' }));
      await setDoc(doc(db, 'erp_users', 'kd04-board'), kd04User('kd04-board', { departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' }));
      await setDoc(doc(db, 'erp_price_policies', 'pol-legacy'), {
        id: 'pol-legacy', code: 'GIA-CU', productName: 'Ban cu', basePrice: 100, listPrice: 100,
        maxDiscountPercentWithoutApproval: 8, maxAutoDiscountPercent: 8, entity: 'MIG',
      });
      await setDoc(doc(db, 'erp_price_policies', 'pol-costed'), {
        id: 'pol-costed', code: 'GIA-VON', productName: 'Co gia von', basePrice: 100, listPrice: 100, costPrice: 40,
        maxDiscountPercentWithoutApproval: 8, maxAutoDiscountPercent: 8, entity: 'MIG',
      });
    });
    const asKd04 = (uid: string) =>
      testEnv.authenticatedContext(uid, { email: `${uid}@mig.com.vn`, email_verified: true }).firestore();
    const rd = asKd04('kd04-rd');
    const kdHead = asKd04('kd04-head');
    const board = asKd04('kd04-board');

    await expectAllow(
      'R&D tạo chính sách với đơn giá niêm yết',
      setDoc(doc(rd, 'erp_price_policies', 'pol-rd'), {
        id: 'pol-rd', code: 'GIA-RD', productName: 'RD', basePrice: 200, listPrice: 200,
        maxDiscountPercentWithoutApproval: 0, maxAutoDiscountPercent: 0, entity: 'MIG',
      })
    );
    await expectAllow('R&D sửa đơn giá niêm yết', updateDoc(doc(rd, 'erp_price_policies', 'pol-rd'), { basePrice: 250, listPrice: 250 }));
    await expectDeny('R&D không ghi giá vốn', updateDoc(doc(rd, 'erp_price_policies', 'pol-rd'), { costPrice: 10 }));
    await expectDeny('R&D không sửa trần chiết khấu', updateDoc(doc(rd, 'erp_price_policies', 'pol-rd'), { maxDiscountPercentWithoutApproval: 9 }));
    await expectDeny(
      'R&D không tạo kèm giá vốn',
      setDoc(doc(rd, 'erp_price_policies', 'pol-rd-cost'), {
        id: 'pol-rd-cost', code: 'GIA-RD2', productName: 'RD', basePrice: 200, costPrice: 1, entity: 'MIG',
      })
    );

    await expectAllow('TCKT sửa giá vốn', updateDoc(doc(chief, 'erp_price_policies', 'pol-costed'), { costPrice: 55 }));
    await expectDeny('TCKT không sửa đơn giá', updateDoc(doc(chief, 'erp_price_policies', 'pol-costed'), { basePrice: 180 }));
    await expectDeny('TCKT không sửa trần chiết khấu', updateDoc(doc(chief, 'erp_price_policies', 'pol-costed'), { maxDiscountPercentWithoutApproval: 3 }));

    await expectAllow(
      'Trưởng phòng KD tạo chính sách khi không gửi giá vốn',
      setDoc(doc(kdHead, 'erp_price_policies', 'pol-kd-create'), {
        id: 'pol-kd-create', code: 'GIA-KD', productName: 'KD', basePrice: 0, listPrice: 0,
        maxDiscountPercentWithoutApproval: 6, maxAutoDiscountPercent: 6, entity: 'MIG',
      })
    );
    await expectDeny(
      'Trưởng phòng KD tạo kèm giá vốn bị chặn',
      setDoc(doc(kdHead, 'erp_price_policies', 'pol-kd-cost'), {
        id: 'pol-kd-cost', code: 'GIA-KD2', productName: 'KD', basePrice: 0, costPrice: 0, entity: 'MIG',
      })
    );
    await expectAllow(
      'Trưởng phòng KD cập nhật bản ghi cũ không có giá vốn',
      updateDoc(doc(kdHead, 'erp_price_policies', 'pol-legacy'), {
        productName: 'Ban cu da sua', maxDiscountPercentWithoutApproval: 10, maxAutoDiscountPercent: 10,
      })
    );
    await expectDeny(
      'Trưởng phòng KD không được gắn giá vốn 0 vào bản ghi cũ',
      updateDoc(doc(kdHead, 'erp_price_policies', 'pol-legacy'), { costPrice: 0 })
    );
    await expectAllow(
      'Trưởng phòng KD sửa trần chiết khấu khi giữ nguyên giá vốn',
      updateDoc(doc(kdHead, 'erp_price_policies', 'pol-costed'), { maxDiscountPercentWithoutApproval: 11, maxAutoDiscountPercent: 11 })
    );
    await expectDeny('trần chiết khấu trên 100 bị chặn', updateDoc(doc(kdHead, 'erp_price_policies', 'pol-costed'), { maxDiscountPercentWithoutApproval: 101 }));
    await expectDeny('trần chiết khấu âm bị chặn', updateDoc(doc(kdHead, 'erp_price_policies', 'pol-costed'), { maxAutoDiscountPercent: -1 }));
    await expectAllow('trần chiết khấu 100 được chấp nhận', updateDoc(doc(kdHead, 'erp_price_policies', 'pol-costed'), { maxDiscountPercentWithoutApproval: 100, maxAutoDiscountPercent: 100 }));

    await expectAllow(
      'Ban TGĐ sửa cả đơn giá, giá vốn và trần chiết khấu',
      updateDoc(doc(board, 'erp_price_policies', 'pol-costed'), {
        basePrice: 300, listPrice: 300, costPrice: 90, maxDiscountPercentWithoutApproval: 4, maxAutoDiscountPercent: 4,
      })
    );
    await expectDeny('nhân viên KD không ghi chính sách giá', updateDoc(doc(staff, 'erp_price_policies', 'pol-costed'), { productName: 'KD thuong' }));

    const FUTURE = Date.UTC(9999, 11, 31);
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'erp_users', 'kd04-rd-cap'), kd04User('kd04-rd-cap', {
        departmentCode: 'KHOI_RD_CONG_NGHE',
        extraDeptHeadUntil: { PHONG_KINH_DOANH: FUTURE },
      }));
      await setDoc(doc(db, 'erp_users', 'kd04-rd-admin'), kd04User('kd04-rd-admin', { departmentCode: 'KHOI_RD_CONG_NGHE' }));
      await setDoc(doc(db, 'admins', 'kd04-rd-admin'), { id: 'kd04-rd-admin', role: 'SUPREME_ADMIN' });
      await setDoc(doc(db, 'erp_price_policies', 'pol-sibling'), {
        id: 'pol-sibling', code: 'GIA-SIB', productName: 'Thieu khoa', listPrice: 1500000,
        maxDiscountPercentWithoutApproval: 8, entity: 'MIG',
      });
    });
    const rdCap = asKd04('kd04-rd-cap');
    const rdAdmin = asKd04('kd04-rd-admin');
    await expectAllow(
      'R&D kiêm trưởng phòng KD sửa cả đơn giá và trần',
      updateDoc(doc(rdCap, 'erp_price_policies', 'pol-rd'), {
        basePrice: 260, listPrice: 260, maxDiscountPercentWithoutApproval: 5, maxAutoDiscountPercent: 5,
      })
    );
    await expectAllow(
      'Trưởng phòng KD cập nhật bản ghi chỉ có listPrice, không thêm basePrice',
      updateDoc(doc(kdHead, 'erp_price_policies', 'pol-sibling'), { productName: 'Thieu khoa da sua' })
    );
    await expectDeny(
      'Trưởng phòng KD không thêm basePrice vào bản ghi chỉ có listPrice',
      updateDoc(doc(kdHead, 'erp_price_policies', 'pol-sibling'), { basePrice: 1500000 })
    );
    await expectAllow(
      'tài khoản admins có hồ sơ R&D vẫn sửa được giá vốn',
      updateDoc(doc(rdAdmin, 'erp_price_policies', 'pol-costed'), { costPrice: 77 })
    );
    const boardClaim = testEnv.authenticatedContext('kd04-board-claim', {
      email: 'kd04-board-claim@mig.com.vn',
      email_verified: true,
      departmentCode: 'BAN_TONG_GIAM_DOC',
    }).firestore();
    await expectAllow(
      'Ban TGĐ chỉ có claim vẫn tạo được chính sách giá',
      setDoc(doc(boardClaim, 'erp_price_policies', 'pol-board-claim'), {
        id: 'pol-board-claim', code: 'GIA-BTGD', productName: 'Claim', basePrice: 120, listPrice: 120,
        costPrice: 40, maxDiscountPercentWithoutApproval: 5, maxAutoDiscountPercent: 5, entity: 'MIG',
      })
    );
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'erp_users', 'kd04-rd-stale'), kd04User('kd04-rd-stale', {
        departmentCode: 'KHOI_RD_CONG_NGHE', entity: 'MIG',
      }));
    });
    const staleBoard = testEnv.authenticatedContext('kd04-rd-stale', {
      email: 'kd04-rd-stale@mig.com.vn',
      email_verified: true,
      departmentCode: 'BAN_TONG_GIAM_DOC',
    }).firestore();
    await expectAllow(
      'R&D MIG có claim Ban TGĐ cũ vẫn tạo được chính sách MIG',
      setDoc(doc(staleBoard, 'erp_price_policies', 'pol-stale-mig'), {
        id: 'pol-stale-mig', code: 'GIA-STALE', productName: 'RD', basePrice: 100, listPrice: 100, entity: 'MIG',
      })
    );
    await expectDeny(
      'claim Ban TGĐ cũ không cho hồ sơ R&D MIG tạo chính sách MVN',
      setDoc(doc(staleBoard, 'erp_price_policies', 'pol-stale-mvn'), {
        id: 'pol-stale-mvn', code: 'GIA-STALE2', productName: 'RD', basePrice: 100, listPrice: 100, entity: 'MVN',
      })
    );
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'erp_price_policies', 'pol-cap-legacy'), {
        id: 'pol-cap-legacy', code: 'GIA-CAP', productName: 'Tran cu', basePrice: 100, listPrice: 100,
        maxDiscountPercentWithoutApproval: 150, maxAutoDiscountPercent: 150, entity: 'MIG',
      });
    });
    await expectAllow(
      'R&D sửa đơn giá khi trần cũ ngoài 0..100 vẫn giữ nguyên',
      updateDoc(doc(rd, 'erp_price_policies', 'pol-cap-legacy'), {
        basePrice: 110, listPrice: 110, maxDiscountPercentWithoutApproval: 150, maxAutoDiscountPercent: 150,
      })
    );
    await expectDeny(
      'Trưởng phòng KD không đổi trần sang giá trị ngoài 0..100',
      updateDoc(doc(kdHead, 'erp_price_policies', 'pol-cap-legacy'), { maxDiscountPercentWithoutApproval: 120 })
    );
    await expectAllow(
      'Trưởng phòng KD đưa trần cũ về trong 0..100',
      updateDoc(doc(kdHead, 'erp_price_policies', 'pol-cap-legacy'), {
        maxDiscountPercentWithoutApproval: 12, maxAutoDiscountPercent: 12,
      })
    );
    await expectDeny(
      'R&D MIG không tạo chính sách giá pháp nhân ALL',
      setDoc(doc(rd, 'erp_price_policies', 'pol-rd-all'), {
        id: 'pol-rd-all', code: 'GIA-ALL', productName: 'RD', basePrice: 100, listPrice: 100, entity: 'ALL',
      })
    );
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'erp_price_policies', 'pol-all'), {
        id: 'pol-all', code: 'GIA-ALL2', productName: 'Chung', basePrice: 100, listPrice: 100, entity: 'ALL',
      });
    });
    await expectDeny(
      'R&D MIG không sửa chính sách giá pháp nhân ALL',
      updateDoc(doc(rd, 'erp_price_policies', 'pol-all'), { basePrice: 130, listPrice: 130 })
    );
    await expectAllow(
      'Ban TGĐ sửa được chính sách giá pháp nhân ALL',
      updateDoc(doc(board, 'erp_price_policies', 'pol-all'), { basePrice: 140, listPrice: 140 })
    );
    await expectDeny(
      'TCKT không ghi giá vốn âm',
      updateDoc(doc(chief, 'erp_price_policies', 'pol-costed'), { costPrice: -1 })
    );
    await expectDeny(
      'TCKT không ghi giá vốn không phải số',
      updateDoc(doc(chief, 'erp_price_policies', 'pol-costed'), { costPrice: 're' })
    );
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'erp_users', 'kd04-unverified'), kd04User('kd04-unverified', { departmentCode: 'KHOI_RD_CONG_NGHE' }));
      await setDoc(doc(db, 'erp_users', 'kd04-customer'), kd04User('kd04-customer', {
        accountKind: 'CUSTOMER', departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', role: 'SUPREME_ADMIN', roleCode: 'SUPREME_ADMIN', entity: 'ALL',
      }));
      await setDoc(doc(db, 'erp_price_policies', 'pol-list-legacy'), {
        id: 'pol-list-legacy', code: 'GIA-LIST', productName: 'Gia cu', basePrice: 100, listPrice: -5, entity: 'MIG',
      });
    });
    const unverified = testEnv.authenticatedContext('kd04-unverified', {
      email: 'kd04-unverified@mig.com.vn',
      email_verified: false,
      departmentCode: 'BAN_TONG_GIAM_DOC',
    }).firestore();
    await expectDeny(
      'email chưa xác minh không dùng claim Ban TGĐ để sửa giá vốn',
      updateDoc(doc(unverified, 'erp_price_policies', 'pol-costed'), { costPrice: 12 })
    );
    const leftoverCustomer = testEnv.authenticatedContext('kd04-customer', {
      email: 'kd04-customer@mig.com.vn',
      email_verified: true,
    }).firestore();
    await expectDeny(
      'hồ sơ khách còn metadata TCKT không ghi chính sách giá',
      setDoc(doc(leftoverCustomer, 'erp_price_policies', 'pol-customer'), {
        id: 'pol-customer', code: 'GIA-KH', productName: 'KH', basePrice: 0, costPrice: 1, entity: 'MIG',
      })
    );
    await expectAllow(
      'TCKT sửa giá vốn khi listPrice cũ âm vẫn giữ nguyên',
      updateDoc(doc(chief, 'erp_price_policies', 'pol-list-legacy'), { costPrice: 15, listPrice: -5 })
    );
    await expectDeny(
      'không đổi listPrice sang số âm',
      updateDoc(doc(rd, 'erp_price_policies', 'pol-list-legacy'), { listPrice: -8 })
    );
  }

  const rfqFile = {
    name: 'ban-ve.png',
    storagePath: 'mig-rfq/MIG/lead-rfq-1/staff-1/bangve001.png',
    contentType: 'image/png',
    size: 1200,
    uploaderUid: 'staff-1',
  };
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_leads', 'lead-rfq-1'), {
      id: 'lead-rfq-1',
      companyName: 'Khach RFQ',
      contactPerson: 'An',
      estimatedValue: 10,
      entity: 'MIG',
    });
    await setDoc(doc(ctx.firestore(), 'erp_users', 'sx-rfq'), {
      id: 'sx-rfq',
      email: 'sx-rfq@mig.com.vn',
      role: 'STAFF',
      departmentCode: 'KHOI_SAN_XUAT_MES',
      entity: 'MIG',
      status: 'ACTIVE',
    });
    await setDoc(doc(ctx.firestore(), 'erp_users', 'kd-mvn-rfq'), {
      id: 'kd-mvn-rfq',
      email: 'kd-mvn-rfq@mig.com.vn',
      role: 'STAFF',
      departmentCode: 'PHONG_KINH_DOANH',
      entity: 'MVN',
      status: 'ACTIVE',
    });
  });
  const productionRfq = testEnv.authenticatedContext('sx-rfq', {
    email: 'sx-rfq@mig.com.vn',
    email_verified: true,
  }).firestore();
  const salesMvnRfq = testEnv.authenticatedContext('kd-mvn-rfq', {
    email: 'kd-mvn-rfq@mig.com.vn',
    email_verified: true,
  }).firestore();
  await expectAllow(
    'sales can attach production rfq files on a lead',
    updateDoc(doc(staff, 'erp_leads', 'lead-rfq-1'), { productionRfqFiles: [rfqFile] })
  );
  await expectDeny(
    'production cannot change production rfq files',
    updateDoc(doc(productionRfq, 'erp_leads', 'lead-rfq-1'), { productionRfqFiles: [] })
  );
  await expectDeny(
    'accounting cannot change production rfq files',
    updateDoc(doc(accounting, 'erp_leads', 'lead-rfq-1'), { productionRfqFiles: [] })
  );
  await expectAllow(
    'production can still update other lead fields',
    updateDoc(doc(productionRfq, 'erp_leads', 'lead-rfq-1'), { notes: 'Da xem ban ve' })
  );
  await expectDeny(
    'more than 10 rfq files are denied',
    updateDoc(doc(staff, 'erp_leads', 'lead-rfq-1'), {
      productionRfqFiles: Array.from({ length: 11 }, (_, i) => ({ ...rfqFile, name: `f${i}.png` })),
    })
  );
  await expectAllow(
    'board can replace production rfq files',
    updateDoc(doc(claimAdmin, 'erp_leads', 'lead-rfq-1'), { productionRfqFiles: [rfqFile] })
  );
  await expectDeny(
    'sales of another entity cannot move the lead and replace rfq files',
    updateDoc(doc(salesMvnRfq, 'erp_leads', 'lead-rfq-1'), { entity: 'MVN', productionRfqFiles: [] })
  );
  await expectDeny(
    'sales of another entity cannot replace rfq files on a MIG lead',
    updateDoc(doc(salesMvnRfq, 'erp_leads', 'lead-rfq-1'), { productionRfqFiles: [] })
  );

  await testEnv.cleanup();
  console.log('firestore.rules.test.ts: all assertions passed');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
