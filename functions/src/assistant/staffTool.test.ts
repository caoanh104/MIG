import assert from 'node:assert/strict';
import { buildViewerScope, roomScopes, type Doc, type ViewerScope } from './scope';
import { isoDate, overdueDebt, revenueByMonth, type DataSource, type ToolContext } from './tools';
import { staffCount, staffLevel } from './staffTool';

function staff(uid: string, profile: Record<string, unknown>, deptAllowed: string[] = []): ViewerScope {
  const email = `${uid}@mig.com.vn`;
  return buildViewerScope({
    uid, authEmail: email, emailVerified: true, claims: {}, profileId: uid, linked: false,
    profile: { email, status: 'ACTIVE', accountKind: 'STAFF', entity: 'MIG', ...profile }, deptAllowed,
  });
}

const ceo = staff('ceo', { role: 'DEPT_HEAD', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' }, ['KD08']);
const hr = staff('hr', { role: 'STAFF', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' });
const salesHead = staff('kd-tp', { role: 'DEPT_HEAD', departmentCode: 'PHONG_KINH_DOANH' }, ['KD08']);
const salesStaff = staff('kd-nv', { role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH' }, ['KD08']);

const u = (id: string, dept: string, name: string, extra: Record<string, unknown> = {}): Doc => ({
  id, fullName: name, departmentCode: dept, departmentName: dept === 'PHONG_KINH_DOANH' ? 'Kinh doanh' : 'Sản xuất',
  status: 'ACTIVE', accountKind: 'STAFF', entity: 'MIG', ...extra,
});

const DB: Record<string, Doc[]> = {
  erp_users: [
    u('a', 'PHONG_KINH_DOANH', 'Trần Khánh Linh'),
    u('b', 'PHONG_KINH_DOANH', 'Lê Văn B'),
    u('c', 'KHOI_SAN_XUAT_MES', 'Lê Thị Phương Thảo'),
    u('d', 'KHOI_SAN_XUAT_MES', 'Nghỉ việc', { status: 'LOCKED' }),
    u('e', 'PHONG_KINH_DOANH', 'Khách hàng', { accountKind: 'CUSTOMER' }),
    u('f', 'KHOI_SAN_XUAT_MES', 'Nhân sự MVN', { entity: 'MVN' }),
  ],
  // Ngày dạng 28/10/2025 như dữ liệu thật trên mig.mom.
  erp_payments: [
    { id: 'p1', entity: 'MIG', date: '28/10/2025', amount: 2650000000, partnerName: 'Công ty AVIC' },
    { id: 'p2', entity: 'MIG', date: '2025-12-25', amount: 100, partnerName: 'Công ty Đông Á' },
  ],
  erp_contracts: [
    {
      id: 'ct', code: 'HĐ-1', entity: 'MIG', customerName: 'Công ty AVIC', status: 'ACTIVE',
      paymentRequests: [{ code: 'ĐNTT-02', dueDate: '15/04/2026', requestedAmount: 843061809, status: 'APPROVED' }],
    },
  ],
};
const memory: DataSource = { list: async (collection) => (DB[collection] || []).map((d) => ({ ...d })) };

function ctx(caller: ViewerScope, others: ViewerScope[] = []): ToolContext {
  return {
    caller,
    room: roomScopes(others.length ? 'GROUP' : 'AI', caller, others),
    roomMemberUids: [caller.uid, ...others.map((o) => o.uid)],
    data: memory,
    today: '2026-11-30',
  };
}

async function main() {
  // --- Ngày dd/mm/yyyy ---
  assert.equal(isoDate('28/10/2025'), '2025-10-28');
  assert.equal(isoDate('5/1/2026'), '2026-01-05');
  assert.equal(isoDate('2026-11-30T08:00:00Z'), '2026-11-30');
  assert.equal(isoDate('không rõ'), '');

  const rev = await revenueByMonth(ctx(ceo), { tu_thang: '2025-01', den_thang: '2025-12', nhom_theo: 'khach_hang' });
  assert.equal(rev.result.tong_thuc_thu_vnd, 2650000100, 'phiếu ngày 28/10/2025 được tính');
  const empty = await revenueByMonth(ctx(ceo), { tu_thang: '2026-06', den_thang: '2026-11' });
  assert.equal(empty.result.tong_thuc_thu_vnd, 0);
  assert.equal(empty.result.thang_co_phieu_gan_nhat, '2025-12', 'báo tháng gần nhất có phiếu');
  const deniedRev = await revenueByMonth(ctx(staff('x', { role: 'STAFF', departmentCode: 'KHOI_SAN_XUAT_MES' })), {});
  assert.equal(deniedRev.result.loi, 'KHONG_CO_QUYEN', 'không có KD08 thì không xem thu');

  const od = await overdueDebt(ctx(ceo), {});
  const odRows = JSON.stringify(od.blocks);
  assert.ok(odRows.includes('229'), 'quá hạn 229 ngày tính từ 15/04/2026');

  // --- Nhân sự theo quyền ---
  assert.equal(staffLevel(ceo), 'ALL');
  assert.equal(staffLevel(hr), 'ALL');
  assert.equal(staffLevel(salesHead), 'DEPT_NAMES');
  assert.equal(staffLevel(salesStaff), 'DEPT_COUNT');

  const all = await staffCount(ctx(ceo), {});
  assert.equal(all.result.tong_so_nguoi, 4, 'không đếm tài khoản khoá và tài khoản khách; CEO toàn tập đoàn thấy cả MVN');
  const hrRes = await staffCount(ctx(hr), {});
  assert.equal(hrRes.result.tong_so_nguoi, 3, 'Nhân sự MIG chỉ thấy pháp nhân MIG');
  assert.ok(JSON.stringify(hrRes.result).includes('Lê Thị Phương Thảo'));

  const head = await staffCount(ctx(salesHead), {});
  assert.equal(head.result.tong_so_nguoi, 2, 'trưởng phòng chỉ thấy phòng mình');
  assert.ok(JSON.stringify(head.result).includes('Trần Khánh Linh'));
  assert.ok(!JSON.stringify(head.result).includes('Phương Thảo'));

  const nv = await staffCount(ctx(salesStaff), {});
  assert.equal(nv.result.tong_so_nguoi, 2);
  assert.ok(!JSON.stringify(nv.result).includes('Trần Khánh Linh'), 'nhân viên không thấy tên');
  assert.ok(!JSON.stringify(nv.blocks).includes('Trần Khánh Linh'));

  const filtered = await staffCount(ctx(ceo), { phong: 'san xuat' });
  assert.equal(filtered.result.tong_so_nguoi, 2);

  // Trưởng phòng hỏi trong nhóm có nhân viên: nhân viên không thấy tên → gửi riêng.
  assert.equal((await staffCount(ctx(salesHead, [salesStaff]), {})).audience, 'PRIVATE');
  // CEO hỏi trong nhóm với nhân sự: nhân sự chỉ thấy MIG → gửi riêng.
  assert.equal((await staffCount(ctx(ceo, [hr]), {})).audience, 'PRIVATE');
  assert.equal((await staffCount(ctx(hr, [hr]), {})).audience, 'ROOM');

  // Hồ sơ HR có email khác email đăng nhập (UID dùng chung app khác): không xem được.
  const unbound = buildViewerScope({
    uid: 'hr2', authEmail: 'khac@gmail.com', emailVerified: true, claims: {}, profileId: 'hr2', linked: false,
    profile: { email: 'hr2@mig.com.vn', status: 'ACTIVE', accountKind: 'STAFF', entity: 'MIG', role: 'DEPT_HEAD', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' }, deptAllowed: [],
  });
  assert.equal(staffLevel(unbound), 'NONE');
  assert.equal((await staffCount(ctx(unbound), {})).result.loi, 'KHONG_CO_QUYEN');

  const none = await staffCount(ctx(staff('k', { role: 'STAFF', departmentCode: '' })), {});
  assert.equal(none.result.loi, 'KHONG_CO_QUYEN');

  console.log('assistant staffTool: OK');
}

main().catch((err) => { console.error(err); process.exit(1); });
