import assert from 'node:assert/strict';
import { findOrgUnitById } from './orgStructure';
import { ORG_TEAMS, PRODUCT_GROUPS, PROGRESS_REPORTS, leadersOfUnit, teamsOfUnit } from './orgTeams';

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
assert.deepEqual(leadersOfUnit('mig-chi-nhanh-1').map((l) => l.title), ['Giám đốc', 'Phó Giám đốc']);
assert.deepEqual(leadersOfUnit('mig-mua-hang'), []);
assert.equal(PROGRESS_REPORTS.length, 4);

// Tổ XNK do Lục Thị Trang làm tổ trưởng; Mua hàng vẫn giữ xuất nhập khẩu (hai bên cùng làm).
assert.match(ORG_TEAMS.find((t) => t.id === 'pkd-xnk-van-chuyen')!.lead, /^Lục Thị Trang/);
assert.match(findOrgUnitById('mig-mua-hang')!.duties, /xuất nhập khẩu/);

console.log('orgTeams: OK');
