import assert from 'node:assert/strict';
import {
  canUseLeadFiles,
  decideSupplierQuoteGrant,
  MISSING_LEAD,
  SUPPLIER_QUOTE_TTL_MS,
  supplierQuotePath,
  toSupplierQuoteLead,
  type SupplierQuoteActor,
  type SupplierQuoteGrantInput,
} from './supplierQuoteFiles';

const staff = (over: Partial<SupplierQuoteActor> = {}): SupplierQuoteActor => ({
  accountKind: 'STAFF', status: 'ACTIVE', role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH',
  entity: 'MIG', passwordResetRequired: false, ...over,
});

const lead = toSupplierQuoteLead({
  entity: 'MIG',
  inputQuotes: [
    { id: 'iq1', file: { path: 'squote/MIG/lead-1/abcdefgh12-bao-gia.pdf' } },
    { id: 'iq2', file: null },
    'rac',
  ],
});

const base = (over: Partial<SupplierQuoteGrantInput> = {}): SupplierQuoteGrantInput => ({
  uid: 'u1', emailVerified: true, lockedClaim: false, actor: staff(), mode: 'upload', leadId: 'lead-1',
  nonce: 'abcdefgh12', name: 'Báo giá NCC.pdf', size: 1000, contentType: 'application/pdf',
  path: '', lead, nowMs: 1000, ...over,
});

assert.deepEqual(lead.filePaths, ['squote/MIG/lead-1/abcdefgh12-bao-gia.pdf'], 'chỉ lấy đường dẫn tệp hợp lệ');
assert.equal(toSupplierQuoteLead(undefined).exists, false);
assert.equal(toSupplierQuoteLead({}).entity, 'MIG', 'cơ hội thiếu pháp nhân coi là MIG');

// Ai được dùng
assert.equal(canUseLeadFiles(staff(), 'MIG'), true);
assert.equal(canUseLeadFiles(staff({ entity: 'MVN' }), 'MIG'), false, 'khác pháp nhân');
assert.equal(canUseLeadFiles(staff({ entity: 'ALL' }), 'MSG'), true);
assert.equal(canUseLeadFiles(staff({ entity: 'MVN', departmentCode: 'BAN_TONG_GIAM_DOC' }), 'MIG'), true, 'Ban TGĐ mọi pháp nhân');
assert.equal(canUseLeadFiles(staff({ accountKind: 'CUSTOMER' }), 'MIG'), false, 'khách hàng không dùng');
assert.equal(canUseLeadFiles(staff({ status: 'LOCKED' }), 'MIG'), false);
assert.equal(canUseLeadFiles(staff({ passwordResetRequired: true }), 'MIG'), false);

// Tải lên
const up = decideSupplierQuoteGrant(base());
assert.equal(up.ok, true);
if (up.ok && up.mode === 'upload') {
  assert.equal(up.path, supplierQuotePath('MIG', 'lead-1', 'abcdefgh12', 'Báo giá NCC.pdf'));
  assert.ok(up.path.startsWith('squote/MIG/lead-1/abcdefgh12-'));
  assert.equal(up.expiresAt, 1000 + SUPPLIER_QUOTE_TTL_MS);
}
assert.equal(decideSupplierQuoteGrant(base({ uid: '' })).ok, false);
assert.equal(decideSupplierQuoteGrant(base({ emailVerified: false })).ok, false);
assert.equal(decideSupplierQuoteGrant(base({ lockedClaim: true })).ok, false);
assert.equal(decideSupplierQuoteGrant(base({ actor: null })).ok, false, 'không có hồ sơ nhân sự');
assert.equal(decideSupplierQuoteGrant(base({ lead: MISSING_LEAD })).ok, false, 'cơ hội không tồn tại');
assert.equal(decideSupplierQuoteGrant(base({ leadId: '../x' })).ok, false, 'mã cơ hội lạ');
assert.equal(decideSupplierQuoteGrant(base({ actor: staff({ entity: 'MSG' }) })).ok, false, 'khác pháp nhân không tải lên');
assert.equal(decideSupplierQuoteGrant(base({ nonce: 'A/B' })).ok, false, 'nonce lạ');
assert.equal(decideSupplierQuoteGrant(base({ name: 'virus.exe', contentType: 'application/octet-stream' })).ok, false, 'tệp chạy được');
assert.equal(decideSupplierQuoteGrant(base({ name: 'x.html', contentType: 'text/html' })).ok, false, 'trang web');
assert.equal(decideSupplierQuoteGrant(base({ size: 0 })).ok, false, 'tệp rỗng');
assert.equal(decideSupplierQuoteGrant(base({ size: 21 * 1024 * 1024 })).ok, false, 'quá 20 MB');
assert.equal(decideSupplierQuoteGrant(base({ mode: '' })).ok, false);

// Mở tệp
const down = decideSupplierQuoteGrant(base({ mode: 'download', path: 'squote/MIG/lead-1/abcdefgh12-bao-gia.pdf' }));
assert.equal(down.ok, true);
if (down.ok && down.mode === 'download') assert.equal(down.name, 'bao-gia.pdf');
assert.equal(
  decideSupplierQuoteGrant(base({ mode: 'download', path: 'squote/MIG/lead-2/abcdefgh12-bao-gia.pdf' })).ok,
  false,
  'không mở tệp của cơ hội khác'
);
assert.equal(
  decideSupplierQuoteGrant(base({ mode: 'download', path: 'squote/MIG/lead-1/zzzzzzzz12-khac.pdf' })).ok,
  false,
  'không mở tệp không còn gắn trên cơ hội'
);
assert.equal(
  decideSupplierQuoteGrant(base({ mode: 'download', path: 'library/MIG/lib-1/v1-a.pdf' })).ok,
  false,
  'không mở đường dẫn ngoài squote'
);
assert.equal(
  decideSupplierQuoteGrant(base({ mode: 'download', actor: staff({ entity: 'MVN' }), path: 'squote/MIG/lead-1/abcdefgh12-bao-gia.pdf' })).ok,
  false,
  'khác pháp nhân không mở'
);

console.log('supplierQuoteFiles.test.ts: ok');
