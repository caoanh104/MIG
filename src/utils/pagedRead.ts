/** Đọc hết một danh sách theo từng trang, xếp theo mã tài liệu. Chạm mức số trang mà còn dữ liệu thì báo thiếu. */
export async function readAllPages<T extends { id: string }>(
  page: (after: string | null) => Promise<T[]>,
  pageSize: number,
  maxPages: number
): Promise<{ docs: T[]; truncated: boolean }> {
  const docs: T[] = [];
  let after: string | null = null;
  for (let i = 0; i < maxPages; i += 1) {
    const batch = await page(after);
    docs.push(...batch);
    if (batch.length < pageSize) return { docs, truncated: false };
    after = batch[batch.length - 1].id;
  }
  // Trang cuối vừa đầy: hỏi thêm một trang để biết còn hay hết.
  return { docs, truncated: (await page(after)).length > 0 };
}
