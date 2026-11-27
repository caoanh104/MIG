// Khung tin nhắn của một phòng: đầu khung (tên, gọi, tắt thông báo), tin ghim, danh sách tin theo ngày, hộp soạn tin.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { ArrowLeft, Bell, BellOff, Info, Pin } from 'lucide-react';
import type { ChatMessage, ChatRead, ChatRecordRef, ChatRoom } from '../../chat/types';
import type { ChatPerson } from '../../chat/roomList';
import { roomDisplayName } from '../../chat/roomList';
import { groupByDay, mergeMessagePages } from '../../chat/dayGroups';
import { composerState, messagePreview, togglePin, type PosterProfile } from '../../chat/messageRules';
import { seenBy } from '../../chat/unread';
import { tsMillis } from '../../chat/time';
import {
  getMessage,
  loadOlderMessages,
  markRead,
  recallMessage,
  setMuted,
  setPinned,
  watchLatestMessages,
  watchRoomReads,
} from '../../chat/chatStore';
import { MessageBubble } from './MessageBubble';
import { Composer } from './Composer';
import type { ChatAttachSlotProps, ChatCallSlotProps } from './slots';

interface Props {
  room: ChatRoom;
  /**
   * Phòng Trợ lý MIG tạm (máy chủ chưa tạo phòng thật). Khi phòng thật xuất hiện thì lắng nghe lại tin,
   * không dựng lại cả khung, để hộp soạn tin giữ được thông báo lỗi của câu hỏi đầu tiên.
   */
  virtual?: boolean;
  myUid: string;
  myName: string;
  profile: PosterProfile | null;
  people: ChatPerson[];
  peopleByUid: Map<string, ChatPerson>;
  myRead: ChatRead | null | undefined;
  onBack: () => void;
  onOpenRecord?: (r: ChatRecordRef) => void;
  renderCallButton: (props: ChatCallSlotProps) => React.ReactNode;
  renderAttachButton: (props: ChatAttachSlotProps) => React.ReactNode;
}

