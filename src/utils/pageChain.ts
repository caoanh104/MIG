/**
 * Theo dõi một danh sách dài theo nhiều trang nối nhau, xếp theo mã tài liệu: trang trước đầy thì mở trang sau từ mã cuối.
 * Chỉ báo kết quả khi mọi trang đang mở đã có dữ liệu, để không lúc nào cộng thiếu một khúc ở giữa.
 */
export type PageListener<T> = (after: string | null, onPage: (items: Array<{ id: string; data: T }>) => void, onError: (error: unknown) => void) => () => void;

interface Page<T> {
  after: string | null;
  items: Array<{ id: string; data: T }> | null;
  stop: () => void;
}

export function followPages<T>(listen: PageListener<T>, pageSize: number, maxPages: number, onData: (items: T[]) => void, onError: (error: unknown) => void): () => void {
  let pages: Array<Page<T>> = [];
  let closed = false;

  const closeFrom = (index: number) => {
    const dropped = pages.slice(index);
    pages = pages.slice(0, index);
    dropped.forEach((page) => page.stop());
  };

  const emit = () => {
    if (closed || pages.some((page) => page.items === null)) return;
    onData(pages.flatMap((page) => (page.items || []).map((item) => item.data)));
  };

  const open = (after: string | null) => {
    const page: Page<T> = { after, items: null, stop: () => undefined };
    pages.push(page);
    const stop = listen(
      after,
      (items) => {
        const index = pages.indexOf(page);
        if (closed || index < 0) return;
        page.items = items;
        const last = items.length >= pageSize && index + 1 < maxPages ? items[items.length - 1].id : null;
        const next = pages[index + 1];
        // Mã cuối trang đổi (thêm, xóa ở giữa) thì các trang sau lệch chỗ: mở lại từ đó.
        if (next && next.after !== last) closeFrom(index + 1);
        if (last !== null && !pages[index + 1]) open(last);
        emit();
      },
      (error) => {
        if (closed || pages.indexOf(page) < 0) return;
        closed = true;
        closeFrom(0);
        onError(error);
      }
    );
    page.stop = stop;
    // Trang đã bị đóng ngay trong lúc mở.
    if (closed || pages.indexOf(page) < 0) stop();
  };

  open(null);
  return () => {
    closed = true;
    closeFrom(0);
  };
}
