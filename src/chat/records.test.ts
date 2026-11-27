import assert from 'node:assert/strict';
import { chartRows, isPermissionError, recordKindLabel, recordRefFrom, recordSummaryFields, validAiBlocks } from './records';
import { tsMillis } from './time';

assert.equal(recordKindLabel('erp_contracts'), 'Hợp đồng');
assert.equal(recordKindLabel('khac'), 'Hồ sơ');

assert.deepEqual(recordRefFrom('erp_contracts', { id: 'c1', code: 'HĐ-01', customerName: 'Công ty A' }), {
  collection: 'erp_contracts',
  id: 'c1',
  label: 'HĐ-01 · Công ty A',
});
assert.deepEqual(recordRefFrom('erp_tasks', { id: 't1' }), { collection: 'erp_tasks', id: 't1', label: 't1' });
assert.equal(recordRefFrom('erp_tasks', {}), null);

assert.equal(isPermissionError({ code: 'permission-denied' }), true);
assert.equal(isPermissionError(new Error('Missing or insufficient permissions.')), true);
assert.equal(isPermissionError(new Error('offline')), false);

const fields = recordSummaryFields({ id: 'x', code: 'A', signToken: 's', ownerUid: 'u', total: 1500000, img: 'data:image/png;base64,..', note: '' });
assert.deepEqual(fields.map(([k]) => k), ['code', 'total']);

const blocks = validAiBlocks([
  { type: 'text', text: 'chào' },
  { type: 'table', columns: ['A'], rows: [[1]] },
  { type: 'chart', chart: 'pie', labels: [], series: [] },
  { type: 'chart', chart: 'bar', title: 'Doanh thu', labels: ['T1', 'T2'], series: [{ name: 'MIG', values: [1, 'x'] }] },
  { type: 'image', path: '' },
  { type: 'record', collection: 'erp_contracts', id: 'c1', label: 'HĐ' },
  null,
  'x',
]);
assert.deepEqual(blocks.map((b) => b.type), ['text', 'table', 'chart', 'record']);
assert.equal(validAiBlocks(undefined).length, 0);

const chart = blocks[2];
if (chart.type === 'chart') {
  const { rows, keys } = chartRows(chart);
  assert.deepEqual(keys, [{ key: 's0', name: 'MIG' }]);
  assert.deepEqual(rows, [{ label: 'T1', s0: 1 }, { label: 'T2', s0: 0 }]);
}

// Đổi giờ không cần Firebase.
assert.equal(tsMillis({ toMillis: () => 5 }), 5);
assert.equal(tsMillis({ seconds: 2, nanoseconds: 5_000_000 }), 2005);
assert.equal(tsMillis(null), null);
assert.equal(tsMillis(new Date(7)), 7);

console.log('chat/records.test: OK');
