import assert from 'node:assert/strict';
import { concurrentLabel, concurrentLinks, deptMembers, isOwnPrimaryUnit, normPersonName, resolveSecondmentAccount, type MemberAccount } from './deptMembership';
import { SECONDMENT_SEED, blankSecondment, collectSecondments, type Secondment } from './personnelSecondment';
import {
  DEPARTMENT_CODES,
  cleanDepartmentCodes,
  effectiveHostDepartmentCode,
  effectiveHostDepartmentCodes,
  foldVi,
  inferHostDepartmentCode,
  inferHostDepartmentCodes
} from './secondmentDept';
import { departmentGroups } from './meetingNotify';
import { orgUnitsFor } from './orgStructure';
import { inferHostDeptCodesServer, SECONDMENT_DEPT_CODES } from '../../functions/src/secondmentRooms';

const ON = '2026-12-20';

// ---- Suy mã phòng nhận từ tên phòng (mục cũ thiếu hostDepartmentCode)
assert.equal(foldVi('  Quản lý   Sản xuất – ĐỒNG NAI '), 'quan ly san xuat dong nai');
const infer = (unit: string, entity = 'MIG') => inferHostDepartmentCode(unit, entity);
assert.equal(infer('Kinh doanh'), 'PHONG_KINH_DOANH');
assert.equal(infer('Phòng Kinh doanh – Tổ Xuất nhập khẩu và vận chuyển'), 'PHONG_KINH_DOANH');
assert.equal(infer('KINH DOANH'), 'PHONG_KINH_DOANH');
assert.equal(infer('Mua hàng'), 'PHONG_MUA_HANG_KHO');
assert.equal(infer('Mua hàng – XNK', 'MVN'), 'PHONG_MUA_HANG_KHO');
assert.equal(infer('Quản lý sản xuất'), 'KHOI_SAN_XUAT_MES');
assert.equal(infer('Phòng QLSX'), 'KHOI_SAN_XUAT_MES');
assert.equal(infer('Tài chính – Kế toán', 'MVN'), 'PHONG_TAI_CHINH_KE_TOAN');
assert.equal(infer('Kế toán'), 'PHONG_TAI_CHINH_KE_TOAN');
assert.equal(infer('Ban Công nghệ'), 'KHOI_RD_CONG_NGHE');
assert.equal(infer('Ban Công nghệ – Kiểm tra chất lượng'), 'PHONG_QA_QC');
assert.equal(infer('Ban Giám đốc', 'MVN'), 'BAN_TONG_GIAM_DOC');
assert.equal(infer('Ban Tổng Giám đốc'), 'BAN_TONG_GIAM_DOC');
assert.equal(infer('Văn phòng'), 'PHONG_HANH_CHINH_NHAN_SU');
// Trung tâm nghiên cứu PTSP có nhóm quyền riêng (12/2026): tên chính thức, tên gọi khác và từ khóa ở máy chủ đều ra TT_NC_PTSP.
assert.equal(infer('Trung tâm nghiên cứu phát triển sản phẩm'), 'TT_NC_PTSP');
assert.equal(infer('Phòng PTSP'), 'TT_NC_PTSP');
assert.equal(infer('Trung tâm Nghiên cứu PTSP'), 'TT_NC_PTSP');
assert.deepEqual(inferHostDeptCodesServer('Trung tâm nghiên cứu phát triển sản phẩm'), ['TT_NC_PTSP']);
assert.deepEqual(inferHostDeptCodesServer('Trung tâm Nghiên cứu PTSP'), ['TT_NC_PTSP']);
assert.deepEqual(inferHostDeptCodesServer('Nghiên cứu phát triển'), ['KHOI_RD_CONG_NGHE']);
// MVN "P. KH-SX-KD" dùng nhóm quyền Kinh doanh theo cơ cấu tổ chức (utils/orgStructure.ts)
assert.equal(infer('KH-SX-KD', 'MVN'), 'PHONG_KINH_DOANH');
// Không chắc thì để trống: chưa có nhóm quyền, hai phòng khác nhau, chuỗi rỗng, chữ lạ
assert.equal(infer('Đầu tư'), '');
assert.equal(infer('Phòng đầu tư'), '');
assert.equal(infer('Tài chính – Kinh doanh'), '');
assert.equal(infer(''), '');
assert.equal(infer('Tổ dự án đặc biệt'), '');
// Mã ghi sẵn thắng mã suy; '' là chủ ý "không tính vào phòng nào"
assert.equal(effectiveHostDepartmentCode({ hostUnit: 'Kinh doanh', hostEntity: 'MIG', hostDepartmentCode: 'PHONG_QA_QC' }), 'PHONG_QA_QC');
assert.equal(effectiveHostDepartmentCode({ hostUnit: 'Kinh doanh', hostEntity: 'MIG', hostDepartmentCode: '' }), '');
assert.equal(effectiveHostDepartmentCode({ hostUnit: 'Kinh doanh', hostEntity: 'MIG' }), 'PHONG_KINH_DOANH');
assert.equal(DEPARTMENT_CODES.length, 10);

