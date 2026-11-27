// Cột danh sách cuộc trò chuyện: tìm kiếm, nút Tạo nhóm / Nhắn riêng, nhóm theo loại, số chưa đọc.
import React from 'react';
import { BellOff, Bot, Building2, MessageCirclePlus, Search, User, Users, UsersRound, X } from 'lucide-react';
import type { ChatRead, ChatRoom } from '../../chat/types';
import type { ChatPerson } from '../../chat/roomList';
import { filterRooms, groupRooms, roomActivityMs, roomDisplayName } from '../../chat/roomList';
import { roomUnreadCount, unreadLabel } from '../../chat/unread';
import { shortWhen } from '../../chat/dayGroups';

const TYPE_ICON: Record<ChatRoom['type'], React.ComponentType<{ className?: string }>> = {
  COMPANY: Building2,
  DEPT: UsersRound,
  GROUP: Users,
  DM: User,
  AI: Bot,
};

const TYPE_TONE: Record<ChatRoom['type'], string> = {
  COMPANY: 'bg-indigo-600 text-white',
  DEPT: 'bg-teal-600 text-white',
  GROUP: 'bg-blue-600 text-white',
  DM: 'bg-slate-200 text-slate-700',
  AI: 'bg-violet-600 text-white',
};

interface Props {
  rooms: ChatRoom[];
  reads: Record<string, ChatRead | null>;
  counts: Record<string, number>;
  myUid: string;
  people: Map<string, ChatPerson>;
  activeRoomId: string | null;
  search: string;
  onSearch: (q: string) => void;
  onSelect: (roomId: string) => void;
  onNewGroup: () => void;
  onNewDirect: () => void;
  onClose?: () => void;
  loading: boolean;
  error: string | null;
}

export function RoomListPanel(props: Props) {
  const { rooms, reads, counts, myUid, people, activeRoomId } = props;
  const now = Date.now();
  const sections = groupRooms(filterRooms(rooms, props.search, myUid, people));

  return (
    <aside className="flex flex-col h-full min-h-0 bg-white" aria-label="Danh sách cuộc trò chuyện">
      <div className="px-4 pt-3 pb-2 border-b border-slate-200 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-black text-slate-900">Tin nhắn</h1>
          {props.onClose && (
            <button type="button" onClick={props.onClose} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Đóng tin nhắn">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={props.onNewDirect} className="h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-1.5">
            <MessageCirclePlus className="w-4 h-4" aria-hidden /> Nhắn riêng
          </button>
          <button type="button" onClick={props.onNewGroup} className="h-10 rounded-xl border border-blue-300 text-blue-700 hover:bg-blue-50 text-sm font-bold flex items-center justify-center gap-1.5">
            <Users className="w-4 h-4" aria-hidden /> Tạo nhóm
          </button>
        </div>
        <label className="flex items-center gap-2 rounded-xl border border-slate-300 px-3 h-10 focus-within:border-blue-500">
          <Search className="w-4 h-4 text-slate-400" aria-hidden />
          <input
            value={props.search}
            onChange={(e) => props.onSearch(e.target.value)}
            placeholder="Tìm người, nhóm hoặc nội dung"
            aria-label="Tìm cuộc trò chuyện"
            className="flex-1 outline-none text-sm bg-transparent"
          />
        </label>
      </div>

      <nav className="flex-1 min-h-0 overflow-y-auto py-1">
        {props.loading && <div className="px-4 py-6 text-sm text-slate-500">Đang tải cuộc trò chuyện…</div>}
        {props.error && <div className="px-4 py-4 text-sm text-red-700">{props.error}</div>}
        {!props.loading && !props.error && sections.length === 0 && (
          <div className="px-4 py-8 text-sm text-slate-500 text-center">
            {props.search ? 'Không tìm thấy cuộc trò chuyện phù hợp.' : 'Chưa có cuộc trò chuyện nào. Bấm "Nhắn riêng" để bắt đầu.'}
          </div>
        )}
        {sections.map((section) => (
          <div key={section.type} className="mb-1">
            <div className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">{section.label}</div>
            <ul>
              {section.rooms.map((room) => {
                const Icon = TYPE_ICON[room.type];
                const read = reads[room.id];
                const unreadCount = roomUnreadCount(room, read, counts[room.id]);
                const unread = unreadCount > 0;
                const count = unreadLabel(unreadCount);
                const active = room.id === activeRoomId;
                const name = roomDisplayName(room, myUid, people);
                return (
                  <li key={room.id}>
                    <button
                      type="button"
                      onClick={() => props.onSelect(room.id)}
                      aria-current={active ? 'true' : undefined}
                      className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${active ? 'bg-blue-50 border-l-4 border-blue-600 pl-3' : 'hover:bg-slate-50'}`}
                    >
                      <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${TYPE_TONE[room.type]}`}>
                        {room.type === 'DM' ? (
                          <span className="text-sm font-bold">{name.trim().split(/\s+/).pop()?.[0]?.toUpperCase() || '?'}</span>
                        ) : (
                          <Icon className="w-5 h-5" />
                        )}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="flex items-center gap-2">
                          <span className={`flex-1 truncate text-sm ${unread ? 'font-bold text-slate-900' : 'font-semibold text-slate-800'}`}>{name}</span>
                          <span className="text-[11px] text-slate-500 shrink-0">{shortWhen(room.lastMessagePreview ? roomActivityMs(room) : null, now)}</span>
                        </span>
                        <span className="flex items-center gap-2 mt-0.5">
                          <span className={`flex-1 truncate text-xs ${unread ? 'text-slate-800' : 'text-slate-500'}`}>
                            {room.lastMessagePreview || 'Chưa có tin nhắn'}
                          </span>
                          {read?.muted && <BellOff className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-label="Đã tắt thông báo" />}
                          {count && (
                            <span
                              className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${read?.muted ? 'bg-slate-300 text-slate-700' : 'bg-red-600 text-white'}`}
                              aria-label={`${count} tin chưa đọc`}
                            >
                              {count}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}
