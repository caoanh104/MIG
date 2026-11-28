// Một tin nhắn: tên người gửi, nội dung (chữ / hồ sơ / tệp / AI), trích dẫn trả lời, nút thao tác.
import React, { useState } from 'react';
import { Bot, CornerUpLeft, Paperclip, Phone, Pin, PinOff, Undo2 } from 'lucide-react';
import type { ChatMessage, ChatRecordRef } from '../../chat/types';
import { ASSISTANT_UID } from '../../chat/types';
import type { ChatPerson } from '../../chat/roomList';
import { splitMentionSegments } from '../../chat/mentions';
import { canRecall, messagePreview, recallMinutesLeft } from '../../chat/messageRules';
import { timeLabel } from '../../chat/dayGroups';
import { tsMillis } from '../../chat/time';
import { openChatFile } from '../../chat/files';
import { RecordCard } from './RecordCard';
import { AiBlocks } from './AiBlocks';

interface Props {
  message: ChatMessage;
  mine: boolean;
  showSender: boolean;
  myUid: string;
  nowMs: number;
  people: Map<string, ChatPerson>;
  replied?: ChatMessage | null;
  pinned: boolean;
  /** Dòng "Đã xem" dưới tin cuối của mình. */
  seenLabel?: string;
  canPin: boolean;
  onReply: (m: ChatMessage) => void;
  onTogglePin: (m: ChatMessage) => void;
  onRecall: (m: ChatMessage) => void;
  onJumpTo?: (messageId: string) => void;
  onOpenRecord?: (r: ChatRecordRef) => void;
}

function Attachment({ a }: { a: NonNullable<ChatMessage['attachments']>[number] }) {
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          setErr(null);
          try {
            const url = await openChatFile(a.path);
            window.open(url, '_blank', 'noopener');
          } catch (e) {
            setErr(e instanceof Error ? e.message : 'Không mở được tệp.');
          }
        }}
        className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 hover:bg-slate-50 max-w-full"
      >
        <Paperclip className="w-4 h-4 text-slate-500 shrink-0" aria-hidden />
        <span className="truncate">{a.name}</span>
        <span className="text-xs text-slate-500 shrink-0">{a.size ? `${Math.max(1, Math.round(a.size / 1024))} KB` : ''}</span>
      </button>
      {err && <div className="text-xs text-red-600 mt-0.5">{err}</div>}
    </div>
  );
}

