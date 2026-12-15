/**
 * Quyền vòng đời tài sản văn phòng (erp_asset_office).
 * Chạy trong firebase emulators:exec cùng các bộ rules khác.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';

const NOW = '2026-12-15T00:00:00.000Z';

function user(
  id: string,
  departmentCode: string,
  role: string,
  entity: string,
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    fullName: 'Nguoi thu',
    email: `${id}@mig.test`,
    departmentCode,
    role,
    roleCode: role,
    entity,
    status: 'ACTIVE',
    accountKind: 'STAFF',
    ...extra,
  };
}

function repair(id: string, ownerUid: string, entity = 'MIG', status = 'OPEN') {
  return {
    id,
    kind: 'REPAIR',
    entity,
    ownerUid,
    ownerName: 'Nguoi thu',
    departmentCode: 'PHONG_KINH_DOANH',
    departmentName: 'Phong thu',
    title: 'Hong den',
    status,
    assetId: 'ast-1',
    assetCode: 'MIG-VP-0001',
    reason: 'Den khong sang',
    createdAt: NOW,
    updatedAt: NOW,
  };
}

async function main() {
  const rules = readFileSync('firestore.rules', 'utf8');
  const start = rules.indexOf('match /erp_asset_office/');
  assert.ok(start > 0, 'missing erp_asset_office');
  const block = rules.slice(start, rules.indexOf('allow delete: if false;', start) + 'allow delete: if false;\n    }'.length);
  const blockBytes = Buffer.byteLength(block, 'utf8');
  assert.ok(blockBytes <= 3500, `erp_asset_office rules are ${blockBytes} bytes`);

  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules, host: '127.0.0.1', port: 8080 },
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
    const rows = [
      user('staff-oa', 'PHONG_KINH_DOANH', 'STAFF', 'MIG'),
      user('other-oa', 'PHONG_KINH_DOANH', 'STAFF', 'MIG'),
      user('hc-oa', 'PHONG_HANH_CHINH_NHAN_SU', 'STAFF', 'MIG'),
      user('hc-mvn', 'PHONG_HANH_CHINH_NHAN_SU', 'STAFF', 'MVN'),
      user('board-oa', 'BAN_TONG_GIAM_DOC', 'DEPT_HEAD', 'ALL'),
      user('admin-oa', 'BAN_TONG_GIAM_DOC', 'SUPREME_ADMIN', 'ALL'),
      user('cust-oa', 'PHONG_HANH_CHINH_NHAN_SU', 'STAFF', 'MIG', { accountKind: 'CUSTOMER' }),
      user('locked-oa', 'PHONG_HANH_CHINH_NHAN_SU', 'STAFF', 'MIG', { status: 'LOCKED' }),
    ];
    for (const row of rows) await setDoc(doc(db, 'erp_users', row.id), row);
    await setDoc(doc(db, 'erp_asset_office', 'oar-mvn'), repair('oar-mvn', 'hc-mvn', 'MVN'));
  });

  const as = (uid: string) => testEnv.authenticatedContext(uid, {
    email: `${uid}@mig.test`,
    email_verified: true,
  }).firestore();
  const staff = as('staff-oa');
  const other = as('other-oa');
  const hc = as('hc-oa');
  const hcMvn = as('hc-mvn');
  const board = as('board-oa');
  const admin = as('admin-oa');
  const customer = as('cust-oa');
  const locked = as('locked-oa');
  const guest = testEnv.unauthenticatedContext().firestore();

  await expectDeny('khach khong doc phieu', getDoc(doc(guest, 'erp_asset_office', 'oar-mvn')));
  await expectDeny('tai khoan khach khong tao phieu', setDoc(doc(customer, 'erp_asset_office', 'oar-cust'), repair('oar-cust', 'cust-oa')));
  await expectDeny('ho so khoa khong tao phieu', setDoc(doc(locked, 'erp_asset_office', 'oar-lock'), repair('oar-lock', 'locked-oa')));

  await expectAllow('nhan vien tao phieu sua', setDoc(doc(staff, 'erp_asset_office', 'oar-1'), repair('oar-1', 'staff-oa')));
  await expectDeny('nhan vien khong tao phieu cho nguoi khac', setDoc(doc(staff, 'erp_asset_office', 'oar-x'), repair('oar-x', 'other-oa')));
  await expectDeny('nhan vien khong tao kiem ke', setDoc(doc(staff, 'erp_asset_office', 'oas-1'), {
    ...repair('oas-1', 'staff-oa'),
    kind: 'STOCKTAKE',
    status: 'OPEN',
    title: 'Kiem ke',
  }));
  await expectDeny('nhan vien khong tao ke hoach', setDoc(doc(staff, 'erp_asset_office', 'oam-1'), {
    ...repair('oam-1', 'staff-oa'),
    kind: 'PLAN',
    status: 'ACTIVE',
    title: 'Bao duong',
  }));
  await expectDeny('anh qua lon', setDoc(doc(staff, 'erp_asset_office', 'oar-big'), {
    ...repair('oar-big', 'staff-oa'),
    photo: 'x'.repeat(160001),
  }));
  await expectAllow('anh nho', setDoc(doc(staff, 'erp_asset_office', 'oar-pic'), {
    ...repair('oar-pic', 'staff-oa'),
    photo: 'data:image/jpeg,abc',
  }));
  await expectDeny('nhan vien MIG khong tao ho so MVN', setDoc(doc(staff, 'erp_asset_office', 'oar-wrong'), repair('oar-wrong', 'staff-oa', 'MVN')));

  await expectAllow('chu phieu doc phieu cua minh', getDoc(doc(staff, 'erp_asset_office', 'oar-1')));
  await expectDeny('nhan vien khac khong doc phieu', getDoc(doc(other, 'erp_asset_office', 'oar-1')));
  await expectAllow('hanh chinh cung phap nhan doc phieu', getDoc(doc(hc, 'erp_asset_office', 'oar-1')));
  await expectDeny('hanh chinh MVN khong doc phieu MIG', getDoc(doc(hcMvn, 'erp_asset_office', 'oar-1')));
  await expectAllow('ban giam doc doc phieu MIG', getDoc(doc(board, 'erp_asset_office', 'oar-1')));
  await expectAllow('ban giam doc doc phieu MVN', getDoc(doc(board, 'erp_asset_office', 'oar-mvn')));

  await expectAllow('chu phieu sua mo ta khi dang mo', setDoc(doc(staff, 'erp_asset_office', 'oar-1'), {
    ...repair('oar-1', 'staff-oa'),
    reason: 'Den khong sang, co anh',
  }));
  await expectDeny('chu phieu khong tu chuyen da xong', setDoc(doc(staff, 'erp_asset_office', 'oar-1'), {
    ...repair('oar-1', 'staff-oa', 'MIG', 'DONE'),
    result: 'Da thay bong',
  }));
  await expectAllow('hanh chinh ghi ket qua', setDoc(doc(hc, 'erp_asset_office', 'oar-1'), {
    ...repair('oar-1', 'staff-oa', 'MIG', 'DONE'),
    result: 'Da thay bong',
    cost: 50000,
    supplier: 'Nha cung cap thu',
  }));
  await expectDeny('hanh chinh khong doi chu phieu', setDoc(doc(hc, 'erp_asset_office', 'oar-1'), {
    ...repair('oar-1', 'hc-oa', 'MIG', 'DONE'),
    result: 'Da thay bong',
  }));

  const purchase = {
    ...repair('oap-1', 'staff-oa'),
    kind: 'PURCHASE',
    status: 'DRAFT',
    title: 'Mua ghe',
    reason: 'Phong thu thieu cho',
    estimate: 1000,
    items: [{ id: 'i1', name: 'Ghe', group: 'Noi that', qty: 1, estimate: 1000 }],
  };
  await expectAllow('nhan vien tao nhap mua sam', setDoc(doc(staff, 'erp_asset_office', 'oap-1'), purchase));
  await expectAllow('nhan vien trinh duyet', setDoc(doc(staff, 'erp_asset_office', 'oap-1'), { ...purchase, status: 'SUBMITTED' }));
  await expectDeny('nhan vien khong tu danh dau da mua', setDoc(doc(staff, 'erp_asset_office', 'oap-1'), { ...purchase, status: 'PURCHASED' }));
  await expectAllow('hanh chinh danh dau da mua', setDoc(doc(hc, 'erp_asset_office', 'oap-1'), { ...purchase, status: 'PURCHASED' }));

  await expectAllow('hanh chinh tao ke hoach', setDoc(doc(hc, 'erp_asset_office', 'oam-1'), {
    ...repair('oam-1', 'hc-oa'),
    kind: 'PLAN',
    status: 'ACTIVE',
    title: 'Bao duong',
    cycleEvery: 6,
    cycleUnit: 'MONTH',
    nextDue: '2027-06-15',
  }));
  await expectAllow('nhan vien ghi nhat ky', setDoc(doc(staff, 'erp_asset_office', 'oau-1'), {
    ...repair('oau-1', 'staff-oa'),
    kind: 'USAGE',
    status: 'LOGGED',
    title: 'Muon xe',
    startAt: '2026-12-15T08:00',
  }));

  await expectDeny('list khong loc', getDocs(query(collection(staff, 'erp_asset_office'))));
  await expectAllow('nhan vien list ho so cua minh', getDocs(query(collection(staff, 'erp_asset_office'), where('ownerUid', '==', 'staff-oa'))));
  await expectDeny('nhan vien khong list ho so nguoi khac', getDocs(query(collection(staff, 'erp_asset_office'), where('ownerUid', '==', 'other-oa'))));
  await expectAllow('hanh chinh list cung phap nhan', getDocs(query(collection(hc, 'erp_asset_office'), where('entity', '==', 'MIG'))));
  await expectDeny('hanh chinh MIG khong list MVN', getDocs(query(collection(hc, 'erp_asset_office'), where('entity', '==', 'MVN'))));
  await expectAllow('ban giam doc list moi phap nhan', getDocs(query(collection(board, 'erp_asset_office'))));
  await expectDeny('quan tri cung khong xoa', deleteDoc(doc(admin, 'erp_asset_office', 'oar-pic')));

  await testEnv.cleanup();
  console.log(`officeAssets.rules.test.ts: passed (${blockBytes} bytes)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
