import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MAX_SUPPORT_DOCUMENT_BYTES,
  SUPPORT_DOCUMENT_TYPES,
  likelyInline,
  opensInline,
  supportDocumentType,
  supportDownloadName,
  supportFileSizeIssue,
} from './documentFiles';
import { MAX_SUPPORT_DOCUMENT_BYTES as SERVER_MAX, SUPPORT_DOCUMENT_TYPES as SERVER_TYPES } from '../../functions/src/uploadGrant';

// Màn hình, hàm máy chủ và storage.rules phải cùng một danh sách.
assert.deepEqual({ ...SERVER_TYPES }, SUPPORT_DOCUMENT_TYPES);
assert.equal(SERVER_MAX, MAX_SUPPORT_DOCUMENT_BYTES);
const rules = readFileSync('storage.rules', 'utf8');
for (const [ext, type] of Object.entries(SUPPORT_DOCUMENT_TYPES)) {
  assert.ok(rules.includes(`(fileId.matches('.*[.]${ext}$') && contentType == '${type}')`), ext);
}
assert.ok(rules.includes(`request.resource.size <= ${MAX_SUPPORT_DOCUMENT_BYTES}`));

assert.equal(supportDocumentType('Sổ lao động.XLSX'), SUPPORT_DOCUMENT_TYPES.xlsx);
assert.equal(supportDocumentType('so.xlsm'), null);
assert.equal(supportDocumentType('constructor'), null);

assert.equal(supportFileSizeIssue({ name: 'so.xlsx', size: MAX_SUPPORT_DOCUMENT_BYTES }), null);
assert.match(supportFileSizeIssue({ name: 'so.xlsx', size: MAX_SUPPORT_DOCUMENT_BYTES + 1 }) || '', /20 MB/);
assert.equal(supportFileSizeIssue({ name: 'quay.mp4', size: MAX_SUPPORT_DOCUMENT_BYTES + 1 }), null);
assert.match(supportFileSizeIssue({ name: 'quay.mp4', size: 100 * 1024 * 1024 }) || '', /100 MB/);
assert.match(supportFileSizeIssue({ name: 'so.xlsx', size: 0 }) || '', /trống/);

assert.equal(opensInline('image/png'), true);
assert.equal(opensInline('video/mp4; codecs=avc1'), true);
for (const type of [...Object.values(SUPPORT_DOCUMENT_TYPES), 'text/html', 'image/svg+xml', 'application/octet-stream', '']) {
  assert.equal(opensInline(type), false, type);
}

// Phiếu cũ lưu loại trống, image/jpg, video/mov: ảnh và video vẫn mở xem, tài liệu vẫn tải về.
assert.equal(likelyInline('', 'mig-support/GY-1/u/abc12345-anh.heic'), true);
assert.equal(likelyInline('image/jpg', 'mig-support/GY-1/u/abc12345-anh.jpg'), true);
assert.equal(likelyInline('video/mov', 'mig-support/GY-1/u/abc12345-quay.mov'), true);
assert.equal(likelyInline('image/png', 'mig-support/GY-1/u/abc12345-so.xlsx'), false);
assert.equal(likelyInline('', 'mig-support/GY-1/u/abc12345-la'), false);

const stored = 'mig-support/GY-0005/uid-1/abc12345-S_lao_ng.xlsx';
assert.equal(supportDownloadName('Sổ lao động 2026.xlsx', stored), 'Sổ lao động 2026.xlsx');
assert.equal(supportDownloadName('Sổ lao động 2026.XLSX', stored), 'Sổ lao động 2026.XLSX');
assert.equal(supportDownloadName('cai-dat.exe', stored), 'cai-dat.exe.xlsx');
assert.equal(supportDownloadName('../a/b.xlsx', stored), '.._a_b.xlsx');
assert.equal(supportDownloadName('', stored), 'tep-dinh-kem.xlsx');

console.log('documentFiles.test.ts: all assertions passed');
