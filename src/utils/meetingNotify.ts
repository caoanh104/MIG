/**
 * Mục 27 – Lịch họp: mời cả phòng và soạn thông báo khi tạo / sửa / hủy cuộc họp.
 * Logic thuần, không gọi Firebase. Nơi gửi (bản ghi NOTICE + tin chat riêng) nằm ở src/lib/meetingNotifySend.ts.
 *
 * Quy tắc:
 * - Tạo mới: mọi người được mời (trừ người thao tác) nhận lời mời như trước.
 * - Sửa: người mới thêm nhận lời mời; người bị bỏ nhận "không còn trong danh sách"; người vẫn được mời chỉ nhận
 *   "Đã đổi ..." khi tiêu đề, giờ, phòng, liên kết hoặc chủ trì đổi. Chỉ sửa chương trình, tài liệu, phạm vi BGĐ
 *   thì không báo ai (nếu đã có thay đổi đáng báo thì ghi thêm một dòng "chương trình/tài liệu cũng đã cập nhật").
 * - Hủy: mọi người được mời (trừ người hủy) nhận "Đã hủy cuộc họp ..." kèm lý do nếu có.
 * - Họp mật (trước hoặc sau khi sửa): nội dung không lộ tiêu đề / chi tiết, chỉ báo chung và nhắc mở Mục 27.
 */
import { inviteText, newOffice, type OfficeActor, type OfficeDoc } from './officeAdmin';

/** Giới hạn participantUids của writeOfficeAdmin (shape: participantUids.length <= 40). */
export const MAX_MEETING_PARTICIPANTS = 40;

export type MeetingNoticeKind = 'INVITE' | 'CHANGE' | 'REMOVED' | 'CANCELLED';

export interface MeetingNotice {
  kind: MeetingNoticeKind;
  /** Người nhận, đã bỏ người thao tác, không trùng. */
  uids: string[];
  /** Tiêu đề bản ghi NOTICE (<= 300 ký tự). */
  title: string;
  /** Nội dung bản ghi NOTICE (<= 1500 ký tự). */
  body: string;
  /** Nội dung tin chat riêng (<= 1500 ký tự). */
  chat: string;
  confidential: boolean;
}

export interface MeetingChange {
  label: string;
  from: string;
  to: string;
}

type MeetingFields = Pick<OfficeDoc,
  'id' | 'title' | 'startsAt' | 'endsAt' | 'roomId' | 'onlineLink' | 'chairUid' | 'chairName' | 'participantUids'
  | 'confidential' | 'agenda' | 'attachments' | 'status'>;

export const SECRET_TITLE = 'Lịch họp nội bộ';
export const SECRET_CHANGE = 'Có thay đổi lịch họp nội bộ liên quan đến bạn. Mở Mục 27 (Hành chính) để xem.';

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** "2026-12-18T08:30" -> "08:30 18/12/2026". Giá trị lạ thì giữ nguyên. */
export function formatWhen(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/.exec(value || '');
  if (!m) return value || 'chưa chốt';
  return m[4] ? `${m[4]} ${m[3]}/${m[2]}/${m[1]}` : `${m[3]}/${m[2]}/${m[1]}`;
}

/** Khoảng giờ gọn: cùng ngày thì "08:30–09:30 18/12/2026". */
export function formatRange(startsAt: string, endsAt: string): string {
  if (!startsAt) return 'chưa chốt giờ';
  if (!endsAt) return formatWhen(startsAt);
  if (startsAt.slice(0, 10) === endsAt.slice(0, 10) && startsAt.includes('T') && endsAt.includes('T')) {
    return `${startsAt.slice(11, 16)}–${endsAt.slice(11, 16)} ${formatWhen(startsAt.slice(0, 10))}`;
  }
  return `${formatWhen(startsAt)} – ${formatWhen(endsAt)}`;
}

