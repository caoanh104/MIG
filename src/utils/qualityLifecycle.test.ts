import assert from 'node:assert/strict';
import { canTransit, ecnStatusOf, ncrReadyToClose, ncrStatusOf } from './qualityLifecycle';
import { bomIsComplete, bomLinesFromContractItems, bomTotal } from './projectBom';

assert.equal(ecnStatusOf({}), 'DRAFT');
assert.equal(ncrStatusOf({}), 'OPEN');
assert.equal(canTransit('ecn', 'DRAFT', 'PENDING_APPROVAL'), true);
assert.equal(canTransit('ecn', 'DRAFT', 'APPROVED'), false);
assert.equal(canTransit('ecn', 'PENDING_APPROVAL', 'APPROVED'), true);
assert.equal(canTransit('ncr', 'OPEN', 'IN_PROGRESS'), true);
assert.equal(canTransit('ncr', 'IN_PROGRESS', 'CLOSED'), false);
assert.equal(canTransit('scan', 'PENDING_CONFIRM', 'CONFIRMED'), true);
assert.equal(ncrReadyToClose({ ownerName: '', rootCause: 'x', correctiveAction: 'y' }), 'Chưa gán người phụ trách.');
assert.equal(ncrReadyToClose({ ownerName: 'A', rootCause: 'x', correctiveAction: 'y' }), null);

const zero = bomLinesFromContractItems([{ itemCode: 'ITEM-001', quantity: 0 }], [{ productCode: 'ITEM-001', costPrice: 50 }]);
assert.equal(bomIsComplete(zero), false);
assert.equal(bomTotal(zero) >= 0, true);

console.log('qualityLifecycle.test.ts: all assertions passed');
