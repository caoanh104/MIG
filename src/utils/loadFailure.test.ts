import assert from 'node:assert/strict';
import { DATA_FAILURE_TEXT, failureExplanation, isLoadFailure } from './loadFailure';

// Thông báo thật của các trình duyệt khi tệp của bản cũ không còn trên máy chủ.
assert.equal(
  isLoadFailure(new TypeError('Failed to fetch dynamically imported module: https://x/assets/StockModule-abc.js')),
  true
);
assert.equal(isLoadFailure(new TypeError('error loading dynamically imported module: https://x/a.js')), true);
assert.equal(isLoadFailure(new TypeError('Importing a module script failed.')), true);
assert.equal(isLoadFailure(new Error('Unable to preload CSS for /assets/index-1.css')), true);
assert.equal(
  isLoadFailure(new TypeError('Failed to load module script: Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html".')),
  true
);

// Lỗi dữ liệu thường gặp không bị nhận nhầm.
assert.equal(isLoadFailure(new TypeError("Cannot read properties of undefined (reading 'map')")), false);
assert.equal(isLoadFailure(new TypeError('Failed to fetch')), false, 'lỗi gọi mạng thường không phải lỗi tải phân hệ');
assert.equal(isLoadFailure(null), false);
assert.equal(isLoadFailure(undefined), false);

assert.equal(failureExplanation(false, true), DATA_FAILURE_TEXT);
assert.match(failureExplanation(true, true), /bản mới/);
assert.match(failureExplanation(true, false), /mất kết nối mạng/);

console.log('loadFailure.test OK');
