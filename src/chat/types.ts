// Kiểu dữ liệu nhắn tin, gọi điện và Trợ lý MIG. Nguồn: docs/chat/HOP_DONG_CHUNG.md
import type { Timestamp } from 'firebase/firestore';

export type ChatRoomType = 'DM' | 'GROUP' | 'DEPT' | 'COMPANY' | 'AI';
export type ChatMessageKind = 'TEXT' | 'FILE' | 'RECORD' | 'AI' | 'CALL' | 'SYSTEM';

export const CHAT_ROOMS = 'chat_rooms';
export const CHAT_MESSAGES = 'messages';
export const CHAT_READS = 'reads';
export const CHAT_CALLS = 'calls';
export const CHAT_AI_LOGS = 'chat_ai_logs';
export const COMPANY_ROOM_ID = 'company';
export const ASSISTANT_UID = 'mig-assistant';
export const RECALL_WINDOW_MS = 15 * 60 * 1000;
export const COMPANY_POSTER_DEPTS = ['BAN_TONG_GIAM_DOC', 'PHONG_HANH_CHINH_NHAN_SU'] as const;

export const LIMITS = {
  name: 120,
  preview: 140,
  text: 4000,
  members: 300,
  pins: 20,
  attachments: 10,
  mentions: 50,
} as const;

export interface ChatRoom {
  id: string;
  type: ChatRoomType;
  name: string;
  memberUids?: string[];
  adminUids?: string[];
  dmKey?: string;
  departmentCode?: string;
  entity?: string;
  createdBy: string;
  createdAt: Timestamp;
  lastMessageAt?: Timestamp;
  lastMessagePreview?: string;
  pinnedMessageIds?: string[];
}

export interface ChatAttachment {
  path: string;
  name: string;
  size: number;
  contentType: string;
}

export interface ChatRecordRef {
  collection: string;
  id: string;
  label: string;
}

export type AiBlock =
  | { type: 'text'; text: string }
  | { type: 'table'; columns: string[]; rows: (string | number)[][] }
  | { type: 'chart'; chart: 'bar' | 'line'; title: string; labels: string[]; series: { name: string; values: number[] }[] }
  | { type: 'image'; path: string; caption?: string }
  | { type: 'record'; collection: string; id: string; label: string };

export interface ChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  kind: ChatMessageKind;
  text?: string;
  createdAt: Timestamp;
  attachments?: ChatAttachment[];
  record?: ChatRecordRef;
  mentions?: string[];
  replyTo?: string;
  recalledAt?: Timestamp;
  editedAt?: Timestamp;
  taskId?: string;
  ai?: { blocks: AiBlock[] };
  call?: { callId: string; status: 'RINGING' | 'ONGOING' | 'ENDED' | 'MISSED'; durationSec?: number };
}

export interface ChatRead {
  lastReadAt: Timestamp;
  muted: boolean;
}

export interface ChatCall {
  id: string;
  startedBy: string;
  startedAt: Timestamp;
  endedAt?: Timestamp;
  participantUids: string[];
  livekitRoom: string;
  kind: 'AUDIO' | 'VIDEO';
}

/** roomId của DM giữa hai người: luôn cùng một giá trị dù ai mở trước. */
export function dmKeyOf(a: string, b: string): string {
  return [a, b].sort().join('_');
}

export function dmRoomId(a: string, b: string): string {
  return 'dm_' + dmKeyOf(a, b);
}

export function deptRoomId(departmentCode: string): string {
  return 'dept_' + departmentCode;
}

export function aiRoomId(uid: string): string {
  return 'ai_' + uid;
}
