/** Chạy thuần: tsx scripts/backfill-partner-receipts.test.ts */
import assert from 'node:assert/strict';
import { legacyReceipts } from './backfill-partner-receipts';
import { contractLotGate } from '../functions/src/orderLotsContractGate';

const old = {
  contractModel: 'HOP_TAC_SAN_PHAM',
  collaboration: {
    items: [
      { id: 'p1', owner: 'DOI_TAC', scope: 'Vỏ', status: 'DA_NHAN', receivedByUid: 'mh', receivedAt: '2026-12-10T00:00:00.000Z' },
      { id: 'p2', owner: 'DOI_TAC', scope: 'Dây', status: 'DA_NHAN' },
      { id: 'p3', owner: 'DOI_TAC', scope: 'Nắp', status: 'CHO_GIAO' },
      { id: 'c1', owner: 'CONG_TY', scope: 'Mạch', status: 'DA_NHAN', receivedByUid: 'x', receivedAt: 'y' },
    ],
  },
};
const add = legacyReceipts(old);
assert.deepEqual(Object.keys(add), ['p1'], 'chỉ chuyển phần đối tác đã nhận có người và giờ nhận');
assert.equal(add.p1.legacy, true);
assert.equal(add.p1.byUid, 'mh');
assert.deepEqual(legacyReceipts({ ...old, partnerReceipts: { p1: { byUid: 'k', at: 't' } } }), {}, 'đã có biên nhận thì bỏ qua');
const migrated = { ...old, collaboration: { items: old.collaboration.items.filter((i) => i.id === 'p1') }, partnerReceipts: add };
assert.equal(contractLotGate(migrated).ok, true, 'sau khi chuyển, hợp đồng cũ đã nhận hàng không bị kẹt');
console.log('backfill-partner-receipts.test.ts: passed');
