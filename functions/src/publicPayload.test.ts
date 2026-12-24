import assert from 'node:assert/strict';
import { PUBLIC_KEYS, publicPayload, QUOTE_PUBLIC_KEYS } from './publicPayload';

const items = [{ id: 'i1', description: 'Bộ điều khiển', quantity: 1, unitPrice: 700, amount: 700 }];
const quote = {
  id: 'q1', entity: 'MIG', code: 'BG-1', status: 'SENT', customerName: 'Khách A', items, subtotal: 700, vatRate: 10, vatAmount: 70, totalAmount: 770,
  paymentTerms: 'TT', costLines: [{ id: 'c', costUnit: 400, supplierName: 'NCC' }], costTotal: 400, marginPercent: 42,
  negotiationRounds: [{ round: 1 }], versionHistory: [{ version: 1 }], surveyId: 's', opportunityId: 'o', customerId: 'k', signToken: 'bi-mat',
};
const shown = publicPayload('quote', quote);
for (const key of ['costLines', 'costTotal', 'marginPercent', 'negotiationRounds', 'versionHistory', 'surveyId', 'opportunityId', 'customerId', 'signToken']) {
  assert.equal(key in shown, false, key);
}
for (const key of ['id', 'entity', 'code', 'status', 'customerName', 'items', 'subtotal', 'vatRate', 'vatAmount', 'totalAmount', 'paymentTerms'] as const) {
  assert.deepEqual(shown[key], quote[key], key);
}
assert.equal('validUntil' in shown, false, 'trường thiếu thì không ghi undefined');

const contract = publicPayload('contract', {
  id: 'c1', entity: 'MVN', code: 'HD-1', items, value: 700, paymentRequests: [{ id: 'p1' }], updatedAt: '1',
  callOffs: [{ floorPriceVnd: 1, priceReason: 'x' }], depositWaiver: { note: 'x' }, depositRequirement: { note: 'x' }, versionHistory: [1],
  viewerEmails: ['a@b.vn'], customerEmail: 'a@b.vn', contractFiles: [1], collaboration: {}, researchMilestones: [1], developmentFeeVnd: 1,
  customerSignatures: {}, signToken: 'x', verifyToken: 'x', revenueRecognized: 1,
});
assert.deepEqual(Object.keys(contract).sort(), ['code', 'entity', 'id', 'items', 'paymentRequests', 'updatedAt', 'value']);

// Không lỡ tay cho trường nội bộ vào danh sách.
for (const key of [...PUBLIC_KEYS, ...QUOTE_PUBLIC_KEYS]) {
  assert.equal(/cost|margin|floor|supplier|token|email|history|negotiation|waiver/i.test(key), false, key);
}
console.log('publicPayload.test.ts ok');