function others(uids: readonly string[], actorUid: string): string[] {
  return [...new Set(uids.filter((id) => id && id !== actorUid))];
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Các thay đổi đáng báo (cũ -> mới). Chương trình / tài liệu / phạm vi không nằm ở đây. */
export function meetingChanges(before: MeetingFields, after: MeetingFields, roomName: (id: string) => string): MeetingChange[] {
  const rows: MeetingChange[] = [];
  if (before.title.trim() !== after.title.trim()) rows.push({ label: 'Tiêu đề', from: before.title.trim(), to: after.title.trim() });
  if (before.startsAt !== after.startsAt || before.endsAt !== after.endsAt) {
    const day = before.startsAt.slice(0, 10) !== after.startsAt.slice(0, 10);
    rows.push({ label: day ? 'Ngày giờ' : 'Giờ', from: formatRange(before.startsAt, before.endsAt), to: formatRange(after.startsAt, after.endsAt) });
  }
  if (before.roomId !== after.roomId) {
    const name = (id: string) => (id ? roomName(id) || 'phòng khác' : 'không dùng phòng');
    rows.push({ label: 'Phòng', from: name(before.roomId), to: name(after.roomId) });
  }
  if (before.onlineLink.trim() !== after.onlineLink.trim()) {
    rows.push({ label: 'Liên kết', from: before.onlineLink.trim() || 'không có', to: after.onlineLink.trim() || 'không có' });
  }
  if (before.chairUid !== after.chairUid || before.chairName.trim() !== after.chairName.trim()) {
    rows.push({ label: 'Chủ trì', from: before.chairName.trim() || 'chưa rõ', to: after.chairName.trim() || 'chưa rõ' });
  }
  return rows;
}

function inviteNotice(meeting: MeetingFields, uids: string[], secret: boolean): MeetingNotice {
  const text = inviteText(meeting);
  return {
    kind: 'INVITE',
    uids,
    title: secret ? SECRET_TITLE : cut(`Mời họp: ${meeting.title}`, 300),
    body: secret ? 'Bạn có một lịch họp nội bộ. Mở Mục 27 (Hành chính) để xem chi tiết.' : text,
    chat: secret ? 'Bạn có một lịch họp nội bộ. Mở Mục 27 (Hành chính) để xem chi tiết.' : text,
    confidential: secret,
  };
}

/**
 * Thông báo khi lưu cuộc họp. before = bản đang lưu trên máy chủ (null nếu tạo mới).
 * Không trả gì nếu cuộc họp đang ở trạng thái hủy.
 */
export function meetingSaveNotices(
  before: MeetingFields | null,
  after: MeetingFields,
  actorUid: string,
  roomName: (id: string) => string,
): MeetingNotice[] {
  if (after.status === 'CANCELLED') return [];
  const now = others(after.participantUids, actorUid);
  const wasLive = Boolean(before) && before!.status !== 'CANCELLED';
  if (!before || !wasLive) return now.length ? [inviteNotice(after, now, after.confidential)] : [];

  const secret = before.confidential || after.confidential;
  const old = others(before.participantUids, actorUid);
  const added = now.filter((id) => !old.includes(id));
  const removed = old.filter((id) => !now.includes(id));
  const kept = now.filter((id) => old.includes(id));
  const out: MeetingNotice[] = [];

  if (added.length) out.push(inviteNotice(after, added, after.confidential));

  const changes = meetingChanges(before, after, roomName);
  if (kept.length && changes.length) {
    const extra = (before.agenda.trim() !== after.agenda.trim() || !sameList(before.attachments, after.attachments))
      ? '\nChương trình / tài liệu cũng đã cập nhật.' : '';
    const lines = changes.map((row) => `- ${row.label}: ${row.from} → ${row.to}`).join('\n');
    const body = cut(`Cuộc họp "${after.title.trim()}" đã đổi:\n${lines}${extra}\nMở Mục 27 (Hành chính) để xem lịch.`, 1500);
    out.push({
      kind: 'CHANGE',
      uids: kept,
      title: secret ? SECRET_TITLE : cut(`Đã đổi lịch họp: ${after.title.trim()}`, 300),
      body: secret ? SECRET_CHANGE : body,
      chat: secret ? SECRET_CHANGE : body,
      confidential: secret,
    });
  }

  if (removed.length) {
    const body = `Bạn không còn trong danh sách họp "${before.title.trim()}" (${formatRange(before.startsAt, before.endsAt)}).`;
    out.push({
      kind: 'REMOVED',
      uids: removed,
      title: secret ? SECRET_TITLE : cut(`Không còn trong danh sách họp: ${before.title.trim()}`, 300),
      body: secret ? SECRET_CHANGE : cut(body, 1500),
      chat: secret ? SECRET_CHANGE : cut(body, 1500),
      confidential: secret,
    });
  }
  return out;
}

/** Thông báo khi hủy: mọi người được mời trừ người hủy. */
export function meetingCancelNotices(meeting: MeetingFields, actorUid: string, reason = ''): MeetingNotice[] {
  const uids = others(meeting.participantUids, actorUid);
  if (!uids.length) return [];
  const why = reason.trim() ? ` Lý do: ${cut(reason.trim(), 300)}` : '';
  const body = cut(`Đã hủy cuộc họp "${meeting.title.trim()}" (${formatRange(meeting.startsAt, meeting.endsAt)}).${why}`, 1500);
  const secret = meeting.confidential;
  return [{
    kind: 'CANCELLED',
    uids,
    title: secret ? SECRET_TITLE : cut(`Đã hủy cuộc họp: ${meeting.title.trim()}`, 300),
    body: secret ? SECRET_CHANGE : body,
    chat: secret ? SECRET_CHANGE : body,
    confidential: secret,
  }];
}

/** Bản ghi NOTICE cho một nhóm người nhận (tách nhóm > 40 người cho khớp giới hạn của writeOfficeAdmin). */
export function noticeDocs(actor: OfficeActor, meeting: Pick<OfficeDoc, 'id' | 'entity' | 'startsAt' | 'endsAt'>, notices: readonly MeetingNotice[], nowIso: string): OfficeDoc[] {
  const rows: OfficeDoc[] = [];
  notices.forEach((notice) => {
    for (let i = 0; i < notice.uids.length; i += MAX_MEETING_PARTICIPANTS) {
      rows.push(newOffice('NOTICE', actor, nowIso, {
        title: notice.title,
        body: notice.body,
        status: 'NEW',
        participantUids: notice.uids.slice(i, i + MAX_MEETING_PARTICIPANTS),
        sourceId: meeting.id,
        entity: meeting.entity,
        startsAt: meeting.startsAt,
        endsAt: meeting.endsAt,
        confidential: notice.confidential,
      }));
    }
  });
  return rows;
}

// ---------------- Mời cả phòng ----------------

export interface InvitePerson {
  id: string;
  fullName: string;
  departmentCode?: string;
  departmentName?: string;
  entity?: string;
  status?: string;
  accountKind?: string;
}

export interface DepartmentGroup {
  code: string;
  name: string;
  uids: string[];
  /** Người được thêm vì kiêm nhiệm / biệt phái / điều chuyển vào phòng (không thuộc phòng theo tài khoản). */
  concurrentUids?: string[];
}

/** Người kiêm nhiệm vào một phòng (utils/deptMembership.ts → concurrentLinks). */
export interface InviteConcurrent {
  uid: string;
  departmentCode: string;
  entity: string;
}

/**
 * Nhóm nhân sự đang làm việc theo phòng ban, chỉ lấy người cùng pháp nhân với cuộc họp (hoặc tài khoản ALL).
 * people là danh sách PeoplePicker đang dùng (đã lọc ACTIVE, không phải khách). Lọc lại cho chắc.
 * concurrent: người kiêm nhiệm vào phòng tại pháp nhân của cuộc họp, được cộng vào phòng đó
 * (chỉ khi người đó có trong people). Một mục tính vào nhiều phòng cho nhiều link, nên người đó có mặt ở
 * từng phòng. Chỉ ảnh hưởng danh sách mời, không cấp quyền.
 */
export function departmentGroups(people: readonly InvitePerson[], entity: string, concurrent: readonly InviteConcurrent[] = [], labelOf: (code: string) => string = (code) => code): DepartmentGroup[] {
  const map = new Map<string, DepartmentGroup>();
  const usable = (person: InvitePerson | undefined): person is InvitePerson => (
    !!person && !!person.id && (!person.status || person.status === 'ACTIVE') && person.accountKind !== 'CUSTOMER'
  );
  people.forEach((person) => {
    if (!usable(person) || !person.departmentCode) return;
    if (entity && person.entity && person.entity !== 'ALL' && person.entity !== entity) return;
    const row = map.get(person.departmentCode) || { code: person.departmentCode, name: person.departmentName || person.departmentCode, uids: [] };
    if (!row.uids.includes(person.id)) row.uids.push(person.id);
    map.set(person.departmentCode, row);
  });
  concurrent.forEach((link) => {
    if (!link.departmentCode || (entity && link.entity !== entity)) return;
    if (!usable(people.find((person) => person.id === link.uid))) return;
    const row = map.get(link.departmentCode) || { code: link.departmentCode, name: labelOf(link.departmentCode), uids: [] };
    if (row.uids.includes(link.uid)) return;
    row.uids.push(link.uid);
    row.concurrentUids = [...(row.concurrentUids || []), link.uid];
    map.set(link.departmentCode, row);
  });
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

/** Tích phòng: thêm cả phòng; bỏ tích: rút cả phòng ra (người tạo/chủ trì được thêm lại khi lưu). */
export function toggleDepartment(selected: readonly string[], group: DepartmentGroup, on: boolean): string[] {
  if (on) return [...new Set([...selected, ...group.uids])];
  return selected.filter((id) => !group.uids.includes(id));
}

/** 'all' khi mọi người trong phòng đã được mời, 'some' khi mới một phần. */
export function departmentState(selected: readonly string[], group: DepartmentGroup): 'all' | 'some' | 'none' {
  const hit = group.uids.filter((id) => selected.includes(id)).length;
  if (!hit) return 'none';
  return hit === group.uids.length ? 'all' : 'some';
}
