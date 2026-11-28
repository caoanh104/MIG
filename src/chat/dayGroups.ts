// Chia tin theo ngày và gộp tin liên tiếp của cùng người gửi. Logic thuần, giờ Việt Nam.
import type { ChatMessage } from './types';
import { tsMillis } from './time';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Khoá ngày theo giờ Việt Nam (UTC+7), dạng YYYY-MM-DD. */
export function vnDayKey(ms: number): string {
  return new Date(ms + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/** "Hôm nay", "Hôm qua", hoặc "Thứ Hai, 23/11/2026". */
export function dayLabel(ms: number, nowMs: number): string {
  const key = vnDayKey(ms);
  if (key === vnDayKey(nowMs)) return 'Hôm nay';
  if (key === vnDayKey(nowMs - 86400000)) return 'Hôm qua';
  const d = new Date(ms + VN_OFFSET_MS);
  const dow = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'][d.getUTCDay()];
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dow}, ${dd}/${mm}/${d.getUTCFullYear()}`;
}

/** Giờ:phút theo giờ Việt Nam. */
export function timeLabel(ms: number): string {
  const d = new Date(ms + VN_OFFSET_MS);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** Nhãn ngắn cho danh sách phòng: giờ nếu hôm nay, "Hôm qua", hoặc dd/mm. */
export function shortWhen(ms: number | null, nowMs: number): string {
  if (ms === null) return '';
  const key = vnDayKey(ms);
  if (key === vnDayKey(nowMs)) return timeLabel(ms);
  if (key === vnDayKey(nowMs - 86400000)) return 'Hôm qua';
  const d = new Date(ms + VN_OFFSET_MS);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export interface MessageRow<T> {
  message: T;
  /** Hiện tên người gửi (tin đầu của một chuỗi). */
  showSender: boolean;
}

export interface DayGroup<T> {
  key: string;
  label: string;
  rows: MessageRow<T>[];
}

const SAME_RUN_MS = 5 * 60 * 1000;

/**
 * Nhận tin đã xếp cũ → mới. Tin chưa có giờ máy chủ (đang gửi) coi như "bây giờ".
 * Cùng người gửi trong vòng 5 phút thì không lặp lại tên.
 */
export function groupByDay<T extends Pick<ChatMessage, 'senderUid' | 'createdAt' | 'kind'>>(
  messages: T[],
  nowMs: number
): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  let prev: { uid: string; at: number; kind: string } | null = null;
  for (const m of messages) {
    const at = tsMillis(m.createdAt) ?? nowMs;
    const key = vnDayKey(at);
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      g = { key, label: dayLabel(at, nowMs), rows: [] };
      groups.push(g);
      prev = null;
    }
    const showSender = !prev || prev.uid !== m.senderUid || at - prev.at > SAME_RUN_MS || m.kind === 'SYSTEM' || prev.kind === 'SYSTEM';
    g.rows.push({ message: m, showSender });
    prev = { uid: m.senderUid, at, kind: m.kind };
  }
  return groups;
}

/** Gộp trang tin cũ và trang tin mới theo id, xếp cũ → mới. */
export function mergeMessagePages<T extends Pick<ChatMessage, 'id' | 'createdAt'>>(older: T[], latest: T[], nowMs: number): T[] {
  const byId = new Map<string, T>();
  for (const m of older) byId.set(m.id, m);
  for (const m of latest) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => {
    const d = (tsMillis(a.createdAt) ?? nowMs) - (tsMillis(b.createdAt) ?? nowMs);
    return d !== 0 ? d : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
