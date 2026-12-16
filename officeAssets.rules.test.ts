/**
 * Quyền vòng đời tài sản văn phòng (erp_asset_office).
 * Đọc/xoá xét bằng firestore.rules; tạo/sửa đi qua đúng lõi xét quyền của hàm writeAssetOffice
 * (functions/src/assetOfficeWrite.ts), rồi ghi bằng quyền máy chủ.
 * Chạy trong firebase emulators:exec cùng các bộ rules khác.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import type { Caller } from './functions/src/attendanceWrite';
import { planAssetOfficeWrites, type AssetOfficeWrite } from './functions/src/assetOfficeWrite';
import { counterFailure, counterWrite } from './src/utils/officeCounter';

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
  assert.ok(rules.includes('match /erp_asset_office/'));
  // Đo riêng khối erp_asset_office (không neo kích thước cả file, vì PR khác cũng thêm rules).
  const start = rules.indexOf('match /erp_asset_office/');
  let depth = 0; let end = rules.indexOf('{\n', start); // dấu { cuối dòng match, không phải {docId}
  for (let i = end; i < rules.length; i += 1) {
    if (rules[i] === '{') depth += 1;
    else if (rules[i] === '}') { depth -= 1; if (depth === 0) { end = i + 1; break; } }
  }
  const blockBytes = Buffer.byteLength(rules.slice(start, end), 'utf8');
  assert.ok(blockBytes > 0 && blockBytes <= 1200, `khối erp_asset_office ${blockBytes} byte`);

  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules, host: '127.0.0.1', port: 8080 },
  });

  const expectDeny = async (name: string, promise: Promise<unknown>, code?: string) => {
    try {
      await promise;
      throw new Error(`EXPECTED DENY: ${name}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith('EXPECTED DENY')) throw error;
      if (code && !message.startsWith(`${code}:`)) throw new Error(`EXPECTED ${code}: ${name}\n${message}`);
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
      user('head-kd', 'PHONG_KINH_DOANH', 'DEPT_HEAD', 'MIG'),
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
  const head = as('head-kd');
  const admin = as('admin-oa');
  const customer = as('cust-oa');
  const locked = as('locked-oa');
  const guest = testEnv.unauthenticatedContext().firestore();
  const caller = (uid: string): Caller => {
    const email = `${uid}@mig.test`;
    return { uid, email, emailVerified: true, claims: { email, email_verified: true } };
  };
  const by = {
    staff: caller('staff-oa'), other: caller('other-oa'), hc: caller('hc-oa'), hcMvn: caller('hc-mvn'),
    board: caller('board-oa'), head: caller('head-kd'), admin: caller('admin-oa'),
    customer: caller('cust-oa'), locked: caller('locked-oa'),
    guest: { uid: '', email: '', emailVerified: false, claims: {} } as Caller,
  };
  // Ghi erp_asset_office qua lõi xét quyền của writeAssetOffice (đọc bằng quyền máy chủ), rồi ghi với rules tắt.
  const write = (who: Caller, writes: AssetOfficeWrite[]) =>
    testEnv.withSecurityRulesDisabled(async (ctx) => {
      const fs = ctx.firestore();
      const read = async (path: string) => {
        const snap = await getDoc(doc(fs, path));
        return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
      };
      const planned = await planAssetOfficeWrites(who, writes, read);
      if (!planned.ok) throw new Error(`${planned.code}: ${planned.message}`);
      for (const w of planned.plan) await setDoc(doc(fs, 'erp_asset_office', w.id), w.data, { merge: w.merge });
    });
  /** Như setDoc (ghi đè cả tài liệu) trước đây. */
  const put = (who: Caller, id: string, data: Record<string, unknown>) => write(who, [{ id, data, merge: false }]);

  await expectDeny('khach khong doc phieu', getDoc(doc(guest, 'erp_asset_office', 'oar-mvn')));
  await expectDeny('tai khoan khach khong tao phieu', put(by.customer, 'oar-cust', repair('oar-cust', 'cust-oa')));
  await expectDeny('ho so khoa khong tao phieu', put(by.locked, 'oar-lock', repair('oar-lock', 'locked-oa')));

  await expectAllow('nhan vien tao phieu sua', put(by.staff, 'oar-1', repair('oar-1', 'staff-oa')));
  await expectDeny('nhan vien khong tao phieu cho nguoi khac', put(by.staff, 'oar-x', repair('oar-x', 'other-oa')));
  await expectDeny('nhan vien khong tao kiem ke', put(by.staff, 'oas-1', {
    ...repair('oas-1', 'staff-oa'),
    kind: 'STOCKTAKE',
    status: 'OPEN',
    title: 'Kiem ke',
  }));
  await expectDeny('nhan vien khong tao ke hoach', put(by.staff, 'oam-1', {
    ...repair('oam-1', 'staff-oa'),
    kind: 'PLAN',
    status: 'ACTIVE',
    title: 'Bao duong',
  }));
  await expectDeny('anh qua lon', put(by.staff, 'oar-big', {
    ...repair('oar-big', 'staff-oa'),
    photo: 'x'.repeat(160001),
  }));
  await expectAllow('anh nho', put(by.staff, 'oar-pic', {
    ...repair('oar-pic', 'staff-oa'),
    photo: 'data:image/jpeg,abc',
  }));
  await expectDeny('nhan vien MIG khong tao ho so MVN', put(by.staff, 'oar-wrong', repair('oar-wrong', 'staff-oa', 'MVN')));

  await expectAllow('chu phieu doc phieu cua minh', getDoc(doc(staff, 'erp_asset_office', 'oar-1')));
  await expectDeny('nhan vien khac khong doc phieu', getDoc(doc(other, 'erp_asset_office', 'oar-1')));
  await expectAllow('hanh chinh cung phap nhan doc phieu', getDoc(doc(hc, 'erp_asset_office', 'oar-1')));
  await expectDeny('hanh chinh MVN khong doc phieu MIG', getDoc(doc(hcMvn, 'erp_asset_office', 'oar-1')));
  await expectAllow('ban giam doc doc phieu MIG', getDoc(doc(board, 'erp_asset_office', 'oar-1')));
  await expectAllow('ban giam doc doc phieu MVN', getDoc(doc(board, 'erp_asset_office', 'oar-mvn')));

  await expectAllow('chu phieu sua mo ta khi dang mo', put(by.staff, 'oar-1', {
    ...repair('oar-1', 'staff-oa'),
    reason: 'Den khong sang, co anh',
  }));
  await expectDeny('chu phieu khong tu chuyen da xong', put(by.staff, 'oar-1', {
    ...repair('oar-1', 'staff-oa', 'MIG', 'DONE'),
    result: 'Da thay bong',
  }));
  await expectAllow('hanh chinh ghi ket qua', put(by.hc, 'oar-1', {
    ...repair('oar-1', 'staff-oa', 'MIG', 'DONE'),
    result: 'Da thay bong',
    cost: 50000,
    supplier: 'Nha cung cap thu',
  }));
  await expectDeny('hanh chinh khong doi chu phieu', put(by.hc, 'oar-1', {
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
  await expectAllow('nhan vien tao nhap mua sam', put(by.staff, 'oap-1', purchase));
  await expectDeny('khong tao thang da trinh', put(by.staff, 'oap-sub', { ...purchase, id: 'oap-sub', status: 'SUBMITTED' }));
  await expectDeny('hanh chinh khong tao da mua', put(by.hc, 'oap-buy', { ...purchase, id: 'oap-buy', status: 'PURCHASED' }));
  await expectDeny('hanh chinh khong tao da nhan', put(by.hc, 'oap-rcv', { ...purchase, id: 'oap-rcv', status: 'RECEIVED' }));
  await expectDeny('hanh chinh khong tao da thanh ly', put(by.hc, 'oad-done', {
    ...purchase, id: 'oad-done', kind: 'DISPOSAL', status: 'DONE', assetId: 'ast-1',
  }));
  const missingEntity = { ...purchase, id: 'oap-noent' } as { entity?: string };
  delete missingEntity.entity;
  await expectDeny('thieu phap nhan', put(by.staff, 'oap-noent', missingEntity));
  await expectDeny('phap nhan ALL', put(by.staff, 'oap-all', { ...purchase, id: 'oap-all', entity: 'ALL' }));
  const ticket = (id: string, status: string, sourceId: string, requesterUid = 'staff-oa', extra: Record<string, unknown> = {}) => ({
    id, title: 'Mua ghe', status, dept: 'Phong thu', requester: 'Nguoi thu', requesterUid,
    sourceType: 'erp_asset_office', sourceId, entity: 'MIG', officeKind: 'PURCHASE',
    moduleCode: '17_TAI_SAN', createdAt: '15/12/2026', updatedAt: NOW, ...extra,
  });
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'erp_approvals', 'apr-wait'), ticket('apr-wait', 'Chờ phê duyệt', 'oap-1'));
    await setDoc(doc(db, 'erp_approvals', 'apr-foreign'), ticket('apr-foreign', 'Chờ phê duyệt', 'oap-1', 'other-oa'));
    await setDoc(doc(db, 'erp_approvals', 'apr-ok'), ticket('apr-ok', 'Đã phê duyệt', 'oap-1', 'staff-oa', { decidedByUid: 'head-kd' }));
    await setDoc(doc(db, 'erp_approvals', 'apr-bad'), ticket('apr-bad', 'Đã phê duyệt', 'khac'));
    await setDoc(doc(db, 'erp_approvals', 'apr-new'), ticket('apr-new', 'Chờ phê duyệt', 'oap-new'));
  });
  await expectAllow('tao thang da trinh khi to trinh dang cho', put(by.staff, 'oap-new', { ...purchase, id: 'oap-new', status: 'SUBMITTED', approvalId: 'apr-new' }));
  await expectDeny('khong gan to trinh cua nguoi khac', put(by.staff, 'oap-1', { ...purchase, status: 'SUBMITTED', approvalId: 'apr-foreign' }));
  await expectAllow('nhan vien trinh duyet', put(by.staff, 'oap-1', { ...purchase, status: 'SUBMITTED', approvalId: 'apr-wait' }));
  await expectDeny('da trinh thi khong sua du toan', put(by.staff, 'oap-1', { ...purchase, status: 'SUBMITTED', approvalId: 'apr-wait', estimate: 9 }));
  await expectDeny('quan ly khong sua dong hang sau khi trinh', put(by.hc, 'oap-1', { ...purchase, status: 'SUBMITTED', approvalId: 'apr-wait', reason: 'Doi ly do' }));
  await expectDeny('rut ve nhap ma giu to trinh cu', put(by.staff, 'oap-1', { ...purchase, status: 'DRAFT', approvalId: 'apr-wait' }));
  await expectAllow('chu ho so rut ve nhap', put(by.staff, 'oap-1', { ...purchase, status: 'DRAFT', approvalId: '' }));
  await expectDeny('khong trinh lai bang to trinh da duyet', put(by.staff, 'oap-1', { ...purchase, status: 'SUBMITTED', approvalId: 'apr-ok' }));
  await expectAllow('trinh lai bang to trinh dang cho', put(by.staff, 'oap-1', { ...purchase, status: 'SUBMITTED', approvalId: 'apr-wait' }));
  await expectDeny('nhan vien khong tu danh dau da mua', put(by.staff, 'oap-1', { ...purchase, status: 'PURCHASED', approvalId: 'apr-wait' }));
  await expectDeny('da mua khi chua co to trinh duyet', put(by.hc, 'oap-1', { ...purchase, status: 'PURCHASED', approvalId: 'apr-wait' }));
  await expectDeny('khong nhay tu cho duyet sang da nhan', put(by.hc, 'oap-1', { ...purchase, status: 'RECEIVED', approvalId: 'apr-wait' }));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'erp_approvals', 'apr-wait'), ticket('apr-wait', 'Đã phê duyệt', 'oap-1', 'staff-oa', { decidedByUid: 'head-kd' }));
    await setDoc(doc(db, 'erp_assets', 'ast-office'), {
      id: 'ast-office', code: 'MIG-VP-1', name: 'Ghe', category: 'Nội thất', entity: 'MIG',
      purchasePrice: 10, currentBookValue: 10,
    });
    await setDoc(doc(db, 'erp_assets', 'ast-tech'), {
      id: 'ast-tech', code: 'MIG-AST-1', name: 'May do', category: 'Thiết bị Đo kiểm R&D', entity: 'MIG',
      purchasePrice: 10, currentBookValue: 10,
    });
  });
  await expectDeny('sai sourceId', put(by.hc, 'oap-1', { ...purchase, status: 'PURCHASED', approvalId: 'apr-bad' }));
  await expectDeny('doi sang to trinh khac luc da mua', put(by.hc, 'oap-1', { ...purchase, status: 'PURCHASED', approvalId: 'apr-ok' }));
  await expectAllow('da mua khi to trinh dung', put(by.hc, 'oap-1', { ...purchase, status: 'PURCHASED', approvalId: 'apr-wait' }));
  await expectAllow('nhan hang sau khi da mua', put(by.hc, 'oap-1', { ...purchase, status: 'RECEIVED', approvalId: 'apr-wait', got: 'i1:1' }));
  await expectDeny('chu ho so khong tu ghi ket qua duyet', put(by.staff, 'oap-1', { ...purchase, status: 'RECEIVED', approvalId: 'apr-wait', approvalState: 'APPROVED' }));
  await expectDeny('hanh chinh khong tu ghi ket qua duyet', put(by.hc, 'oap-1', { ...purchase, status: 'RECEIVED', approvalId: 'apr-wait', approvalState: 'APPROVED' }));
  await expectAllow('tao ho so de ghi ket qua', put(by.staff, 'oap-2', { ...purchase, id: 'oap-2' }));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_approvals', 'apr-2'), ticket('apr-2', 'Chờ phê duyệt', 'oap-2'));
  });
  await expectAllow('trinh ho so thu hai', put(by.staff, 'oap-2', { ...purchase, id: 'oap-2', status: 'SUBMITTED', approvalId: 'apr-2' }));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_approvals', 'apr-2'), ticket('apr-2', 'Đã phê duyệt', 'oap-2', 'staff-oa', { decidedByUid: 'head-kd' }));
  });
  const stamped = { ...purchase, id: 'oap-2', status: 'SUBMITTED', approvalId: 'apr-2', approvalState: 'APPROVED', updatedAt: '2026-12-15T01:00:00.000Z' };
  await expectDeny('hanh chinh khong dong dau ho nguoi duyet', put(by.hc, 'oap-2', stamped));
  await expectDeny('chu ho so khong dong dau', put(by.staff, 'oap-2', stamped));
  await expectAllow('dung nguoi duyet ghi ket qua', put(by.head, 'oap-2', stamped));
  const counter = {
    id: 'ctr-MIG', kind: 'COUNTER', entity: 'MIG', ownerUid: 'office-codes', ownerName: 'Ma',
    departmentCode: '', departmentName: '', title: 'Bo dem ma', status: 'ACTIVE', rev: 4,
    createdAt: NOW, updatedAt: NOW,
  };
  await expectDeny('nhan vien khong tao bo dem', put(by.staff, 'ctr-MIG', counter));
  await expectAllow('hanh chinh tao bo dem', put(by.hc, 'ctr-MIG', counter));
  await expectAllow('hanh chinh tang bo dem', put(by.hc, 'ctr-MIG', { ...counter, rev: 6 }));
  await expectDeny('khong giam bo dem', put(by.hc, 'ctr-MIG', { ...counter, rev: 5 }));
  await expectDeny('nhan vien khong tang bo dem', put(by.staff, 'ctr-MIG', { ...counter, rev: 7 }));
  await expectDeny('nhan vien khong ghi the van phong', setDoc(doc(staff, 'erp_assets', 'ast-office-new'), {
    id: 'ast-office-new', code: 'MIG-VP-9', name: 'Ban', category: 'Nội thất', entity: 'MIG', purchasePrice: 1, currentBookValue: 1,
  }));
  await expectAllow('nhan vien van ghi the ky thuat', setDoc(doc(staff, 'erp_assets', 'ast-tech-new'), {
    id: 'ast-tech-new', code: 'MIG-AST-9', name: 'May', category: 'Thiết bị Đo kiểm R&D', entity: 'MIG', purchasePrice: 1, currentBookValue: 1,
  }));
  await expectAllow('hanh chinh ghi the van phong', setDoc(doc(hc, 'erp_assets', 'ast-office-hc'), {
    id: 'ast-office-hc', code: 'MIG-VP-8', name: 'Tu', category: 'Nội thất', entity: 'MIG', purchasePrice: 1, currentBookValue: 1,
  }));
  await expectDeny('nhan vien khong sua the van phong', setDoc(doc(staff, 'erp_assets', 'ast-office'), {
    id: 'ast-office', code: 'MIG-VP-1', name: 'Ghe doi', category: 'Nội thất', entity: 'MIG', purchasePrice: 10, currentBookValue: 10,
  }));

  await expectAllow('hanh chinh tao ke hoach', put(by.hc, 'oam-1', {
    ...repair('oam-1', 'hc-oa'),
    kind: 'PLAN',
    status: 'ACTIVE',
    title: 'Bao duong',
    cycleEvery: 6,
    cycleUnit: 'MONTH',
    nextDue: '2027-06-15',
  }));
  await expectAllow('nhan vien ghi nhat ky', put(by.staff, 'oau-1', {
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

  const qrId = 'qr-token-office-01';
  const qrPayload = { id: 'ast-office', assetCode: 'MIG-VP-1', entity: 'MIG', name: 'Ghe', status: 'IN_USE' };
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_signing_tokens', qrId), {
      id: qrId, token: qrId, docId: 'ast-office', docType: 'asset', status: 'ACTIVE',
      payload: qrPayload, updatedAt: NOW,
    });
  });
  await expectDeny('nhan vien khong sua tem QR', updateDoc(doc(staff, 'erp_signing_tokens', qrId), {
    payload: { ...qrPayload, status: 'LIQUIDATED' }, updatedAt: '2026-12-15T02:00:00.000Z',
  }));
  await expectDeny('hanh chinh khong doi ma tem', updateDoc(doc(hc, 'erp_signing_tokens', qrId), {
    docId: 'ast-khac', payload: { ...qrPayload, status: 'LIQUIDATED' }, updatedAt: '2026-12-15T02:00:00.000Z',
  }));
  await expectDeny('hanh chinh khong sua ten tren tem', updateDoc(doc(hc, 'erp_signing_tokens', qrId), {
    payload: { ...qrPayload, name: 'Ten khac', status: 'LIQUIDATED' }, updatedAt: '2026-12-15T02:00:00.000Z',
  }));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_signing_secrets', 'ast-office'), {
      id: 'ast-office', docId: 'ast-office', docType: 'asset', token: qrId, status: 'ACTIVE',
      createdByUid: 'khac', updatedAt: NOW,
    });
  });
  await expectDeny('nhan vien khong doc bi mat tem', getDoc(doc(staff, 'erp_signing_secrets', 'ast-office')));
  await expectAllow('hanh chinh doc bi mat tem tai san', getDoc(doc(hc, 'erp_signing_secrets', 'ast-office')));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'erp_signing_secrets', 'ast-tech'), {
      id: 'ast-tech', docId: 'ast-tech', docType: 'asset', token: 'qr-token-tech-0001', status: 'ACTIVE',
      createdByUid: 'khac', updatedAt: NOW,
    });
  });
  await expectDeny('hanh chinh khong doc bi mat tem ky thuat', getDoc(doc(hc, 'erp_signing_secrets', 'ast-tech')));
  await expectAllow('hanh chinh danh dau tem da thanh ly', updateDoc(doc(hc, 'erp_signing_tokens', qrId), {
    payload: { ...qrPayload, status: 'LIQUIDATED' }, updatedAt: '2026-12-15T02:00:00.000Z',
  }));

  // Tạo/sửa không còn đi thẳng từ trình duyệt: rules chặn mọi create/update.
  await expectDeny('trinh duyet khong tao thang phieu', setDoc(doc(staff, 'erp_asset_office', 'oar-direct'), repair('oar-direct', 'staff-oa')));
  await expectDeny('trinh duyet khong sua thang bo dem', setDoc(doc(hc, 'erp_asset_office', 'ctr-MIG'), { ...counter, rev: 9 }));
  await expectDeny('trinh duyet khong cap nhat thang ket qua duyet', updateDoc(doc(head, 'erp_asset_office', 'oap-2'), { approvalState: 'REJECTED' }));
  await expectDeny('khach khong ghi qua ham', put(by.guest, 'oar-guest', repair('oar-guest', '')));
  await expectDeny('id sai dang', put(by.staff, 'a/b', repair('a/b', 'staff-oa')), 'invalid-argument');
  // ifMatch: updatedAt đang thấy phải khớp, không thì 'aborted' để trình duyệt đọc lại.
  const later = '2026-12-15T03:00:00.000Z';
  await expectAllow('tang bo dem dung ban dang thay', write(by.hc, [{ id: 'ctr-MIG', data: { rev: 8, updatedAt: later }, merge: true, ifMatch: NOW }]));
  await expectDeny('tang bo dem tren ban cu', write(by.hc, [{ id: 'ctr-MIG', data: { rev: 9, updatedAt: later }, merge: true, ifMatch: NOW }]), 'aborted');
  await expectDeny('tao lai bo dem da co', write(by.hc, [{ id: 'ctr-MIG', data: { ...counter, rev: 9 }, merge: false, ifMatch: '' }]), 'aborted');
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    assert.equal((await getDoc(doc(ctx.firestore(), 'erp_asset_office', 'ctr-MIG'))).get('rev'), 8);
  });

  // Lần "Nhận hàng" đầu tiên của pháp nhân: bộ đếm ctr-MVN chưa có. Rules đọc cần resource != null nên get bị từ chối
  // (nguyên nhân lỗi "Bạn không có quyền ghi hồ sơ này."). Trình duyệt coi như chưa có, gửi ifMatch '' và máy chủ quyết định.
  const missingRead = await getDoc(doc(hcMvn, 'erp_asset_office', 'ctr-MVN')).then(() => 'allowed', (error) => String(error?.code));
  assert.equal(missingRead, 'permission-denied', 'get bo dem chua co bi tu choi');
  const firstCtr = counterWrite('MVN', { state: 'unreadable' }, 3, NOW);
  assert.equal(firstCtr.ifMatch, '');
  assert.equal(firstCtr.merge, false);
  await expectDeny('hanh chinh MIG khong tao bo dem MVN', write(by.hc, [firstCtr]), 'permission-denied');
  await expectDeny('nhan vien khong tao bo dem lan dau', write(by.staff, [firstCtr]), 'permission-denied');
  await expectAllow('hanh chinh MVN tao bo dem lan nhan hang dau', write(by.hcMvn, [firstCtr]));
  // Hai người cùng nhận hàng lần đầu: người sau bị 'aborted', đọc lại thì thấy bộ đếm và tăng tiếp.
  await expectDeny('tao bo dem lan hai bi aborted', write(by.hcMvn, [counterWrite('MVN', { state: 'unreadable' }, 2, NOW)]), 'aborted');
  const readBack = await getDoc(doc(hcMvn, 'erp_asset_office', 'ctr-MVN'));
  assert.equal(readBack.get('rev'), 3);
  await expectAllow('tang bo dem sau khi doc lai', write(by.hcMvn, [counterWrite('MVN', { state: 'present', rev: 3, updatedAt: readBack.get('updatedAt') }, 5, later)]));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    assert.equal((await getDoc(doc(ctx.firestore(), 'erp_asset_office', 'ctr-MVN'))).get('rev'), 5);
  });
  // Không đọc được mà máy chủ vẫn báo đã có sau mọi lần thử: báo thiếu quyền, không báo "có người vừa cập nhật".
  const aborted = Object.assign(new Error('x'), { code: 'aborted' });
  assert.equal((counterFailure({ state: 'unreadable' }, aborted) as { code: string }).code, 'permission-denied');
  assert.equal(counterFailure({ state: 'missing' }, aborted), aborted);

  await testEnv.cleanup();
  console.log(`officeAssets.rules.test.ts: passed (khối ${blockBytes} byte)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
