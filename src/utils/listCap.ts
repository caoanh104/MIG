/**
 * Danh sách tải về trình duyệt có giới hạn số dòng: ERPContext.syncCollection tải tối đa 500 tài liệu mỗi danh sách,
 * phân hệ Kho (useStockDocs) tối đa 1.000 (subscribeErpCollection ở src/lib/firebase.ts chặn trên 1.000).
 * Quá mức thì phần còn lại không về máy và không được cộng vào sổ, báo cáo. Hàm này dựng câu cảnh báo để
 * người dùng không lập báo cáo trên số liệu thiếu mà không biết.
 */
export const CONTEXT_LIST_CAP = 500;
export const STOCK_LIST_CAP = 1000;
/** Sổ kế toán và phiếu thu tải đủ theo từng trang (src/lib/fullCollection.ts); quá mức này mới báo thiếu. */
export const LEDGER_PAGE = 1000;
export const LEDGER_LIST_CAP = 30_000;

export function cappedLists(lists: ReadonlyArray<{ label: string; count: number }>, cap: number): string[] {
  return lists.filter((list) => list.count >= cap).map((list) => list.label);
}

/** '' khi chưa danh sách nào chạm mức. */
export function listCapWarning(lists: ReadonlyArray<{ label: string; count: number }>, cap: number): string {
  const hit = cappedLists(lists, cap);
  if (hit.length === 0) return '';
  return `${hit.join(', ')} đã chạm mức ${cap.toLocaleString('vi-VN')} dòng mà phần mềm tải một lần. Có thể còn dòng chưa hiện và chưa được cộng vào số liệu. Báo quản trị trước khi dùng số liệu này để lập báo cáo.`;
}
