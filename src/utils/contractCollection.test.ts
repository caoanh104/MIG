import assert from 'node:assert/strict';
import { CONTRACT_COLLECTION_FIELDS, contractCollectionWrite } from './contractCollection';

const contract = {
  id: 'ct 1', code: 'HD-1', entity: 'MIG', partnerName: 'Khách A', value: 100, taxAmount: 0, paidAmount: 40, status: 'active',
  signToken: 'bi-mat', viewerEmails: ['a@b.vn'], items: [{ id: 'i' }], paymentRequests: [], updatedAt: '2026-12-22T00:00:00.000Z'
};
const stored = { id: 'ct-1', code: 'HD-1', entity: 'MIG', customerName: 'Khách A', subtotal: 90, taxAmount: 10, totalValue: 100, paidAmount: 0, status: 'active' };

const write = contractCollectionWrite(contract, 'ct-1', stored);
assert.deepEqual(write, { id: 'ct-1', paidAmount: 40, remainingAmount: 60, status: 'active', updatedAt: contract.updatedAt });
assert.ok(Object.keys(write).every((key) => key === 'id' || (CONTRACT_COLLECTION_FIELDS as readonly string[]).includes(key)));

// Hợp đồng cũ thiếu trường rules bắt buộc thì bù, không đụng trường đã có
const { customerName: _name, totalValue: _total, ...old } = stored;
const filled = contractCollectionWrite(contract, 'ct-1', old);
assert.equal(filled.customerName, 'Khách A');
assert.equal(filled.totalValue, 100);
assert.equal('subtotal' in filled, false);

// Chưa có trên máy chủ: ghi đủ như trước, không kèm mã ký
const fresh = contractCollectionWrite(contract, 'ct-1', undefined);
assert.equal(fresh.code, 'HD-1');
assert.equal(fresh.subtotal, 100);
assert.equal('signToken' in fresh, false);
assert.equal(contractCollectionWrite({ ...contract, paidAmount: 150 }, 'ct-1', stored).remainingAmount, 0);
console.log('contractCollection.test.ts ok');
