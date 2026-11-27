// CHỖ GẮN CHO GÓI D (Trợ lý MIG). Gói D thay thân hàm bằng lời gọi callable `askMigAssistant`.
// Phòng `AI` chỉ Cloud Function ghi tin, nên hộp soạn tin trong phòng này gọi hàm này thay vì ghi Firestore.

export const ASSISTANT_DISABLED_MESSAGE = 'Trợ lý MIG chưa được bật.';

/** Gửi câu hỏi cho trợ lý. Câu trả lời do Cloud Function ghi vào `chat_rooms/{roomId}/messages`. */
export async function askMigAssistant(roomId: string, question: string): Promise<void> {
  void roomId;
  void question;
  throw new Error(ASSISTANT_DISABLED_MESSAGE);
}
