/** Kiểm tra đầu vào và giới hạn tần suất của Trợ lý MIG. Hàm thuần. */

export const MAX_QUESTION = 1000;
export const RATE_LIMIT = 20;
export const RATE_WINDOW_MS = 60 * 60 * 1000;
export const ROOM_ID = /^[A-Za-z0-9_-]{1,200}$/;
export const MENTION = /^\s*@TroLyMIG\b[\s,:]*/i;

/** Bỏ tiền tố @TroLyMIG, cắt khoảng trắng. null khi rỗng hoặc quá dài. */
export function cleanQuestion(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(MENTION, '').trim();
  if (!text || text.length > MAX_QUESTION) return null;
  return text;
}

export interface RateState { windowStart: number; count: number }

/** Cửa sổ cố định 1 giờ tính từ câu đầu tiên trong cửa sổ. */
export function rateDecision(state: RateState | null, nowMs: number): { ok: boolean; next: RateState; retryAfterMs: number } {
  if (!state || !(nowMs - state.windowStart < RATE_WINDOW_MS) || state.windowStart > nowMs) {
    return { ok: true, next: { windowStart: nowMs, count: 1 }, retryAfterMs: 0 };
  }
  if (state.count >= RATE_LIMIT) {
    return { ok: false, next: state, retryAfterMs: state.windowStart + RATE_WINDOW_MS - nowMs };
  }
  return { ok: true, next: { windowStart: state.windowStart, count: state.count + 1 }, retryAfterMs: 0 };
}

/** Ngày 'YYYY-MM-DD' theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè). */
export function vietnamToday(nowMs: number): string {
  return new Date(nowMs + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Đoạn xem trước tin nhắn trên danh sách phòng. */
export function previewOf(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 140 ? flat.slice(0, 139) + '…' : flat;
}
