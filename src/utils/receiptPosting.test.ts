import assert from 'node:assert/strict';
import { contractOfReceipt, postsReceiptOnServer, receiptPostingError } from './receiptPosting';

const user = { id: 'u', role: 'DEPT_HEAD' as const, departmentCode: 'PHONG_TAI_CHINH_KE_TOAN' as const, entity: 'ALL' as const, status: 'ACTIVE' as const, financeDuty: 'KE_TOAN_TRUONG' };
assert.equal(postsReceiptOnServer(user), true);
assert.equal(postsReceiptOnServer({ ...user, entity: 'MIG' }), false, 'người có pháp nhân cụ thể giữ đường ghi cũ');
assert.equal(postsReceiptOnServer({ ...user, departmentCode: 'BAN_TONG_GIAM_DOC' }), false);
assert.equal(postsReceiptOnServer({ ...user, role: 'SUPREME_ADMIN' }), false);
assert.equal(postsReceiptOnServer(null), false);

const failure = (code: string, message: string) => Object.assign(new Error(message), { code });
const offline = /Chưa kết nối được dịch vụ xác nhận tiền về/;
assert.match(receiptPostingError(failure('functions/not-found', 'not-found')), offline, 'hàm chưa phát hành');
assert.match(receiptPostingError(failure('functions/internal', 'internal')), offline);
assert.match(receiptPostingError(failure('functions/unavailable', 'x')), offline);
assert.match(receiptPostingError(null), offline);
assert.equal(receiptPostingError(failure('functions/not-found', 'Không tìm thấy hợp đồng của phiếu thu. [404]')), 'Không tìm thấy hợp đồng của phiếu thu.');
assert.equal(receiptPostingError(failure('functions/permission-denied', 'Bạn không phụ trách phiếu thu của MVN.')), 'Bạn không phụ trách phiếu thu của MVN.');
const list = [{ id: 'a', code: 'HD', entity: 'MVN' }, { id: 'b', code: 'HD' }, { id: 'c', code: 'HD2', entity: 'MIG' }, { id: 'd', code: 'HD2', entity: 'MIG' }];
assert.equal(contractOfReceipt(list, { contractId: 'a', contractCode: 'HD2' })?.id, 'a');
assert.equal(contractOfReceipt(list, { contractCode: 'HD', entity: 'MVN' })?.id, 'a');
assert.equal(contractOfReceipt(list, { contractCode: 'HD' })?.id, 'b', 'thiếu pháp nhân là MIG');
assert.equal(contractOfReceipt(list, { contractCode: 'HD2', entity: 'MIG' }), undefined, 'trùng số thì không đoán');
assert.equal(contractOfReceipt(list, { contractId: 'mat', contractCode: 'HD' }), undefined);
assert.equal(contractOfReceipt([{ id: 'x', code: ' HD ', entity: ' ' }], { contractCode: 'HD ', entity: 'MIG' })?.id, 'x', 'khoảng trắng thừa, như máy chủ');
assert.equal(contractOfReceipt([{ id: 'y', code: 'HD  01 /2026', entity: 'MVN' }], { contractCode: ' HD 01 /2026', entity: 'MVN' })?.id, 'y', 'thừa dấu cách ở giữa');
assert.equal(contractOfReceipt([{ id: 'y', code: 'HD 01', entity: 'MVN' }], { contractCode: 'HD 011', entity: 'MVN' }), undefined);
console.log('receiptPosting.test.ts (web) ok');
