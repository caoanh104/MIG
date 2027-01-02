/** Mã thiết bị kỹ thuật và số biên bản bàn giao (phân hệ 17, tab Thiết bị kỹ thuật). */

/** Mã kế tiếp theo pháp nhân: lớn nhất đang có + 1, không đếm số thẻ (thẻ xóa hoặc chưa tải đủ sẽ làm trùng mã). */
export function nextTechnicalCode(entity: string, codes: readonly string[]): string {
  const prefix = `${entity}-AST-RD-`;
  let max = 0;
  for (const code of codes) {
    const text = (code || '').trim();
    const tail = text.startsWith(prefix) ? text.slice(prefix.length) : '';
    if (/^\d{1,6}$/.test(tail)) max = Math.max(max, Number(tail));
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

/** Số biên bản bàn giao gắn mã tài sản, để hai tài sản khác nhau không cùng một số. */
export function handoverCodeFor(assetCode: string, previousHandovers: number): string {
  return `BBBG-${assetCode.trim()}-${String(Math.max(0, previousHandovers) + 1).padStart(2, '0')}`.slice(0, 120);
}
