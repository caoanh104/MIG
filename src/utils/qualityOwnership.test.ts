import assert from 'node:assert/strict';
import {
  defaultQcOwner,
  isQcStage,
  qcOwnerOf,
  qcOwnerUnits,
  qcRecordOfAccountUnit,
  qcStageLabel
} from './qualityOwnership';

const acct = (departmentCode: string, departmentName: string, entity = 'MIG') =>
  ({ departmentCode, departmentName, entity }) as never;
const names = (entity: string, stage: 'IQC' | 'IPQC' | 'OQC') => qcOwnerUnits(entity, stage).map((u) => u.name);

// IQC: phòng chịu trách nhiệm lô hàng. MIG: Mua hàng, Kinh doanh, Chi nhánh 1; MVN: Mua hàng – XNK, KH-SX-KD.
assert.deepEqual(names('MIG', 'IQC'), ['Mua hàng', 'Kinh doanh', 'Chi nhánh 1']);
assert.deepEqual(names('MVN', 'IQC'), ['P. Mua hàng – XNK', 'P. KH-SX-KD']);
// Kiểm tra trong sản xuất và trước khi xuất: MIG do Ban Công nghệ đứng đầu.
assert.equal(names('MIG', 'IPQC')[0], 'Ban Công nghệ');
assert.equal(names('MIG', 'OQC')[0], 'Ban Công nghệ');
assert.ok(!names('MIG', 'IPQC').includes('Kinh doanh'));
// Đơn vị đã ngừng (CSKH cũ) không được chọn.
for (const stage of ['IQC', 'IPQC', 'OQC'] as const) {
  assert.ok(qcOwnerUnits('MIG', stage).every((u) => !u.legacy));
}

// Người lập thuộc đơn vị được phụ trách khâu đó thì đơn vị của họ phụ trách; không thì lấy đơn vị đầu.
assert.equal(defaultQcOwner('MIG', 'IQC', acct('PHONG_KINH_DOANH', 'Chi nhánh 1'))?.id, 'mig-chi-nhanh-1');
assert.equal(defaultQcOwner('MIG', 'IQC', acct('PHONG_TAI_CHINH_KE_TOAN', ''))?.id, 'mig-mua-hang');
assert.equal(defaultQcOwner('MIG', 'IPQC', acct('PHONG_KINH_DOANH', 'Kinh doanh'))?.id, 'mig-ban-cong-nghe');
assert.equal(defaultQcOwner('MIG', 'IQC', null)?.id, 'mig-mua-hang');

// Biên bản cũ chưa ghi khâu: chưa có phòng phụ trách, không gán bừa.
assert.equal(qcOwnerOf({ entity: 'MIG' }), undefined);
assert.equal(qcOwnerOf({ entity: 'MIG', stage: 'KHAC' }), undefined);
assert.equal(qcOwnerOf({ entity: 'MIG', stage: 'IQC' })?.id, 'mig-mua-hang');
assert.equal(qcOwnerOf({ entity: 'MIG', stage: 'IQC', ownerUnitId: 'mig-kinh-doanh' })?.id, 'mig-kinh-doanh');
// Mã đơn vị của pháp nhân khác hoặc không được phụ trách khâu này thì bỏ qua.
assert.equal(qcOwnerOf({ entity: 'MIG', stage: 'IQC', ownerUnitId: 'mvn-kh-sx-kd' })?.id, 'mig-mua-hang');
assert.equal(qcOwnerOf({ entity: 'MIG', stage: 'OQC', ownerUnitId: 'mig-kinh-doanh' })?.id, 'mig-ban-cong-nghe');

const rec = { entity: 'MIG', stage: 'IQC', ownerUnitId: 'mig-chi-nhanh-1' };
assert.equal(qcRecordOfAccountUnit(rec, acct('PHONG_KINH_DOANH', 'Chi nhánh 1')), true);
assert.equal(qcRecordOfAccountUnit(rec, acct('PHONG_KINH_DOANH', 'Kinh doanh')), false);
assert.equal(qcRecordOfAccountUnit({ entity: 'MIG' }, acct('PHONG_MUA_HANG_KHO', 'Mua hàng')), false);
assert.equal(qcRecordOfAccountUnit(rec, null), false);

assert.equal(isQcStage('IQC'), true);
assert.equal(isQcStage(''), false);
assert.equal(qcStageLabel('OQC'), 'OQC – Trước khi xuất');
assert.equal(qcStageLabel(undefined), '');

console.log('qualityOwnership: OK');
