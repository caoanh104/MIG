// Đổi Timestamp của Firestore (hoặc giá trị tương tự) ra mili giây mà không cần nạp SDK.
// Giữ file này thuần để test bằng tsx không khởi tạo Firebase.

export type TsLike =
  | { toMillis(): number }
  | { seconds: number; nanoseconds?: number }
  | Date
  | number
  | null
  | undefined;

export function tsMillis(ts: TsLike): number | null {
  if (ts === null || ts === undefined) return null;
  if (typeof ts === 'number') return Number.isFinite(ts) ? ts : null;
  if (ts instanceof Date) return ts.getTime();
  if (typeof (ts as { toMillis?: unknown }).toMillis === 'function') {
    return (ts as { toMillis(): number }).toMillis();
  }
  const s = (ts as { seconds?: unknown }).seconds;
  if (typeof s === 'number') {
    const ns = (ts as { nanoseconds?: unknown }).nanoseconds;
    return s * 1000 + (typeof ns === 'number' ? Math.floor(ns / 1e6) : 0);
  }
  return null;
}
