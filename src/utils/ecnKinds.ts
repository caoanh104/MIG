/**
 * Collection `erp_ecn` dùng chung luồng duyệt (nháp → chờ duyệt → duyệt / từ chối) cho vài loại hồ sơ.
 * Bản ghi không có `recordKind` là ECN thường; loại khác có màn hình riêng và không hiện trong danh sách ECN.
 */
export const isPlainEcn = (item: unknown): boolean => {
  const kind = (item as { recordKind?: unknown } | null | undefined)?.recordKind;
  return kind === undefined || kind === null || kind === '';
};
