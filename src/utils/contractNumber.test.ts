import assert from 'node:assert/strict';
import { contractCodeForEntity, contractCodeFromQuote, suggestedContractCode } from './contractNumber';

// MIG giữ nguyên như trước.
assert.equal(suggestedContractCode('MIG'), '09/2026/HĐKT/MIG-B2B');
assert.equal(suggestedContractCode(undefined), '09/2026/HĐKT/MIG-B2B');
assert.equal(contractCodeFromQuote('MIG', 'Công ty Sao Việt', 123), '123/2026/HĐKT/MIG-SAOVIET');
assert.equal(contractCodeFromQuote(undefined, 'Công ty Sao Việt', 123), '123/2026/HĐKT/MIG-SAOVIET');

for (const entity of ['MVN', 'MSG']) {
  assert.equal(suggestedContractCode(entity), `09/2026/HĐKT/${entity}-B2B`);
  assert.equal(contractCodeFromQuote(entity, 'Công ty Sao Việt', 456), `456/2026/HĐKT/${entity}-SAOVIET`);
  // Đổi pháp nhân thì số điền sẵn đổi theo, số tự gõ thì không.
  assert.equal(contractCodeForEntity('09/2026/HĐKT/MIG-B2B', entity), `09/2026/HĐKT/${entity}-B2B`);
  assert.equal(contractCodeForEntity('15/2026/HĐKT/MIG-ABC', entity), '15/2026/HĐKT/MIG-ABC');
}

console.log('contractNumber.test.ts: all assertions passed');
