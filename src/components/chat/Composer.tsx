// Hộp soạn tin: gõ chữ, @nhắc tên có gợi ý, trả lời, gửi hồ sơ, chỗ gắn nút đính kèm (Gói C).
import React, { useRef, useState } from 'react';
import { FileText, Send, X } from 'lucide-react';
import type { ChatMessage, ChatRecordRef, ChatRoom } from '../../chat/types';
import { LIMITS } from '../../chat/types';
import type { ChatPerson } from '../../chat/roomList';
import { activeMentionQuery, extractMentions, insertMention, suggestMentions } from '../../chat/mentions';
import { messagePreview } from '../../chat/messageRules';
import { newMessageId, sendMessage } from '../../chat/chatStore';
import { askMigAssistant, isAssistantMention } from '../../chat/assistantClient';
import { RecordPicker } from './RecordPicker';
import type { ChatAttachSlotProps } from './slots';

interface Props {
  room: ChatRoom;
  myUid: string;
  myName: string;
  people: ChatPerson[];
  peopleByUid: Map<string, ChatPerson>;
  replyTo: ChatMessage | null;
  onCancelReply: () => void;
  muted: boolean;
  /** Chỗ gắn nút đính kèm (Gói C). */
  renderAttachButton: (props: ChatAttachSlotProps) => React.ReactNode;
}

