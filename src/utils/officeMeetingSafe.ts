/**
 * Mục 27: các phép xét nhỏ để lưu cuộc họp, biên bản và đăng ký xe không sai.
 * Logic thuần, không gọi Firebase. Quyền thật vẫn do máy chủ xét (functions/src/officeAdminWrite.ts).
 */
import { followUp, hourKeys, type Conclusion, type OfficeDoc } from './officeAdmin';

export const STALE_MEETING_MESSAGE =
  'Cuộc họp này vừa có bản mới hơn do người khác lưu. Chép lại phần đang nhập, bấm Đóng rồi mở lại cuộc họp để nhập trên bản mới.';

/**
 * Bản đang mở trên form đã cũ so với bản đang lưu chưa.
 * stored: bản trong danh sách đang tải; không có (hồ sơ mới hoặc chưa tải) thì không kết luận được.
 */
export function draftIsStale(
  draft: Pick<OfficeDoc, 'updatedAt'>,
  stored: Pick<OfficeDoc, 'updatedAt'> | null | undefined,
): boolean {
  return Boolean(stored) && stored!.updatedAt !== draft.updatedAt;
}

/**
 * Điều kiện "chưa ai sửa" gửi kèm cho máy chủ: mốc cập nhật của bản mình đã mở.
 * Không có bản đang lưu thì không gửi (hồ sơ mới). Hồ sơ cũ thiếu mốc cập nhật cũng không gửi,
 * vì máy chủ hiểu mốc rỗng là "hồ sơ phải chưa tồn tại".
 */
export function ifMatchOf(
  draft: Pick<OfficeDoc, 'updatedAt'>,
  stored: Pick<OfficeDoc, 'updatedAt'> | null | undefined,
): string | undefined {
  return stored && draft.updatedAt ? draft.updatedAt : undefined;
}

/** Sửa lịch họp không làm mất trạng thái "Đã có biên bản" hay "Đã hủy". */
export function meetingStatusOnSave(status: string): 'SCHEDULED' | 'MINUTED' | 'CANCELLED' {
  return status === 'CANCELLED' || status === 'MINUTED' ? status : 'SCHEDULED';
}

/** Máy chủ chỉ cho người lập sửa lịch họp. Cuộc họp chưa lưu thì người đang nhập là người lập. */
export function canEditMeeting(stored: Pick<OfficeDoc, 'ownerUid'> | null | undefined, uid: string): boolean {
  return !stored || stored.ownerUid === uid;
}

/**
 * Ai hủy được cuộc họp, khớp cancelMeeting trên máy chủ: người lập; hoặc Văn phòng / Ban TGĐ / quản trị,
 * riêng họp mật thì phải là Ban TGĐ, trưởng phòng Hành chính hoặc quản trị (board).
 */
export function canCancelMeetingAs(
  meeting: Pick<OfficeDoc, 'ownerUid' | 'confidential'>,
  uid: string,
  access: { manager: boolean; board: boolean },
): boolean {
  if (meeting.ownerUid === uid) return true;
  return access.manager && (!meeting.confidential || access.board);
}

type VehicleSlot = Pick<OfficeDoc, 'bookingId' | 'slotKey'>;

/**
 * Ô giờ xe thật sự trùng với khung giờ muốn đăng ký. Truy vấn lấy rộng hơn một giờ về phía trước,
 * nên phải so lại theo từng giờ: phiếu 08:00–10:00 không trùng phiếu 10:00–12:00.
 */
export function clashingVehicleSlots<T extends VehicleSlot>(
  slots: readonly T[],
  bookingId: string,
  startsAt: string,
  endsAt: string,
): T[] {
  const keys = hourKeys(startsAt, endsAt);
  return slots.filter((slot) => slot.bookingId !== bookingId && keys.includes(slot.slotKey));
}

type TaskSource = Pick<OfficeDoc, 'kind' | 'conclusions'>;

const taskIdsOf = (doc: TaskSource | null | undefined): string[] => (
  doc && doc.kind === 'MEETING' && Array.isArray(doc.conclusions)
    ? doc.conclusions.map((row) => row?.taskId || '').filter(Boolean)
    : []
);

/**
 * Mã việc cần đọc trạng thái. Việc của biên bản đang mở luôn được đọc (kể cả cuộc họp rất cũ nằm cuối danh sách),
 * sau đó mới tới các cuộc họp khác cho đủ `cap` mã.
 */
export function taskIdsToRead(docs: readonly TaskSource[], open: TaskSource | null | undefined, cap = 40): string[] {
  const first = [...new Set(taskIdsOf(open))];
  const rest = [...new Set(docs.flatMap(taskIdsOf))].filter((id) => !first.includes(id));
  return [...first, ...rest.slice(0, Math.max(0, cap))];
}

type NoticeLike = Pick<OfficeDoc, 'kind' | 'ownerUid' | 'participantUids'>;

/** Thông báo gửi tới mình (tính vào số đếm) và thông báo mình đã gửi cho người khác (chỉ để xem lại). */
export function splitNotices<T extends NoticeLike>(docs: readonly T[], uid: string): { received: T[]; sent: T[] } {
  const notices = docs.filter((doc) => doc.kind === 'NOTICE');
  const mine = (doc: T) => Array.isArray(doc.participantUids) && doc.participantUids.includes(uid);
  return {
    received: notices.filter(mine),
    sent: notices.filter((doc) => !mine(doc) && doc.ownerUid === uid),
  };
}

/**
 * Nhãn theo dõi việc của một cuộc họp trong danh sách. Cuộc họp có việc chưa được đọc trạng thái
 * (nằm ngoài phần đã tải) thì chỉ nêu số việc, không báo sai là "0 việc đã xong".
 */
export function followUpLabel(
  conclusions: readonly Conclusion[],
  statuses: Readonly<Record<string, string>>,
  readIds: readonly string[],
): string {
  const rows = (Array.isArray(conclusions) ? conclusions : []).filter((row) => row.text.trim());
  const unread = rows.some((row) => row.taskId && !readIds.includes(row.taskId));
  if (rows.length && unread) return `${rows.length} việc phát sinh`;
  return followUp(rows, Object.entries(statuses).map(([id, status]) => ({ id, status }))).label;
}

/** Mốc giờ ISO (giờ quốc tế) -> "15:04 23/12/2026" theo giờ Việt Nam. Giá trị lạ thì trả ''. */
export function vnDateTime(iso: string): string {
  const at = Date.parse(iso || '');
  if (!Number.isFinite(at)) return '';
  const local = new Date(at + 7 * 3600_000).toISOString();
  return `${local.slice(11, 16)} ${local.slice(8, 10)}/${local.slice(5, 7)}/${local.slice(0, 4)}`;
}

/**
 * Người có tên trong phiếu (người lập hoặc người đi cùng). Máy chủ không cho người này tự duyệt,
 * tự chuyển Kế toán phiếu của mình (notParty trong functions/src/officeAdminWrite.ts).
 */
export function isPartyOf(doc: Pick<OfficeDoc, 'ownerUid' | 'participantUids'>, uid: string): boolean {
  return Boolean(uid) && (doc.ownerUid === uid || (Array.isArray(doc.participantUids) && doc.participantUids.includes(uid)));
}
