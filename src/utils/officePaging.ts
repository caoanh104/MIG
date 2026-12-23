/**
 * Mục 27: phân trang "Xem thêm" của danh sách hồ sơ hành chính. Logic thuần, không gọi Firebase.
 * Trang đầu cập nhật trực tiếp; các trang cũ hơn tải một lần theo con trỏ.
 */

export interface PageMark<C> {
  /** Hồ sơ cuối của phần đã tải. */
  cursor: C | null;
  /** Còn hồ sơ cũ hơn sau con trỏ. */
  more: boolean;
}

/**
 * Điểm bắt đầu cho lần "Xem thêm" kế tiếp. Đã tải trang cũ thì đi tiếp từ cuối trang cũ đó;
 * không quay về cuối trang đầu mỗi khi trang đầu có cập nhật (nếu quay về thì bấm mãi vẫn chỉ tải lại trang hai).
 */
export function olderStart<C>(firstPage: PageMark<C>, older: PageMark<C> | null): PageMark<C> {
  return older ?? firstPage;
}

/**
 * Hồ sơ bị đẩy khỏi trang đầu khi có hồ sơ mới hơn chen vào. Nếu đã bắt đầu tải trang cũ thì giữ lại các hồ sơ này,
 * vì chúng nằm giữa trang đầu mới và phần cũ đã tải, không lần tải nào lấy lại được.
 * Chỉ giữ hồ sơ rời trang vì giới hạn số dòng: trang mới vẫn đầy và hồ sơ đó cũ hơn (hoặc bằng) dòng cuối trang mới.
 * Hồ sơ rời trang vì không còn khớp truy vấn (vừa bị sửa, bị xóa, mình bị bỏ khỏi danh sách mời) thì không giữ.
 */
export function droppedFromFirstPage<T extends { id: string; updatedAt?: string }>(
  previous: readonly T[],
  next: readonly T[],
  olderStarted: boolean,
  pageSize: number,
): T[] {
  if (!olderStarted || next.length < pageSize || !next.length) return [];
  const tail = next[next.length - 1].updatedAt || '';
  const kept = new Set(next.map((row) => row.id));
  return previous.filter((row) => !kept.has(row.id) && (row.updatedAt || '') <= tail);
}

/**
 * Gộp trang đầu (đang cập nhật trực tiếp) với các trang cũ đã tải, giữ thứ tự: trang đầu trước, trang cũ sau.
 * Một hồ sơ cũ vừa được sửa sẽ có mặt ở cả hai nơi: lấy bản ở trang đầu. Giữa hai bản cũ thì lấy bản cập nhật sau.
 * Nếu lấy bản cũ, người vừa lưu biên bản một cuộc họp cũ sẽ thấy như chưa lưu.
 */
export function mergeOfficePages<T extends { id: string; updatedAt?: string }>(
  pages: readonly (readonly T[])[],
  older: readonly (readonly T[])[],
): T[] {
  const live = new Map<string, T>();
  pages.forEach((rows) => rows.forEach((row) => live.set(row.id, row)));
  const merged = new Map<string, T>();
  pages.forEach((rows, index) => {
    rows.forEach((row) => merged.set(row.id, row));
    (older[index] || []).forEach((row) => {
      if (live.has(row.id)) return;
      const current = merged.get(row.id);
      if (!current || (row.updatedAt || '') > (current.updatedAt || '')) merged.set(row.id, row);
    });
  });
  return Array.from(merged.values());
}
