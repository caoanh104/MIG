// Nhắc tên bằng "@": tìm đoạn đang gõ, gợi ý người, tách uid khi gửi, tô đậm khi hiển thị. Logic thuần.
import { LIMITS } from './types';
import { foldVi, type ChatPerson } from './roomList';

/**
 * Đoạn "@..." ngay trước con trỏ (chưa có khoảng trắng kép / xuống dòng).
 * Trả về vị trí ký tự "@" và chữ đã gõ sau nó, hoặc null nếu không đang nhắc tên.
 */
export function activeMentionQuery(textBeforeCaret: string): { start: number; query: string } | null {
  const at = textBeforeCaret.lastIndexOf('@');
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(textBeforeCaret[at - 1])) return null; // "abc@x" là email, không phải nhắc tên
  const query = textBeforeCaret.slice(at + 1);
  if (query.length > 40 || /\n/.test(query) || /\s{2,}/.test(query)) return null;
  return { start: at, query };
}

/** Gợi ý tối đa `max` người, khớp không dấu theo tên hoặc phòng ban. Bỏ chính mình. */
export function suggestMentions(query: string, people: ChatPerson[], myUid: string, max = 6): ChatPerson[] {
  const q = foldVi(query);
  const scored: { p: ChatPerson; score: number }[] = [];
  for (const p of people) {
    if (p.uid === myUid) continue;
    const name = foldVi(p.name);
    let score = -1;
    if (!q) score = 1;
    else if (name.startsWith(q)) score = 3;
    else if (name.split(/\s+/).some((w) => w.startsWith(q))) score = 2;
    else if (name.includes(q) || foldVi(p.departmentName || '').includes(q)) score = 1;
    if (score >= 0) scored.push({ p, score });
  }
  scored.sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name, 'vi'));
  return scored.slice(0, max).map((s) => s.p);
}

/** Thay đoạn "@abc" đang gõ bằng "@Tên Đầy Đủ ". Trả về chuỗi mới và vị trí con trỏ. */
export function insertMention(
  text: string,
  caret: number,
  person: ChatPerson
): { text: string; caret: number } {
  const active = activeMentionQuery(text.slice(0, caret));
  if (!active) return { text, caret };
  const inserted = '@' + person.name + ' ';
  const next = text.slice(0, active.start) + inserted + text.slice(caret);
  return { text: next, caret: active.start + inserted.length };
}

/**
 * Lấy uid được nhắc từ nội dung tin: tên nào xuất hiện sau "@" thì tính.
 * Tên dài khớp trước để "@Nguyễn Văn An" không bị nhận nhầm là "@Nguyễn Văn".
 */
export function extractMentions(text: string, people: ChatPerson[], myUid?: string): string[] {
  const sorted = [...people].filter((p) => p.name.trim()).sort((a, b) => b.name.length - a.name.length);
  const found: string[] = [];
  const taken: [number, number][] = [];
  for (const p of sorted) {
    const needle = '@' + p.name;
    let from = 0;
    while (true) {
      const i = text.indexOf(needle, from);
      if (i < 0) break;
      from = i + needle.length;
      const end = i + needle.length;
      const before = i === 0 ? ' ' : text[i - 1];
      const after = end >= text.length ? ' ' : text[end];
      if (!/\s/.test(before) || /[\p{L}\p{N}]/u.test(after)) continue;
      if (taken.some(([s, e]) => i < e && end > s)) continue;
      taken.push([i, end]);
      if (p.uid !== myUid && !found.includes(p.uid)) found.push(p.uid);
      break;
    }
  }
  return found.slice(0, LIMITS.mentions);
}

export type TextSegment = { text: string; mention?: string };

/** Tách nội dung thành đoạn thường và đoạn "@Tên" (của người trong `mentions`) để tô đậm. */
export function splitMentionSegments(text: string, mentions: string[] | undefined, people: Map<string, ChatPerson>): TextSegment[] {
  const names = (mentions || [])
    .map((uid) => ({ uid, name: people.get(uid)?.name || '' }))
    .filter((m) => m.name)
    .sort((a, b) => b.name.length - a.name.length);
  if (!names.length) return [{ text }];
  const out: TextSegment[] = [];
  let i = 0;
  let buf = '';
  while (i < text.length) {
    let hit: { uid: string; name: string } | undefined;
    if (text[i] === '@') hit = names.find((m) => text.startsWith('@' + m.name, i));
    if (hit) {
      if (buf) out.push({ text: buf });
      buf = '';
      out.push({ text: '@' + hit.name, mention: hit.uid });
      i += hit.name.length + 1;
    } else {
      buf += text[i];
      i++;
    }
  }
  if (buf) out.push({ text: buf });
  return out;
}
