/**
 * Lưu đồ V10.03 bước IV: Ban TGĐ duyệt hợp đồng xong thì báo Ban Công nghệ (chuẩn bị BOM, tài liệu) và
 * Kế toán (theo dõi cọc, công nợ). Dùng đúng cơ chế thông báo lịch họp (bản ghi NOTICE qua writeOfficeAdmin
 * + tin chat riêng, src/lib/meetingNotifySend.ts) và hàng việc (erp_projects, như việc sinh từ kết luận họp).
 * Lỗi gửi chỉ ghi cảnh báo, không làm hỏng bước duyệt hợp đồng.
 */
import type { ERPContract, ERPTask, ERPUserAccount } from '../types/erp';
import type { OfficeActor } from '../utils/officeAdmin';
import type { MeetingNotice } from '../utils/meetingNotify';
import { contractKickoff } from '../utils/contractGates';
import { sendMeetingNotices } from './meetingNotifySend';

export async function sendContractKickoff(
  contract: ERPContract,
  user: ERPUserAccount | null | undefined,
  uid: string,
  people: readonly ERPUserAccount[],
  saveTask: (task: ERPTask) => Promise<void>
): Promise<void> {
  if (!user || !uid) return;
  const actor: OfficeActor = {
    uid,
    name: user.fullName || 'Ban Tổng Giám đốc',
    departmentCode: user.departmentCode || '',
    departmentName: user.departmentName || '',
    entity: user.entity || 'MIG',
    role: user.role,
    status: user.status,
    accountKind: user.accountKind
  };
  const plan = contractKickoff(contract, people, uid);
  for (const task of plan.tasks) {
    try {
      await saveTask(task);
    } catch (err) {
      console.warn('Không tạo được việc cần làm sau khi duyệt hợp đồng', err);
    }
  }
  try {
    const notices: MeetingNotice[] = plan.notices.map((notice) => ({
      kind: notice.kind,
      uids: notice.uids,
      title: notice.title,
      body: notice.body,
      chat: notice.chat,
      confidential: notice.confidential
    }));
    await sendMeetingNotices(actor, { id: contract.id, entity: contract.entity || 'MIG', startsAt: '', endsAt: '' }, notices);
  } catch (err) {
    console.warn('Không gửi được thông báo hợp đồng đã duyệt', err);
  }
}
