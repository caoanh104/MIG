// Phiên gọi đang diễn ra (một phiên mỗi tab). Giữ ngoài React để đóng/mở khung chat không làm rớt cuộc gọi.
// livekit-client chỉ được nạp động khi bắt đầu gọi, nên trang công khai không nặng thêm.
import { useSyncExternalStore } from 'react';
import type { Participant, Room, Track } from 'livekit-client';
import { endCall, getCallToken, watchCall } from '../../../chat/calls';
import {
  CALL_RING_TIMEOUT_MS,
  disconnectMessage,
  mediaErrorMessage,
  type CallKind,
  type MediaWhat,
} from '../../../chat/callState';
import type { ChatRoomType } from '../../../chat/types';

export type CallPhase = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'ended';

export interface CallTile {
  key: string;
  identity: string;
  name: string;
  isLocal: boolean;
  isSpeaking: boolean;
  micOn: boolean;
  isScreen: boolean;
  /** Track video (camera hoặc màn hình). null = chỉ có tiếng, hiện chữ cái đầu tên. */
  track: Track | null;
}

export interface CallSessionState {
  phase: CallPhase;
  roomId: string | null;
  roomType: ChatRoomType | null;
  roomName: string;
  callId: string | null;
  kind: CallKind;
  tiles: CallTile[];
  speakingNames: string[];
  remoteCount: number;
  micOn: boolean;
  camOn: boolean;
  screenOn: boolean;
  /** Lỗi làm cuộc gọi dừng hẳn (hiện trong khung, có nút Đóng). */
  error: string | null;
  /** Thông báo tạm (từ chối quyền micro, mạng chập chờn...). */
  notice: string | null;
  needsAudioUnlock: boolean;
  connectedAtMs: number | null;
  /** Lần gọi này tạo cuộc gọi mới (đang đổ chuông bên kia). */
  outgoing: boolean;
  windowOwner: string | null;
}

const INITIAL: CallSessionState = {
  phase: 'idle',
  roomId: null,
  roomType: null,
  roomName: '',
  callId: null,
  kind: 'AUDIO',
  tiles: [],
  speakingNames: [],
  remoteCount: 0,
  micOn: false,
  camOn: false,
  screenOn: false,
  error: null,
  notice: null,
  needsAudioUnlock: false,
  connectedAtMs: null,
  outgoing: false,
  windowOwner: null,
};

let state: CallSessionState = INITIAL;
const listeners = new Set<() => void>();

let room: Room | null = null;
let disconnectReasons: Record<string, number> = {};
let unwatchCall: (() => void) | null = null;
let ringTimer: ReturnType<typeof setTimeout> | null = null;
let noticeTimer: ReturnType<typeof setTimeout> | null = null;
let remoteEverJoined = false;
let audioBox: HTMLDivElement | null = null;
let offlineHandler: (() => void) | null = null;

