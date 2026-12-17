import assert from 'node:assert/strict';
import {
  canReceivePartnerGoods,
  contractOwnedByAccount,
  contractOwnerOf,
  contractOwnerUnits,
  isContractOwnerOption,
  keepReceivedItems,
  partnerGoodsQueue
} from './contractOwnership';

const user = (role: string, departmentCode: string, entity = 'MIG', status = 'ACTIVE') =>
  ({ role, departmentCode, entity, status }) as never;

// MIG: Kinh doanh và Chi nhánh 1 đều phụ trách hợp đồng được.
const migIds = contractOwnerUnits('MIG').map((unit) => unit.id);
assert.deepEqual(migIds, ['mig-kinh-doanh', 'mig-chi-nhanh-1']);
assert.equal(contractOwnerOf({ entity: 'MIG' })?.id, 'mig-kinh-doanh');
assert.equal(contractOwnerOf({ entity: 'MIG', ownerUnitId: 'mig-chi-nhanh-1' })?.id, 'mig-chi-nhanh-1');
// Phòng không phải đơn vị kinh doanh của pháp nhân thì không nhận.
assert.equal(contractOwnerOf({ entity: 'MIG', ownerUnitId: 'mig-mua-hang' })?.id, 'mig-kinh-doanh');
assert.equal(isContractOwnerOption('MIG', 'mig-chi-nhanh-1'), true);
assert.equal(isContractOwnerOption('MIG', 'mig-mua-hang'), false);
assert.equal(isContractOwnerOption('MVN', 'mig-chi-nhanh-1'), false);

const cn1 = { entity: 'MIG', departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Chi nhánh 1' } as never;
assert.equal(contractOwnedByAccount({ entity: 'MIG', ownerUnitId: 'mig-chi-nhanh-1' }, cn1), true);
assert.equal(contractOwnedByAccount({ entity: 'MIG' }, cn1), false);
assert.equal(contractOwnedByAccount({ entity: 'MIG' }, null), false);

// Nhận hàng đối tác: Mua hàng – Kho, QA đúng pháp nhân hoặc Ban Tổng Giám đốc. Kinh doanh MIG không xác nhận.
assert.equal(canReceivePartnerGoods(user('STAFF', 'PHONG_MUA_HANG_KHO'), 'MIG'), true);
assert.equal(canReceivePartnerGoods(user('STAFF', 'PHONG_QA_QC'), 'MIG'), true);
assert.equal(canReceivePartnerGoods(user('STAFF', 'PHONG_QA_QC', 'MVN'), 'MIG'), false);
assert.equal(canReceivePartnerGoods(user('STAFF', 'PHONG_KINH_DOANH', 'MVN'), 'MVN'), true, 'MVN: P. KH-SX-KD giữ kho');
assert.equal(canReceivePartnerGoods(user('STAFF', 'PHONG_MUA_HANG_KHO', 'MVN'), 'MIG'), false);
assert.equal(canReceivePartnerGoods(user('STAFF', 'PHONG_MUA_HANG_KHO', 'ALL'), 'MVN'), true);
assert.equal(canReceivePartnerGoods(user('DEPT_HEAD', 'PHONG_KINH_DOANH'), 'MIG'), false);
assert.equal(canReceivePartnerGoods(user('DEPT_HEAD', 'BAN_TONG_GIAM_DOC'), 'MIG'), true);
assert.equal(canReceivePartnerGoods(user('STAFF', 'PHONG_MUA_HANG_KHO', 'MIG', 'LOCKED'), 'MIG'), false);
assert.equal(canReceivePartnerGoods(null, 'MIG'), false);

const item = (owner: 'CONG_TY' | 'DOI_TAC', status: 'CHO_GIAO' | 'DA_NHAN') =>
  ({ id: `${owner}-${status}`, owner, scope: 'x', status, createdAt: '', createdByUid: '' }) as never;
const queue = partnerGoodsQueue([
  { id: 'a', contractModel: 'HOP_TAC_SAN_PHAM', collaboration: { sharingMethod: 'MOI_BEN_BAN_PHAN_MINH', companySharePercent: 0, items: [item('DOI_TAC', 'CHO_GIAO')] } },
  { id: 'b', contractModel: 'HOP_TAC_SAN_PHAM', collaboration: { sharingMethod: 'MOI_BEN_BAN_PHAN_MINH', companySharePercent: 0, items: [item('DOI_TAC', 'DA_NHAN'), item('CONG_TY', 'CHO_GIAO')] } },
  { id: 'c', contractModel: 'SAN_XUAT_ON_DINH' },
  { id: 'd', contractModel: 'HOP_TAC_SAN_PHAM' },
  {
    id: 'e', contractModel: 'HOP_TAC_SAN_PHAM',
    collaboration: { sharingMethod: 'MOI_BEN_BAN_PHAN_MINH', companySharePercent: 0, items: [item('DOI_TAC', 'DA_NHAN')] },
    partnerReceipts: { 'DOI_TAC-DA_NHAN': { byUid: 'kho', at: 't' } }
  }
] as never[]);
// 'b' ghi DA_NHAN mà không có biên nhận máy chủ: vẫn còn trong hàng chờ.
assert.deepEqual(queue.map((c) => (c as { id: string }).id), ['a', 'b']);

// Kinh doanh lưu từ bản cũ: phần Mua hàng đã nhận không bị trả về chờ giao, phần mới thêm vẫn còn.
const base = { sharingMethod: 'MOI_BEN_BAN_PHAN_MINH' as const, companySharePercent: 0 };
const stale = { ...base, items: [item('DOI_TAC', 'CHO_GIAO'), { ...(item('CONG_TY', 'CHO_GIAO') as object), id: 'moi' } as never] };
const fresh = { ...base, items: [{ ...(item('DOI_TAC', 'CHO_GIAO') as object), status: 'DA_NHAN', receivedByUid: 'mh' } as never] };
const kept = keepReceivedItems(stale, fresh);
assert.deepEqual(kept.items.map((entry) => [entry.id, entry.status]), [['DOI_TAC-CHO_GIAO', 'DA_NHAN'], ['moi', 'CHO_GIAO']]);
assert.equal(keepReceivedItems(stale, undefined), stale);

console.log('contractOwnership.test.ts: ok');
