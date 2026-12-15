import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAssetQrLabelHtml } from './assetQrLabel';

/**
 * Đúng hai bước lọc trong printHtmlDocument trên main.
 * File printUtils.ts phải còn nguyên các dòng này.
 */
function sharedPrintSanitize(bodyHtml: string): string {
  return bodyHtml
    .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
    .replace(/\bon\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

const printUtils = readFileSync(new URL('./printUtils.ts', import.meta.url), 'utf8');
assert.equal(printUtils.includes('sanitizePrintHtml'), false);
assert.equal(printUtils.includes('QUOTED_TAG'), false);
assert.ok(printUtils.includes(String.raw`<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>`));
assert.ok(printUtils.includes(String.raw`\bon\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)`));

const unclosed = sharedPrintSanitize('<div><img src=x onerror=alert(1) </div>');
assert.equal(unclosed.includes('onerror'), false);
assert.equal(unclosed.includes('alert(1)'), false);

const noscript = sharedPrintSanitize('<noscript><p title="</noscript><img src=x onerror=alert(1)>">');
assert.equal(noscript.includes('onerror'), false);
assert.equal(noscript.includes('alert(1)'), false);

const label = buildAssetQrLabelHtml({
  companyName: 'CÔNG TY <b>',
  entity: '<img src=x onerror=alert(1)>',
  assetCode: 'TS<img src=x onerror=alert(1) ',
  name: '<noscript><p title="</noscript><img src=x onerror=alert(1)>">',
  qrSvg: '<svg id="qr"></svg>'
});
assert.equal(/<img/i.test(label), false);
assert.equal(/<noscript/i.test(label), false);
assert.match(label, /&lt;img src=x onerror=alert\(1\)&gt;/);
assert.match(label, /&lt;noscript&gt;/);
assert.match(label, /CÔNG TY &lt;b&gt;/);
assert.match(label, /<svg id="qr"><\/svg>/);

console.log('printSafety.test.ts ok');