export function MessageBubble(props: Props) {
  const { message: m, mine, showSender, myUid, nowMs, people, replied, pinned, seenLabel } = props;
  const at = tsMillis(m.createdAt);
  const isAi = m.kind === 'AI' || m.senderUid === ASSISTANT_UID;

  if (m.kind === 'SYSTEM') {
    return (
      <div className="flex justify-center my-2" id={`msg-${m.id}`}>
        <span className="text-xs text-slate-500 bg-slate-100 rounded-full px-3 py-1">{m.text}</span>
      </div>
    );
  }

  const recallable = canRecall(m, myUid, nowMs);
  const bubbleTone = m.recalledAt
    ? 'bg-slate-100 text-slate-500 italic border border-dashed border-slate-300'
    : isAi
      ? 'bg-violet-50 text-slate-900 border border-violet-200'
      : mine
        ? 'bg-blue-600 text-white'
        : 'bg-white text-slate-900 border border-slate-200';

  return (
    <div id={`msg-${m.id}`} className={`group flex ${mine ? 'justify-end' : 'justify-start'} ${showSender ? 'mt-3' : 'mt-0.5'}`}>
      <div className={`flex flex-col ${mine ? 'items-end' : 'items-start'} max-w-[88%] sm:max-w-[75%] ${isAi ? 'w-full sm:max-w-[85%]' : ''}`}>
        {showSender && !mine && (
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1 px-1">
            {isAi && <Bot className="w-3.5 h-3.5 text-violet-600" aria-hidden />}
            {isAi ? 'Trợ lý MIG' : people.get(m.senderUid)?.name || m.senderName}
          </div>
        )}

        {m.replyTo && !m.recalledAt && (
          <button
            type="button"
            onClick={() => m.replyTo && props.onJumpTo?.(m.replyTo)}
            className={`text-left text-xs rounded-lg px-2.5 py-1.5 mb-0.5 border-l-4 border-blue-400 bg-slate-100 text-slate-600 max-w-full truncate`}
          >
            <CornerUpLeft className="w-3 h-3 inline mr-1" aria-hidden />
            {replied ? `${people.get(replied.senderUid)?.name || replied.senderName}: ${messagePreview(replied)}` : 'Trả lời một tin trước đó'}
          </button>
        )}

        <div className={`rounded-2xl px-3.5 py-2 ${bubbleTone} ${isAi && !m.recalledAt ? 'w-full' : ''}`}>
          {pinned && (
            <div className={`flex items-center gap-1 text-[11px] font-semibold mb-0.5 ${mine && !m.recalledAt ? 'text-blue-100' : 'text-amber-700'}`}>
              <Pin className="w-3 h-3" aria-hidden /> Đã ghim
            </div>
          )}
          {m.recalledAt ? (
            <span className="text-sm">Tin nhắn đã được thu hồi</span>
          ) : (
            <div className="space-y-2">
              {m.text && !(isAi && m.ai?.blocks?.length) && (
                <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
                  {splitMentionSegments(m.text, m.mentions, people).map((seg, i) =>
                    seg.mention ? (
                      <span
                        key={i}
                        className={`font-bold rounded px-0.5 ${seg.mention === myUid ? 'bg-amber-200 text-amber-900' : mine ? 'text-white underline' : 'text-blue-700'}`}
                      >
                        {seg.text}
                      </span>
                    ) : (
                      <React.Fragment key={i}>{seg.text}</React.Fragment>
                    )
                  )}
                </p>
              )}
              {m.kind === 'RECORD' && m.record && <RecordCard record={m.record} onOpenRecord={props.onOpenRecord} />}
              {m.attachments && m.attachments.length > 0 && (
                <div className="space-y-1.5">
                  {m.attachments.map((a, i) => (
                    <Attachment key={i} a={a} />
                  ))}
                </div>
              )}
              {isAi && m.ai?.blocks && <AiBlocks blocks={m.ai.blocks} onOpenRecord={props.onOpenRecord} />}
              {m.kind === 'CALL' && (
                <div className="flex items-center gap-2 text-sm">
                  <Phone className="w-4 h-4" aria-hidden />
                  {m.call?.status === 'MISSED'
                    ? 'Cuộc gọi nhỡ'
                    : m.call?.status === 'ENDED'
                      ? `Cuộc gọi đã kết thúc${m.call.durationSec ? ` (${Math.round(m.call.durationSec / 60)} phút)` : ''}`
                      : 'Đang gọi…'}
                </div>
              )}
            </div>
          )}
        </div>

        <div className={`flex items-center gap-1 mt-0.5 px-1 text-[11px] text-slate-500 ${mine ? 'flex-row-reverse' : ''}`}>
          <span>{at === null ? 'Đang gửi…' : timeLabel(at)}</span>
          {m.editedAt && !m.recalledAt && <span>· đã sửa</span>}
          {seenLabel && <span className="text-blue-600 font-semibold">· {seenLabel}</span>}
          {!m.recalledAt && (
            <span className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
              <button type="button" onClick={() => props.onReply(m)} className="px-1.5 py-0.5 rounded hover:bg-slate-200 flex items-center gap-0.5" title="Trả lời tin này">
                <CornerUpLeft className="w-3.5 h-3.5" aria-hidden /> Trả lời
              </button>
              {props.canPin && (
                <button type="button" onClick={() => props.onTogglePin(m)} className="px-1.5 py-0.5 rounded hover:bg-slate-200 flex items-center gap-0.5" title={pinned ? 'Bỏ ghim' : 'Ghim lên đầu cuộc trò chuyện'}>
                  {pinned ? <PinOff className="w-3.5 h-3.5" aria-hidden /> : <Pin className="w-3.5 h-3.5" aria-hidden />}
                  {pinned ? 'Bỏ ghim' : 'Ghim'}
                </button>
              )}
              {recallable && (
                <button
                  type="button"
                  onClick={() => props.onRecall(m)}
                  className="px-1.5 py-0.5 rounded hover:bg-red-100 text-red-700 flex items-center gap-0.5"
                  title={`Còn ${recallMinutesLeft(m.createdAt, nowMs)} phút để thu hồi`}
                >
                  <Undo2 className="w-3.5 h-3.5" aria-hidden /> Thu hồi
                </button>
              )}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
