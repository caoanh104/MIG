import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  defaultContractPeriod,
  endOfYear,
  quarterLabel,
  startOfYear,
  vietnamDate,
  vietnamIso,
  vietnamYear,
} from './vietnamYear';
import { depositStatus } from './contractGates';
import { shipmentCode } from './shipments';

const last = new Date('2026-12-31T23:59:00+07:00');
const first = new Date('2027-01-01T00:01:00+07:00');

// Theo giờ Việt Nam, không theo múi giờ của máy (lúc 00:01 ngày 01/01 thì giờ UTC vẫn là năm cũ).
assert.equal(vietnamYear(last), 2026);
assert.equal(vietnamYear(first), 2027);
assert.equal(first.getUTCFullYear(), 2026);

assert.equal(vietnamDate(0, last), '31/12/2026');
assert.equal(vietnamDate(0, first), '01/01/2027');
assert.equal(vietnamDate(1, last), '01/01/2027');
assert.equal(vietnamDate(30, last), '30/01/2027');
assert.equal(vietnamDate(59, first), '01/03/2027');

assert.equal(startOfYear(last), '01/01/2026');
assert.equal(endOfYear(last), '31/12/2026');
assert.equal(startOfYear(first), '01/01/2027');
assert.equal(endOfYear(first), '31/12/2027');
assert.equal(quarterLabel(last), 'Quý 4/2026');
assert.equal(quarterLabel(first), 'Quý 1/2027');
assert.equal(quarterLabel(new Date('2027-06-30T23:59:00+07:00')), 'Quý 2/2027');

assert.equal(defaultContractPeriod('31/12/2026', last), '31/12/2026 - 31/12/2026');
assert.equal(defaultContractPeriod('1/1/2027', first), '1/1/2027 - 31/12/2027');
// Ký lùi ngày hoặc ký trước sang năm sau: thời hạn không kết thúc trong quá khứ hay trước ngày ký.
assert.equal(defaultContractPeriod('30/12/2026', first), '30/12/2026 - 31/12/2027');
assert.equal(defaultContractPeriod('05/01/2027', last), '05/01/2027 - 31/12/2027');

// Không viết cứng năm vào số giấy sinh mới hay ngày điền sẵn nữa.
const hardcoded = /`[^`\n]*(?:[A-ZĐ]-20\d\d[-/]|\/20\d\d\/)[^`\n]*\$\{|useState(?:<[^>]*>)?\(\s*'\d{1,2}\/\d{1,2}\/20\d\d|(?:Date|Until|validTo|validFrom|effectiveTo|effectiveFrom)\b[^\n]*'\d{1,2}\/\d{1,2}\/20\d\d/;
assert.match('code: `BG-2026-${n}/MIG`', hardcoded);
assert.match("dueDate: '25/11/2026',", hardcoded);
const offenders: string[] = [];
const walk = (dir: string) => {
  for (const item of readdirSync(dir)) {
    const path = join(dir, item);
    if (path === join('src', 'data')) continue;
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.tsx?$/.test(item) && !/\.test\.ts$/.test(item)) {
      readFileSync(path, 'utf8').split('\n').forEach((line, index) => {
        if (hardcoded.test(line)) offenders.push(`${path}:${index + 1}`);
      });
    }
  }
};
walk('src');
// Ngày mua chưa ghi trên thẻ tài sản cũ: chỉ để hiển thị khi tra serial.
assert.deepEqual(offenders.filter((item) => !item.startsWith('src/utils/serialTraceSafe.ts')), []);

console.log('vietnamYear.test.ts: all assertions passed');

// Giao thừa theo giờ Việt Nam: 00:30 ngày 01/01/2027 là 17:30 ngày 31/12/2026 giờ quốc tế.
{
  const lateEve = new Date('2026-12-31T16:30:00Z');
  const afterMidnight = new Date('2026-12-31T17:30:00Z');
  assert.equal(vietnamIso(lateEve), '2026-12-31');
  assert.equal(vietnamIso(afterMidnight), '2027-01-01');
  assert.match(shipmentCode('NHAP', lateEve.toISOString(), () => 0.5), /^NK-2026-/);
  assert.match(shipmentCode('XUAT', afterMidnight.toISOString(), () => 0.5), /^XK-2027-/, 'mã lô không lùi về năm cũ');
  // Cọc hạn 31/12/2026: sáng 01/01 đã quá hạn, dù giờ quốc tế còn là 31/12.
  const contract = { id: 'ct', depositRequirement: { amountVnd: 100, dueDate: '2026-12-31' } } as unknown as Parameters<typeof depositStatus>[0];
  assert.equal(depositStatus(contract, [], vietnamIso(lateEve)).overdue, false);
  assert.equal(depositStatus(contract, [], vietnamIso(afterMidnight)).overdue, true);
}
