import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Phone, Video } from 'lucide-react';
import { canCallInRoom, type CallKind } from '../../../chat/callState';
import type { ChatRoomType } from '../../../chat/types';
import CallWindow from './CallWindow';
import { isInCall, startCall, useCallSession } from './callSession';

export interface CallButtonProps {
  roomId: string;
  roomType: ChatRoomType;
  /** Tên hiện trên khung cuộc gọi (tên nhóm hoặc tên người kia). */
  roomName?: string;
  disabled?: boolean;
}

/** Nút "Gọi" ở đầu khung chat: chọn Gọi thoại hoặc Gọi video. Không hiện ở kênh công ty và phòng trợ lý. */
export default function CallButton({ roomId, roomType, roomName, disabled }: CallButtonProps) {
  const session = useCallSession();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !boxRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  if (!canCallInRoom(roomType)) return null;

  const busy = isInCall(session);
  const blocked = disabled || busy;
  const title = busy ? 'Bạn đang trong một cuộc gọi' : 'Gọi';

  const choose = (kind: CallKind) => {
    setOpen(false);
    void startCall({ roomId, roomType, kind, roomName });
  };

  return (
    <div ref={boxRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={blocked}
        title={title}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Phone className="h-4 w-4" />
        <span className="hidden sm:inline">Gọi</span>
        <ChevronDown className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-1 w-44 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          <button
            type="button"
            role="menuitem"
            onClick={() => choose('AUDIO')}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
          >
            <Phone className="h-4 w-4" /> Gọi thoại
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => choose('VIDEO')}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
          >
            <Video className="h-4 w-4" /> Gọi video
          </button>
        </div>
      )}
      <CallWindow />
    </div>
  );
}