// ---- Dữ liệu thử
const acc = (id: string, fullName: string, departmentCode: string, over: Partial<MemberAccount> = {}): MemberAccount => ({
  id, fullName, departmentCode, entity: 'MIG', status: 'ACTIVE', accountKind: 'STAFF', email: `${id}@example.test`, ...over
});
const accounts: MemberAccount[] = [
  acc('u-ha', 'Lê Ngọc Hà', 'BAN_TONG_GIAM_DOC', { entity: 'ALL' }),
  acc('u-kd1', 'Trần Khánh Linh', 'PHONG_KINH_DOANH'),
  acc('u-kd-mvn', 'Nhân Viên MVN', 'PHONG_KINH_DOANH', { entity: 'MVN' }),
  acc('u-kd-lock', 'Khóa Rồi', 'PHONG_KINH_DOANH', { status: 'LOCKED' }),
  acc('u-kd-pending', 'Chờ Duyệt', 'PHONG_KINH_DOANH', { status: 'PENDING' }),
  acc('u-cus', 'Khách Hàng', 'PHONG_KINH_DOANH', { accountKind: 'CUSTOMER' }),
  acc('u-x', 'Người Gắn Hồ Sơ', 'PHONG_TAI_CHINH_KE_TOAN'),
  acc('u-y', 'Theo Email', 'PHONG_QA_QC', { email: 'other@example.test', alternateEmails: ['Y.Email@Example.test'] }),
  acc('u-dup1', 'Trùng Tên', 'PHONG_QA_QC'),
  acc('u-dup2', 'trùng  tên', 'PHONG_HANH_CHINH_NHAN_SU'),
  acc('u-locked-sec', 'Kiêm Nhiệm Bị Khóa', 'PHONG_QA_QC', { status: 'LOCKED' })
];
const employees = [
  { id: 'e-x', fullName: 'Tên Khác Hẳn', profileId: 'u-x', email: '' },
  { id: 'e-y', fullName: 'Theo Email', email: 'y.email@example.test' }
];
const sec = (id: string, personName: string, over: Partial<Secondment> = {}): Secondment => ({
  ...blankSecondment(id, '2026-12-16'),
  personName,
  homeEntity: 'MIG',
  hostEntity: 'MIG',
  hostUnit: 'Kinh doanh',
  hostTitle: 'Kiêm nhiệm',
  ...over
});

// ---- Nối mục kiêm nhiệm với tài khoản
assert.equal(normPersonName('  Lê   NGỌC Hà '), normPersonName('lê ngọc hà'));
// NFD và NFC là cùng một tên
assert.equal(normPersonName('Lê Ngọc Hà'.normalize('NFD')), normPersonName('Lê Ngọc Hà'));
assert.equal(resolveSecondmentAccount(sec('a', 'Ai đó', { employeeId: 'e-x' }), accounts, employees)?.id, 'u-x'); // employee → profileId
assert.equal(resolveSecondmentAccount(sec('a', 'Ai đó', { employeeId: 'e-y' }), accounts, employees)?.id, 'u-y'); // employee → email phụ
assert.equal(resolveSecondmentAccount(sec('a', 'LÊ NGỌC HÀ'), accounts, employees)?.id, 'u-ha'); // tên
assert.equal(resolveSecondmentAccount(sec('a', 'Trùng Tên'), accounts, employees), null); // trùng tên: không nối
assert.equal(resolveSecondmentAccount(sec('a', 'Không Có Ai'), accounts, employees), null);
assert.equal(resolveSecondmentAccount(sec('a', 'Khách Hàng'), accounts, employees), null); // không nối tài khoản khách

