import assert from 'node:assert/strict';
import {
  buildSupportStoragePath,
  isLegacySupportPath,
  mergeSupportAttachments,
  orphanSupportPaths,
  supportFileLeaf,
  unthreadedTicketAttachments,
  visibleMessageAttachments,
} from './attachmentAccess';
import { GRANT_SERVICE_MISSING, messageForGrantError } from './uploadGrantClient';
import type { SupportAttachment } from './model';

const file = (storagePath: string, name = 'a.png'): SupportAttachment => ({
  id: 'file12345678',
  name,
  contentType: 'image/png',
  size: 12,
  storagePath,
});

assert.equal(
  buildSupportStoragePath('GY-0042', 'uid-1', 'abc12345', 'Ảnh màn hình.png'),
  'mig-support/GY-0042/uid-1/abc12345-_nh_m_n_h_nh.png'
);
assert.throws(() => buildSupportStoragePath('GY-12', 'uid-1', 'abc12345', 'a.png'), /không hợp lệ/);
assert.throws(() => buildSupportStoragePath('GY-0042', 'uid/1', 'abc12345', 'a.png'), /không hợp lệ/);

const ticket = {
  id: 'GY-0042',
  attachments: [file('mig-support/GY-0042/uid-1/abc12345-a.png')],
};
assert.deepEqual(
  visibleMessageAttachments(ticket, [
    file('mig-support/GY-0042/uid-1/abc12345-a.png', 'linked.png'),
    file('mig-support/GY-0042/uid-1/orphanfile1-x.png', 'orphan.png'),
    file('mig-support/GY-0042/legacyfile1', 'old.png'),
    file('mig-support/GY-9999/legacyfile1', 'other.png'),
  ]).map((item) => item.name),
  ['linked.png', 'old.png']
);
assert.equal(isLegacySupportPath('mig-support/GY-0042/uid-1/abc12345-a.png', 'GY-0042'), false);

const unthreaded = unthreadedTicketAttachments(
  { id: 'GY-0042', attachments: [file('mig-support/GY-0042/uid-1/onlyonticket1'), file('mig-support/GY-0042/legacyfile1', 'old.png')] },
  [{ attachments: [file('mig-support/GY-0042/legacyfile1', 'old.png')] }]
);
assert.deepEqual(unthreaded.map((item) => item.storagePath), ['mig-support/GY-0042/uid-1/onlyonticket1']);

const merged = mergeSupportAttachments(
  [file('mig-support/GY-0042/uid-1/firstfile1')],
  [file('mig-support/GY-0042/uid-1/firstfile1'), file('mig-support/GY-0042/uid-1/secondfile')]
);
assert.equal(merged.length, 2);
assert.throws(() => mergeSupportAttachments([file('mig-support/GY-0042/uid-1/firstfile1')], [file('mig-support/GY-0042/uid-1/secondfil2')], 1), /40 tệp|tối đa/);

assert.deepEqual(
  orphanSupportPaths(
    ['mig-support/GY-0042/uid-1/keptfile1', 'mig-support/GY-9999/uid-1/orphanfile', 'other/app.txt'],
    ['mig-support/GY-0042/uid-1/keptfile1']
  ),
  ['mig-support/GY-9999/uid-1/orphanfile']
);

assert.equal(messageForGrantError('functions/not-found', 'not found'), GRANT_SERVICE_MISSING);
assert.equal(messageForGrantError('functions/unavailable', ''), GRANT_SERVICE_MISSING);
assert.equal(messageForGrantError('functions/permission-denied', 'Email chưa được xác minh.'), 'Email chưa được xác minh.');
assert.match(messageForGrantError('functions/internal', 'internal'), /thử lại/);

const longName = `Sổ lao động ${'phòng hành chính nhân sự '.repeat(6)}.XLSX`;
const longLeaf = supportFileLeaf('a'.repeat(32), longName);
assert.match(longLeaf, /\.xlsx$/);
assert.ok(longLeaf.length <= 160);
assert.match(buildSupportStoragePath('GY-0005', 'uid-1', 'a'.repeat(32), longName), /\.xlsx$/);

console.log('attachmentAccess.test.ts: passed');
