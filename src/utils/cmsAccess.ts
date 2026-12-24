/**
 * Ai được xuất bản bài lên website công khai. Khớp hàm publishProfile trong firestore.rules
 * (mục erp_cms_posts): quản trị, Ban Tổng Giám đốc, hoặc trưởng phòng Kinh doanh, hồ sơ đang hoạt động.
 * Chỉ để ẩn/hiện nút; quyền thật vẫn do máy chủ kiểm.
 */
type CmsActor = {
  role?: string;
  departmentCode?: string;
  status?: string;
  accountKind?: string;
} | null | undefined;

export function canPublishCmsPost(user: CmsActor): boolean {
  if (!user || user.accountKind === 'CUSTOMER') return false;
  if (user.status && user.status !== 'ACTIVE') return false;
  return (
    user.role === 'SUPREME_ADMIN' ||
    user.departmentCode === 'BAN_TONG_GIAM_DOC' ||
    (user.departmentCode === 'PHONG_KINH_DOANH' && user.role === 'DEPT_HEAD')
  );
}

export function isPublishedCmsStatus(status: unknown): boolean {
  return status === 'Đã xuất bản' || status === 'PUBLISHED';
}
