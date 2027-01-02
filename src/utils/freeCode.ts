/**
 * Cấp mã khi danh sách trên máy có thể chưa đủ: bấm tạo lúc trang chưa tải xong, hoặc bộ sưu tập đã quá số dòng tải một lần.
 * Mã tính từ danh sách đang có được hỏi lại máy chủ; đã có người dùng thì đọc hết mã của pháp nhân rồi tính lại.
 * Hàm thuần, phần đọc máy chủ truyền vào (src/lib/codeLookup.ts).
 */
export interface CodeLookup {
  /** Đã có bản ghi nào của pháp nhân mang mã này chưa. */
  taken: (code: string) => Promise<boolean>;
  /** Mọi mã đang có của pháp nhân. Chỉ gọi khi mã đầu tiên bị trùng. */
  all: () => Promise<readonly (string | undefined)[]>;
}

export async function freeCode(
  known: readonly (string | undefined)[],
  next: (codes: readonly (string | undefined)[]) => string,
  lookup: CodeLookup
): Promise<string> {
  const first = next(known);
  if (!(await lookup.taken(first))) return first;
  const codes: (string | undefined)[] = [...known, ...(await lookup.all()), first];
  for (let i = 0; i < 20; i += 1) {
    const code = next(codes);
    if (!(await lookup.taken(code))) return code;
    codes.push(code);
  }
  throw new Error('Chưa cấp được mã mới. Tải lại trang rồi thử lại.');
}
