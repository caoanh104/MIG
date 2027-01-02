import assert from 'node:assert/strict';
import { handoverCodeFor, nextTechnicalCode } from './technicalAsset';
import { closeStockLines, mergeStocktake, movementFrom, parseVnd, seedStockLines, stockDepartmentNames, type OfficeDoc, type StockResult } from './officeAssets';

assert.equal(nextTechnicalCode('MIG', []), 'MIG-AST-RD-001');
assert.equal(nextTechnicalCode('MIG', ['MIG-AST-RD-001', 'MIG-AST-RD-0012', 'MVN-AST-RD-090', 'MIG-VP-0400', 'MIG-AST-RD-CU']), 'MIG-AST-RD-013');
assert.equal(nextTechnicalCode('MVN', ['MIG-AST-RD-001', 'MVN-AST-RD-090']), 'MVN-AST-RD-091');
// Trước đây hai tài sản bàn giao lần đầu đều là BBBG-TS-2027-01.
assert.notEqual(handoverCodeFor('MIG-AST-RD-001', 0), handoverCodeFor('MIG-AST-RD-002', 0));
assert.equal(handoverCodeFor('MIG-AST-RD-001', 1), 'BBBG-MIG-AST-RD-001-02');

// Kiểm kê theo phòng: thẻ cũ "Phòng hành chính nhân sự" và thẻ mới "Văn phòng" là một phòng.
const card = (id: string, department: string) => ({ id, assetCode: id, name: id, entity: 'MIG', category: 'Nội thất', department });
const cards = [card('A', 'Phòng hành chính nhân sự'), card('B', 'Văn phòng'), card('C', 'Phòng kinh doanh')];
for (const name of ['Văn phòng', 'Phòng hành chính nhân sự']) {
  assert.deepEqual(seedStockLines(cards, 'MIG', name).lines.map((l) => l.assetCode), ['A', 'B']);
}
assert.deepEqual(seedStockLines(cards, 'MIG', 'phòng kinh doanh').lines.map((l) => l.assetCode), ['C']);
assert.equal(seedStockLines(cards, 'MIG', '').lines.length, 3);
assert.deepEqual(stockDepartmentNames(['Phòng hành chính nhân sự', 'Văn phòng', 'Phòng kinh doanh', undefined, '']), ['Văn phòng', 'Phòng kinh doanh']);

// Biên bản điều chuyển: bên giao là người đang giữ; cấp phát: người hành chính kèm phòng của họ.
const held = { holderName: 'Người giữ', holderDept: 'Phòng kinh doanh', department: 'Phòng kinh doanh' };
assert.deepEqual(movementFrom(held, 'DIEU_CHUYEN', 'Nhân sự HC', 'Văn phòng'), { fromPerson: 'Người giữ', fromDepartment: 'Phòng kinh doanh' });
assert.deepEqual(movementFrom(held, 'CAP_PHAT', 'Nhân sự HC', 'Văn phòng'), { fromPerson: 'Nhân sự HC', fromDepartment: 'Văn phòng' });

// Chi phí gõ kiểu Việt Nam không được thành 0.
assert.equal(parseVnd('1.500.000'), 1_500_000);
assert.equal(parseVnd('1,500,000 đ'), 1_500_000);
assert.equal(parseVnd('250000'), 250_000);
assert.equal(parseVnd(''), 0);
assert.equal(parseVnd('1.5'), null);
assert.equal(parseVnd('một triệu'), null);

// Hai người cùng kiểm kê: người kia vừa tick B, mình tick A thì giữ cả hai; mình chốt thì B vẫn "đủ", chỉ C thành thiếu.
const sheet = (a: StockResult, b: StockResult, c: StockResult, extra: Partial<OfficeDoc> = {}) => ({
  status: 'OPEN', rev: 1, lines: [['A', a], ['B', b], ['C', c]].map(([code, result]) => ({ assetId: code, assetCode: code, name: code, result, note: '' })), ...extra
}) as unknown as OfficeDoc;
const results = (d: OfficeDoc) => (d.lines || []).map((l) => l.result);
const opened = sheet('CHUA', 'CHUA', 'CHUA');
const theirs = sheet('CHUA', 'DU', 'CHUA', { rev: 4 });
const both = mergeStocktake(opened, sheet('DU', 'CHUA', 'CHUA'), theirs);
assert.deepEqual([results(both), both.rev], [['DU', 'DU', 'CHUA'], 5]);
const closing = { ...opened, status: 'CLOSED', lines: closeStockLines(sheet('DU', 'CHUA', 'CHUA').lines || []) };
assert.deepEqual(results(mergeStocktake(opened, closing, theirs)), ['DU', 'DU', 'THIEU']);

console.log('technicalAsset.test.ts: passed');
