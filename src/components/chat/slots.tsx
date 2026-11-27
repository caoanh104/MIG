// ============================================================================
// CHỖ CHỪA SẴN CHO GÓI C (tệp đính kèm) VÀ GÓI E (gọi điện)
// ----------------------------------------------------------------------------
// ChatCenter nhận hai prop `renderCallButton` và `renderAttachButton`. Nếu không truyền,
// nó dùng hai component mặc định bên dưới (hiện trả về null = không hiện nút).
//
// Cách gắn ít đụng nhau nhất: mỗi gói chỉ sửa thân component của mình trong file này
// (hoặc đổi thành re-export từ file riêng của gói), không cần sửa ChatCenter.
//   - Gói E: ChatCallSlot      -> nút "Gọi" ở đầu khung chat (bên phải tên phòng).
//   - Gói C: ChatAttachSlot    -> nút đính kèm tệp bên trái hộp soạn tin.
// ============================================================================
import React from 'react';
import type { ChatRoom } from '../../chat/types';

/** Ngữ cảnh cho nút "Gọi" (Gói E). */
export interface ChatCallSlotProps {
  room: ChatRoom;
  myUid: string;
  /** Tên hiển thị của phòng (DM: tên người kia). */
  roomTitle: string;
}

/** Ngữ cảnh cho nút đính kèm (Gói C). */
export interface ChatAttachSlotProps {
  room: ChatRoom;
  myUid: string;
  myName: string;
  /** false khi người dùng không được đăng trong phòng (ví dụ kênh công ty). */
  canPost: boolean;
  /** Tạo trước id tin nhắn để tải tệp lên `chat/{roomId}/{messageId}/{tên}`. */
  newMessageId: () => string;
  /** Gửi tin FILE sau khi tải tệp xong. `text` là chữ đang gõ trong hộp soạn tin (nếu muốn gửi kèm). */
  sendFiles: (args: {
    messageId: string;
    attachments: { path: string; name: string; size: number; contentType: string }[];
    text?: string;
  }) => Promise<void>;
  /** Hiện thông báo lỗi/tiến độ bằng dòng chữ dưới hộp soạn tin. */
  notify: (message: string) => void;
}

/** GÓI E thay thân hàm này. */
export function ChatCallSlot(_props: ChatCallSlotProps): React.ReactElement | null {
  return null;
}

/** GÓI C thay thân hàm này. */
export function ChatAttachSlot(_props: ChatAttachSlotProps): React.ReactElement | null {
  return null;
}
