import assert from 'node:assert/strict';
import { assignDeptOptions, assignableOrgUnitsForWork, parseAssignDeptKey } from './assignDeptOptions';

const person = (id: string, departmentCode: string, departmentName: string, extra: Partial<{ entity: string; title: string; headDepts: string[] }> = {}) => ({
  id,
  name: `Người ${id}`,
  title: extra.title || 'Trưởng phòng',
  entity: extra.entity || 'MIG',
  departmentCode,
  departmentName,
  headDepts: extra.headDepts || [departmentCode]
});

const migUnits = assignableOrgUnitsForWork('MIG').map((u) => u.name);
assert.deepEqual(migUnits, [
  'Ban Tổng Giám đốc',
  'Văn phòng – Nhân sự',
  'Tài chính – Kế toán',
  'Mua hàng',
  'Kinh doanh',
  'Chi nhánh 1',
  'Ban Công nghệ',
  'Ban Công nghệ – Kiểm tra chất lượng',
  'Quản lý sản xuất',
  'Trung tâm nghiên cứu phát triển sản phẩm',
  'Đầu tư'
]);
assert.ok(!migUnits.includes('Tổng Giám đốc'));
assert.ok(!assignableOrgUnitsForWork('MIG').some((u) => u.legacy));

const mvnUnits = assignableOrgUnitsForWork('MVN').map((u) => u.name);
assert.deepEqual(mvnUnits, [
  'Ban Giám đốc MVN',
  'P. Hành chính – Tổng hợp',
  'P. Tài chính – Kế toán',
  'P. KH-SX-KD',
  'P. Mua hàng – XNK',
  'P. Kỹ thuật',
  'P. Kỹ thuật – Chất lượng',
  'CN. Đồng Nai'
]);

const people = [
  person('bgd', 'BAN_TONG_GIAM_DOC', 'Ban Tổng Giám đốc', { entity: 'ALL' }),
  person('vp', 'PHONG_HANH_CHINH_NHAN_SU', 'Văn phòng – Nhân sự'),
  person('kt', 'PHONG_TAI_CHINH_KE_TOAN', 'Tài chính – Kế toán'),
  person('mh', 'PHONG_MUA_HANG_KHO', 'Mua hàng'),
  person('kd', 'PHONG_KINH_DOANH', 'Kinh doanh'),
  person('cn1', 'PHONG_KINH_DOANH', 'Chi nhánh 1', { title: 'Giám đốc Chi nhánh' }),
  person('cn', 'KHOI_RD_CONG_NGHE', 'Ban Công nghệ'),
  person('qa', 'PHONG_QA_QC', 'Ban Công nghệ – Kiểm tra chất lượng'),
  person('sx', 'KHOI_SAN_XUAT_MES', 'Quản lý sản xuất'),
  person('tt', 'TT_NC_PTSP', 'Trung tâm nghiên cứu phát triển sản phẩm'),
  person('kd-mvn', 'PHONG_KINH_DOANH', 'P. KH-SX-KD', { entity: 'MVN' }),
  person('mh-mvn', 'PHONG_MUA_HANG_KHO', 'P. Mua hàng – XNK', { entity: 'MVN' }),
  person('kt-mvn', 'PHONG_TAI_CHINH_KE_TOAN', 'P. Tài chính – Kế toán', { entity: 'MVN' })
];

