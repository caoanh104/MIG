import assert from 'node:assert/strict';
import { assistantQuestion, isAssistantMention } from './assistant';

assert.equal(isAssistantMention('@TroLyMIG doanh thu tháng 11?'), true);
assert.equal(isAssistantMention('  @trolymig công nợ'), true, 'không phân biệt hoa thường, cho phép khoảng trắng đầu');
assert.equal(isAssistantMention('@TroLyMIG'), true);
assert.equal(isAssistantMention('@TroLyMIG2 hỏi'), false, 'tên khác');
assert.equal(isAssistantMention('Hỏi @TroLyMIG giúp'), false, 'chỉ khi tin bắt đầu bằng @TroLyMIG');
assert.equal(isAssistantMention(''), false);
assert.equal(isAssistantMention(undefined), false);
assert.equal(assistantQuestion('@TroLyMIG, công nợ quá hạn?'), 'công nợ quá hạn?');

console.log('chat assistant mention: ok');