const secondments: Secondment[] = [
  sec('s-ha', 'Lê Ngọc Hà'), // khớp tên, vào Kinh doanh MIG
  sec('s-x', 'Ai đó', { employeeId: 'e-x' }), // khớp hồ sơ → tài khoản
  sec('s-y', 'Theo Email', { employeeId: 'e-y', hostUnit: 'Quầy XYZ', hostDepartmentCode: 'PHONG_KINH_DOANH' }), // mã ghi sẵn
  sec('s-dup', 'Trùng Tên'), // tên trùng 2 tài khoản
  sec('s-ended', 'Trùng Tên', { status: 'ENDED' }),
  sec('s-old', 'Theo Email', { effectiveTo: '2026-12-18' }), // hết hiệu lực
  sec('s-future', 'Lê Ngọc Hà', { effectiveFrom: '2027-01-01', hostUnit: 'Mua hàng' }), // chưa hiệu lực
  sec('s-mvn', 'Lê Ngọc Hà', { hostEntity: 'MVN', hostUnit: 'Mua hàng – XNK' }), // khác pháp nhân
  sec('s-locked', 'Kiêm Nhiệm Bị Khóa'), // tài khoản khóa
  sec('s-nodept', 'Lê Ngọc Hà', { hostUnit: 'Đầu tư' }) // không suy được phòng
];

const links = concurrentLinks(accounts, secondments, employees, ON);
assert.deepEqual(
  links.map((l) => [l.uid, l.departmentCode, l.entity]).sort(),
  [
    ['u-ha', 'PHONG_KINH_DOANH', 'MIG'],
    ['u-ha', 'PHONG_MUA_HANG_KHO', 'MVN'],
    ['u-x', 'PHONG_KINH_DOANH', 'MIG'],
    ['u-y', 'PHONG_KINH_DOANH', 'MIG']
  ].sort()
);

