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
import React, { useRef, useState } from 'react';
import { Paperclip } from 'lucide-react';
import type { ChatRoom } from '../../chat/types';
import { LIMITS } from '../../chat/types';
import { uploadChatFile, CHAT_MAX_FILE_BYTES } from '../../chat/files';
import { CallButton } from './call';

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
  /** info = true: thông báo tiến trình (màu xám), không phải lỗi. */
  notify: (message: string, info?: boolean) => void;
}

/** GÓI E thay thân hàm này. */
export function ChatCallSlot({ room, roomTitle }: ChatCallSlotProps): React.ReactElement | null {
  return <CallButton roomId={room.id} roomType={room.type} roomName={roomTitle} />;
}

/** GÓI C thay thân hàm này. */
export function ChatAttachSlot({ room, canPost, newMessageId, sendFiles, notify }: ChatAttachSlotProps): React.ReactElement | null {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  if (!canPost || room.type === 'AI') return null;

  const onPick = async (list: FileList | null) => {
    const files = Array.from(list || []).slice(0, LIMITS.attachments);
    if (input.current) input.current.value = '';
    if (!files.length) return;
    const tooBig = files.find((f) => f.size > CHAT_MAX_FILE_BYTES);
    if (tooBig) {
      notify(`Tệp "${tooBig.name}" lớn hơn 25 MB, chưa gửi được.`);
      return;
    }
    setBusy(true);
    try {
      const messageId = newMessageId();
      const attachments = [];
      for (let i = 0; i < files.length; i += 1) {
        notify(`Đang tải tệp ${i + 1}/${files.length}: ${files[i].name}`, true);
        attachments.push(await uploadChatFile(room.id, messageId, files[i]));
      }
      await sendFiles({ messageId, attachments });
      notify('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Chưa gửi được tệp. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-50"
        title="Gửi ảnh hoặc tệp (tối đa 25 MB)"
        aria-label="Gửi ảnh hoặc tệp"
      >
        <Paperclip className="w-5 h-5" aria-hidden />
      </button>
      <input ref={input} type="file" multiple hidden onChange={(e) => onPick(e.target.files)} />
    </>
  );
}
