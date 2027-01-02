import assert from 'node:assert/strict';
import { NO_PERMISSION_TEXT } from './saveErrorText';
import { unhandledSaveText } from './unhandledSave';

const firestore = (operationType: string, error: string) => new Error(JSON.stringify({ error, operationType, path: 'erp_price_policies/p1', authInfo: { email: 'a@b.c' } }));

const denied = unhandledSaveText(firestore('write', 'Missing or insufficient permissions.')) || '';
assert.ok(denied.startsWith('Chưa lưu.') && denied.includes(NO_PERMISSION_TEXT));
assert.ok(!denied.includes('a@b.c') && !denied.includes('erp_price_policies'), 'không lộ email, đường dẫn dữ liệu');
assert.match(unhandledSaveText(firestore('update', 'lỗi lạ')) || '', /Chưa lưu được/);
assert.equal(unhandledSaveText(firestore('list', 'Missing or insufficient permissions.')), null, 'lỗi đọc danh sách không báo là chưa lưu');
assert.match(unhandledSaveText(Object.assign(new Error('x'), { code: 'permission-denied' })) || '', /^Chưa lưu/);
assert.equal(unhandledSaveText(new Error('Giá thành BOM không được âm.')), 'Giá thành BOM không được âm.');
assert.equal(unhandledSaveText(new Error('ResizeObserver loop limit exceeded')), null);
assert.equal(unhandledSaveText('chuỗi'), null);
assert.equal(unhandledSaveText(undefined), null);
console.log('unhandledSave.test OK');
