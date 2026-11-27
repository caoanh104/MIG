// CHỖ GẮN CHO GÓI C (tệp đính kèm). Gói C thay nội dung file này bằng bản gọi `grantChatFile`.
// Giao diện (Gói B) chỉ gọi đúng các hàm dưới đây, nên Gói C giữ nguyên chữ ký.

export const CHAT_FILES_DISABLED_MESSAGE = 'Chưa bật tải tệp';

/** Mở/tải tệp trong `chat/{roomId}/{messageId}/{tên}` (hoặc ảnh trong khối AI). Trả về URL tạm để mở. */
export async function openChatFile(path: string): Promise<string> {
  void path;
  throw new Error(CHAT_FILES_DISABLED_MESSAGE);
}
