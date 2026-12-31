import assert from 'node:assert/strict';
import { PRODUCTS_LIST, kd04CatalogFor } from '../data/migData';
import { kd04CommittedPrices, kd04DiscountCapIssue, kd04PersistedPrices, kd04PriceEdits, type Kd04PriceEdits } from './kd04PricePolicy';

const actor = (
  role: string,
  departmentCode: string,
  status = 'ACTIVE',
  extra: { accountKind?: 'STAFF' | 'CUSTOMER'; entity?: string } = {}
) =>
  ({
    role,
    departmentCode,
    entity: extra.entity ?? 'MIG',
    status,
    accountKind: extra.accountKind
  }) as never;

const none: Kd04PriceEdits = {
  canEditListPrice: false,
  canEditCostPrice: false,
  canEditDiscountCap: false
};
const listOnly: Kd04PriceEdits = { ...none, canEditListPrice: true };
const costOnly: Kd04PriceEdits = { ...none, canEditCostPrice: true };
const capOnly: Kd04PriceEdits = { ...none, canEditDiscountCap: true };
const all: Kd04PriceEdits = {
  canEditListPrice: true,
  canEditCostPrice: true,
  canEditDiscountCap: true
};

assert.deepEqual(kd04PriceEdits(actor('STAFF', 'KHOI_RD_CONG_NGHE')), listOnly);
assert.deepEqual(kd04PriceEdits(actor('DEPT_HEAD', 'KHOI_RD_CONG_NGHE', 'ACTIVE', { entity: 'MVN' })), listOnly);
assert.deepEqual(kd04PriceEdits(actor('STAFF', 'PHONG_TAI_CHINH_KE_TOAN', 'ACTIVE', { entity: 'MSG' })), costOnly);
assert.deepEqual(kd04PriceEdits(actor('DEPT_HEAD', 'PHONG_TAI_CHINH_KE_TOAN')), costOnly);
assert.deepEqual(kd04PriceEdits(actor('DEPT_HEAD', 'PHONG_KINH_DOANH', 'ACTIVE', { entity: 'MVN' })), capOnly);
assert.deepEqual(kd04PriceEdits(actor('STAFF', 'PHONG_KINH_DOANH')), none);
assert.deepEqual(kd04PriceEdits(actor('STAFF', 'BAN_TONG_GIAM_DOC')), all);
assert.deepEqual(kd04PriceEdits(actor('DEPT_HEAD', 'BAN_TONG_GIAM_DOC', 'ACTIVE', { entity: 'ALL' })), all);
assert.deepEqual(kd04PriceEdits(actor('SUPREME_ADMIN', 'PHONG_KINH_DOANH')), all);
assert.deepEqual(kd04PriceEdits(actor('STAFF', 'KHOI_RD_CONG_NGHE', 'LOCKED')), none);
assert.deepEqual(kd04PriceEdits(actor('DEPT_HEAD', 'PHONG_TAI_CHINH_KE_TOAN', 'DELETED')), none);
assert.deepEqual(kd04PriceEdits(actor('SUPREME_ADMIN', 'BAN_TONG_GIAM_DOC', 'LOCKED')), none);
assert.deepEqual(kd04PriceEdits(actor('STAFF', 'KHOI_SAN_XUAT_MES')), none);
assert.deepEqual(kd04PriceEdits(actor('DEPT_HEAD', 'PHONG_QA_QC')), none);
assert.deepEqual(
  kd04PriceEdits(actor('STAFF', 'KHOI_RD_CONG_NGHE', 'ACTIVE', { accountKind: 'CUSTOMER' })),
  none
);
assert.deepEqual(kd04PriceEdits(null), none);
assert.deepEqual(kd04PriceEdits(undefined), none);

const stored = {
  basePrice: 1850000,
  listPrice: 1850000,
  costPrice: 1180000,
  maxDiscountPercentWithoutApproval: 8,
  maxAutoDiscountPercent: 8
};
const blank = { listPrice: 0, costPrice: 0, discountCap: 0 };

const rdSave = kd04CommittedPrices(listOnly, { listPrice: 2100000, costPrice: 0, discountCap: 0 }, stored);
assert.equal(rdSave.basePrice, 2100000);
assert.equal(rdSave.listPrice, 2100000);
assert.equal(rdSave.costPrice, 1180000);
assert.equal(rdSave.maxDiscountPercentWithoutApproval, 8);
assert.equal(rdSave.maxAutoDiscountPercent, 8);

const financeSave = kd04CommittedPrices(costOnly, { listPrice: 0, costPrice: 900000, discountCap: 0 }, stored);
assert.equal(financeSave.basePrice, 1850000);
assert.equal(financeSave.listPrice, 1850000);
assert.equal(financeSave.costPrice, 900000);
assert.equal(financeSave.maxDiscountPercentWithoutApproval, 8);

const headSave = kd04CommittedPrices(capOnly, { listPrice: 1, costPrice: 0, discountCap: 12 }, stored);
assert.equal(headSave.listPrice, 1850000);
assert.equal(headSave.costPrice, 1180000);
assert.equal(headSave.maxDiscountPercentWithoutApproval, 12);
assert.equal(headSave.maxAutoDiscountPercent, 12);

