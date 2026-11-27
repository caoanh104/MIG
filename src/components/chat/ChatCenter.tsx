// Trung tâm tin nhắn cho nhân sự nội bộ. Export default để lazy-load (React.lazy).
import React, { useEffect, useState } from 'react';
import { MessagesSquare } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { aiRoomId, type ChatRecordRef, type ChatRoom } from '../../chat/types';
import { isChatStaff } from '../../chat/messageRules';
import { createGroupRoom, openDirectRoom } from '../../chat/chatStore';
import { useAuthUid, useChatPeople, useChatRooms, type RoomsState } from './useChat';
import { RoomListPanel } from './RoomListPanel';
import { MessagePane } from './MessagePane';
import { NewChatDialog } from './NewChatDialog';
import { ChatAttachSlot, ChatCallSlot, type ChatAttachSlotProps, type ChatCallSlotProps } from './slots';

export interface ChatCenterProps {
  onClose?: () => void;
  /** Mở sẵn một phòng (ví dụ từ thông báo). */
  initialRoomId?: string;
  /** Dữ liệu phòng từ nơi gọi (nút "Tin nhắn" đã lắng nghe sẵn), tránh lắng nghe trùng. */
  roomsState?: RoomsState;
  /** Mở màn hình hồ sơ thật sau khi đã kiểm tra quyền. Không truyền thì hiện bảng xem nhanh. */
  onOpenRecord?: (record: ChatRecordRef) => void;
  /** CHỖ GẮN GÓI E: nút "Gọi" ở đầu khung chat. Mặc định dùng ChatCallSlot trong slots.tsx. */
  renderCallButton?: (props: ChatCallSlotProps) => React.ReactNode;
  /** CHỖ GẮN GÓI C: nút đính kèm tệp cạnh hộp soạn tin. Mặc định dùng ChatAttachSlot trong slots.tsx. */
  renderAttachButton?: (props: ChatAttachSlotProps) => React.ReactNode;
}

const defaultCall = (p: ChatCallSlotProps) => <ChatCallSlot {...p} />;
const defaultAttach = (p: ChatAttachSlotProps) => <ChatAttachSlot {...p} />;

export default function ChatCenter({
  onClose,
  initialRoomId,
  roomsState,
  onOpenRecord,
  renderCallButton = defaultCall,
  renderAttachButton = defaultAttach,
}: ChatCenterProps) {
  const { currentUser } = useERP();
  const uid = useAuthUid();
  const own = useChatRooms(roomsState ? null : uid);
  const state = roomsState ?? own;
  const { people, byUid } = useChatPeople();
  const [activeRoomId, setActiveRoomId] = useState<string | null>(initialRoomId ?? null);
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<'dm' | 'group' | null>(null);

  // Màn hình rộng: tự mở phòng đầu tiên cho đỡ trống.
  useEffect(() => {
    if (activeRoomId || !state.rooms.length) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(min-width: 768px)').matches) {
      setActiveRoomId(state.rooms[0].id);
    }
  }, [activeRoomId, state.rooms]);

  if (!currentUser || !isChatStaff(currentUser)) {
    return (
      <div className="h-full flex items-center justify-center p-8 text-center text-sm text-slate-600 bg-white">
        Tin nhắn nội bộ chỉ dành cho nhân sự MIG đang làm việc.
      </div>
    );
  }
  if (!uid) {
    return <div className="h-full flex items-center justify-center p-8 text-sm text-slate-600 bg-white">Đang kiểm tra đăng nhập…</div>;
  }

  // Phòng Trợ lý MIG riêng (ai_<uid>) do máy chủ tạo khi hỏi lần đầu. Chưa có thì hiện sẵn một phòng tạm
  // để người dùng hỏi được ngay; câu hỏi đầu tiên sẽ tạo phòng thật cùng id.
  const aiId = aiRoomId(uid);
  const aiVirtual = !state.rooms.some((r) => r.id === aiId);
  const rooms: ChatRoom[] = aiVirtual
    ? [...state.rooms, { id: aiId, type: 'AI', name: 'Trợ lý MIG', memberUids: [uid], createdBy: uid } as unknown as ChatRoom]
    : state.rooms;
  const activeRoom = rooms.find((r) => r.id === activeRoomId) || null;
  const myName = currentUser.fullName || currentUser.email || 'Nhân sự';

  return (
    <div className="h-full w-full flex bg-white overflow-hidden">
      <div className={`${activeRoomId ? 'hidden md:flex' : 'flex'} flex-col w-full md:w-80 lg:w-96 md:border-r border-slate-200 min-h-0`}>
        <RoomListPanel
          rooms={rooms}
          reads={state.reads}
          counts={state.counts}
          myUid={uid}
          people={byUid}
          activeRoomId={activeRoomId}
          search={search}
          onSearch={setSearch}
          onSelect={setActiveRoomId}
          onNewGroup={() => setDialog('group')}
          onNewDirect={() => setDialog('dm')}
          onClose={onClose}
          loading={state.loading}
          error={state.error}
        />
      </div>

      <div className={`${activeRoomId ? 'flex' : 'hidden md:flex'} flex-1 flex-col min-w-0 min-h-0`}>
        {activeRoom ? (
          <MessagePane
            key={activeRoom.id}
            room={activeRoom}
            virtual={activeRoom.id === aiId && aiVirtual}
            myUid={uid}
            myName={myName}
            profile={currentUser}
            people={people}
            peopleByUid={byUid}
            myRead={state.reads[activeRoom.id]}
            onBack={() => setActiveRoomId(null)}
            onOpenRecord={onOpenRecord}
            renderCallButton={renderCallButton}
            renderAttachButton={renderAttachButton}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-slate-500 bg-slate-50 p-8 text-center">
            <MessagesSquare className="w-12 h-12 text-slate-300" aria-hidden />
            {activeRoomId ? (
              <p className="text-sm">Đang mở cuộc trò chuyện…</p>
            ) : (
              <p className="text-sm">Chọn một cuộc trò chuyện bên trái, hoặc bấm "Nhắn riêng" để bắt đầu.</p>
            )}
          </div>
        )}
      </div>

      {dialog && (
        <NewChatDialog
          mode={dialog}
          people={people}
          myUid={uid}
          onClose={() => setDialog(null)}
          onDirect={async (other) => {
            const id = await openDirectRoom(uid, other, currentUser.entity);
            setDialog(null);
            setActiveRoomId(id);
          }}
          onGroup={async (name, uids) => {
            const id = await createGroupRoom({ myUid: uid, name, memberUids: uids, entity: currentUser.entity });
            setDialog(null);
            setActiveRoomId(id);
          }}
        />
      )}
    </div>
  );
}
