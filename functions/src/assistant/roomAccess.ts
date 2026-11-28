// Ai được hỏi Trợ lý MIG trong một phòng. Tách riêng để kiểm thử và để khớp firestore.rules:
// kênh toàn công ty chỉ SUPREME_ADMIN, Ban TGĐ, Phòng HCNS được đăng (chatCompanyPoster),
// nên trợ lý cũng chỉ trả lời vào kênh đó khi người hỏi được đăng ở đó.
import { COMPANY_POSTER_DEPTS } from '../chatFiles';

export interface AssistantRoomInput {
  uid: string;
  roomId: string;
  type: string;
  memberUids: string[];
  role: string;
  departmentCode: string;
}

export type AssistantRoomDecision = { ok: true } | { ok: false; message: string };

export function assistantRoomDecision(input: AssistantRoomInput): AssistantRoomDecision {
  const { uid, roomId, type, memberUids } = input;
  if (type === 'COMPANY') {
    const poster = input.role === 'SUPREME_ADMIN' || COMPANY_POSTER_DEPTS.includes(input.departmentCode);
    return poster
      ? { ok: true }
      : { ok: false, message: 'Chỉ Ban Tổng Giám đốc và Phòng HCNS được hỏi Trợ lý MIG trong kênh toàn công ty. Hãy hỏi trong mục Trợ lý MIG.' };
  }
  const isMember = type === 'AI' ? roomId === 'ai_' + uid && memberUids.includes(uid) : memberUids.includes(uid);
  return isMember ? { ok: true } : { ok: false, message: 'Bạn không phải thành viên phòng này.' };
}
