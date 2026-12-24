import assert from 'node:assert/strict';
import { contractCodeForEntity, contractCodeFromQuote, freeContractCodeFromQuote, suggestedContractCode } from './contractNumber';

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

// Chuyển báo giá sang hợp đồng: số ngẫu nhiên trùng số đang có thì lấy số khác.
{
  const fixed = (values: number[]) => {
    let i = 0;
    return () => values[Math.min(i++, values.length - 1)];
  };
  const code = (suffix: number) => contractCodeFromQuote('MIG', 'Công ty Sao Việt', suffix, last);
  // random 0.5 → 550
  assert.equal(freeContractCodeFromQuote([], 'MIG', 'Công ty Sao Việt', fixed([0.5]), last), code(550));
  // 550 đã có (kể cả lưu kèm khoảng trắng): lần bốc sau ra 640 thì dùng 640.
  assert.equal(freeContractCodeFromQuote([{ code: ` ${code(550)} ` }], 'MIG', 'Công ty Sao Việt', fixed([0.5, 0.6]), last), code(640));
  // Số trùng của pháp nhân khác hoặc khách khác không tính.
  assert.equal(
    freeContractCodeFromQuote([{ code: contractCodeFromQuote('MVN', 'Công ty Sao Việt', 550, last) }, {}], 'MIG', 'Công ty Sao Việt', fixed([0.5]), last),
    code(550)
  );
  // Bốc mãi vẫn trùng: lấy số nhỏ nhất còn trống, không lặp vô hạn.
  const taken = [{ code: code(550) }, { code: code(100) }, { code: code(101) }];
  assert.equal(freeContractCodeFromQuote(taken, 'MIG', 'Công ty Sao Việt', fixed([0.5]), last), code(102));
  const full = Array.from({ length: 900 }, (_, i) => ({ code: code(100 + i) }));
  assert.equal(freeContractCodeFromQuote(full, 'MIG', 'Công ty Sao Việt', Math.random, last), code(1000));
}

console.log('contractNumber.test.ts: all assertions passed');
