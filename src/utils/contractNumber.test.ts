import assert from 'node:assert/strict';
import { contractCodeForEntity, contractCodeFromQuote, suggestedContractCode } from './contractNumber';

const last = new Date('2026-12-31T23:59:00+07:00');
const first = new Date('2027-01-01T00:01:00+07:00');

for (const [now, year] of [[last, 2026], [first, 2027]] as const) {
  assert.equal(suggestedContractCode(undefined, now), `09/${year}/HĐKT/MIG-B2B`);
  for (const entity of ['MIG', 'MVN', 'MSG']) {
    assert.equal(suggestedContractCode(entity, now), `09/${year}/HĐKT/${entity}-B2B`);
    assert.equal(contractCodeFromQuote(entity, 'Công ty Sao Việt', 456, now), `456/${year}/HĐKT/${entity}-SAOVIET`);
    // Số điền sẵn đổi theo pháp nhân và năm, số tự gõ thì giữ nguyên.
    assert.equal(contractCodeForEntity('09/2026/HĐKT/MIG-B2B', entity, now), `09/${year}/HĐKT/${entity}-B2B`);
    assert.equal(contractCodeForEntity('15/2026/HĐKT/MIG-ABC', entity, now), '15/2026/HĐKT/MIG-ABC');
  }
}

console.log('contractNumber.test.ts: all assertions passed');