const ROOM_KIND_TEXT: Record<ChatRoom['type'], string> = {
  COMPANY: 'Kênh thông báo toàn công ty',
  DEPT: 'Phòng ban',
  GROUP: 'Nhóm',
  DM: 'Nhắn riêng',
  AI: 'Trợ lý MIG trả lời bằng số liệu bạn được xem',
};

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function MessagePane(props: Props) {
  const { room, myUid, myName, people, peopleByUid, myRead } = props;
  const nowMs = useNow();
  const [latest, setLatest] = useState<ChatMessage[]>([]);
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reads, setReads] = useState<Record<string, ChatRead>>({});
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [extra, setExtra] = useState<Record<string, ChatMessage | null>>({});
  const [showPins, setShowPins] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const keepOffset = useRef<number | null>(null);
  const olderCursorSet = useRef(false);
  const latestRef = useRef<ChatMessage[]>([]);

  // Đổi phòng: đặt lại và lắng nghe 50 tin mới nhất.
  useEffect(() => {
    setLatest([]);
    setOlder([]);
    setCursor(null);
    setHasMore(false);
    setLoading(true);
    setError(null);
    setReplyTo(null);
    setExtra({});
    setShowPins(false);
    stickToBottom.current = true;
    olderCursorSet.current = false;
    latestRef.current = [];
    return watchLatestMessages(
      room.id,
      (msgs, oldest, more) => {
        // Tin bị đẩy ra khỏi cửa sổ 50 tin mới nhất (vì có tin mới) chuyển sang danh sách cũ, không biến mất.
        const keep = new Set(msgs.map((m) => m.id));
        const dropped = latestRef.current.filter((m) => !keep.has(m.id));
        if (dropped.length) setOlder((prev) => [...prev, ...dropped]);
        latestRef.current = msgs;
        setLatest(msgs);
        setLoading(false);
        // Con trỏ trang cũ chỉ lấy lần đầu; sau đó trang cũ tự giữ con trỏ của nó.
        if (!olderCursorSet.current) {
          setCursor(oldest);
          setHasMore(more);
          olderCursorSet.current = true;
        }
      },
      (err) => {
        setLoading(false);
        // Phòng Trợ lý MIG chưa được tạo (chưa hỏi lần nào): coi như chưa có tin.
        if (room.type === 'AI') return;
        setError('Không tải được tin nhắn của cuộc trò chuyện này.');
        console.warn('Nhắn tin: tin nhắn', err);
      }
    );
  }, [room.id, props.virtual]);

  // "Đã xem": chỉ phòng nhỏ.
  const smallRoom = room.type === 'DM' || room.type === 'GROUP';
  useEffect(() => {
    setReads({});
    if (!smallRoom) return;
    return watchRoomReads(room.id, setReads);
  }, [room.id, smallRoom]);

  const messages = useMemo(() => mergeMessagePages(older, latest, nowMs), [older, latest, nowMs]);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);

  // Đánh dấu đã đọc khi có tin mới hơn mốc đã đọc và cửa sổ đang mở.
  const newest = messages[messages.length - 1];
  const newestMs = newest ? tsMillis(newest.createdAt) : null;
  const readMs = tsMillis(myRead?.lastReadAt ?? null);
  const muted = Boolean(myRead?.muted);
  useEffect(() => {
    if (newestMs === null) return;
    if (readMs !== null && readMs >= newestMs) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    markRead(room.id, myUid, muted).catch((err) => console.warn('Nhắn tin: chưa ghi được đã đọc', err));
  }, [room.id, myUid, newestMs, readMs, muted]);

  // Tải tin được trả lời / được ghim nằm ngoài trang đang có.
  const pinnedIds = room.pinnedMessageIds || [];
  const neededIds = useMemo(() => {
    const ids = new Set<string>(pinnedIds);
    messages.forEach((m) => m.replyTo && ids.add(m.replyTo));
    return [...ids].filter((id) => !byId.has(id) && !(id in extra));
  }, [pinnedIds.join('|'), messages, byId, extra]);
  useEffect(() => {
    if (!neededIds.length) return;
    let alive = true;
    setExtra((prev) => ({ ...prev, ...Object.fromEntries(neededIds.map((id) => [id, null])) }));
    Promise.all(neededIds.map((id) => getMessage(room.id, id).then((m) => [id, m] as const))).then((pairs) => {
      if (alive) setExtra((prev) => ({ ...prev, ...Object.fromEntries(pairs) }));
    });
    return () => {
      alive = false;
    };
  }, [neededIds, room.id]);
  const findMessage = (id: string) => byId.get(id) ?? extra[id] ?? null;

  // Cuộn: giữ ở cuối khi có tin mới (nếu đang ở cuối); giữ vị trí khi tải tin cũ.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (keepOffset.current !== null) {
      el.scrollTop = el.scrollHeight - keepOffset.current;
      keepOffset.current = null;
    } else if (stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
    // Theo cả `messages` và `reads`: tin vừa gửi có giờ máy chủ / dòng "Đã xem" sau, làm khung cao thêm.
  }, [messages, loading, reads]);

  const loadOlder = useCallback(async () => {
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await loadOlderMessages(room.id, cursor);
      const el = scrollRef.current;
      if (el) keepOffset.current = el.scrollHeight - el.scrollTop;
      setOlder((prev) => [...page.messages, ...prev]);
      setCursor(page.cursor);
      setHasMore(page.hasMore);
    } catch {
      setNotice('Chưa tải được tin cũ hơn.');
    } finally {
      setLoadingOlder(false);
    }
  }, [cursor, loadingOlder, room.id]);

  const jumpTo = (id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-amber-400', 'rounded-2xl');
      setTimeout(() => el.classList.remove('ring-2', 'ring-amber-400', 'rounded-2xl'), 1600);
    } else {
      setNotice('Tin này nằm xa hơn, hãy bấm "Xem tin cũ hơn".');
    }
  };

  const onTogglePin = async (m: ChatMessage) => {
    const next = togglePin(room.pinnedMessageIds, m.id);
    if (next === null) {
      setNotice('Mỗi cuộc trò chuyện ghim tối đa 20 tin. Hãy bỏ ghim bớt.');
      return;
    }
    try {
      await setPinned(room.id, m.id, !pinnedIds.includes(m.id));
    } catch {
      setNotice('Chưa ghim được tin này.');
    }
  };

  const onRecall = async (m: ChatMessage) => {
    if (!window.confirm('Thu hồi tin nhắn này? Mọi người sẽ thấy "Tin nhắn đã được thu hồi".')) return;
    try {
      await recallMessage(room.id, m.id);
    } catch {
      setNotice('Không thu hồi được. Tin chỉ thu hồi được trong 15 phút sau khi gửi.');
    }
  };

  const title = roomDisplayName(room, myUid, peopleByUid);
  const composer = composerState(room, props.profile);
  const canPin = room.type !== 'COMPANY' || composer.canPost;
  const groups = groupByDay(messages, nowMs);

  // "Đã xem" dưới tin cuối cùng của mình.
  const myLast = [...messages].reverse().find((m) => m.senderUid === myUid && !m.recalledAt);
  let seenLabel: string | undefined;
  if (myLast && smallRoom) {
    const who = seenBy(myLast, reads);
    if (who.length) seenLabel = room.type === 'DM' ? 'Đã xem' : `Đã xem: ${who.length} người`;
  }

  const memberCount = room.memberUids?.length;

  return (
    <section className="flex flex-col h-full min-h-0 bg-slate-50" aria-label={`Cuộc trò chuyện ${title}`}>
      <header className="flex items-center gap-2 px-3 sm:px-4 py-2.5 border-b border-slate-200 bg-white">
        <button type="button" onClick={props.onBack} className="md:hidden p-2 -ml-1 rounded-lg hover:bg-slate-100" aria-label="Quay lại danh sách">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-bold text-slate-900 truncate">{title}</h2>
          <p className="text-xs text-slate-500 truncate">
            {ROOM_KIND_TEXT[room.type]}
            {memberCount && room.type !== 'DM' && room.type !== 'AI' ? ` · ${memberCount} thành viên` : ''}
          </p>
        </div>
        {/* CHỖ GẮN GÓI E: nút "Gọi" (slots.tsx -> ChatCallSlot) */}
        {props.renderCallButton({ room, myUid, roomTitle: title })}
        <button
          type="button"
          onClick={() => setMuted(room.id, myUid, !muted).catch(() => setNotice('Chưa đổi được thông báo.'))}
          className="p-2 rounded-lg hover:bg-slate-100 text-slate-600"
          title={muted ? 'Bật lại thông báo' : 'Tắt thông báo cuộc trò chuyện này'}
          aria-label={muted ? 'Bật lại thông báo' : 'Tắt thông báo'}
        >
          {muted ? <BellOff className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
        </button>
      </header>

      {pinnedIds.length > 0 && (
        <div className="border-b border-amber-200 bg-amber-50">
          <button
            type="button"
            onClick={() => setShowPins((v) => !v)}
            className="w-full flex items-center gap-2 px-4 py-2 text-sm text-amber-900 text-left"
          >
            <Pin className="w-4 h-4 shrink-0" aria-hidden />
            <span className="font-semibold shrink-0">{pinnedIds.length} tin đã ghim</span>
            {!showPins && (() => {
              const last = findMessage(pinnedIds[pinnedIds.length - 1]);
              return last ? <span className="truncate text-amber-800">· {messagePreview(last)}</span> : null;
            })()}
            <span className="ml-auto text-xs underline shrink-0">{showPins ? 'Thu gọn' : 'Xem'}</span>
          </button>
          {showPins && (
            <ul className="px-4 pb-2 space-y-1 max-h-48 overflow-y-auto">
              {[...pinnedIds].reverse().map((id) => {
                const m = findMessage(id);
                return (
                  <li key={id}>
                    <button type="button" onClick={() => jumpTo(id)} className="w-full text-left text-sm rounded-lg bg-white border border-amber-200 px-3 py-1.5 hover:bg-amber-100 truncate">
                      {m ? `${peopleByUid.get(m.senderUid)?.name || m.senderName}: ${messagePreview(m)}` : 'Đang tải…'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-3"
        aria-live="polite"
      >
        {hasMore && (
          <div className="flex justify-center mb-2">
            <button type="button" onClick={loadOlder} disabled={loadingOlder} className="px-4 py-1.5 rounded-full bg-white border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-100">
              {loadingOlder ? 'Đang tải…' : 'Xem tin cũ hơn'}
            </button>
          </div>
        )}
        {loading && <div className="text-center text-sm text-slate-500 py-10">Đang tải tin nhắn…</div>}
        {error && <div className="text-center text-sm text-red-700 py-10">{error}</div>}
        {!loading && !error && messages.length === 0 && (
          <div className="text-center text-sm text-slate-500 py-16">
            {room.type === 'AI' ? 'Hãy hỏi Trợ lý MIG một câu, ví dụ "Hợp đồng nào sắp hết hạn?"' : 'Chưa có tin nhắn. Hãy gửi lời chào đầu tiên.'}
          </div>
        )}
        {groups.map((g) => (
          <div key={g.key}>
            <div className="flex items-center gap-3 my-3" role="separator">
              <div className="flex-1 h-px bg-slate-200" />
              <span className="text-xs font-semibold text-slate-500">{g.label}</span>
              <div className="flex-1 h-px bg-slate-200" />
            </div>
            {g.rows.map(({ message, showSender }) => (
              <MessageBubble
                key={message.id}
                message={message}
                mine={message.senderUid === myUid}
                showSender={showSender}
                myUid={myUid}
                nowMs={nowMs}
                people={peopleByUid}
                replied={message.replyTo ? findMessage(message.replyTo) : null}
                pinned={pinnedIds.includes(message.id)}
                seenLabel={myLast && message.id === myLast.id ? seenLabel : undefined}
                canPin={canPin && room.type !== 'AI'}
                onReply={setReplyTo}
                onTogglePin={onTogglePin}
                onRecall={onRecall}
                onJumpTo={jumpTo}
                onOpenRecord={props.onOpenRecord}
              />
            ))}
          </div>
        ))}
      </div>

      {notice && (
        <div className="px-4 py-1.5 bg-amber-50 border-t border-amber-200 text-sm text-amber-900 flex items-center gap-2" role="status">
          <span className="flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs underline">Đóng</button>
        </div>
      )}

      {composer.canPost ? (
        <Composer
          room={room}
          myUid={myUid}
          myName={myName}
          people={people}
          peopleByUid={peopleByUid}
          replyTo={replyTo}
          onCancelReply={() => setReplyTo(null)}
          muted={muted}
          renderAttachButton={props.renderAttachButton}
        />
      ) : (
        <div className="border-t border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 flex items-start gap-2">
          <Info className="w-4 h-4 mt-0.5 text-blue-600 shrink-0" aria-hidden />
          <span>{composer.reason}</span>
        </div>
      )}
    </section>
  );
}
