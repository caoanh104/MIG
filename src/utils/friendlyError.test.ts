import assert from 'node:assert/strict';
import { BUSY_TEXT, NETWORK_TEXT, NO_PERMISSION_TEXT, SIGNED_OUT_TEXT, friendlyError, signInOutageMessage } from './friendlyError';

const FALLBACK = 'Không lưu được. Thử lại sau.';

// Dạng lỗi mà handleFirestoreError ném ra khi rules từ chối: chuỗi JSON có email người dùng.
const firestoreDenied = new Error(
  JSON.stringify({
    error: 'Missing or insufficient permissions.',
    authInfo: { userId: 'uid-1', email: 'nguoidung@mig.com.vn', emailVerified: true },
    operationType: 'write',
    path: 'erp_cms_posts/cms-1'
  })
);
const shown = friendlyError(firestoreDenied, FALLBACK);
assert.equal(shown, NO_PERMISSION_TEXT);
assert.ok(!shown.includes('{') && !shown.includes('nguoidung@mig.com.vn'), 'không lộ chuỗi JSON hay email');

const firestoreOffline = new Error(
  JSON.stringify({ error: 'Failed to get document because the client is offline.', operationType: 'write', path: 'erp_leads/x' })
);
assert.equal(friendlyError(firestoreOffline, FALLBACK), NETWORK_TEXT);

const firestoreOther = new Error(JSON.stringify({ error: 'Document already exists', operationType: 'write', path: 'a/b' }));
assert.equal(friendlyError(firestoreOther, FALLBACK), FALLBACK, 'lỗi lạ dùng câu dự phòng, không hiện tiếng Anh');
assert.equal(friendlyError(new Error('{hỏng json'), FALLBACK), FALLBACK);

// Lỗi Firebase Auth tiếng Anh.
const popup = Object.assign(new Error('Firebase: Error (auth/popup-closed-by-user).'), { code: 'auth/popup-closed-by-user' });
assert.match(friendlyError(popup, FALLBACK), /đóng cửa sổ đăng nhập Google/);
const blocked = Object.assign(new Error('Firebase: Error (auth/popup-blocked).'), { code: 'auth/popup-blocked' });
assert.match(friendlyError(blocked, FALLBACK), /chặn cửa sổ/);
const offline = Object.assign(new Error('Firebase: Error (auth/network-request-failed).'), { code: 'auth/network-request-failed' });
assert.equal(friendlyError(offline, FALLBACK), NETWORK_TEXT);
const tooMany = Object.assign(new Error('Firebase: Error (auth/too-many-requests).'), { code: 'auth/too-many-requests' });
assert.match(friendlyError(tooMany, FALLBACK), /quá nhiều lần/);
assert.equal(friendlyError(new Error('Firebase: Error (auth/internal-error).'), FALLBACK), FALLBACK);

// Mã lỗi nằm ở thuộc tính code, message tiếng Anh.
assert.equal(friendlyError(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }), FALLBACK), NO_PERMISSION_TEXT);
assert.equal(friendlyError(Object.assign(new Error('internal'), { code: 'functions/unauthenticated' }), FALLBACK), SIGNED_OUT_TEXT);
assert.equal(friendlyError(Object.assign(new Error('deadline'), { code: 'functions/deadline-exceeded' }), FALLBACK), BUSY_TEXT);

// Câu tiếng Việt viết sẵn (ứng dụng hoặc hàm máy chủ) được giữ nguyên.
const ours = 'Chỉ Quản trị viên tối cao mới có quyền xóa bài viết CMS!';
assert.equal(friendlyError(new Error(ours), FALLBACK), ours);
const serverSide = Object.assign(new Error('Email này đã là tài khoản nhân sự MIG.'), { code: 'functions/already-exists' });
assert.equal(friendlyError(serverSide, FALLBACK), 'Email này đã là tài khoản nhân sự MIG.');
const serverDenied = Object.assign(new Error('Chỉ quản trị viên MIG mới được quản lý tài khoản đăng nhập.'), { code: 'functions/permission-denied' });
assert.equal(friendlyError(serverDenied, FALLBACK), 'Chỉ quản trị viên MIG mới được quản lý tài khoản đăng nhập.');

// Đăng nhập lúc mất mạng không được báo là sai mật khẩu.
assert.equal(signInOutageMessage('auth/network-request-failed'), NETWORK_TEXT);
assert.match(String(signInOutageMessage('auth/too-many-requests')), /quá nhiều lần/);
assert.equal(signInOutageMessage('auth/invalid-credential'), null);
assert.equal(signInOutageMessage('auth/wrong-password'), null);
assert.equal(signInOutageMessage(undefined), null);

// Không phải Error.
assert.equal(friendlyError(undefined, FALLBACK), FALLBACK);
assert.equal(friendlyError(null, FALLBACK), FALLBACK);
assert.equal(friendlyError('Some English failure', FALLBACK), FALLBACK);

console.log('friendlyError.test OK');
