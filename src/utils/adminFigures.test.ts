import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { contractSerialRows, isOpenWarrantyTicket, serialExportRows } from './adminFigures';
import { buildExportRows } from './subsystemExport';

// Phiếu có bước xử lý thì tính theo bước, phiếu cũ thì theo trạng thái.
assert.equal(isOpenWarrantyTicket({ step: 'PROCESSING', status: 'RESOLVED' }), true);
assert.equal(isOpenWarrantyTicket({ step: 'DELIVERED', status: 'IN_PROGRESS' }), false);
assert.equal(isOpenWarrantyTicket({ status: 'CLOSED' }), false);
assert.equal(isOpenWarrantyTicket({ step: 'PROCESSING', status: 'CLOSED' }), false);
assert.equal(isOpenWarrantyTicket({ step: 'COMPLETED' }), true, 'sửa xong chưa trả khách vẫn còn việc');
assert.equal(isOpenWarrantyTicket({}), true);

const contract = {
  code: '12/2026/HĐKT/MIG-ABC',
  partnerName: 'Công ty ABC',
  warrantyMonths: 24,
  acceptances: [{ code: 'BBNT-01/2026/MIG', date: '31/12/2026', items: [{ name: 'Thiết bị A', serialRange: 'SN-001 → SN-002' }] }, { code: 'BBNT cũ thiếu hàng' }]
} as unknown as Parameters<typeof contractSerialRows>[0][number];
const serials = contractSerialRows([contract, { ...contract, acceptances: undefined } as unknown as typeof contract]);
assert.deepEqual(serials.map((r) => r.serialNumber), ['SN-001', 'SN-002']);
assert.equal(serials[0].warrantyExpireDate, '31/12/2028');
assert.deepEqual(contractSerialRows([]), [], 'chưa có biên bản thì không có serial nào, không lấy serial mẫu');

// Tệp Excel: tên cột và trạng thái tiếng Việt, bỏ mã nội bộ, cột chưa có tên vẫn còn và đứng sau.
const sheet = buildExportRows([
  { title: 'Serial đã bàn giao', items: serialExportRows(serials) },
  { title: 'Hợp đồng', items: [{ id: 'ct-1', quoteId: 'q', lạ: 'x', truongMoi: 5, code: 'A', partnerTaxId: '0100', partnerName: 'ABC', paidAmount: 10, status: 'active', updatedAt: 'x', createdByUid: 'u' }] }
]);
assert.deepEqual(sheet[1], ['Số serial', 'Sản phẩm', 'Biên bản bàn giao', 'Số hợp đồng', 'Khách hàng', 'Hạn bảo hành']);
assert.deepEqual(sheet[6], ['lạ', 'Mã', 'Mã số thuế', 'Khách hàng, đối tác', 'Đã thu (đồng)', 'Trạng thái', 'truongMoi']);
assert.deepEqual(sheet[7], ['x', 'A', '0100', 'ABC', 10, 'Đang thực hiện', 5]);

// Dữ liệu mẫu nghiệp vụ chỉ đi qua src/data/visibleSeeds.ts (rỗng trên hệ thống thật).
const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});
const offenders = walk('src')
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) && !path.startsWith(join('src', 'data')))
  .filter((path) => /data\/(erpSeedData|salesLifecycleSeedData)'|INITIAL_(LOGIN_LOGS|CMS_POSTS)[^;]*data\/rbacSeedData'/.test(readFileSync(path, 'utf8')));
assert.deepEqual(offenders, [], 'màn hình phải lấy dữ liệu mẫu qua src/data/visibleSeeds.ts');
assert.ok(readFileSync('src/data/visibleSeeds.ts', 'utf8').includes("VITE_USE_FIREBASE_EMULATOR === 'true'"));
console.log('adminFigures.test OK');