const mig = assignDeptOptions('MIG', people);
assert.ok(mig.some((r) => r.unitName === 'Ban Tổng Giám đốc' && r.selectable && r.headUid === 'bgd'));
assert.ok(mig.some((r) => r.unitName === 'Chi nhánh 1' && r.headUid === 'cn1' && r.selectable));
assert.ok(!mig.some((r) => r.unitName === 'Chi nhánh 1' && r.headUid === 'kd'), 'Chi nhánh 1 có trưởng riêng thì không lấy trưởng Kinh doanh');
assert.ok(mig.some((r) => r.unitName === 'Kinh doanh' && r.headUid === 'kd'));
assert.ok(!mig.some((r) => r.unitName === 'Kinh doanh' && r.headUid === 'cn1'), 'Giám đốc Chi nhánh 1 không nhận việc Phòng Kinh doanh');
const boardLead = person('ha', 'BAN_TONG_GIAM_DOC', 'Phó Tổng Giám đốc 2 (Kinh doanh)', { headDepts: ['BAN_TONG_GIAM_DOC', 'PHONG_KINH_DOANH'] });
const withoutKdHead = people.filter((p) => p.id !== 'kd');
assert.ok(assignDeptOptions('MIG', [...withoutKdHead, boardLead]).some((r) => r.unitName === 'Kinh doanh' && r.headUid === 'ha'), 'Phó TGĐ kiêm trưởng phòng vẫn nhận việc Kinh doanh khi chưa có trưởng phòng ghi đúng tên đơn vị');
assert.ok(!assignDeptOptions('MIG', [...people, boardLead]).some((r) => r.unitName === 'Chi nhánh 1' && r.headUid === 'ha'), 'Chi nhánh 1 đã có giám đốc thì không lấy thêm trưởng Kinh doanh');
assert.ok(assignDeptOptions('MIG', [...people, boardLead]).some((r) => r.unitName === 'Ban Tổng Giám đốc' && r.headUid === 'bgd'));
assert.ok(assignDeptOptions('MIG', [boardLead]).some((r) => r.unitName === 'Ban Tổng Giám đốc' && r.headUid === 'ha'), 'Phó TGĐ vẫn là trưởng Ban Tổng Giám đốc');
// Ca thật 25/12: tài khoản ghi "Ban Tổng Giám đốc" và tài khoản ghi theo chức danh Phó Tổng Giám đốc phải cùng có mặt.
const board = [
  person('tan', 'BAN_TONG_GIAM_DOC', 'Ban Tổng Giám đốc', { entity: 'ALL' }),
  person('minh', 'BAN_TONG_GIAM_DOC', 'Ban Tổng Giám Đốc & Hội Đồng Cố Vấn', { entity: 'ALL' }),
  person('huy', 'BAN_TONG_GIAM_DOC', 'Phó Tổng Giám đốc 1 (Hành chính – Tài chính)', { entity: 'ALL' }),
  person('leha', 'BAN_TONG_GIAM_DOC', 'Phó Tổng Giám đốc 2 (Kinh doanh)', { headDepts: ['BAN_TONG_GIAM_DOC', 'PHONG_KINH_DOANH'] })
];
assert.deepEqual(
  assignDeptOptions('MIG', [...people.filter((p) => p.id !== 'bgd'), ...board]).filter((r) => r.unitName === 'Ban Tổng Giám đốc').map((r) => r.headUid).sort(),
  ['huy', 'leha', 'minh', 'tan']
);
assert.ok(!assignDeptOptions('MIG', [...people, ...board]).some((r) => r.unitName === 'Kinh doanh' && r.headUid === 'leha'), 'Phòng Kinh doanh đã có trưởng phòng riêng thì không đổi');
const dauTu = mig.find((r) => r.unitName === 'Đầu tư')!;
assert.equal(dauTu.selectable, false);
assert.match(dauTu.reason, /nhóm quyền|phân hệ Đầu tư|Giao cho từng người/);
assert.ok(mig.filter((r) => r.selectable).every((r) => r.permissionDept && r.headUid));
assert.ok(!mig.some((r) => r.unitName.startsWith('P. ')), 'MIG không lấy tên đơn vị MVN');

const mvn = assignDeptOptions('MVN', people);
assert.ok(mvn.some((r) => r.unitName === 'P. KH-SX-KD' && r.headUid === 'kd-mvn' && r.selectable));
assert.ok(mvn.some((r) => r.unitName === 'P. Mua hàng – XNK' && r.headUid === 'mh-mvn'));
assert.ok(mvn.some((r) => r.unitName === 'P. Tài chính – Kế toán' && r.headUid === 'kt-mvn'));
assert.ok(mvn.some((r) => r.unitName === 'CN. Đồng Nai' && !r.selectable));
assert.ok(!mvn.some((r) => r.headUid === 'kd'), 'trưởng phòng MIG không nhận việc đơn vị MVN');

const parsed = parseAssignDeptKey('PHONG_KINH_DOANH|cn1|mig-chi-nhanh-1');
assert.equal(parsed.permissionDept, 'PHONG_KINH_DOANH');
assert.equal(parsed.headUid, 'cn1');
assert.equal(parsed.unitName, 'Chi nhánh 1');

console.log('assignDeptOptions: OK');
