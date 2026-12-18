import assert from 'node:assert/strict';
import { findOrgUnitById } from './orgStructure';
import { ORG_TEAMS, UNIT_LEADERS, PRODUCT_GROUPS, PROGRESS_REPORTS, leadersOfUnit, teamsOfUnit } from './orgTeams';

// Bản V10.03: Phòng Kinh doanh 8 tổ, Chi nhánh 1 có 2 tổ.
assert.equal(teamsOfUnit('mig-kinh-doanh').length, 8);
assert.equal(teamsOfUnit('mig-chi-nhanh-1').length, 2);
assert.equal(teamsOfUnit('mig-mua-hang').length, 0);

// Id tổ không trùng, mọi tổ thuộc đơn vị có thật của MIG.
assert.equal(new Set(ORG_TEAMS.map((t) => t.id)).size, ORG_TEAMS.length);
for (const t of ORG_TEAMS) assert.equal(findOrgUnitById(t.unitId)?.entity, 'MIG', t.id);

// Đủ 7 nhóm sản phẩm; nhóm nào cũng có tổ phụ trách và tổ ghi đúng số nhóm.
assert.deepEqual([...new Set(PRODUCT_GROUPS.map((g) => g.no))].sort(), [1, 2, 3, 4, 5, 6, 7]);
for (const g of PRODUCT_GROUPS) {
  const team = ORG_TEAMS.find((t) => t.id === g.teamId);
  assert.ok(team, g.name);
  assert.equal(team.productGroup, g.no, g.name);
}

// Lãnh đạo: Phó TGĐ 2 kiêm Trưởng phòng Kinh doanh; Chi nhánh 1 có Giám đốc và Phó Giám đốc.
assert.equal(leadersOfUnit('mig-kinh-doanh')[0].person, 'Lê Ngọc Hà');
// Danh sách nhân sự mới (12/2026): đúng chức danh.
assert.deepEqual(leadersOfUnit('mig-chi-nhanh-1'), [{ title: 'Quyền Giám đốc Chi nhánh số 1', person: 'Trần Huy Đam' }]);
assert.deepEqual(leadersOfUnit('mig-kinh-doanh').map((l) => l.person), ['Lê Ngọc Hà', 'Trần Khánh Linh']);
assert.equal(leadersOfUnit('mig-van-phong-nhan-su')[0].title, 'Phó Chánh văn phòng');
assert.equal(leadersOfUnit('mig-van-phong-nhan-su')[0].person, 'Nguyễn Duy Thành');
// TT PTSP: anh Khánh phụ trách (Trưởng Ban CN kiêm), anh Tùng là Giám đốc Trung tâm, báo cáo anh Khánh.
assert.deepEqual(leadersOfUnit('mig-trung-tam-rd').map((l) => l.person), ['Lê Minh Khánh', 'Hà Minh Tùng']);
assert.equal(leadersOfUnit('mig-trung-tam-rd')[1].title, 'Giám đốc Trung tâm nghiên cứu PTSP');
assert.equal(leadersOfUnit('mig-trung-tam-rd')[1].reportsTo, 'Lê Minh Khánh');
assert.equal(leadersOfUnit('mig-mua-hang')[0].person, 'Nguyễn Quang Huy');
assert.equal(leadersOfUnit('mig-tai-chinh-ke-toan')[0].person, 'Hoàng Thị Hương');
assert.equal(leadersOfUnit('mig-dau-tu')[0].person, 'Hà Trần Minh');
assert.deepEqual(leadersOfUnit('khong-co'), []);
// Mọi đơn vị có lãnh đạo phải là đơn vị MIG có thật.
for (const id of Object.keys(UNIT_LEADERS)) assert.equal(findOrgUnitById(id)?.entity, 'MIG', id);
// Phòng Kinh doanh ghi rõ chuyển đổi từ Phòng Sales and Marketing.
assert.match(findOrgUnitById('mig-kinh-doanh')!.note || '', /Sales and Marketing/);
assert.equal(findOrgUnitById('mig-chi-nhanh-1')!.aliases?.includes('Chi nhánh số 1'), true);
assert.equal(PROGRESS_REPORTS.length, 4);

// Tổ XNK do Lục Thị Trang làm tổ trưởng; Mua hàng vẫn giữ xuất nhập khẩu (hai bên cùng làm).
assert.match(ORG_TEAMS.find((t) => t.id === 'pkd-xnk-van-chuyen')!.lead, /^Lục Thị Trang/);
assert.match(findOrgUnitById('mig-mua-hang')!.duties, /xuất nhập khẩu/);

console.log('orgTeams: OK');
