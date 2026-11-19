import assert from 'node:assert/strict';
import {
  defaultWarrantyOwner,
  makePatchSaver,
  ticketInvolvesAccount,
  warrantyCoopUnitsOf,
  warrantyOwnerOf,
  warrantyOwnerUnits
} from './serviceOwnership';

const acct = (departmentCode: string, departmentName: string, entity = 'MIG') =>
  ({ departmentCode, departmentName, entity }) as never;

// MIG: Kinh doanh hoặc Chi nhánh 1 phụ trách; MVN: P. KH-SX-KD.
assert.deepEqual(warrantyOwnerUnits('MIG').map((u) => u.name), ['Kinh doanh', 'Chi nhánh 1']);
assert.deepEqual(warrantyOwnerUnits('MVN').map((u) => u.name), ['P. KH-SX-KD']);

// Người Chi nhánh 1 lập phiếu thì Chi nhánh 1 phụ trách; người phòng khác lập thì về Kinh doanh.
assert.equal(defaultWarrantyOwner('MIG', acct('PHONG_KINH_DOANH', 'Chi nhánh 1'))?.id, 'mig-chi-nhanh-1');
assert.equal(defaultWarrantyOwner('MIG', acct('PHONG_QA_QC', ''))?.id, 'mig-kinh-doanh');
assert.equal(defaultWarrantyOwner('MIG', null)?.id, 'mig-kinh-doanh');
// Người MIG lập phiếu cho hàng của MVN: phiếu thuộc đơn vị kinh doanh của MVN.
assert.equal(defaultWarrantyOwner('MVN', acct('PHONG_KINH_DOANH', 'Chi nhánh 1'))?.id, 'mvn-kh-sx-kd');

// Phiếu cũ chưa gán: mặc định Kinh doanh phụ trách, Ban Công nghệ phối hợp.
assert.equal(warrantyOwnerOf({ entity: 'MIG' })?.name, 'Kinh doanh');
assert.deepEqual(warrantyCoopUnitsOf({ entity: 'MIG' }).map((u) => u.name), ['Ban Công nghệ']);
assert.deepEqual(warrantyCoopUnitsOf({ entity: 'MVN' }).map((u) => u.name), ['P. Kỹ thuật']);
// Mã đơn vị sai hoặc của pháp nhân khác thì bỏ qua, không gán nhầm.
assert.equal(warrantyOwnerOf({ entity: 'MIG', ownerUnitId: 'mvn-kh-sx-kd' })?.id, 'mig-kinh-doanh');
assert.equal(warrantyOwnerOf({ entity: 'MIG', ownerUnitId: 'mig-chi-nhanh-1' })?.id, 'mig-chi-nhanh-1');

const cn1Ticket = { entity: 'MIG', ownerUnitId: 'mig-chi-nhanh-1' };
assert.equal(ticketInvolvesAccount(cn1Ticket, acct('PHONG_KINH_DOANH', 'Chi nhánh 1')), true);
assert.equal(ticketInvolvesAccount(cn1Ticket, acct('PHONG_KINH_DOANH', 'Kinh doanh')), false);
assert.equal(ticketInvolvesAccount(cn1Ticket, acct('KHOI_RD_CONG_NGHE', 'Ban Công nghệ')), true);
assert.equal(ticketInvolvesAccount(cn1Ticket, acct('KHOI_RD_CONG_NGHE', 'Trung tâm R&D sản phẩm')), false);
assert.equal(ticketInvolvesAccount(cn1Ticket, acct('PHONG_TAI_CHINH_KE_TOAN', '')), false);
assert.equal(ticketInvolvesAccount(cn1Ticket, null), false);

// Đổi "bước" rồi đổi "phòng phụ trách" khi lần lưu đầu chưa xong: lần lưu sau phải mang cả hai.
{
  const saver = makePatchSaver<{ id: string; step?: string; ownerUnitId?: string }>();
  const saved: Array<{ id: string; step?: string; ownerUnitId?: string }> = [];
  let release: () => void = () => {};
  const slow = (next: { id: string }) =>
    new Promise<void>((resolve) => {
      saved.push(next);
      release = resolve;
    });
  const row = { id: 't1', step: 'RECEIVED', ownerUnitId: 'mig-kinh-doanh' };
  const first = saver(row, { step: 'REPAIRING' }, slow);
  const releaseFirst = release;
  const second = saver(row, { ownerUnitId: 'mig-chi-nhanh-1' }, async (next) => void saved.push(next));
  releaseFirst();
  await Promise.all([first, second]);
  assert.equal(saved[1].step, 'REPAIRING');
  assert.equal(saved[1].ownerUnitId, 'mig-chi-nhanh-1');
  // Sau khi lưu xong không giữ lại phần sửa cũ.
  await saver(row, { ownerUnitId: 'mig-kinh-doanh' }, async (next) => void saved.push(next));
  assert.equal(saved[2].step, 'RECEIVED');
}

console.log('serviceOwnership: OK');
