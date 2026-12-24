import type { ViewMode } from '../types/mig';

type SessionUser = { accountKind?: 'STAFF' | 'CUSTOMER' } | null | undefined;

/** Tài khoản khách hàng/đối tác chỉ dùng cổng của mình, không có khu quản trị. */
export function isStaffSession(user: SessionUser): boolean {
  return !!user && user.accountKind !== 'CUSTOMER';
}

/** Màn hình mặc định của từng loại phiên: khách vãng lai, khách hàng đã đăng nhập, nhân sự. */
export function homeViewFor(user: SessionUser): ViewMode {
  if (!user) return 'public_website';
  return isStaffSession(user) ? 'internal_admin' : 'customer_portal';
}

/** Khách hàng bấm vào khu quản trị thì đưa về cổng khách; người chưa đăng nhập thì ở lại trang công khai. */
export function allowedView(user: SessionUser, wanted: ViewMode): ViewMode {
  if (wanted !== 'internal_admin') return wanted;
  return isStaffSession(user) ? 'internal_admin' : homeViewFor(user);
}
