// Nút "Tin nhắn" (có số chưa đọc) trên thanh trên của khu quản trị. Mở ChatCenter bằng React.lazy.
// Đây là điểm gắn duy nhất vào giao diện sẵn có (Header.tsx chỉ render <ChatLauncher />).
import React, { Suspense, lazy, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bot, MessageSquare } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { isChatStaff } from '../../chat/messageRules';
import { unreadLabel } from '../../chat/unread';
import { useAuthUid, useChatRooms } from './useChat';
import { aiRoomId } from '../../chat/types';
import { Modal } from '../common/Modal';
import { ErrorBoundary } from '../ErrorBoundary';

const ChatCenter = lazy(() => import('./ChatCenter'));
// Báo cuộc gọi đến cả khi chưa mở khung tin nhắn.
const IncomingCallBanner = lazy(() => import('./call/IncomingCallBanner'));

function LauncherInner() {
  const uid = useAuthUid();
  const roomsState = useChatRooms(uid);
  const [open, setOpen] = useState(false);
  // Nút nổi "Trợ lý MIG" mở thẳng phòng trợ lý; nút "Tin nhắn" mở danh sách.
  const [startRoom, setStartRoom] = useState<string | undefined>(undefined);
  const label = unreadLabel(roomsState.total);

  return (
    <>
      <button
        type="button"
        onClick={() => { setStartRoom(undefined); setOpen(true); }}
        className="relative px-3 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
        title="Tin nhắn nội bộ"
        aria-label={label ? `Tin nhắn, ${label} tin chưa đọc` : 'Tin nhắn'}
      >
        <MessageSquare className="w-3.5 h-3.5" aria-hidden />
        <span>Tin nhắn</span>
        {label && (
          <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center shadow">
            {label}
          </span>
        )}
      </button>
      {uid && !open && createPortal(
        <button
          type="button"
          onClick={() => { setStartRoom(aiRoomId(uid)); setOpen(true); }}
          className="fixed bottom-20 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-violet-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-violet-600/30 hover:bg-violet-700"
          title="Hỏi Trợ lý MIG"
        >
          <Bot className="h-4 w-4" aria-hidden />
          <span>Trợ lý MIG</span>
        </button>,
        document.body
      )}
      {uid && createPortal(
        <ErrorBoundary title="Không hiện được cuộc gọi đến">
          <Suspense fallback={null}>
            <IncomingCallBanner uid={uid} />
          </Suspense>
        </ErrorBoundary>,
        document.body
      )}
      {/* Portal ra body: thanh trên có backdrop-blur nên `fixed` bên trong bị giới hạn trong thanh. */}
      {open && createPortal(
        <Modal open onClose={() => setOpen(false)} className="fixed inset-0 z-[60] bg-slate-950/50 flex items-stretch justify-center md:p-6">
          <div className="w-full max-w-6xl h-full md:h-[min(860px,calc(100vh-3rem))] bg-white md:rounded-2xl shadow-2xl overflow-hidden flex">
            <ErrorBoundary title="Không mở được tin nhắn">
              <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm text-slate-500">Đang mở tin nhắn…</div>}>
                <ChatCenter onClose={() => setOpen(false)} roomsState={roomsState} initialRoomId={startRoom} />
              </Suspense>
            </ErrorBoundary>
          </div>
        </Modal>,
        document.body
      )}
    </>
  );
}

/** Không hiện với khách (CUSTOMER), tài khoản khoá, hoặc khi chưa đăng nhập. */
export function ChatLauncher() {
  const { currentUser } = useERP();
  if (!currentUser || !isChatStaff(currentUser)) return null;
  return <LauncherInner />;
}
