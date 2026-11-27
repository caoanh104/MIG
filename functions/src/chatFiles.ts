/**
 * Quyết định cấp URL ký sẵn cho tệp đính kèm nhắn tin (docs/chat/HOP_DONG_CHUNG.md).
 * Logic thuần, không gọi Firebase. Hàm grantChatFile đọc CSDL rồi gọi decideChatFileGrant.
 *
 * Storage rules chặn mọi đọc/ghi trực tiếp vào chat/**; client chỉ dùng URL ký 10 phút.
 */

export const CHAT_FILE_BUCKET = 'mig-enterprise-support';
export const CHAT_FILE_TTL_MS = 10 * 60 * 1000;
export const CHAT_MAX_FILE_BYTES = 25 * 1024 * 1024;
export const CHAT_MAX_ATTACHMENTS = 10;
export const COMPANY_ROOM_ID = 'company';
export const COMPANY_POSTER_DEPTS: readonly string[] = ['BAN_TONG_GIAM_DOC', 'PHONG_HANH_CHINH_NHAN_SU'];

/**
 * Tài khoản dịch vụ riêng cho nhắn tin (syncDeptChatRooms, grantChatFile).
 * Chủ project tạo và cấp quyền; xem chú thích trong functions/src/index.ts.
 */
export const CHAT_SERVICE_ACCOUNT = 'mig-chat@leafy-summer-428518-c1.iam.gserviceaccount.com';

/** Đuôi tệp chạy được hoặc trình duyệt có thể thực thi khi mở. */
export const BLOCKED_EXTENSIONS: ReadonlySet<string> = new Set([
  'exe', 'com', 'bat', 'cmd', 'msi', 'msp', 'msix', 'appx', 'scr', 'pif', 'cpl', 'dll', 'sys', 'drv',
  'ps1', 'psm1', 'psd1', 'vbs', 'vbe', 'js', 'jse', 'mjs', 'cjs', 'wsf', 'wsh', 'hta', 'jar', 'class',
  'sh', 'bash', 'zsh', 'csh', 'ksh', 'command', 'app', 'apk', 'aab', 'ipa', 'deb', 'rpm', 'dmg', 'pkg',
  'lnk', 'url', 'reg', 'inf', 'scf', 'gadget', 'msc', 'iso', 'img', 'vhd', 'vhdx',
  'html', 'htm', 'xhtml', 'shtml', 'mht', 'mhtml', 'svg', 'svgz', 'xml', 'xsl', 'xslt',
  'php', 'phtml', 'asp', 'aspx', 'jsp', 'cgi', 'pl', 'py', 'pyc', 'rb', 'swf',
  'docm', 'dotm', 'xlsm', 'xltm', 'xlam', 'pptm', 'potm', 'ppam', 'ppsm',
]);

const BLOCKED_CONTENT_TYPES: ReadonlySet<string> = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'text/xml',
  'application/xml',
  'text/javascript',
  'application/javascript',
  'application/x-javascript',
  'application/ecmascript',
  'text/ecmascript',
  'application/x-msdownload',
  'application/x-msdos-program',
  'application/x-ms-installer',
  'application/x-msi',
  'application/vnd.microsoft.portable-executable',
  'application/x-dosexec',
  'application/x-executable',
  'application/x-sh',
  'application/x-csh',
  'application/x-bat',
  'application/java-archive',
  'application/x-java-archive',
  'application/vnd.android.package-archive',
  'application/x-shockwave-flash',
  'application/hta',
  'application/x-php',
  'text/x-php',
  'text/x-python',
  'application/x-python-code',
]);

const CONTENT_TYPE = /^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*$/;
const ROOM_ID = /^[A-Za-z0-9_-]{1,200}$/;
const MESSAGE_ID = /^[A-Za-z0-9_-]{6,64}$/;
const LEAF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;

/** Đuôi tệp viết thường, không có dấu chấm. Tệp không có đuôi trả ''. */
export function extensionOf(name: string): string {
  const base = name.split(/[\\/]/).pop() || '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

/**
 * Tên lưu trên Storage: bỏ dấu tiếng Việt, chỉ giữ chữ, số, `.`, `_`, `-`, tối đa 120 ký tự,
 * giữ đuôi. Tên gốc vẫn nằm trong attachments.name để hiển thị.
 */
export function sanitizeFileName(name: string, maxLength = 120): string {
  const base = (name.split(/[\\/]/).pop() || '').normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
  const ext = extensionOf(base).replace(/[^a-z0-9]/g, '').slice(0, 10);
  const stem = (ext ? base.slice(0, base.length - extensionOf(base).length - 1) : base)
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/[.]{2,}/g, '.')
    .replace(/-{2,}/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '');
  const safeStem = (stem || 'tep').slice(0, Math.max(1, maxLength - (ext ? ext.length + 1 : 0)));
  return ext ? `${safeStem}.${ext}` : safeStem;
}

