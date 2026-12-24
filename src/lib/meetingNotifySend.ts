/**
 * Gửi thông báo lịch họp (Mục 27) bằng đúng cơ chế đang có: một bản ghi NOTICE trong erp_office_admin
 * (qua writeOfficeAdmin, kind NOTICE, status NEW) cho mỗi nhóm người nhận, cộng tin chat riêng từng người.
 * Nội dung soạn ở src/utils/meetingNotify.ts.
 */
import { openDirectRoom, sendText } from '../chat/chatStore';
import { saveOfficeBatch } from './officeAdminApi';
import type { OfficeActor, OfficeDoc } from '../utils/officeAdmin';
import { noticeDocs, type MeetingNotice } from '../utils/meetingNotify';

/**
 * Ghi các NOTICE (một lô, tối đa 20 bản ghi) rồi gửi tin chat. Trả về true nếu mọi thứ gửi được;
 * lỗi chat từng người chỉ ghi cảnh báo như trước.
 */
export async function sendMeetingNotices(
  actor: OfficeActor,
  meeting: Pick<OfficeDoc, 'id' | 'entity' | 'startsAt' | 'endsAt'>,
  notices: readonly MeetingNotice[],
): Promise<boolean> {
  const live = notices.filter((notice) => notice.uids.length > 0);
  if (!live.length) return true;
  let ok = true;
  const rows = noticeDocs(actor, meeting, live, new Date().toISOString());
  for (let i = 0; i < rows.length; i += 20) {
    try {
      await saveOfficeBatch(rows.slice(i, i + 20));
    } catch (err) {
      ok = false;
      console.warn('Không ghi được thông báo họp', err);
    }
  }
  const sender = { uid: actor.uid, name: actor.name || 'Nhân sự' };
  await Promise.all(live.flatMap((notice) => notice.uids.map(async (other) => {
    try {
      const roomId = await openDirectRoom(actor.uid, other, meeting.entity);
      await sendText(roomId, sender, notice.chat);
    } catch (err) {
      console.warn('Không gửi được tin báo họp', err);
    }
  })));
  return ok;
}
