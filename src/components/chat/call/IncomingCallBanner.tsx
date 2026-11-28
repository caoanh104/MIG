import { useEffect, useMemo, useRef, useState } from 'react';
import { Phone, PhoneOff, Video } from 'lucide-react';
import { auth, onAuthStateChanged } from '../../../lib/firebase';
import { endCall, watchMyCallableRooms, watchOngoingCalls, type CallableRoom } from '../../../chat/calls';
import { incomingText, RINGTONE_MAX_MS, shouldShowIncoming, type ChatCallDoc } from '../../../chat/callState';
import CallWindow from './CallWindow';
import { showCallNotice, startCall, useCallSession } from './callSession';

const DECLINED_KEY = 'mig.chat.declinedCalls';

function loadDeclined(): Set<string> {
  try {
    const raw = sessionStorage.getItem(DECLINED_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]).slice(-50) : []);
  } catch {
    return new Set();
  }
}

function saveDeclined(ids: Set<string>) {
  try {
    sessionStorage.setItem(DECLINED_KEY, JSON.stringify([...ids].slice(-50)));
  } catch {
    // Không lưu được (chế độ riêng tư): chỉ nhớ trong phiên.
  }
}

/** Chuông nhẹ bằng WebAudio, không cần tệp âm thanh. Trình duyệt chặn tự phát thì im lặng. */
function useRingtone(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let ctx: AudioContext | null = null;
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) ctx = new Ctor();
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    const audio = ctx;
    const beep = () => {
      if (audio.state === 'suspended') void audio.resume().catch(() => undefined);
      const t0 = audio.currentTime;
      [0, 0.25].forEach((offset, i) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'sine';
        osc.frequency.value = i === 0 ? 660 : 880;
        gain.gain.setValueAtTime(0.0001, t0 + offset);
        gain.gain.exponentialRampToValueAtTime(0.06, t0 + offset + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.22);
        osc.connect(gain).connect(audio.destination);
        osc.start(t0 + offset);
        osc.stop(t0 + offset + 0.25);
      });
    };
    beep();
    const interval = setInterval(beep, 2500);
    const stop = setTimeout(() => clearInterval(interval), RINGTONE_MAX_MS);
    return () => {
      clearInterval(interval);
      clearTimeout(stop);
      void audio.close().catch(() => undefined);
    };
  }, [active]);
}

export interface IncomingCallBannerProps {
  /** Mặc định lấy người đang đăng nhập. */
  uid?: string;
}

/**
 * Báo cuộc gọi đến trong các phòng của tôi ("X đang gọi", Tham gia / Từ chối).
 * Gắn một lần trong ChatCenter. Banner cũng gắn sẵn CallWindow nên cuộc gọi hiện ngay khi bấm Tham gia.
 */
export default function IncomingCallBanner({ uid: uidProp }: IncomingCallBannerProps) {
  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid ?? null);
  const uid = uidProp || authUid;
  const [rooms, setRooms] = useState<CallableRoom[]>([]);
  const [callsByRoom, setCallsByRoom] = useState<Record<string, ChatCallDoc[]>>({});
  const [declined, setDeclined] = useState<Set<string>>(loadDeclined);
  const [now, setNow] = useState(() => Date.now());
  const session = useCallSession();
  const firstSeen = useRef(new Map<string, number>());

  useEffect(() => {
    if (uidProp) return;
    return onAuthStateChanged(auth, (user) => setAuthUid(user?.uid ?? null));
  }, [uidProp]);

  useEffect(() => {
    setRooms([]);
    setCallsByRoom({});
    if (!uid) return;
    return watchMyCallableRooms(uid, setRooms);
  }, [uid]);

  const roomKey = rooms.map((r) => r.id).sort().join('|');
  useEffect(() => {
    if (!roomKey) return;
    const ids = roomKey.split('|');
    const unsubs = ids.map((roomId) =>
      watchOngoingCalls(roomId, (calls) => setCallsByRoom((prev) => ({ ...prev, [roomId]: calls }))),
    );
    setCallsByRoom((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => ids.includes(id))));
    return () => unsubs.forEach((fn) => fn());
  }, [roomKey]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const visible = useMemo(() => {
    if (!uid) return [];
    const ctx = { uid, nowMs: now, declined, currentCallId: session.callId };
    return Object.values(callsByRoom)
      .flat()
      .filter((c) => shouldShowIncoming(c, ctx))
      .sort((a, b) => b.startedAtMs - a.startedAtMs)
      .slice(0, 3);
  }, [callsByRoom, uid, now, declined, session.callId]);

  for (const c of visible) if (!firstSeen.current.has(c.id)) firstSeen.current.set(c.id, now);
  const ringing = visible.some((c) => now - (firstSeen.current.get(c.id) ?? now) < RINGTONE_MAX_MS) &&
    session.phase !== 'connected' && session.phase !== 'connecting';
  useRingtone(ringing);

  const decline = (call: ChatCallDoc) => {
    const next = new Set(declined);
    next.add(call.id);
    setDeclined(next);
    saveDeclined(next);
    void endCall(call.roomId, call.id, true).catch(() => undefined);
  };

  const join = (call: ChatCallDoc) => {
    const room = roomById.get(call.roomId);
    const roomType = call.roomType || room?.type;
    if (!roomType) {
      showCallNotice('Không tìm thấy phòng của cuộc gọi này.');
      return;
    }
    void startCall({
      roomId: call.roomId,
      roomType,
      kind: call.kind,
      roomName: roomType === 'DM' ? call.startedByName : room?.name,
    });
  };

  return (
    <>
      {visible.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 top-3 z-[1001] flex flex-col items-center gap-2 px-3">
          {visible.map((call) => {
            const room = roomById.get(call.roomId);
            const Icon = call.kind === 'VIDEO' ? Video : Phone;
            return (
              <div
                key={call.id}
                role="alertdialog"
                aria-label={incomingText(call, room?.name)}
                className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xl"
              >
                <span className="flex h-10 w-10 shrink-0 animate-pulse items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <Icon className="h-5 w-5" />
                </span>
                <p className="min-w-0 flex-1 text-sm font-medium text-slate-800">{incomingText(call, room?.name)}</p>
                <button
                  type="button"
                  onClick={() => decline(call)}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-200"
                >
                  <PhoneOff className="h-4 w-4" /> Từ chối
                </button>
                <button
                  type="button"
                  onClick={() => join(call)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500"
                >
                  <Icon className="h-4 w-4" /> Tham gia
                </button>
              </div>
            );
          })}
        </div>
      )}
      <CallWindow />
    </>
  );
}
