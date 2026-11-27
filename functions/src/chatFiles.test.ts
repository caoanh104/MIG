import assert from 'node:assert/strict';
import {
  CHAT_FILE_TTL_MS,
  CHAT_MAX_FILE_BYTES,
  chatFileIssue,
  chatFileLeaf,
  decideChatFileGrant,
  dispositionFor,
  extensionOf,
  normalizeContentType,
  parseChatFilePath,
  sanitizeFileName,
  type ChatFileGrantInput,
} from './chatFiles';

const NOW = 1_800_000_000_000;
const MSG = 'AbCdEf123456';

function input(overrides: Partial<ChatFileGrantInput> = {}): ChatFileGrantInput {
  return {
    signedIn: true,
    uid: 'u1',
    emailVerified: true,
    lockedClaim: false,
    actor: { accountKind: 'STAFF', status: 'ACTIVE', role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', passwordResetRequired: false },
    mode: 'upload',
    roomId: 'dept_PHONG_KINH_DOANH',
    messageId: MSG,
    name: 'Báo giá tháng 11.pdf',
    size: 1024,
    contentType: 'application/pdf',
    path: '',
    nonce: 'a1b2c3d4e5',
    room: { exists: true, type: 'DEPT', memberUids: ['u1', 'u2'] },
    message: { exists: false, senderUid: '', recalled: false, attachmentPaths: [] },
    nowMs: NOW,
    ...overrides,
  };
}

function code(decision: ReturnType<typeof decideChatFileGrant>): string {
  return decision.ok ? 'ok' : decision.code;
}

// Tên tệp
{
  assert.equal(sanitizeFileName('Báo giá tháng 11.pdf'), 'Bao-gia-thang-11.pdf');
  assert.equal(sanitizeFileName('Đơn hàng ĐỢT 2.XLSX'), 'Don-hang-DOT-2.xlsx');
  assert.equal(sanitizeFileName('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeFileName('C:\\x\\ảnh.png'), 'anh.png');
  assert.equal(sanitizeFileName('....png'), 'tep.png');
  assert.equal(sanitizeFileName('不明.txt'), 'tep.txt');
  assert.ok(sanitizeFileName('a'.repeat(300) + '.docx').length <= 120);
  assert.ok(sanitizeFileName('a'.repeat(300) + '.docx').endsWith('.docx'));
  assert.equal(extensionOf('a.tar.GZ'), 'gz');
  assert.equal(extensionOf('.bashrc'), '');
  const leaf = chatFileLeaf('a1b2c3d4e5', 'x'.repeat(300) + '.pdf');
  assert.ok(leaf.length <= 120 && leaf.startsWith('a1b2c3d4e5-') && leaf.endsWith('.pdf'));
}

// Đường dẫn
{
  assert.deepEqual(parseChatFilePath(`chat/company/${MSG}/abc-x.pdf`), { roomId: 'company', messageId: MSG, leaf: 'abc-x.pdf' });
  assert.equal(parseChatFilePath(`chat/company/${MSG}/a/b.pdf`), null);
  assert.equal(parseChatFilePath(`mig-support/company/${MSG}/x.pdf`), null);
  assert.equal(parseChatFilePath(`chat/company/${MSG}/..`), null);
  assert.equal(parseChatFilePath(`chat/company/${MSG}/a..b`), null);
  assert.equal(parseChatFilePath(`chat/com pany/${MSG}/x.pdf`), null);
}

// Loại tệp
{
  assert.equal(normalizeContentType('Application/PDF; charset=x'), 'application/pdf');
  assert.equal(normalizeContentType(''), 'application/octet-stream');
  assert.equal(chatFileIssue('a.pdf', 10, 'application/pdf'), null);
  assert.equal(chatFileIssue('a.zip', 10, 'application/zip'), null);
  assert.equal(chatFileIssue('a.docx', CHAT_MAX_FILE_BYTES, 'application/octet-stream'), null);
  assert.match(chatFileIssue('a.pdf', CHAT_MAX_FILE_BYTES + 1, 'application/pdf') || '', /25 MB/);
  assert.match(chatFileIssue('a.pdf', 0, 'application/pdf') || '', /trống/);
  for (const name of ['setup.exe', 'run.BAT', 'x.cmd', 'a.js', 'page.html', 'p.HTM', 'icon.svg', 'x.ps1', 'x.vbs', 'x.msi', 'x.jar', 'x.sh', 'x.apk', 'macro.xlsm', 'x.lnk', 'x.hta', 'x.scr']) {
    assert.ok(chatFileIssue(name, 10, 'application/octet-stream'), `phải chặn ${name}`);
  }
  for (const type of ['text/html', 'application/javascript', 'text/javascript', 'image/svg+xml', 'application/x-msdownload', 'application/xhtml+xml']) {
    assert.ok(chatFileIssue('anh.png', 10, type), `phải chặn ${type}`);
  }
  assert.ok(chatFileIssue('a.pdf', 10, 'not a type'));
}

// Content-Disposition
{
  assert.match(dispositionFor('image/png', 'Ảnh.png'), /^inline; filename="Anh.png"; filename\*=UTF-8''%E1%BA%A2nh.png$/);
  assert.match(dispositionFor('application/zip', 'a.zip'), /^attachment;/);
  assert.match(dispositionFor('application/pdf', 'a"b.pdf'), /^inline; filename="a-b.pdf"/);
}

// Tải lên: thành viên phòng ban
{
  const ok = decideChatFileGrant(input());
  assert.equal(code(ok), 'ok');
  assert.ok(ok.ok && ok.mode === 'upload');
  if (ok.ok && ok.mode === 'upload') {
    assert.equal(ok.path, `chat/dept_PHONG_KINH_DOANH/${MSG}/a1b2c3d4e5-Bao-gia-thang-11.pdf`);
    assert.equal(ok.contentType, 'application/pdf');
    assert.equal(ok.size, 1024);
    assert.equal(ok.expiresAt, NOW + CHAT_FILE_TTL_MS);
  }
  assert.equal(code(decideChatFileGrant(input({ uid: 'u9' }))), 'permission-denied');
  assert.equal(code(decideChatFileGrant(input({ nonce: '' }))), 'invalid-argument');
  assert.equal(code(decideChatFileGrant(input({ name: 'virus.exe' }))), 'invalid-argument');
  assert.equal(code(decideChatFileGrant(input({ size: CHAT_MAX_FILE_BYTES + 1 }))), 'invalid-argument');
  assert.equal(code(decideChatFileGrant(input({ contentType: 'text/html', name: 'a.txt' }))), 'invalid-argument');
}

// Người gọi
{
  assert.equal(code(decideChatFileGrant(input({ signedIn: false }))), 'unauthenticated');
  assert.equal(code(decideChatFileGrant(input({ emailVerified: false }))), 'permission-denied');
  assert.equal(code(decideChatFileGrant(input({ lockedClaim: true }))), 'permission-denied');
  assert.equal(code(decideChatFileGrant(input({ actor: null }))), 'permission-denied');
  const actor = input().actor!;
  assert.equal(code(decideChatFileGrant(input({ actor: { ...actor, accountKind: 'CUSTOMER' } }))), 'permission-denied');
  assert.equal(code(decideChatFileGrant(input({ actor: { ...actor, status: 'LOCKED' } }))), 'permission-denied');
  assert.equal(code(decideChatFileGrant(input({ actor: { ...actor, passwordResetRequired: true } }))), 'permission-denied');
  assert.equal(code(decideChatFileGrant(input({ actor: { ...actor, status: '' } }))), 'ok');
}

// Phòng
{
  assert.equal(code(decideChatFileGrant(input({ room: { exists: false, type: '', memberUids: [] } }))), 'not-found');
  assert.equal(code(decideChatFileGrant(input({ roomId: 'a/b' }))), 'invalid-argument');
  assert.equal(code(decideChatFileGrant(input({ messageId: 'x' }))), 'invalid-argument');
  // DM, GROUP: thành viên
  assert.equal(code(decideChatFileGrant(input({ roomId: 'dm_u1_u2', room: { exists: true, type: 'DM', memberUids: ['u1', 'u2'] } }))), 'ok');
  assert.equal(code(decideChatFileGrant(input({ roomId: 'g1', room: { exists: true, type: 'GROUP', memberUids: ['u2'] } }))), 'permission-denied');
  // AI: không tải lên, chỉ đọc
  assert.equal(code(decideChatFileGrant(input({ roomId: 'ai_u1', room: { exists: true, type: 'AI', memberUids: ['u1'] } }))), 'permission-denied');
  // COMPANY: chỉ nhóm được đăng
  const company = { roomId: 'company', room: { exists: true, type: 'COMPANY', memberUids: [] } };
  assert.equal(code(decideChatFileGrant(input(company))), 'permission-denied');
  const actor = input().actor!;
  assert.equal(code(decideChatFileGrant(input({ ...company, actor: { ...actor, departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' } }))), 'ok');
  assert.equal(code(decideChatFileGrant(input({ ...company, actor: { ...actor, departmentCode: 'BAN_TONG_GIAM_DOC' } }))), 'ok');
  assert.equal(code(decideChatFileGrant(input({ ...company, actor: { ...actor, role: 'SUPREME_ADMIN' } }))), 'ok');
  // Phòng COMPANY giả ở id khác: không coi là kênh toàn công ty
  assert.equal(code(decideChatFileGrant(input({ roomId: 'fake', room: { exists: true, type: 'COMPANY', memberUids: [] }, actor: { ...actor, role: 'SUPREME_ADMIN' } }))), 'permission-denied');
}

// Tin đã tồn tại
{
  const sent = { exists: true, senderUid: 'u1', recalled: false, attachmentPaths: [] as string[] };
  assert.equal(code(decideChatFileGrant(input({ message: sent }))), 'ok');
  assert.equal(code(decideChatFileGrant(input({ message: { ...sent, senderUid: 'u2' } }))), 'permission-denied');
  assert.equal(code(decideChatFileGrant(input({ message: { ...sent, recalled: true } }))), 'failed-precondition');
  assert.equal(code(decideChatFileGrant(input({ message: { ...sent, attachmentPaths: Array.from({ length: 10 }, (_, i) => `p${i}`) } }))), 'invalid-argument');
}

// Tải xuống
{
  const path = `chat/dept_PHONG_KINH_DOANH/${MSG}/a1b2c3d4e5-Bao-gia.pdf`;
  const message = { exists: true, senderUid: 'u2', recalled: false, attachmentPaths: [path] };
  const dl = (o: Partial<ChatFileGrantInput> = {}) => decideChatFileGrant(input({ mode: 'download', path, message, name: '', size: Number.NaN, contentType: '', nonce: '', ...o }));
  const ok = dl();
  assert.equal(code(ok), 'ok');
  assert.ok(ok.ok && ok.mode === 'download' && ok.path === path && ok.expiresAt === NOW + CHAT_FILE_TTL_MS);
  assert.equal(code(dl({ uid: 'u9' })), 'permission-denied');
  assert.equal(code(dl({ message: { ...message, recalled: true } })), 'not-found');
  assert.equal(code(dl({ message: { ...message, exists: false } })), 'not-found');
  assert.equal(code(dl({ message: { ...message, attachmentPaths: [] } })), 'not-found');
  assert.equal(code(dl({ path: `chat/dept_KHAC/${MSG}/a1b2c3d4e5-Bao-gia.pdf` })), 'invalid-argument');
  assert.equal(code(dl({ path: `chat/dept_PHONG_KINH_DOANH/OtherMsg999/x.pdf` })), 'invalid-argument');
  // COMPANY: mọi nhân sự đọc
  const cpath = `chat/company/${MSG}/a1b2c3d4e5-x.pdf`;
  assert.equal(code(dl({ roomId: 'company', path: cpath, room: { exists: true, type: 'COMPANY', memberUids: [] }, message: { ...message, attachmentPaths: [cpath] } })), 'ok');
  // AI: chủ phòng đọc
  const apath = `chat/ai_u1/${MSG}/a1b2c3d4e5-x.png`;
  assert.equal(code(dl({ roomId: 'ai_u1', path: apath, room: { exists: true, type: 'AI', memberUids: ['u1'] }, message: { ...message, attachmentPaths: [apath] } })), 'ok');
  // Khách bị chặn cả khi đọc
  assert.equal(code(dl({ actor: { ...input().actor!, accountKind: 'CUSTOMER' } })), 'permission-denied');
}

// Chế độ lạ
assert.equal(code(decideChatFileGrant(input({ mode: 'delete' as 'upload' }))), 'invalid-argument');

console.log('chatFiles.test.ts: OK');