const cleared = kd04CommittedPrices(all, blank, stored);
assert.equal(cleared.basePrice, 0);
assert.equal(cleared.listPrice, 0);
assert.equal(cleared.costPrice, 0);
assert.equal(cleared.maxDiscountPercentWithoutApproval, 0);
assert.equal(cleared.maxAutoDiscountPercent, 0);

const created = kd04CommittedPrices(listOnly, { listPrice: 500000, costPrice: 0, discountCap: 0 }, undefined);
assert.equal(created.listPrice, 500000);
assert.equal(created.costPrice, 0);
assert.equal(created.maxDiscountPercentWithoutApproval, 0);

const split = kd04CommittedPrices(
  none,
  blank,
  {
    basePrice: 100,
    listPrice: 200,
    costPrice: 0,
    maxDiscountPercentWithoutApproval: 5,
    maxAutoDiscountPercent: 9
  }
);
assert.equal(split.basePrice, 100);
assert.equal(split.listPrice, 200);
assert.equal(split.costPrice, 0);
assert.equal(split.maxDiscountPercentWithoutApproval, 5);
assert.equal(split.maxAutoDiscountPercent, 9);

const nanTyped = kd04CommittedPrices(all, { listPrice: Number.NaN, costPrice: Number.NaN, discountCap: Number.NaN }, stored);
assert.equal(nanTyped.basePrice, 1850000);
assert.equal(nanTyped.costPrice, 1180000);
assert.equal(nanTyped.maxDiscountPercentWithoutApproval, 8);

const legacyNoCost = { basePrice: 1850000, listPrice: 1850000, maxDiscountPercentWithoutApproval: 8, maxAutoDiscountPercent: 8 };
const headLegacy = kd04PersistedPrices(capOnly, { listPrice: 1, costPrice: 0, discountCap: 12 }, legacyNoCost);
assert.equal(headLegacy.costPrice, undefined);
assert.equal(headLegacy.basePrice, 1850000);
assert.equal(headLegacy.maxDiscountPercentWithoutApproval, 12);

const headCreate = kd04PersistedPrices(capOnly, { listPrice: 0, costPrice: 0, discountCap: 5 }, undefined);
assert.equal(headCreate.costPrice, undefined);
assert.equal(headCreate.basePrice, 0);
assert.equal(headCreate.maxDiscountPercentWithoutApproval, 5);

const rdCreate = kd04PersistedPrices(listOnly, { listPrice: 500000, costPrice: 0, discountCap: 0 }, undefined);
assert.equal(rdCreate.listPrice, 500000);
assert.equal(rdCreate.costPrice, undefined);
assert.equal(rdCreate.maxDiscountPercentWithoutApproval, 0);

const financeLegacy = kd04PersistedPrices(costOnly, { listPrice: 0, costPrice: 900000, discountCap: 0 }, legacyNoCost);
assert.equal(financeLegacy.costPrice, 900000);
assert.equal(financeLegacy.basePrice, 1850000);
assert.equal(financeLegacy.maxDiscountPercentWithoutApproval, 8);

const keptCost = kd04PersistedPrices(capOnly, { listPrice: 1, costPrice: 0, discountCap: 9 }, stored);
assert.equal(keptCost.costPrice, 1180000);

const siblingList = kd04PersistedPrices(
  capOnly,
  { listPrice: 1, costPrice: 0, discountCap: 7 },
  { listPrice: 1500000, maxDiscountPercentWithoutApproval: 8 }
);
assert.equal(siblingList.basePrice, undefined);
assert.equal(siblingList.listPrice, 1500000);
assert.equal(siblingList.costPrice, undefined);

const siblingCap = kd04PersistedPrices(
  listOnly,
  { listPrice: 1600000, costPrice: 0, discountCap: 0 },
  { basePrice: 1500000, listPrice: 1500000, maxDiscountPercentWithoutApproval: 8 }
);
assert.equal(siblingCap.maxDiscountPercentWithoutApproval, 8);
assert.equal(siblingCap.maxAutoDiscountPercent, undefined);

assert.equal(kd04DiscountCapIssue(0), null);
assert.equal(kd04DiscountCapIssue(100), null);
assert.equal(kd04DiscountCapIssue(-1), 'Trần chiết khấu phải từ 0 đến 100%.');
assert.equal(kd04DiscountCapIssue(101), 'Trần chiết khấu phải từ 0 đến 100%.');
assert.equal(kd04DiscountCapIssue(Number.NaN), 'Trần chiết khấu phải từ 0 đến 100%.');

assert.equal(kd04CatalogFor('MIG'), PRODUCTS_LIST);
assert.equal(kd04CatalogFor('ALL'), PRODUCTS_LIST);
assert.equal(kd04CatalogFor(undefined), PRODUCTS_LIST);
assert.equal(kd04CatalogFor(null), PRODUCTS_LIST);
assert.deepEqual(kd04CatalogFor('MVN'), []);
assert.deepEqual(kd04CatalogFor('MSG'), []);
assert.equal(kd04CatalogFor('MVN').some((item) => item.code === 'MIG-4G-C8i'), false);
assert.equal(PRODUCTS_LIST.some((item) => item.code === 'MIG-4G-C8i'), true);
assert.ok(PRODUCTS_LIST.length > 0);
