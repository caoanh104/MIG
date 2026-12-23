/**
 * Mục 23: lưu kế hoạch tuần khi quản lý vừa ghi nhận xét.
 * Rules chỉ cho chủ kế hoạch lưu khi trường review giống hệt bản đang lưu. Nếu chủ đang sửa dở lúc quản lý nhận xét,
 * bản nháp trên màn hình còn giữ nhận xét cũ nên mọi lần lưu sau đều bị từ chối. Khi lưu, luôn mang nhận xét
 * mới nhất từ máy chủ; chủ kế hoạch không sửa được trường này nên không mất gì.
 */
export function keepManagerReview<T extends { id: string; review?: unknown }>(draft: T, remote: T | null | undefined): T {
  if (!remote || remote.id !== draft.id || remote.review === undefined || remote.review === null) return draft;
  return { ...draft, review: remote.review };
}
