import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectPendingApprovals } from './pendingApprovals';
import { INITIAL_ASSETS } from '../data/erpSeedData';

const pending = selectPendingApprovals([
  { id: 'a', status: 'Chờ phê duyệt' as const },
  { id: 'b', status: 'Đã phê duyệt' as const },
  { id: 'c', status: 'Từ chối' as const },
]);
assert.deepEqual(pending.map((item) => item.id), ['a']);
assert.deepEqual(selectPendingApprovals([]), []);

// Trang tổng quan phải đọc tờ trình thật, không quay lại danh sách mẫu trong bộ nhớ.
const overview = readFileSync(new URL('../components/erp/ExecutiveOverview360.tsx', import.meta.url), 'utf8');
assert.ok(overview.includes('selectPendingApprovals(approvals)'));
assert.ok(!overview.includes('onApprove('));
assert.ok(!overview.includes('onReject('));

// Tài sản mẫu không gắn tên các tài khoản mẫu đã khóa.
const lockedSampleNames = ['Nguyễn Văn Hải', 'Trần Đức Minh', 'Vũ Thị Hương', 'Lê Quang Hùng'];
const assetText = JSON.stringify(INITIAL_ASSETS);
for (const name of lockedSampleNames) {
  assert.ok(!assetText.includes(name), `Tài sản mẫu còn tên ${name}`);
}

console.log('pendingApprovals.test: OK');