export function chatFilePath(roomId: string, messageId: string, leaf: string): string {
  return `chat/${roomId}/${messageId}/${leaf}`;
}

const NONCE = /^[a-z0-9]{6,16}$/;

/** Tên lưu = `{nonce}-{tên đã làm sạch}`, để hai tệp trùng tên trong một tin không đè nhau. */
export function chatFileLeaf(nonce: string, name: string): string {
  return `${nonce}-${sanitizeFileName(name, 119 - nonce.length)}`;
}

/** Tách `chat/{roomId}/{messageId}/{leaf}`. Sai dạng trả null. */
export function parseChatFilePath(path: string): { roomId: string; messageId: string; leaf: string } | null {
  if (typeof path !== 'string') return null;
  const parts = path.split('/');
  if (parts.length !== 4 || parts[0] !== 'chat') return null;
  const [, roomId, messageId, leaf] = parts;
  if (!ROOM_ID.test(roomId) || !MESSAGE_ID.test(messageId) || !LEAF.test(leaf)) return null;
  if (leaf.includes('..')) return null;
  return { roomId, messageId, leaf };
}

export function normalizeContentType(value: unknown): string {
  const raw = typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
  return raw || 'application/octet-stream';
}

/** Lý do chặn tệp, hoặc null nếu hợp lệ. */
export function chatFileIssue(name: string, size: number, contentType: string): string | null {
  if (typeof name !== 'string' || name.trim() === '' || name.length > 255) return 'Tên tệp không hợp lệ.';
  if (!Number.isFinite(size) || size <= 0) return 'Tệp đang trống.';
  if (size > CHAT_MAX_FILE_BYTES) return 'Tệp vượt quá 25 MB.';
  if (!CONTENT_TYPE.test(contentType)) return 'Loại tệp không hợp lệ.';
  if (BLOCKED_EXTENSIONS.has(extensionOf(name)) || BLOCKED_EXTENSIONS.has(extensionOf(sanitizeFileName(name)))) {
    return 'Không gửi được tệp chạy được hoặc trang web (exe, bat, js, html, svg...).';
  }
  if (BLOCKED_CONTENT_TYPES.has(contentType)) {
    return 'Không gửi được tệp chạy được hoặc trang web (exe, bat, js, html, svg...).';
  }
  return null;
}