// ---- Thành viên phòng Kinh doanh MIG
const kd = deptMembers({ accounts, departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', secondments, employees, on: ON });
assert.deepEqual(kd.map((m) => [m.account.id, m.concurrent]), [
  ['u-kd1', false], // người có phòng chính
  ['u-ha', true], // kiêm nhiệm khớp theo tên
  ['u-x', true], // kiêm nhiệm khớp theo hồ sơ nhân sự → tài khoản
  ['u-y', true] // kiêm nhiệm khớp theo email hồ sơ
]);
// Không có: tài khoản MVN, khóa, chờ duyệt, khách, tên trùng, mục hết hạn / chưa hiệu lực / khóa
for (const id of ['u-kd-mvn', 'u-kd-lock', 'u-kd-pending', 'u-cus', 'u-dup1', 'u-dup2', 'u-locked-sec']) {
  assert.ok(!kd.some((m) => m.account.id === id), id);
}
assert.equal(kd.find((m) => m.account.id === 'u-ha')!.link!.secondmentId, 's-ha');

// Khác pháp nhân: mục ở MVN không vào Mua hàng MIG, chỉ vào Mua hàng MVN
assert.equal(deptMembers({ accounts, departmentCode: 'PHONG_MUA_HANG_KHO', entity: 'MIG', secondments, employees, on: ON }).length, 0);
assert.deepEqual(
  deptMembers({ accounts, departmentCode: 'PHONG_MUA_HANG_KHO', entity: 'MVN', secondments, employees, on: ON }).map((m) => [m.account.id, m.concurrent]),
  [['u-ha', true]]
);
// Kinh doanh MVN: người chính của MVN; Hà (ALL) không vì kiêm nhiệm ở MIG
assert.deepEqual(
  deptMembers({ accounts, departmentCode: 'PHONG_KINH_DOANH', entity: 'MVN', secondments, employees, on: ON }).map((m) => m.account.id),
  ['u-kd-mvn']
);
// Ngày khác: mục chưa hiệu lực được tính khi đến ngày
assert.ok(deptMembers({ accounts, departmentCode: 'PHONG_MUA_HANG_KHO', entity: 'MIG', secondments, employees, on: '2027-01-02' }).some((m) => m.account.id === 'u-ha'));
// Người đã thuộc phòng không bị thêm lần hai
const twice = deptMembers({ accounts, departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', secondments: [sec('dup', 'Trần Khánh Linh')], on: ON });
assert.deepEqual(twice.map((m) => [m.account.id, m.concurrent]), [['u-kd1', false]]);
// Không có mục kiêm nhiệm: như lọc theo departmentCode
assert.deepEqual(deptMembers({ accounts, departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', secondments: [], on: ON }).map((m) => m.account.id), ['u-kd1']);
assert.deepEqual(deptMembers({ accounts, departmentCode: '', entity: 'MIG', secondments, on: ON }), []);

// ---- Dữ liệu mẫu thật (chưa xác nhận) cũng được tính: Lê Ngọc Hà vào Kinh doanh MIG
const seedRows = collectSecondments([]);
assert.equal(seedRows.length, SECONDMENT_SEED.length);
const realLike = [
  acc('ha', 'Lê Ngọc Hà', 'BAN_TONG_GIAM_DOC'),
  acc('tan', 'Sử Từ Tân', 'BAN_TONG_GIAM_DOC'),
  acc('huy', 'Nguyễn Quang Huy', 'BAN_TONG_GIAM_DOC', { entity: 'ALL' }),
  acc('khanh', 'Lê Minh Khánh', 'BAN_TONG_GIAM_DOC')
];
const members = (dept: string, entity: string) => deptMembers({ accounts: realLike, departmentCode: dept, entity, secondments: seedRows, on: ON })
  .filter((m) => m.concurrent).map((m) => m.account.id);
assert.deepEqual(members('PHONG_KINH_DOANH', 'MIG'), ['ha']);
assert.deepEqual(members('KHOI_SAN_XUAT_MES', 'MIG'), ['tan']);
assert.deepEqual(members('PHONG_MUA_HANG_KHO', 'MIG'), ['huy']);
assert.deepEqual(members('KHOI_RD_CONG_NGHE', 'MIG'), ['khanh']);
// Tài khoản ALL ở Ban TGĐ đã là thành viên Ban Giám đốc MVN theo phòng chính, không đánh dấu kiêm nhiệm lần nữa
assert.deepEqual(members('BAN_TONG_GIAM_DOC', 'MVN'), []);
assert.ok(deptMembers({ accounts: realLike, departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'MVN', secondments: seedRows, on: ON }).some((m) => m.account.id === 'huy' && !m.concurrent));
// Mục mẫu bắt đầu 16/12/2026
assert.equal(deptMembers({ accounts: realLike, departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', secondments: seedRows, on: '2026-12-15' }).length, 0);

assert.equal(concurrentLabel('KIEM_NHIEM'), 'kiêm nhiệm');
assert.equal(concurrentLabel('BIET_PHAI'), 'biệt phái');
assert.equal(isOwnPrimaryUnit({ entity: 'ALL', departmentCode: 'BAN_TONG_GIAM_DOC', departmentName: 'Ban Tổng Giám đốc' }, { entity: 'MVN', hostUnit: 'Ban Giám đốc' }), false);
assert.equal(isOwnPrimaryUnit({ entity: 'MIG', departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Kinh doanh' }, { entity: 'MIG', hostUnit: 'Chi nhánh 1' }), false);
assert.equal(isOwnPrimaryUnit({ entity: 'MIG', departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Kinh doanh' }, { entity: 'MIG', hostUnit: 'Kinh doanh' }), true);


// ---- Một mục tính vào nhiều phòng (Việc B)
// KH-SX-KD (kế hoạch – sản xuất – kinh doanh) suy ra cả Kinh doanh và Sản xuất
assert.deepEqual(inferHostDepartmentCodes('KH-SX-KD', 'MVN'), ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES']);
assert.deepEqual(inferHostDepartmentCodes('P. KH-SX-KD', 'MVN'), ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES']);
assert.deepEqual(inferHostDepartmentCodes('Kinh doanh'), ['PHONG_KINH_DOANH']);
assert.deepEqual(inferHostDepartmentCodes('Đầu tư'), []);
// Mảng thắng mã đơn; mảng rỗng = không phòng nào; không có mảng thì như cũ
const multiBase = { hostUnit: 'Kinh doanh', hostEntity: 'MIG' };
assert.deepEqual(effectiveHostDepartmentCodes({ ...multiBase, hostDepartmentCode: 'PHONG_KINH_DOANH', hostDepartmentCodes: ['PHONG_QA_QC', 'KHOI_SAN_XUAT_MES'] }), ['PHONG_QA_QC', 'KHOI_SAN_XUAT_MES']);
assert.deepEqual(effectiveHostDepartmentCodes({ ...multiBase, hostDepartmentCodes: [] }), []);
assert.equal(effectiveHostDepartmentCode({ ...multiBase, hostDepartmentCodes: [] }), '');
assert.equal(effectiveHostDepartmentCode({ ...multiBase, hostDepartmentCodes: ['PHONG_QA_QC', 'KHOI_SAN_XUAT_MES'] }), 'PHONG_QA_QC');
assert.deepEqual(effectiveHostDepartmentCodes({ ...multiBase, hostDepartmentCode: 'PHONG_QA_QC' }), ['PHONG_QA_QC']);
assert.deepEqual(effectiveHostDepartmentCodes({ ...multiBase, hostDepartmentCode: '' }), []);
assert.deepEqual(effectiveHostDepartmentCodes({ hostUnit: 'KH-SX-KD', hostEntity: 'MVN' }), ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES']);
// Lọc mã lạ, bỏ trùng, tối đa 4
assert.deepEqual(cleanDepartmentCodes(['PHONG_QA_QC', 'X', 'PHONG_QA_QC', 'PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES', 'PHONG_MUA_HANG_KHO', 'BAN_TONG_GIAM_DOC']),
  ['PHONG_QA_QC', 'PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES', 'PHONG_MUA_HANG_KHO']);

// Hoàng Khánh Tùng (gốc MIG Quản lý sản xuất) kiêm nhiệm MVN KH-SX-KD: có mặt ở cả Kinh doanh và Sản xuất MVN
const tungAccounts = [acc('tung', 'Hoàng Khánh Tùng', 'KHOI_SAN_XUAT_MES'), acc('kd-mvn', 'KD MVN', 'PHONG_KINH_DOANH', { entity: 'MVN' })];
const tungSeedMembers = (dept: string, entity: string) => deptMembers({ accounts: tungAccounts, departmentCode: dept, entity, secondments: collectSecondments([]), on: ON })
  .map((m) => [m.account.id, m.concurrent]);
assert.deepEqual(tungSeedMembers('PHONG_KINH_DOANH', 'MVN'), [['kd-mvn', false], ['tung', true]]);
assert.deepEqual(tungSeedMembers('KHOI_SAN_XUAT_MES', 'MVN'), [['tung', true]]);
// Kiêm nhiệm ở MVN không thêm vào phòng tại MIG (Tùng ở Sản xuất MIG theo phòng chính, không phải kiêm nhiệm)
assert.deepEqual(tungSeedMembers('PHONG_KINH_DOANH', 'MIG'), []);
assert.deepEqual(tungSeedMembers('KHOI_SAN_XUAT_MES', 'MIG'), [['tung', false]]);
assert.deepEqual(tungSeedMembers('TT_NC_PTSP', 'MIG'), [['tung', true]]);
const tungLinks = concurrentLinks(tungAccounts, collectSecondments([]), [], ON).filter((l) => l.uid === 'tung');
assert.deepEqual(tungLinks.map((l) => [l.departmentCode, l.entity]), [['PHONG_KINH_DOANH', 'MVN'], ['KHOI_SAN_XUAT_MES', 'MVN'], ['TT_NC_PTSP', 'MIG']]);
// Mời họp MVN: Tùng có trong nhóm Kinh doanh và nhóm Sản xuất, đánh dấu kiêm nhiệm ở cả hai
const tungGroups = departmentGroups(
  tungAccounts.map((a) => ({ id: a.id, fullName: a.fullName, departmentCode: a.departmentCode, departmentName: a.departmentCode, entity: a.entity, status: a.status })),
  'MVN', tungLinks, (code) => code
);
assert.deepEqual(tungGroups.find((g) => g.code === 'PHONG_KINH_DOANH')!.uids, ['kd-mvn', 'tung']);
assert.deepEqual(tungGroups.find((g) => g.code === 'PHONG_KINH_DOANH')!.concurrentUids, ['tung']);
assert.deepEqual(tungGroups.find((g) => g.code === 'KHOI_SAN_XUAT_MES')!.uids, ['tung']);
assert.deepEqual(tungGroups.find((g) => g.code === 'KHOI_SAN_XUAT_MES')!.concurrentUids, ['tung']);

// ---- Máy chủ (nhóm chat) và giao diện suy phòng nhận giống nhau. Máy chủ không đọc cơ cấu tổ chức nên
// có thể không suy ra (thận trọng hơn), nhưng KHÔNG BAO GIỜ suy ra phòng khác giao diện.
assert.deepEqual([...SECONDMENT_DEPT_CODES], [...DEPARTMENT_CODES]);
const unitNames = new Set<string>(['KH-SX-KD', 'Kinh doanh', 'Quản lý sản xuất', 'Mua hàng – XNK', 'Ban Giám đốc', 'Đầu tư', 'Tài chính – Kinh doanh']);
for (const entity of ['MIG', 'MVN', 'MSG']) {
  for (const u of orgUnitsFor(entity)) for (const n of [u.name, ...(u.aliases || [])]) unitNames.add(`${entity}|${n}`);
}
for (const x of SECONDMENT_SEED) unitNames.add(`${x.hostEntity}|${x.hostUnit}`);
for (const item of unitNames) {
  const [entity, unit] = item.includes('|') ? item.split('|') : ['MIG', item];
  const server = inferHostDeptCodesServer(unit);
  const client = inferHostDepartmentCodes(unit, entity);
  assert.ok(server.length === 0 || JSON.stringify(server) === JSON.stringify(client), `${item}: máy chủ ${server} / giao diện ${client}`);
}

console.log('deptMembership: OK');
