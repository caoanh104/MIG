// Mục 17 (tài sản văn phòng) mở cho nhân sự Phòng Kinh doanh ở chế độ xem và gửi phiếu của chính mình.
// Quyền thật vẫn ở firestore.rules (erp_assets đọc theo pháp nhân, erp_asset_office chỉ đọc phiếu của mình)
// và hàm máy chủ writeAssetOffice; thêm/sửa/duyệt thẻ tài sản vẫn chỉ Hành chính - Nhân sự và Ban Giám đốc.
export const OFFICE_ASSET_SUBSYSTEM = '17_TAI_SAN';

interface AccessUser {
  departmentCode?: string;
  accountKind?: string;
  status?: string;
}

export function officeAssetExtraSubsystems(user: AccessUser | null | undefined): string[] {
  if (!user || user.departmentCode !== 'PHONG_KINH_DOANH') return [];
  if (user.accountKind && user.accountKind !== 'STAFF') return [];
  if (user.status && user.status !== 'ACTIVE') return [];
  return [OFFICE_ASSET_SUBSYSTEM];
}
