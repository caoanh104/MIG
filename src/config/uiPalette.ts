/**
 * GY-0001 bước 3: một màu nhận diện (xanh dương MIG) + xám trung tính.
 * Màu trạng thái giữ nghĩa nhưng dịu hơn. Dùng cho biểu đồ (không đi qua class Tailwind).
 */
export const UI_BRAND = '#1d4ed8';
export const UI_BRAND_SOFT = '#3b82f6';
export const UI_INK = '#0f172a';
export const UI_SLATE = '#475569';
export const UI_SLATE_MID = '#64748b';
export const UI_SLATE_LINE = '#94a3b8';
export const UI_GRID = '#e2e8f0';
export const UI_SUCCESS = '#3f6f54';
export const UI_WARNING = '#a16207';
export const UI_DANGER = '#b42318';

/** Dãy xám–xanh để phân biệt nhiều lát / nhiều pháp nhân mà không dùng cầu vồng. */
export const UI_SERIES = [
  UI_BRAND,
  UI_SLATE,
  UI_BRAND_SOFT,
  UI_SLATE_MID,
  '#1e3a8a',
  UI_SLATE_LINE
] as const;
