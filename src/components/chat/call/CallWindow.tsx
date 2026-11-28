import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  PhoneOff,
  Video,
  VideoOff,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import { formatDuration, gridColumns } from '../../../chat/callState';
import {
  claimCallWindow,
  dismissCall,
  getCallSession,
  leaveCall,
  releaseCallWindow,
  subscribeCallSession,
  toggleCamera,
  toggleMic,
  toggleScreenShare,
  unlockCallAudio,
  useCallSession,
  type CallTile,
} from './callSession';

function initials(name: string): string {
  const words = name.replace(/\(bạn\)/, '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const last = words[words.length - 1][0] || '';
  const first = words.length > 1 ? words[0][0] : '';
  return (first + last).toUpperCase();
}

function Tile({ tile }: { tile: CallTile }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = videoRef.current;
    const track = tile.track;
    if (!el || !track) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [tile.track]);

  return (
    <div
      className={`relative flex min-h-0 items-center justify-center overflow-hidden rounded-xl bg-slate-800 ${
        tile.isSpeaking ? 'ring-2 ring-emerald-400' : 'ring-1 ring-white/10'
      }`}
    >
      {tile.track ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full ${tile.isScreen ? 'object-contain bg-black' : 'object-cover'} ${
            tile.isLocal && !tile.isScreen ? '-scale-x-100' : ''
          }`}
        />
      ) : (
        <div
          className={`flex h-16 w-16 items-center justify-center rounded-full bg-slate-600 text-xl font-semibold text-white sm:h-20 sm:w-20 ${
            tile.isSpeaking ? 'ring-4 ring-emerald-400/70' : ''
          }`}
        >
          {initials(tile.name)}
        </div>
      )}
      <div className="absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1 rounded-md bg-black/60 px-2 py-0.5 text-xs text-white">
        {!tile.isScreen && !tile.micOn && <MicOff className="h-3 w-3 shrink-0 text-red-300" aria-label="Đã tắt micro" />}
        <span className="truncate">{tile.name}</span>
      </div>
    </div>
  );
}

function ControlButton(props: {
  label: string;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const tone = props.danger
    ? 'bg-red-600 hover:bg-red-500 text-white'
    : props.active
      ? 'bg-white/15 hover:bg-white/25 text-white'
      : 'bg-white text-slate-900 hover:bg-slate-200';
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      title={props.label}
      aria-label={props.label}
      className={`flex h-11 w-11 items-center justify-center rounded-full transition disabled:opacity-40 ${tone}`}
    >
      {props.children}
    </button>
  );
}

function useElapsed(fromMs: number | null): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!fromMs) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [fromMs]);
  return fromMs ? formatDuration((now - fromMs) / 1000) : '';
}

/**
 * Khung cuộc gọi. Có thể gắn ở nhiều chỗ (CallButton và IncomingCallBanner đều gắn sẵn);
 * chỉ một bản được vẽ, qua portal vào document.body.
 */
export default function CallWindow() {
  const id = useId();
  const s = useCallSession();
  const [expanded, setExpanded] = useState(false);
  const elapsed = useElapsed(s.remoteCount > 0 || !s.outgoing ? s.connectedAtMs : null);

  useEffect(() => {
    claimCallWindow(id);
    // Bản đang giữ quyền vẽ bị gỡ thì bản khác nhận thay.
    const unsub = subscribeCallSession(() => {
      if (!getCallSession().windowOwner) claimCallWindow(id);
    });
    return () => {
      unsub();
      releaseCallWindow(id);
    };
  }, [id]);

  if (s.windowOwner !== id || s.phase === 'idle' || typeof document === 'undefined') return null;

  const title = s.kind === 'VIDEO' ? 'Cuộc gọi video' : 'Cuộc gọi thoại';
  let status = '';
  if (s.phase === 'connecting') status = 'Đang kết nối...';
  else if (s.phase === 'reconnecting') status = 'Mạng chập chờn, đang kết nối lại...';
  else if (s.phase === 'connected' && s.remoteCount === 0) status = s.outgoing ? 'Đang đổ chuông...' : 'Đang chờ người khác vào...';
  else if (s.phase === 'connected') status = elapsed;

  const frame = expanded
    ? 'inset-0 sm:inset-4 sm:rounded-2xl'
    : 'inset-0 sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[min(560px,calc(100vh-2rem))] sm:w-[min(860px,calc(100vw-2rem))] sm:rounded-2xl';

  const cols = gridColumns(s.tiles.length);

  return createPortal(
    <div
      role="dialog"
      aria-label={title}
      className={`fixed z-[1000] flex flex-col overflow-hidden bg-slate-900 text-white shadow-2xl ${frame}`}
    >
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">
            {title}
            {s.roomName ? ` · ${s.roomName}` : ''}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-300">
            {s.phase === 'reconnecting' && <WifiOff className="h-3.5 w-3.5 text-amber-300" />}
            {s.phase === 'connecting' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{status}</span>
            {s.phase === 'connected' && s.remoteCount > 0 && <span>· {s.remoteCount + 1} người</span>}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="hidden rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white sm:block"
          title={expanded ? 'Thu nhỏ' : 'Phóng to'}
          aria-label={expanded ? 'Thu nhỏ' : 'Phóng to'}
        >
          {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      </header>

      {s.phase === 'ended' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          <p className="max-w-md text-base">{s.error || 'Cuộc gọi đã kết thúc.'}</p>
          <button
            type="button"
            onClick={dismissCall}
            className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-slate-200"
          >
            <X className="h-4 w-4" /> Đóng
          </button>
        </div>
      ) : (
        <>
          <div className="relative min-h-0 flex-1 p-3">
            <div
              className="grid h-full gap-2"
              style={{
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                gridAutoRows: 'minmax(0, 1fr)',
              }}
            >
              {s.tiles.map((tile) => (
                <Tile key={tile.key} tile={tile} />
              ))}
            </div>
            {s.speakingNames.length > 0 && (
              <div className="pointer-events-none absolute left-1/2 top-4 max-w-[90%] -translate-x-1/2 truncate rounded-full bg-black/60 px-3 py-1 text-xs">
                Đang nói: {s.speakingNames.join(', ')}
              </div>
            )}
          </div>

          {(s.notice || s.needsAudioUnlock) && (
            <div className="mx-3 mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-500/15 px-3 py-2 text-sm text-amber-100" role="status">
              {s.notice && <span className="flex-1">{s.notice}</span>}
              {s.needsAudioUnlock && (
                <button
                  type="button"
                  onClick={() => void unlockCallAudio()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-3 py-1 text-xs font-semibold text-slate-900"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Bấm để nghe tiếng
                </button>
              )}
            </div>
          )}

          <footer className="flex items-center justify-center gap-3 border-t border-white/10 px-4 py-3">
            <ControlButton
              label={s.micOn ? 'Tắt micro' : 'Bật micro'}
              onClick={() => void toggleMic()}
              active={s.micOn}
              disabled={s.phase === 'connecting'}
            >
              {s.micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
            </ControlButton>
            <ControlButton
              label={s.camOn ? 'Tắt camera' : 'Bật camera'}
              onClick={() => void toggleCamera()}
              active={s.camOn}
              disabled={s.phase === 'connecting'}
            >
              {s.camOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
            </ControlButton>
            <ControlButton
              label={s.screenOn ? 'Dừng chia sẻ màn hình' : 'Chia sẻ màn hình'}
              onClick={() => void toggleScreenShare()}
              active={!s.screenOn}
              disabled={s.phase === 'connecting'}
            >
              <MonitorUp className="h-5 w-5" />
            </ControlButton>
            <ControlButton label="Rời cuộc gọi" onClick={leaveCall} danger>
              <PhoneOff className="h-5 w-5" />
            </ControlButton>
          </footer>
        </>
      )}
    </div>,
    document.body,
  );
}