export function Composer({ room, myUid, myName, people, peopleByUid, replyTo, onCancelReply, muted, renderAttachButton }: Props) {
  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Ghi chú thông tin (Trợ lý đang tìm, số liệu gửi riêng) hiện màu xám; còn lại là lỗi, màu đỏ.
  const [noteInfo, setNoteInfo] = useState(false);
  const [picking, setPicking] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const isAiRoom = room.type === 'AI';

  // Gợi ý @tên: trong DM/nhóm chỉ gợi ý thành viên; DEPT/COMPANY gợi ý mọi nhân sự đang có.
  const candidates =
    room.memberUids && (room.type === 'DM' || room.type === 'GROUP')
      ? people.filter((p) => room.memberUids!.includes(p.uid))
      : people;
  const active = isAiRoom ? null : activeMentionQuery(text.slice(0, caret));
  const suggestions = active ? suggestMentions(active.query, candidates, myUid) : [];

  const syncCaret = () => setCaret(ref.current?.selectionStart ?? text.length);

  const pickMention = (p: ChatPerson) => {
    const next = insertMention(text, caret, p);
    setText(next.text);
    setCaret(next.caret);
    setHighlight(0);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(next.caret, next.caret);
    });
  };

  const send = async () => {
    const body = text.trim();
    // Phòng Trợ lý: mỗi lần một câu hỏi. Phòng thường: gửi tiếp được trong lúc tin trước đang gửi.
    if (!body || (isAiRoom && sending)) return;
    const reply = replyTo;
    const mentions = isAiRoom ? [] : extractMentions(body, candidates, myUid);
    // Xoá hộp soạn ngay khi bấm gửi, để chữ gõ tiếp trong lúc chờ máy chủ không bị xoá mất.
    setText('');
    setCaret(0);
    onCancelReply();
    setSending(true);
    setNote(null);
    let sent = false;
    try {
      if (isAiRoom) {
        await askMigAssistant(room.id, body);
      } else {
        await sendMessage(
          room.id,
          {
            kind: 'TEXT',
            senderUid: myUid,
            senderName: myName,
            text: body,
            mentions,
            replyTo: reply?.id,
          },
          { muted }
        );
        sent = true;
        // Tin bắt đầu bằng @TroLyMIG: gửi như tin thường, rồi hỏi trợ lý trong cùng phòng.
        if (isAssistantMention(body)) {
          setNoteInfo(true);
          setNote('Trợ lý MIG đang tìm số liệu...');
          const result = await askMigAssistant(room.id, body);
          setNote(result.private ? 'Số liệu này chỉ bạn được xem: Trợ lý MIG đã gửi riêng trong mục Trợ lý MIG.' : null);
        }
      }
    } catch (err) {
      // Tin chưa lên máy chủ: trả lại chữ vào hộp soạn (nếu người dùng chưa gõ gì mới) để khỏi mất.
      if (!sent) setText((current) => (current.trim() ? current : body));
      setNoteInfo(false);
      setNote(err instanceof Error ? err.message : 'Chưa gửi được tin. Vui lòng thử lại.');
    } finally {
      setSending(false);
      ref.current?.focus();
    }
  };

  const sendRecordCard = async (record: ChatRecordRef) => {
    setPicking(false);
    setSending(true);
    setNote(null);
    try {
      await sendMessage(
        room.id,
        { kind: 'RECORD', senderUid: myUid, senderName: myName, record, replyTo: replyTo?.id },
        { muted }
      );
      onCancelReply();
    } catch (err) {
      setNoteInfo(false);
      setNote(err instanceof Error ? err.message : 'Chưa gửi được hồ sơ.');
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (suggestions.length) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlight((h) => (h + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        pickMention(suggestions[Math.min(highlight, suggestions.length - 1)]);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const attachProps: ChatAttachSlotProps = {
    room,
    myUid,
    myName,
    canPost: true,
    newMessageId: () => newMessageId(room.id),
    sendFiles: async ({ messageId, attachments, text: fileText }) => {
      await sendMessage(
        room.id,
        { kind: 'FILE', senderUid: myUid, senderName: myName, attachments, text: fileText, replyTo: replyTo?.id },
        { messageId, muted }
      );
      onCancelReply();
    },
    notify: (message: string, info = false) => {
      setNoteInfo(info);
      setNote(message || null);
    },
  };

  const overLimit = Array.from(text).length > LIMITS.text;

  return (
    <div className="border-t border-slate-200 bg-white px-3 pt-2 pb-3">
      {replyTo && (
        <div className="flex items-center gap-2 mb-2 rounded-lg bg-slate-100 border-l-4 border-blue-500 px-3 py-1.5 text-sm">
          <div className="flex-1 min-w-0 truncate text-slate-700">
            Trả lời <strong>{peopleByUid.get(replyTo.senderUid)?.name || replyTo.senderName}</strong>: {messagePreview(replyTo)}
          </div>
          <button type="button" onClick={onCancelReply} className="p-1 rounded hover:bg-slate-200" aria-label="Bỏ trả lời">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="relative flex items-end gap-2">
        {suggestions.length > 0 && (
          <ul
            role="listbox"
            aria-label="Gợi ý người để nhắc tên"
            className="absolute bottom-full left-0 mb-2 w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden z-10"
          >
            {suggestions.map((p, i) => (
              <li key={p.uid} role="option" aria-selected={i === highlight}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pickMention(p);
                  }}
                  className={`w-full text-left px-3 py-2 text-sm ${i === highlight ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
                >
                  <div className="font-semibold text-slate-900">{p.name}</div>
                  {p.departmentName && <div className="text-xs text-slate-500">{p.departmentName}</div>}
                </button>
              </li>
            ))}
          </ul>
        )}

        {!isAiRoom && (
          <>
            {/* CHỖ GẮN GÓI C: nút đính kèm tệp (slots.tsx -> ChatAttachSlot) */}
            {renderAttachButton(attachProps)}
            <button
              type="button"
              onClick={() => setPicking(true)}
              disabled={sending}
              className="h-11 px-3 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 text-sm font-semibold shrink-0"
              title="Gửi thẻ hồ sơ (khách hàng, báo giá, hợp đồng, công việc)"
            >
              <FileText className="w-4 h-4" aria-hidden />
              <span className="hidden sm:inline">Hồ sơ</span>
            </button>
          </>
        )}

        <textarea
          ref={ref}
          value={text}
          rows={1}
          onChange={(e) => {
            setText(e.target.value);
            setCaret(e.target.selectionStart ?? e.target.value.length);
            setHighlight(0);
          }}
          onKeyDown={onKeyDown}
          onKeyUp={syncCaret}
          onClick={syncCaret}
          placeholder={isAiRoom ? 'Hỏi Trợ lý MIG, ví dụ: doanh thu tháng này?' : 'Nhập tin nhắn… (gõ @ để nhắc tên, Enter để gửi)'}
          aria-label="Nội dung tin nhắn"
          className="flex-1 resize-none min-h-11 max-h-40 rounded-xl border border-slate-300 px-3 py-2.5 text-[15px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          style={{ fieldSizing: 'content' } as React.CSSProperties}
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={(isAiRoom && sending) || !text.trim() || overLimit}
          className="h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white font-bold flex items-center gap-1.5 shrink-0"
        >
          <Send className="w-4 h-4" aria-hidden />
          <span className="hidden sm:inline">{sending ? 'Đang gửi' : 'Gửi'}</span>
        </button>
      </div>
      {(note || overLimit) && (
        <div
          className={`mt-1.5 text-sm ${!overLimit && noteInfo ? 'text-slate-600' : 'text-red-700'}`}
          role={!overLimit && noteInfo ? 'status' : 'alert'}
        >
          {overLimit ? `Tin nhắn dài quá ${LIMITS.text} ký tự.` : note}
        </div>
      )}
      {picking && <RecordPicker onPick={sendRecordCard} onClose={() => setPicking(false)} />}
    </div>
  );
}