function set(patch: Partial<CallSessionState>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

export function getCallSession(): CallSessionState {
  return state;
}

export function subscribeCallSession(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useCallSession(): CallSessionState {
  return useSyncExternalStore(subscribeCallSession, getCallSession, getCallSession);
}

export function isInCall(s: CallSessionState = state): boolean {
  return s.phase === 'connecting' || s.phase === 'connected' || s.phase === 'reconnecting';
}

/** Chỉ một CallWindow được vẽ dù nhiều chỗ cùng gắn (CallButton, IncomingCallBanner). */
export function claimCallWindow(id: string) {
  if (!state.windowOwner) set({ windowOwner: id });
}

export function releaseCallWindow(id: string) {
  if (state.windowOwner === id) set({ windowOwner: null });
}

export function showCallNotice(message: string, ms = 7000) {
  if (noticeTimer) clearTimeout(noticeTimer);
  set({ notice: message });
  noticeTimer = setTimeout(() => set({ notice: null }), ms);
}

function participantName(p: Participant): string {
  return p.name || p.identity || 'Người tham gia';
}

function rebuild() {
  if (!room) return;
  const all: Participant[] = [room.localParticipant, ...room.remoteParticipants.values()];
  const tiles: CallTile[] = [];
  for (const p of all) {
    const isLocal = p === room.localParticipant;
    const name = isLocal ? `${participantName(p)} (bạn)` : participantName(p);
    const camPub = p.getTrackPublication('camera' as Track.Source);
    const screenPub = p.getTrackPublication('screen_share' as Track.Source);
    const camTrack = camPub && !camPub.isMuted && camPub.track ? camPub.track : null;
    tiles.push({
      key: p.identity + ':cam',
      identity: p.identity,
      name,
      isLocal,
      isSpeaking: p.isSpeaking,
      micOn: p.isMicrophoneEnabled,
      isScreen: false,
      track: camTrack,
    });
    if (screenPub?.track && !screenPub.isMuted) {
      tiles.unshift({
        key: p.identity + ':screen',
        identity: p.identity,
        name: `Màn hình của ${name}`,
        isLocal,
        isSpeaking: false,
        micOn: p.isMicrophoneEnabled,
        isScreen: true,
        track: screenPub.track,
      });
    }
  }
  const remoteCount = room.remoteParticipants.size;
  if (remoteCount > 0) remoteEverJoined = true;
  set({
    tiles,
    remoteCount,
    speakingNames: room.activeSpeakers.map(participantName),
    micOn: room.localParticipant.isMicrophoneEnabled,
    camOn: room.localParticipant.isCameraEnabled,
    screenOn: room.localParticipant.isScreenShareEnabled,
    needsAudioUnlock: !room.canPlaybackAudio,
  });
}

function attachAudio(track: Track) {
  if (track.kind !== 'audio') return;
  if (!audioBox) {
    audioBox = document.createElement('div');
    audioBox.style.display = 'none';
    audioBox.setAttribute('data-mig-call-audio', '');
    document.body.appendChild(audioBox);
  }
  audioBox.appendChild(track.attach());
}

function detachAudio(track: Track) {
  if (track.kind !== 'audio') return;
  track.detach().forEach((el) => el.remove());
}

function cleanup() {
  if (ringTimer) clearTimeout(ringTimer);
  ringTimer = null;
  unwatchCall?.();
  unwatchCall = null;
  if (offlineHandler) {
    window.removeEventListener('offline', offlineHandler);
    window.removeEventListener('online', offlineHandler);
    offlineHandler = null;
  }
  const r = room;
  room = null;
  if (r) {
    r.removeAllListeners();
    void r.disconnect();
  }
  audioBox?.remove();
  audioBox = null;
}

/** Dừng cuộc gọi và hiện lý do trong khung (người dùng bấm Đóng). */
function stopWithMessage(message: string, notifyServer: boolean) {
  const { roomId, callId } = state;
  cleanup();
  if (notifyServer && roomId && callId) void endCall(roomId, callId).catch(() => undefined);
  set({ ...INITIAL, windowOwner: state.windowOwner, phase: 'ended', error: message, roomName: state.roomName, kind: state.kind });
}

async function enableMedia(what: MediaWhat) {
  if (!room) return;
  try {
    if (what === 'mic') await room.localParticipant.setMicrophoneEnabled(true);
    if (what === 'camera') await room.localParticipant.setCameraEnabled(true);
    if (what === 'screen') {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        showCallNotice('Thiết bị này không hỗ trợ chia sẻ màn hình. Hãy dùng máy tính.');
        return;
      }
      await room.localParticipant.setScreenShareEnabled(true, { audio: true });
    }
  } catch (error) {
    const message = mediaErrorMessage(error, what);
    if (message) showCallNotice(message, 12000);
  } finally {
    rebuild();
  }
}

export interface StartCallInput {
  roomId: string;
  roomType: ChatRoomType;
  kind: CallKind;
  roomName?: string;
}

export async function startCall(input: StartCallInput): Promise<void> {
  if (isInCall()) {
    if (state.roomId !== input.roomId) showCallNotice('Bạn đang trong một cuộc gọi khác. Rời cuộc gọi đó trước.');
    return;
  }
  remoteEverJoined = false;
  set({
    ...INITIAL,
    windowOwner: state.windowOwner,
    phase: 'connecting',
    roomId: input.roomId,
    roomType: input.roomType,
    roomName: input.roomName || '',
    kind: input.kind,
  });

  let lk: typeof import('livekit-client');
  let grant: Awaited<ReturnType<typeof getCallToken>>;
  try {
    [lk, grant] = await Promise.all([import('livekit-client'), getCallToken(input.roomId, input.kind)]);
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : 'Chưa gọi được. Thử lại sau ít phút.';
    const loadFailed = /dynamically imported module|Failed to fetch/i.test(message);
    set({ ...INITIAL, windowOwner: state.windowOwner, phase: 'ended', error: loadFailed ? 'Không tải được phần gọi điện. Kiểm tra mạng rồi thử lại.' : message });
    return;
  }
  if (state.phase !== 'connecting' || state.roomId !== input.roomId) {
    // Người dùng đã bấm Rời trong lúc chờ.
    void endCall(input.roomId, grant.callId).catch(() => undefined);
    return;
  }
  if (!lk.isBrowserSupported()) {
    stopWithMessage('Trình duyệt này không hỗ trợ gọi. Hãy dùng Chrome, Edge hoặc Safari bản mới.', true);
    return;
  }
  disconnectReasons = Object.fromEntries(
    Object.entries(lk.DisconnectReason).filter(([, v]) => typeof v === 'number'),
  ) as Record<string, number>;
  set({ callId: grant.callId, kind: grant.kind, outgoing: grant.created });

  const r = new lk.Room({
    adaptiveStream: true,
    dynacast: true,
    audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    videoCaptureDefaults: { resolution: lk.VideoPresets.h540.resolution },
  });
  room = r;
  const E = lk.RoomEvent;
  for (const ev of [
    E.ParticipantConnected,
    E.ParticipantDisconnected,
    E.TrackPublished,
    E.TrackUnpublished,
    E.TrackMuted,
    E.TrackUnmuted,
    E.LocalTrackPublished,
    E.LocalTrackUnpublished,
    E.ActiveSpeakersChanged,
    E.ParticipantNameChanged,
    E.AudioPlaybackStatusChanged,
  ]) {
    r.on(ev, rebuild);
  }
  r.on(E.TrackSubscribed, (track) => {
    attachAudio(track);
    rebuild();
  });
  r.on(E.TrackUnsubscribed, (track) => {
    detachAudio(track);
    rebuild();
  });
  r.on(E.Reconnecting, () => set({ phase: 'reconnecting' }));
  r.on(E.SignalReconnecting, () => set({ phase: 'reconnecting' }));
  r.on(E.Reconnected, () => {
    set({ phase: 'connected' });
    showCallNotice('Đã kết nối lại.', 3000);
  });
  r.on(E.MediaDevicesError, (error: Error) => {
    const message = mediaErrorMessage(error, /video|camera/i.test(error.message) ? 'camera' : 'mic');
    if (message) showCallNotice(message, 12000);
  });
  r.on(E.Disconnected, (reason?: number) => {
    if (room !== r) return;
    const message = disconnectMessage(reason, disconnectReasons);
    if (message) stopWithMessage(message, true);
  });

  try {
    await r.connect(grant.url, grant.token);
  } catch {
    if (room === r) stopWithMessage('Không kết nối được máy chủ gọi điện. Kiểm tra mạng (Wi-Fi/4G) rồi thử lại.', true);
    return;
  }
  if (room !== r) return;
  // Âm thanh đã gắn qua TrackSubscribed (đăng ký trước connect), không gắn lại để khỏi nghe đôi.
  set({ phase: 'connected', connectedAtMs: Date.now() });
  rebuild();

  offlineHandler = () => {
    if (!navigator.onLine) showCallNotice('Máy đang mất mạng. Cuộc gọi sẽ tự nối lại khi có mạng.', 15000);
  };
  window.addEventListener('offline', offlineHandler);
  window.addEventListener('online', offlineHandler);

  const { roomId, callId } = { roomId: input.roomId, callId: grant.callId };
  unwatchCall = watchCall(roomId, callId, (call) => {
    if (!call || call.status === 'ONGOING' || room !== r) return;
    // Máy chủ đã kết thúc cuộc gọi (người nhận từ chối, hoặc mọi người đã rời).
    if (r.remoteParticipants.size > 0) return;
    stopWithMessage(
      grant.created && !remoteEverJoined ? 'Người nhận đang bận hoặc đã từ chối cuộc gọi.' : 'Cuộc gọi đã kết thúc.',
      false,
    );
  });

  if (grant.created && input.roomType === 'DM') {
    ringTimer = setTimeout(() => {
      if (room === r && !remoteEverJoined) stopWithMessage('Không có ai bắt máy.', true);
    }, CALL_RING_TIMEOUT_MS);
  }

  await enableMedia('mic');
  if (grant.kind === 'VIDEO') await enableMedia('camera');
}

/** Rời cuộc gọi (bấm nút đỏ). Máy chủ tự kết thúc cuộc gọi khi người cuối cùng rời. */
export function leaveCall() {
  const { roomId, callId } = state;
  cleanup();
  if (roomId && callId) void endCall(roomId, callId).catch(() => undefined);
  set({ ...INITIAL, windowOwner: state.windowOwner });
}

/** Đóng khung sau khi cuộc gọi đã dừng (đang hiện lý do). */
export function dismissCall() {
  if (isInCall()) return;
  set({ ...INITIAL, windowOwner: state.windowOwner });
}

export async function toggleMic() {
  if (!room) return;
  if (room.localParticipant.isMicrophoneEnabled) {
    await room.localParticipant.setMicrophoneEnabled(false);
    rebuild();
  } else {
    await enableMedia('mic');
  }
}

export async function toggleCamera() {
  if (!room) return;
  if (room.localParticipant.isCameraEnabled) {
    await room.localParticipant.setCameraEnabled(false);
    rebuild();
  } else {
    await enableMedia('camera');
  }
}

export async function toggleScreenShare() {
  if (!room) return;
  if (room.localParticipant.isScreenShareEnabled) {
    await room.localParticipant.setScreenShareEnabled(false);
    rebuild();
  } else {
    await enableMedia('screen');
  }
}

/** Trình duyệt chặn tự phát âm thanh: cần một cú bấm của người dùng. */
export async function unlockCallAudio() {
  if (!room) return;
  try {
    await room.startAudio();
  } finally {
    rebuild();
  }
}
