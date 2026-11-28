// Cầu nối giữa giao diện (Gói B) và Trợ lý MIG (Gói D).
import { askAssistant, type AssistantResult } from './assistant';

export { isAssistantMention } from './assistant';

/** Gửi câu hỏi cho trợ lý. Câu trả lời do Cloud Function ghi vào `chat_rooms/{roomId}/messages`. */
export async function askMigAssistant(roomId: string, question: string): Promise<AssistantResult> {
  return askAssistant(roomId, question);
}
