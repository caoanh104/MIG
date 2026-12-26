/**
 * Một người có thể còn hai hồ sơ cùng email: hồ sơ gắn với tài khoản đăng nhập (mã là uid của Firebase)
 * và hồ sơ cũ từ dữ liệu ban đầu (mã dạng usr-...). Khi đã có hồ sơ đăng nhập thì phần mềm chỉ nhận người đó
 * qua hồ sơ này, nên việc giao vào hồ sơ cũ sẽ không tới. Chỉ lọc khi hiển thị, không sửa dữ liệu.
 */
const LOGIN_UID = /^[A-Za-z0-9]{20,}$/;
const mail = (a: { email?: string }) => (a.email || '').trim().toLowerCase();

/** Bỏ hồ sơ cũ nếu cùng email đã có hồ sơ đăng nhập, kể cả khi hồ sơ đăng nhập đang bị khóa. */
export function withoutLegacyTwins<T extends { id: string; email?: string }>(accounts: readonly T[]): T[] {
  const live = new Set(accounts.filter((a) => LOGIN_UID.test(a.id)).map(mail).filter(Boolean));
  return accounts.filter((a) => LOGIN_UID.test(a.id) || !live.has(mail(a)));
}
