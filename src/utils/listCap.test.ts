/** Chạy: tsx src/utils/listCap.test.ts */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONTEXT_LIST_CAP, STOCK_LIST_CAP, cappedLists, listCapWarning } from './listCap';

assert.equal(listCapWarning([{ label: 'Sổ chứng từ kế toán', count: 499 }], CONTEXT_LIST_CAP), '');
assert.deepEqual(cappedLists([{ label: 'A', count: 500 }, { label: 'B', count: 12 }, { label: 'C', count: 731 }], 500), ['A', 'C']);
const text = listCapWarning([{ label: 'Sổ chứng từ kế toán', count: 500 }, { label: 'Sổ phiếu thu', count: 3 }], CONTEXT_LIST_CAP);
assert.match(text, /^Sổ chứng từ kế toán đã chạm mức 500 dòng/);
assert.ok(!text.includes('Sổ phiếu thu'));
assert.match(listCapWarning([{ label: 'Thẻ kho', count: 1000 }], STOCK_LIST_CAP), /1\.000 dòng/);

// Hai mức phải khớp nơi tải dữ liệu thật.
const context = readFileSync(new URL('../context/ERPContext.tsx', import.meta.url), 'utf8');
assert.match(context, /\n\s+\},\n\s+500,\n\s+\(\) => onStatus\?\.\('error'\),/, 'syncCollection vẫn tải 500 dòng');
const stockApi = readFileSync(new URL('../lib/stockApi.ts', import.meta.url), 'utf8');
assert.match(stockApi, /STOCK_LIST_CAP,\n\s+\(\) => \{\n\s+setFailed\(true\)/, 'useStockDocs tải theo STOCK_LIST_CAP');
const firebase = readFileSync(new URL('../lib/firebase.ts', import.meta.url), 'utf8');
assert.match(firebase, /limit\(Math\.min\(maxItems, 1000\)\)/);

console.log('listCap: ok');
