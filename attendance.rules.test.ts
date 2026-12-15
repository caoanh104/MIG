/**
 * Quyền erp_attendance: nhân sự xem/gửi đơn của mình, quản lý duyệt bước 1,
 * HC-NS nhập công và duyệt bước 2, chỉ Ban Giám đốc mở chốt.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, query, setDoc, updateDoc, where, collection } from 'firebase/firestore';

const rules = readFileSync('firestore.rules', 'utf8');
assert.match(rules, /match \/erp_attendance\/\{docId\}/);

function profile(uid: string, email: string, departmentCode: string, entity: string, role = 'STAFF') {
  return {
    id: uid,
    fullName: uid,
    email,
    departmentCode,
    role,
    accountKind: 'STAFF',
    entity,
    status: 'ACTIVE'
  };
}

const days = `${'C'.repeat(20)}${'.'.repeat(11)}`;

function leave(id: string, owner: string, status = 'CHO_QUAN_LY') {
  return {
    id,
    kind: 'LEAVE',
    entity: 'MIG',
    personKey: owner,
    ownerUid: owner,
    profileId: owner,
    employeeId: 'e-demo',
    employeeCode: 'NV-DEMO',
    employeeName: 'Nguyen An Thu',
    departmentCode: 'PHONG_KINH_DOANH',
    departmentName: 'Kinh doanh',
    leaveType: 'PHEP_NAM',
    from: '2026-12-14',
    to: '2026-12-14',
    startHalf: 'FULL',
    endHalf: 'FULL',
    days: 1,
    year: 2026,
    reason: 'Viec gia dinh',
    status,
    approvalId: `apr-${id}`,
    createdByUid: owner,
    managerUid: '',
    managerName: '',
    managerAt: '',
    managerNote: '',
    hrUid: '',
    hrName: '',
    hrAt: '',
    hrNote: '',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z'
  };
}

function sheet(id = 'sh-MIG-demo-2026-12') {
  return {
    id,
    kind: 'SHEET',
    entity: 'MIG',
    personKey: 'staff-mig',
    ownerUid: 'staff-mig',
    profileId: 'staff-mig',
    employeeId: 'e-demo',
    employeeCode: 'NV-DEMO',
    employeeName: 'Nguyen An Thu',
    departmentCode: 'PHONG_KINH_DOANH',
    departmentName: 'Kinh doanh',
    yearMonth: '2026-12',
    days,
    note: '',
    updatedBy: 'hr-mig',
    updatedAt: '2026-12-01T00:00:00.000Z'
  };
}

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
    const db = (uid: string, email: string) => env.authenticatedContext(uid, { email, email_verified: true }).firestore();
    const hrHead = db('hrhead-mig', 'truong.hcns@example.test');
    const staff = db('staff-mig', 'an.thu@example.test');
    const head = db('head-mig', 'binh.demo@example.test');
    const hr = db('hr-mig', 'chi.mau@example.test');
    const board = db('board-mig', 'giam.doc@example.test');
    const other = db('staff-mvn', 'mvn.demo@example.test');
    const guest = env.unauthenticatedContext().firestore();

    await env.withSecurityRulesDisabled(async (setup) => {
      const root = setup.firestore();
      await setDoc(doc(root, 'erp_users', 'staff-mig'), profile('staff-mig', 'an.thu@example.test', 'PHONG_KINH_DOANH', 'MIG'));
      await setDoc(doc(root, 'erp_users', 'head-mig'), profile('head-mig', 'binh.demo@example.test', 'PHONG_KINH_DOANH', 'MIG', 'DEPT_HEAD'));
      await setDoc(doc(root, 'erp_users', 'hr-mig'), profile('hr-mig', 'chi.mau@example.test', 'PHONG_HANH_CHINH_NHAN_SU', 'MIG'));
      await setDoc(doc(root, 'erp_users', 'board-mig'), profile('board-mig', 'giam.doc@example.test', 'BAN_TONG_GIAM_DOC', 'ALL', 'DEPT_HEAD'));
      await setDoc(doc(root, 'erp_users', 'staff-mvn'), profile('staff-mvn', 'mvn.demo@example.test', 'PHONG_KINH_DOANH', 'MVN'));
      await setDoc(doc(root, 'erp_users', 'hrhead-mig'), profile('hrhead-mig', 'truong.hcns@example.test', 'PHONG_HANH_CHINH_NHAN_SU', 'MIG', 'DEPT_HEAD'));
    });

    const own = leave('lv-own', 'staff-mig');
    await expectDeny('khach khong gui don', setDoc(doc(guest, 'erp_attendance', own.id), own));
    await expectDeny('nhan su khong lap bang cong', setDoc(doc(staff, 'erp_attendance', 'sh-no'), sheet('sh-no')));
    await expectAllow('nhan su gui don cua minh', setDoc(doc(staff, 'erp_attendance', own.id), own));
    await expectAllow('doc quy phep chua co', getDoc(doc(hr, 'erp_attendance', 'qt-MIG-staff-mig-2099')));
    await expectAllow('chu don doc quy phep chua co', getDoc(doc(staff, 'erp_attendance', 'qt-MIG-staff-mig-2099')));
    await expectAllow('chu don sua ly do khi con cho', updateDoc(doc(staff, 'erp_attendance', own.id), { reason: 'Viec nha' }));
    await expectDeny('cung ngay khong dat qua 1 ngay', updateDoc(doc(staff, 'erp_attendance', own.id), { days: 2 }));
    await expectDeny('chu don khong dat qua 60 ngay', updateDoc(doc(staff, 'erp_attendance', own.id), { days: 61 }));
    await expectDeny('quan ly khong sua so ngay', updateDoc(doc(head, 'erp_attendance', own.id), { days: 3 }));
    await expectDeny(
      'don khong duoc gan personKey cua nguoi khac',
      setDoc(doc(staff, 'erp_attendance', 'lv-foreign'), { ...own, id: 'lv-foreign', personKey: 'head-mig' })
    );
    await expectDeny(
      'lam them qua 12 gio',
      setDoc(doc(staff, 'erp_attendance', 'ot-huge'), {
        id: 'ot-huge',
        kind: 'OT',
        entity: 'MIG',
        personKey: 'staff-mig',
        ownerUid: 'staff-mig',
        profileId: 'staff-mig',
        employeeName: 'Nguyen An Thu',
        departmentCode: 'PHONG_KINH_DOANH',
        date: '2026-12-14',
        yearMonth: '2026-12',
        hours: 20,
        dayKind: 'THUONG',
        reason: 'Qua gio',
        status: 'CHO_QUAN_LY',
        createdByUid: 'staff-mig',
        updatedAt: '2026-12-01T00:00:00.000Z'
      })
    );
    await expectDeny(
      'quan ly khong bo qua buoc don phep',
      setDoc(doc(head, 'erp_attendance', 'lv-skip'), {
        ...leave('lv-skip', 'staff-mig'),
        status: 'CHO_HCNS',
        createdByUid: 'head-mig',
        managerUid: 'head-mig'
      })
    );
    await expectDeny('nhan su khong tu duyet', updateDoc(doc(staff, 'erp_attendance', own.id), { status: 'DUYET' }));
    await expectDeny(
      'nhan su khong gui don ho nguoi khac',
      setDoc(doc(staff, 'erp_attendance', 'lv-other'), { ...leave('lv-other', 'head-mig'), createdByUid: 'staff-mig', ownerUid: 'head-mig' })
    );
    await expectDeny('phap nhan khac khong doc don', getDoc(doc(other, 'erp_attendance', own.id)));
    await expectAllow('chu don doc duoc', getDoc(doc(staff, 'erp_attendance', own.id)));
    await expectAllow(
      'chu don liet ke don cua minh',
      getDocs(query(collection(staff, 'erp_attendance'), where('ownerUid', '==', 'staff-mig')))
    );
    await expectDeny(
      'nhan su khong liet ke ca phong',
      getDocs(query(collection(staff, 'erp_attendance'), where('entity', '==', 'MIG'), where('departmentCode', '==', 'PHONG_KINH_DOANH')))
    );

    await expectDeny('hanh chinh khong duyet thay quan ly', updateDoc(doc(hr, 'erp_attendance', own.id), { status: 'CHO_HCNS', managerUid: 'hr-mig' }));
    await expectAllow('quan ly chuyen buoc hanh chinh', updateDoc(doc(head, 'erp_attendance', own.id), {
      status: 'CHO_HCNS',
      managerUid: 'head-mig',
      managerName: 'Tran Binh Demo',
      managerAt: '2026-12-02T00:00:00.000Z'
    }));
    await expectDeny('quan ly khong duyet thang buoc cuoi', updateDoc(doc(head, 'erp_attendance', own.id), { status: 'DUYET' }));
    await expectDeny(
      'quan ly khong gan lam them vao uid khac ho so',
      setDoc(doc(head, 'erp_attendance', 'ot-wrong-owner'), {
        id: 'ot-wrong-owner',
        kind: 'OT',
        entity: 'MIG',
        personKey: 'staff-mig',
        ownerUid: 'head-mig',
        profileId: 'staff-mig',
        employeeName: 'Nguyen An Thu',
        departmentCode: 'PHONG_KINH_DOANH',
        date: '2026-12-14',
        yearMonth: '2026-12',
        hours: 2,
        dayKind: 'THUONG',
        reason: 'Giup viec',
        status: 'CHO_HCNS',
        createdByUid: 'head-mig',
        managerUid: 'head-mig',
        updatedAt: '2026-12-01T00:00:00.000Z'
      })
    );
    await expectAllow('quan ly dang ky giup dung ho so trong phong', setDoc(doc(head, 'erp_attendance', 'ot-MIG-staff-mig-2026-12-15'), {
      id: 'ot-MIG-staff-mig-2026-12-15',
      kind: 'OT',
      entity: 'MIG',
      personKey: 'staff-mig',
      ownerUid: 'staff-mig',
      profileId: 'staff-mig',
      employeeName: 'Nguyen An Thu',
      departmentCode: 'PHONG_KINH_DOANH',
      date: '2026-12-15',
      yearMonth: '2026-12',
      hours: 2,
      dayKind: 'THUONG',
      reason: 'Giup viec',
      status: 'CHO_HCNS',
      createdByUid: 'head-mig',
      managerUid: 'head-mig',
      updatedAt: '2026-12-01T00:00:00.000Z'
    }));
    await expectAllow('hanh chinh duyet buoc cuoi', updateDoc(doc(hr, 'erp_attendance', own.id), {
      status: 'DUYET',
      hrUid: 'hr-mig',
      hrName: 'Le Chi Mau',
      hrAt: '2026-12-03T00:00:00.000Z'
    }));

    await env.withSecurityRulesDisabled(async (setup) => {
      await setDoc(doc(setup.firestore(), 'erp_attendance', 'lv-hcns'), {
        ...leave('lv-hcns', 'staff-mig'),
        departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
        departmentName: 'Hanh chinh'
      });
    });
    await expectAllow('truong phong hanh chinh chuyen buoc', updateDoc(doc(hrHead, 'erp_attendance', 'lv-hcns'), {
      status: 'CHO_HCNS',
      managerUid: 'hrhead-mig',
      managerName: 'Truong HCNS',
      managerAt: '2026-12-02T00:00:00.000Z'
    }));
    await expectDeny('cung mot nguoi khong duyet ca hai buoc', updateDoc(doc(hrHead, 'erp_attendance', 'lv-hcns'), {
      status: 'DUYET',
      hrUid: 'hrhead-mig',
      hrName: 'Truong HCNS',
      hrAt: '2026-12-03T00:00:00.000Z'
    }));
    await expectAllow('hanh chinh khac duyet buoc cuoi', updateDoc(doc(hr, 'erp_attendance', 'lv-hcns'), {
      status: 'DUYET',
      hrUid: 'hr-mig',
      hrName: 'Le Chi Mau',
      hrAt: '2026-12-03T00:00:00.000Z'
    }));

    const mine = sheet();
    await expectDeny('hanh chinh khong lap bang cong cua minh', setDoc(doc(hr, 'erp_attendance', 'sh-hr-own'), {
      ...sheet('sh-hr-own'),
      personKey: 'hr-mig',
      ownerUid: 'hr-mig',
      profileId: 'hr-mig'
    }));
    await expectAllow('hanh chinh lap bang cong', setDoc(doc(hr, 'erp_attendance', mine.id), mine));
    await expectDeny('thang khong dung dinh dang', setDoc(doc(hr, 'erp_attendance', 'sh-bad-month'), { ...mine, id: 'sh-bad-month', yearMonth: '2026/12' }));
    await expectAllow('nhan su doc bang cong cua minh', getDoc(doc(staff, 'erp_attendance', mine.id)));
    await expectDeny('nhan su MVN khong doc bang cong MIG', getDoc(doc(other, 'erp_attendance', mine.id)));
    await expectAllow('hanh chinh doc ca phap nhan', getDocs(query(collection(hr, 'erp_attendance'), where('entity', '==', 'MIG'))));
    await expectDeny('hanh chinh MIG khong ghi quy phep MVN', setDoc(doc(hr, 'erp_attendance', 'qt-MVN-x-2026'), {
      id: 'qt-MVN-x-2026',
      kind: 'QUOTA',
      entity: 'MVN',
      personKey: 'staff-mvn',
      ownerUid: 'staff-mvn',
      profileId: 'staff-mvn',
      employeeName: 'Nhan su MVN',
      year: 2026,
      quota: 12,
      carryOver: 1,
      used: 0,
      updatedAt: '2026-12-01T00:00:00.000Z'
    }));
    await expectDeny('nhan su khong sua quy phep', setDoc(doc(staff, 'erp_attendance', 'qt-MIG-staff-mig-2026'), {
      id: 'qt-MIG-staff-mig-2026',
      kind: 'QUOTA',
      entity: 'MIG',
      personKey: 'staff-mig',
      ownerUid: 'staff-mig',
      profileId: 'staff-mig',
      employeeName: 'Nguyen An Thu',
      year: 2026,
      quota: 12,
      carryOver: 0,
      used: 0,
      updatedAt: '2026-12-01T00:00:00.000Z'
    }));
    await expectAllow('hanh chinh dat quy phep', setDoc(doc(hr, 'erp_attendance', 'qt-MIG-staff-mig-2026'), {
      id: 'qt-MIG-staff-mig-2026',
      kind: 'QUOTA',
      entity: 'MIG',
      personKey: 'staff-mig',
      ownerUid: 'staff-mig',
      profileId: 'staff-mig',
      employeeName: 'Nguyen An Thu',
      departmentCode: 'PHONG_KINH_DOANH',
      year: 2026,
      quota: 12,
      carryOver: 1,
      used: 0,
      updatedBy: 'hr-mig',
      updatedAt: '2026-12-01T00:00:00.000Z'
    }));

    const lock = {
      id: 'lk-MIG-2026-12',
      kind: 'LOCK',
      entity: 'MIG',
      yearMonth: '2026-12',
      locked: true,
      lockedBy: 'Le Chi Mau',
      lockedAt: '2026-12-28T00:00:00.000Z',
      unlockedBy: '',
      unlockedAt: '',
      updatedAt: '2026-12-28T00:00:00.000Z'
    };
    await expectDeny('khong chiem id chot bang bang cong', setDoc(doc(hr, 'erp_attendance', 'lk-MVN-2026-12'), {
      ...sheet('lk-MVN-2026-12'),
      locked: true
    }));
    await expectAllow('hanh chinh chot cong', setDoc(doc(hr, 'erp_attendance', lock.id), lock));
    await expectDeny('hanh chinh khong sua bang cong da chot', updateDoc(doc(hr, 'erp_attendance', mine.id), { note: 'sua sau chot' }));
    await expectDeny('khong doi thang de ne chot', updateDoc(doc(hr, 'erp_attendance', mine.id), { yearMonth: '2026-11' }));
    await expectDeny('hanh chinh khong mo chot', updateDoc(doc(hr, 'erp_attendance', lock.id), { locked: false }));
    await expectAllow('ban giam doc mo chot', updateDoc(doc(board, 'erp_attendance', lock.id), {
      locked: false,
      unlockedBy: 'Pham Giam Doc',
      unlockedAt: '2026-12-29T00:00:00.000Z'
    }));
    await expectAllow('sau khi mo, hanh chinh sua bang cong', updateDoc(doc(hr, 'erp_attendance', mine.id), { note: 'sua sau mo chot' }));
    await expectAllow('nhan su doc trang thai chot', getDoc(doc(staff, 'erp_attendance', lock.id)));

    const saved = await getDoc(doc(hr, 'erp_attendance', own.id));
    assert.equal(saved.data()?.status, 'DUYET');

    await env.withSecurityRulesDisabled(async (setup) => {
      const root = setup.firestore();
      await setDoc(doc(root, 'erp_approvals', 'apr-att-hr'), {
        id: 'apr-att-hr',
        title: 'Đơn nghỉ phép – Nguyen An Thu – 2026-12-14 → 2026-12-14',
        brief: '',
        status: 'Chờ phê duyệt',
        dept: 'Kinh doanh',
        requester: 'Nguyen An Thu',
        requesterUid: 'staff-mig',
        createdByUid: 'staff-mig',
        entity: 'MIG',
        sourceType: 'erp_attendance',
        sourceId: own.id,
        moduleCode: '24_CHAM_CONG',
        attStep: 'HCNS',
        deptCode: 'PHONG_KINH_DOANH',
        managerUid: 'head-mig',
        updatedAt: '2026-12-03T00:00:00.000Z'
      });
      await setDoc(doc(root, 'erp_attendance', 'lv-withdraw'), { ...leave('lv-withdraw', 'staff-mig'), status: 'TU_CHOI' });
      await setDoc(doc(root, 'erp_approvals', 'apr-att-own'), {
        id: 'apr-att-own',
        title: 'Đơn nghỉ phép – Nguyen An Thu – 2026-12-14 → 2026-12-14',
        brief: '',
        status: 'Chờ phê duyệt',
        dept: 'Kinh doanh',
        requester: 'Nguyen An Thu',
        requesterUid: 'staff-mig',
        createdByUid: 'staff-mig',
        entity: 'MIG',
        sourceType: 'erp_attendance',
        sourceId: 'lv-withdraw',
        moduleCode: '24_CHAM_CONG',
        attStep: 'QUAN_LY',
        deptCode: 'PHONG_KINH_DOANH',
        managerUid: '',
        updatedAt: '2026-12-01T00:00:00.000Z'
      });
      await setDoc(doc(root, 'erp_approvals', 'apr-att-self'), {
        id: 'apr-att-self',
        title: 'Đơn nghỉ phép – Nguyen An Thu – 2026-12-14 → 2026-12-14',
        brief: '',
        status: 'Chờ phê duyệt',
        dept: 'Kinh doanh',
        requester: 'Nguyen An Thu',
        requesterUid: 'staff-mig',
        createdByUid: 'staff-mig',
        entity: 'MIG',
        sourceType: 'erp_attendance',
        sourceId: 'lv-self',
        moduleCode: '24_CHAM_CONG',
        attStep: 'HCNS',
        deptCode: 'PHONG_KINH_DOANH',
        managerUid: '',
        updatedAt: '2026-12-01T00:00:00.000Z'
      });
    });
    await expectAllow('hanh chinh khong phai truong phong dong phieu', updateDoc(doc(hr, 'erp_approvals', 'apr-att-hr'), {
      status: 'Đã phê duyệt',
      approvedBy: 'Le Chi Mau',
      approvedAt: '2026-12-03T00:00:00.000Z'
    }));
    await expectAllow('nguoi gui rut phieu cua minh', updateDoc(doc(staff, 'erp_approvals', 'apr-att-own'), {
      status: 'Từ chối',
      rejectReason: 'Đã rút đơn'
    }));
    await expectDeny('nguoi gui khong tu duyet phieu', updateDoc(doc(staff, 'erp_approvals', 'apr-att-self'), {
      status: 'Đã phê duyệt'
    }));
  } finally {
    await env.cleanup();
  }
  console.log('attendance.rules.test: OK');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
