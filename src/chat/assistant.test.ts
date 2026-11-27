import assert from 'node:assert/strict';
import { assistantQuestion, isAssistantMention } from './assistant';
import { cleanCallableMessage } from './callableError';

assert.equal(isAssistantMention('@TroLyMIG doanh thu tháng 11?'), true);
assert.equal(isAssistantMention('  @trolymig công nợ'), true, 'không phân biệt hoa thường, cho phép khoảng trắng đầu');
assert.equal(isAssistantMention('@TroLyMIG'), true);
assert.equal(isAssistantMention('@TroLyMIG2 hỏi'), false, 'tên khác');
assert.equal(isAssistantMention('Hỏi @TroLyMIG giúp'), false, 'chỉ khi tin bắt đầu bằng @TroLyMIG');
assert.equal(isAssistantMention(''), false);
assert.equal(isAssistantMention(undefined), false);
assert.equal(assistantQuestion('@TroLyMIG, công nợ quá hạn?'), 'công nợ quá hạn?');

// Lỗi callable: bỏ đuôi mã HTTP mà Firebase SDK thêm vào.
assert.equal(cleanCallableMessage('Trợ lý MIG đang bận. Thử lại sau ít phút. [503]'), 'Trợ lý MIG đang bận. Thử lại sau ít phút.');
assert.equal(cleanCallableMessage('Không gửi được tệp (exe, bat...). [400]'), 'Không gửi được tệp (exe, bat...).');
assert.equal(cleanCallableMessage('Mã [12] giữ nguyên'), 'Mã [12] giữ nguyên');
assert.equal(cleanCallableMessage(undefined), '');

console.log('chat assistant mention: ok');
