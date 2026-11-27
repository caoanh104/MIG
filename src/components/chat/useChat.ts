// Hook dùng chung cho nút "Tin nhắn" và ChatCenter.
import { useEffect, useMemo, useRef, useState } from 'react';
import { auth, onAuthStateChanged } from '../../lib/firebase';
import { useERP } from '../../context/ERPContext';
import type { ChatRead, ChatRoom } from '../../chat/types';
import type { ChatPerson } from '../../chat/roomList';
import { mergeRooms } from '../../chat/roomList';
import { roomHasUnread, totalUnread } from '../../chat/unread';
import { tsMillis } from '../../chat/time';
import { countMessagesAfter, watchCompanyRoom, watchMyRead, watchMyRooms } from '../../chat/chatStore';
import { isChatStaff } from '../../chat/messageRules';

/** uid Firebase Auth của người đang đăng nhập (memberUids dùng uid này). */
export function useAuthUid(): string | null {
  const [uid, setUid] = useState<string | null>(() => auth.currentUser?.uid ?? null);
  useEffect(() => onAuthStateChanged(auth, (u) => setUid(u?.uid ?? null)), []);
  return uid;
}

/**
 * Danh sách nhân sự đang có trong app (erp_users, đã đồng bộ trong ERPContext).
 * Giả định id hồ sơ erp_users = uid đăng nhập (script gắn hồ sơ vào UID đảm bảo điều này).
 */
export function useChatPeople(): { people: ChatPerson[]; byUid: Map<string, ChatPerson> } {
  const { userAccounts } = useERP();
  return useMemo(() => {
    const people = userAccounts
      .filter((u) => isChatStaff(u) && u.id && u.fullName)
      .map((u) => ({ uid: u.id, name: u.fullName, departmentName: u.departmentName, title: u.title }))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    return { people, byUid: new Map(people.map((p) => [p.uid, p])) };
  }, [userAccounts]);
}

export interface RoomsState {
  rooms: ChatRoom[];
  reads: Record<string, ChatRead | null>;
  counts: Record<string, number>;
  total: number;
  loading: boolean;
  error: string | null;
}

/** Phòng của tôi + kênh công ty + trạng thái đọc từng phòng + số tin chưa đọc. */
export function useChatRooms(uid: string | null): RoomsState {
  const [memberRooms, setMemberRooms] = useState<ChatRoom[]>([]);
  const [companyRoom, setCompanyRoom] = useState<ChatRoom | null>(null);
  const [reads, setReads] = useState<Record<string, ChatRead | null>>({});
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    setLoading(true);
    const offRooms = watchMyRooms(
      uid,
      (rooms) => {
        setMemberRooms(rooms);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setLoading(false);
        setError('Chưa tải được danh sách cuộc trò chuyện. Kiểm tra mạng hoặc báo Quản trị hệ thống.');
        console.warn('Nhắn tin: danh sách phòng', err);
      }
    );
    const offCompany = watchCompanyRoom(setCompanyRoom, () => undefined);
    return () => {
      offRooms();
      offCompany();
    };
  }, [uid]);

  const rooms = useMemo(() => mergeRooms(memberRooms, companyRoom), [memberRooms, companyRoom]);
  const roomIdsKey = rooms.map((r) => r.id).join('|');

  // Mỗi phòng một listener reads/{uid}. Firestore gộp listener trùng nên mở ChatCenter không tốn thêm.
  useEffect(() => {
    if (!uid) return;
    const ids = roomIdsKey ? roomIdsKey.split('|') : [];
    const offs = ids.map((id) => watchMyRead(id, uid, (read) => setReads((prev) => ({ ...prev, [id]: read }))));
    return () => offs.forEach((off) => off());
  }, [uid, roomIdsKey]);

  // Đếm tin chưa đọc cho phòng có tin mới (bằng truy vấn đếm, không tải tin).
  const countKeyRef = useRef<Record<string, string>>({});
  useEffect(() => {
    for (const room of rooms) {
      const read = reads[room.id];
      if (read === undefined) continue; // chưa biết trạng thái đọc
      const unread = roomHasUnread(room, read);
      const key = `${tsMillis(room.lastMessageAt)}:${tsMillis(read?.lastReadAt ?? null)}`;
      if (!unread) {
        if (counts[room.id]) setCounts((prev) => ({ ...prev, [room.id]: 0 }));
        countKeyRef.current[room.id] = key;
        continue;
      }
      if (countKeyRef.current[room.id] === key) continue;
      countKeyRef.current[room.id] = key;
      countMessagesAfter(room.id, read?.lastReadAt ?? null)
        .then((n) => setCounts((prev) => ({ ...prev, [room.id]: Math.max(1, n) })))
        .catch(() => setCounts((prev) => ({ ...prev, [room.id]: 1 })));
    }
  }, [rooms, reads]);

  const total = useMemo(() => totalUnread(rooms, reads, counts), [rooms, reads, counts]);
  return { rooms, reads, counts, total, loading, error };
}
