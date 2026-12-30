import assert from 'node:assert/strict';
import {
  defaultQuoteType,
  isQuoteType,
  quotePrintTitle,
  quoteTypeLabel,
  readQuoteType
} from './quoteType';

assert.equal(isQuoteType('KY_THUAT'), true);
assert.equal(isQuoteType('GIA_CONG'), true);
assert.equal(isQuoteType('FTK'), true);
assert.equal(isQuoteType('TECHNICAL'), false);
assert.equal(isQuoteType(''), false);
assert.equal(isQuoteType(undefined), false);

// Bản ghi cũ không có loại: vẫn đọc được là báo giá kỹ thuật.
assert.equal(readQuoteType(undefined), 'KY_THUAT');
assert.equal(readQuoteType(''), 'KY_THUAT');
assert.equal(readQuoteType('LA'), 'KY_THUAT');
assert.equal(quoteTypeLabel(undefined), 'Báo giá kỹ thuật');
assert.equal(quoteTypeLabel('GIA_CONG'), 'Báo giá gia công');
assert.equal(quoteTypeLabel('FTK'), 'Báo giá FTK');

assert.equal(defaultQuoteType('GIA_CONG_MOI'), 'GIA_CONG');
assert.equal(defaultQuoteType('GIA_CONG_CU'), 'GIA_CONG');
assert.equal(defaultQuoteType('SAN_PHAM_MOI'), 'KY_THUAT');
assert.equal(defaultQuoteType(undefined), 'KY_THUAT');

assert.equal(quotePrintTitle(undefined), 'BẢNG BÁO GIÁ KỸ THUẬT & THƯƠNG MẠI');
assert.equal(quotePrintTitle('GIA_CONG'), 'BẢNG BÁO GIÁ GIA CÔNG');
assert.equal(quotePrintTitle('FTK'), 'BẢNG BÁO GIÁ FTK');

console.log('quoteType.test.ts: ok');
