/**
 * Định khoản và danh mục tiền gửi ghi trên erp_finance_entries.
 * Không thêm collection và không sửa firestore.rules: kế toán đã được ghi collection này.
 * erp_settings chỉ dành cho Ban TGĐ và đúng hình dạng bán hàng / kiểm soát tài liệu.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

const rules = readFileSync('firestore.rules', 'utf8');
assert.match(rules, /match \/erp_finance_entries\/\{docId\}/);
assert.doesNotMatch(rules, /bank-catalogue/);
assert.doesNotMatch(rules, /erp_bank_accounts/);

function staff(uid: string, email: string, departmentCode: string, entity: string, extra: Record<string, unknown> = {}) {
  return {
    id: uid,
    fullName: uid,
    email,
    departmentCode,
    role: 'STAFF',
    roleCode: 'STAFF',
    accountKind: 'STAFF',
    entity,
    status: 'ACTIVE',
    customSubsystems: [],
    ...extra
  };
}

const posting = {
  id: 'fin-post-1',
  code: 'PC-POST-1',
  entryCode: 'PC-POST-1',
  amount: 1000,
  status: 'PENDING',
  entity: 'MIG',
  debitAccount: '331',
  creditAccount: '1121',
  bankAccountId: 'mb-vnd-1',
  currency: 'VND',
  exchangeRate: 1,
  originalAmount: 1000,
  voucherKind: 'PHIEU_CHI',
  entryDate: '2026-12-01',
  note: 'Chi mua linh kien'
};

const usdReceipt = {
  id: 'ptj-PT-USD-1',
  code: 'PT-USD-1',
  entryCode: 'PT-USD-1',
  amount: 2543050,
  status: 'PENDING',
  entity: 'MIG',
  debitAccount: '1122',
  creditAccount: '131',
  bankAccountId: 'tcb-usd-1',
  currency: 'USD',
  exchangeRate: 25430.5,
  originalAmount: 100.25,
  voucherKind: 'PHIEU_THU',
  entryDate: '2026-12-02',
  note: 'Thu tien gui USD'
};

function catalogue(entity: 'MIG' | 'MVN', accounts: unknown[]) {
  return {
    id: `bank-catalogue-${entity}`,
    code: `BANK-CAT-${entity}`,
    entryCode: `BANK-CAT-${entity}`,
    amount: 0,
    status: 'PENDING',
    entity,
    kind: 'BANK_CATALOGUE',
    voucherKind: 'BANK_CATALOGUE',
    note: 'Danh muc tai khoan ngan hang',
    bankAccounts: accounts
  };
}

const migAccounts = [
  {
    id: 'mb-vnd-1',
    bank: 'MB',
    accountNumber: '0123456789',
    currency: 'VND',
    ledgerAccount: '1121',
    openingBalance: 1000000,
    openingDate: '2026-01-01',
    entity: 'MIG'
  }
];

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules, host: '127.0.0.1', port: 8080 }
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

  try {
    await env.clearFirestore();
    const db = (uid: string, email: string) =>
      env.authenticatedContext(uid, { email, email_verified: true }).firestore();
    const clerk = db('kt-mig', 'kt.mig@mig.com.vn');
    const mvn = db('kt-mvn', 'kt.mvn@mig.com.vn');
    const sales = db('kd-mig', 'kd.mig@mig.com.vn');
    const hr = db('hr-fin', 'hr.fin@mig.com.vn');
    const guest = env.unauthenticatedContext().firestore();

    await env.withSecurityRulesDisabled(async (setup) => {
      const root = setup.firestore();
      await setDoc(doc(root, 'erp_departments', 'dept-perm-tckt'), {
        id: 'dept-perm-tckt',
        code: 'PHONG_TAI_CHINH_KE_TOAN',
        name: 'Ke toan',
        allowedSubsystems: ['01_DIEU_HANH', '15_TAI_CHINH', 'KD08']
      });
      await setDoc(doc(root, 'erp_departments', 'dept-perm-kd'), {
        id: 'dept-perm-kd',
        code: 'PHONG_KINH_DOANH',
        name: 'Kinh doanh',
        allowedSubsystems: ['01_DIEU_HANH', 'KD08']
      });
      await setDoc(doc(root, 'erp_departments', 'dept-perm-hcns'), {
        id: 'dept-perm-hcns',
        code: 'PHONG_HANH_CHINH_NHAN_SU',
        name: 'Nhan su',
        allowedSubsystems: ['01_DIEU_HANH']
      });
      await setDoc(doc(root, 'erp_users', 'kt-mig'), staff('kt-mig', 'kt.mig@mig.com.vn', 'PHONG_TAI_CHINH_KE_TOAN', 'MIG', { financeDuty: 'KE_TOAN_VIEN' }));
      await setDoc(doc(root, 'erp_users', 'kt-mvn'), staff('kt-mvn', 'kt.mvn@mig.com.vn', 'PHONG_TAI_CHINH_KE_TOAN', 'MVN', { financeDuty: 'KE_TOAN_VIEN' }));
      await setDoc(doc(root, 'erp_users', 'kd-mig'), staff('kd-mig', 'kd.mig@mig.com.vn', 'PHONG_KINH_DOANH', 'MIG'));
      await setDoc(
        doc(root, 'erp_users', 'hr-fin'),
        staff('hr-fin', 'hr.fin@mig.com.vn', 'PHONG_HANH_CHINH_NHAN_SU', 'MIG', { customSubsystems: ['15_TAI_CHINH'] })
      );
    });

    await expectDeny('khach khong ghi phieu', setDoc(doc(guest, 'erp_finance_entries', posting.id), posting));
    await expectDeny('kinh doanh khong ghi phieu', setDoc(doc(sales, 'erp_finance_entries', posting.id), posting));
    await expectDeny(
      'nhan su co quyen xem module 15 khong ghi so',
      setDoc(doc(hr, 'erp_finance_entries', 'fin-hr'), { ...posting, id: 'fin-hr' })
    );
    await expectAllow('ke toan ghi dinh khoan phieu chi', setDoc(doc(clerk, 'erp_finance_entries', posting.id), posting));
    await expectAllow('ke toan ghi dinh khoan phieu thu USD', setDoc(doc(clerk, 'erp_finance_entries', usdReceipt.id), usdReceipt));
    await expectDeny(
      'ke toan vien khong doi so tien',
      updateDoc(doc(clerk, 'erp_finance_entries', posting.id), { amount: 5 })
    );
    await expectAllow(
      'ke toan sua TK No/Co va ty gia, giu nguyen so tien',
      updateDoc(doc(clerk, 'erp_finance_entries', posting.id), {
        debitAccount: '642',
        creditAccount: '1122',
        currency: 'USD',
        exchangeRate: 25430.5,
        originalAmount: 100.25,
        bankAccountId: 'tcb-usd-1'
      })
    );
    const saved = await getDoc(doc(clerk, 'erp_finance_entries', posting.id));
    assert.equal(saved.data()?.amount, 1000);
    assert.equal(saved.data()?.status, 'PENDING');
    assert.equal(saved.data()?.debitAccount, '642');
    assert.equal(saved.data()?.exchangeRate, 25430.5);
    await expectDeny(
      'kinh doanh khong sua dinh khoan',
      updateDoc(doc(sales, 'erp_finance_entries', posting.id), { debitAccount: '111' })
    );

    await expectDeny('ke toan khong ghi erp_settings', setDoc(doc(clerk, 'erp_settings', 'bank-catalogue-MIG'), catalogue('MIG', migAccounts)));
    await expectDeny('kinh doanh khong ghi danh muc', setDoc(doc(sales, 'erp_finance_entries', 'bank-catalogue-MIG'), catalogue('MIG', migAccounts)));
    await expectDeny('khach khong ghi danh muc', setDoc(doc(guest, 'erp_finance_entries', 'bank-catalogue-MIG'), catalogue('MIG', migAccounts)));
    await expectAllow('ke toan MIG ghi danh muc cua MIG', setDoc(doc(clerk, 'erp_finance_entries', 'bank-catalogue-MIG'), catalogue('MIG', migAccounts)));
    await expectAllow(
      'ke toan sua danh sach tai khoan, giu amount 0',
      updateDoc(doc(clerk, 'erp_finance_entries', 'bank-catalogue-MIG'), {
        bankAccounts: [
          ...migAccounts,
          {
            id: 'tcb-usd-1',
            bank: 'TCB',
            accountNumber: '99887766',
            currency: 'USD',
            ledgerAccount: '1122',
            openingBalance: 500.5,
            openingDate: '2026-01-01',
            entity: 'MIG'
          }
        ]
      })
    );
    const stored = await getDoc(doc(clerk, 'erp_finance_entries', 'bank-catalogue-MIG'));
    assert.equal(stored.data()?.amount, 0);
    assert.equal(stored.data()?.kind, 'BANK_CATALOGUE');
    assert.equal(stored.data()?.bankAccounts?.length, 2);
    await expectDeny(
      'ke toan MVN khong ghi danh muc MIG',
      setDoc(doc(mvn, 'erp_finance_entries', 'bank-catalogue-MIG'), { ...catalogue('MIG', migAccounts), note: 'cheo phap nhan' })
    );
    await expectAllow('ke toan MVN ghi danh muc MVN', setDoc(doc(mvn, 'erp_finance_entries', 'bank-catalogue-MVN'), catalogue('MVN', [
      { ...migAccounts[0], id: 'mb-mvn', entity: 'MVN' }
    ])));
    // Rules hiện không buộc id khớp entity. MVN có thể chiếm id bank-catalogue-MSG khi entity trên phiếu là MVN.
    const squat = catalogue('MVN', [{ ...migAccounts[0], id: 'mb-squat', entity: 'MVN' }]);
    await expectAllow(
      'rules hien tai cho MVN tao id bank-catalogue-MSG voi entity MVN',
      setDoc(doc(mvn, 'erp_finance_entries', 'bank-catalogue-MSG'), { ...squat, id: 'bank-catalogue-MSG' })
    );
    await expectDeny(
      'MIG khong sua duoc chung tu danh muc dang thuoc MVN',
      updateDoc(doc(clerk, 'erp_finance_entries', 'bank-catalogue-MSG'), { note: 'MIG lay lai' })
    );
    const alt = catalogue('MIG', migAccounts);
    await expectAllow(
      'MIG van tao duoc danh muc bang id khac',
      setDoc(doc(clerk, 'erp_finance_entries', 'bank-catalogue-MSG-alt'), { ...alt, id: 'bank-catalogue-MSG-alt' })
    );
    await expectDeny('kinh doanh khong doc so ke toan', getDoc(doc(sales, 'erp_finance_entries', posting.id)));
    await expectAllow('ke toan doc duoc chung tu vua ghi', getDoc(doc(clerk, 'erp_finance_entries', 'bank-catalogue-MIG')));
    console.log('bankLedger.rules.test.ts ok');
  } finally {
    await env.cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