/** Ảnh, video, âm thanh, PDF mở ngay trong trình duyệt; còn lại tải về. */
export function dispositionFor(contentType: string, name: string): string {
  const inline = /^(image|video|audio)\//.test(contentType) || contentType === 'application/pdf';
  const ascii = sanitizeFileName(name);
  const encoded = encodeURIComponent(name.replace(/[\r\n"]/g, '')).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export type ChatFileCode = 'unauthenticated' | 'permission-denied' | 'not-found' | 'invalid-argument' | 'failed-precondition';

export interface ChatFileActor {
  /** Hồ sơ erp_users gắn với uid/email đã xác minh; null nếu không có. */
  accountKind: string;
  status: string;
  role: string;
  departmentCode: string;
  passwordResetRequired: boolean;
}

export interface ChatFileRoom {
  exists: boolean;
  type: string;
  memberUids: string[];
}

export interface ChatFileMessage {
  exists: boolean;
  senderUid: string;
  recalled: boolean;
  attachmentPaths: string[];
}

export interface ChatFileGrantInput {
  signedIn: boolean;
  uid: string;
  emailVerified: boolean;
  lockedClaim: boolean;
  actor: ChatFileActor | null;
  mode: 'upload' | 'download';
  roomId: string;
  messageId: string;
  /** upload: tên gốc; download: không dùng. */
  name: string;
  size: number;
  contentType: string;
  /** download: đường dẫn trong attachments. */
  path: string;
  /** upload: chuỗi ngẫu nhiên do hàm gọi sinh, 6–16 ký tự a-z0-9. */
  nonce: string;
  room: ChatFileRoom;
  message: ChatFileMessage;
  nowMs: number;
}

export type ChatFileDecision =
  | { ok: true; mode: 'upload'; path: string; contentType: string; size: number; expiresAt: number }
  | { ok: true; mode: 'download'; path: string; expiresAt: number }
  | { ok: false; code: ChatFileCode; message: string };

function deny(code: ChatFileCode, message: string): ChatFileDecision {
  return { ok: false, code, message };
}

export function isActiveChatStaff(actor: ChatFileActor | null): boolean {
  if (!actor) return false;
  if (actor.accountKind !== '' && actor.accountKind !== 'STAFF') return false;
  if (actor.status !== '' && actor.status !== 'ACTIVE') return false;
  return !actor.passwordResetRequired;
}

export function canPostCompany(actor: ChatFileActor | null): boolean {
  if (!actor) return false;
  return actor.role === 'SUPREME_ADMIN' || COMPANY_POSTER_DEPTS.includes(actor.departmentCode);
}

function canRead(input: ChatFileGrantInput): boolean {
  if (input.room.type === 'COMPANY') return input.roomId === COMPANY_ROOM_ID;
  return input.room.memberUids.includes(input.uid);
}

function canUpload(input: ChatFileGrantInput): boolean {
  const type = input.room.type;
  if (type === 'COMPANY') return input.roomId === COMPANY_ROOM_ID && canPostCompany(input.actor);
  // Phòng AI chỉ Cloud Function ghi tin.
  if (type === 'AI') return false;
  if (type !== 'DM' && type !== 'GROUP' && type !== 'DEPT') return false;
  return input.room.memberUids.includes(input.uid);
}

export function decideChatFileGrant(input: ChatFileGrantInput): ChatFileDecision {
  if (!input.signedIn || !input.uid) return deny('unauthenticated', 'Cần đăng nhập để gửi hoặc mở tệp.');
  if (input.mode !== 'upload' && input.mode !== 'download') return deny('invalid-argument', 'Yêu cầu không hợp lệ.');
  if (!ROOM_ID.test(input.roomId || '')) return deny('invalid-argument', 'Mã phòng không hợp lệ.');
  if (!MESSAGE_ID.test(input.messageId || '')) return deny('invalid-argument', 'Mã tin nhắn không hợp lệ.');
  if (input.lockedClaim) return deny('permission-denied', 'Tài khoản đang bị khóa.');
  if (!input.emailVerified) return deny('permission-denied', 'Email chưa được xác minh.');
  if (!isActiveChatStaff(input.actor)) {
    return deny('permission-denied', 'Chỉ nhân sự nội bộ đang hoạt động mới dùng được tin nhắn.');
  }
  if (!input.room.exists) return deny('not-found', 'Không thấy phòng nhắn tin.');
  if (!canRead(input)) return deny('permission-denied', 'Bạn không ở trong phòng này.');

  if (input.mode === 'download') {
    const parsed = parseChatFilePath(input.path);
    if (!parsed || parsed.roomId !== input.roomId || parsed.messageId !== input.messageId) {
      return deny('invalid-argument', 'Đường dẫn tệp không hợp lệ.');
    }
    if (!input.message.exists) return deny('not-found', 'Không thấy tin nhắn chứa tệp.');
    if (input.message.recalled) return deny('not-found', 'Tin nhắn đã bị thu hồi.');
    if (!input.message.attachmentPaths.includes(input.path)) {
      return deny('not-found', 'Tệp không thuộc tin nhắn này.');
    }
    return { ok: true, mode: 'download', path: input.path, expiresAt: input.nowMs + CHAT_FILE_TTL_MS };
  }

  if (!canUpload(input)) {
    return deny('permission-denied', input.room.type === 'COMPANY'
      ? 'Chỉ Ban Tổng Giám đốc và Phòng Hành chính – Nhân sự được đăng lên kênh toàn công ty.'
      : 'Bạn không được gửi tệp vào phòng này.');
  }
  const contentType = normalizeContentType(input.contentType);
  const issue = chatFileIssue(input.name, input.size, contentType);
  if (issue) return deny('invalid-argument', issue);
  // Tin đã gửi thì chỉ người gửi thêm tệp, và chưa thu hồi; đủ 10 tệp thì dừng.
  if (input.message.exists) {
    if (input.message.senderUid !== input.uid) return deny('permission-denied', 'Không thêm tệp vào tin của người khác.');
    if (input.message.recalled) return deny('failed-precondition', 'Tin nhắn đã bị thu hồi.');
    if (input.message.attachmentPaths.length >= CHAT_MAX_ATTACHMENTS) {
      return deny('invalid-argument', 'Mỗi tin nhắn tối đa 10 tệp.');
    }
  }
  if (!NONCE.test(input.nonce || '')) return deny('invalid-argument', 'Yêu cầu không hợp lệ.');
  const path = chatFilePath(input.roomId, input.messageId, chatFileLeaf(input.nonce, input.name));
  return { ok: true, mode: 'upload', path, contentType, size: input.size, expiresAt: input.nowMs + CHAT_FILE_TTL_MS };
}
