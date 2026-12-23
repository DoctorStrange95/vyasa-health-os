import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Maximize2, Mic, MicOff, Minimize2, PhoneOff, PictureInPicture2, Video, VideoOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCall } from './CallProvider';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * The call, shrunk, on every page of Vyasa: a slim bar for a voice call; for a
 * video call a small window that can be dragged, made bigger or smaller, opened
 * full screen again, or popped out over other apps. The doctor keeps talking
 * while writing the prescription.
 */
export function CallDock() {
  const c = useCall();
  const navigate = useNavigate();
  const info = c.info!;
  const status = c.stage === 'connected' ? (c.weak ? 'Reconnecting…' : mmss(c.secs))
    : c.stage === 'left' ? 'Left the call' : c.stage === 'connecting' ? 'Connecting…' : 'Waiting…';
  const open = () => navigate(`/call/${c.room}`);
  const btn = 'w-9 h-9 rounded-full flex items-center justify-center shrink-0';

  if (info.mode !== 'video') return (
    <div className="fixed left-1/2 -translate-x-1/2 z-[85] bottom-24 sm:bottom-6 w-[calc(100%-1.5rem)] max-w-sm" role="region" aria-label="Call in progress">
      <div className="rounded-full bg-slate-900 text-white shadow-2xl pl-4 pr-1.5 py-1.5 flex items-center gap-2">
        <span className="relative flex w-2.5 h-2.5 shrink-0"><span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" /><span className="relative inline-flex rounded-full w-2.5 h-2.5 bg-emerald-500" /></span>
        <button type="button" onClick={open} className="min-w-0 flex-1 text-left">
          <div className="text-sm font-semibold truncate">{info.otherName}</div>
          <div className="text-[11px] text-slate-300 tabular-nums">{status}</div>
        </button>
        <button type="button" onClick={c.toggleMute} aria-label={c.muted ? 'Unmute' : 'Mute'} className={cn(btn, c.muted ? 'bg-white text-slate-900' : 'bg-white/15')}>{c.muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}</button>
        <button type="button" onClick={open} aria-label="Open the call" className={cn(btn, 'bg-white/15')}><Maximize2 className="w-4 h-4" /></button>
        <button type="button" onClick={c.hangUp} aria-label="End call" className={cn(btn, 'bg-red-600')}><PhoneOff className="w-4 h-4" /></button>
      </div>
    </div>
  );
  return <VideoDock status={status} open={open} />;
}

function VideoDock({ status, open }: { status: string; open: () => void }) {
  const c = useCall();
  const [big, setBig] = useState(false);
  // Distance from the bottom-right corner; dragged anywhere on screen.
  const [pos, setPos] = useState(() => ({ right: 12, bottom: window.innerWidth < 640 ? 96 : 24 }));
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; right: number; bottom: number } | null>(null);
  const remoteV = useRef<HTMLVideoElement>(null);

  useEffect(() => { if (remoteV.current) remoteV.current.srcObject = c.remote; }, [c.remote]);

  // Keep it on screen when the size or the window changes.
  useEffect(() => {
    const fit = () => setPos(p => {
      const el = box.current; if (!el) return p;
      const maxR = Math.max(0, window.innerWidth - el.offsetWidth), maxB = Math.max(0, window.innerHeight - el.offsetHeight);
      return { right: Math.min(Math.max(0, p.right), maxR), bottom: Math.min(Math.max(0, p.bottom), maxB) };
    });
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [big]);

  function down(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    drag.current = { x: e.clientX, y: e.clientY, right: pos.right, bottom: pos.bottom };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent) {
    const d = drag.current, el = box.current; if (!d || !el) return;
    const right = Math.min(Math.max(0, d.right - (e.clientX - d.x)), window.innerWidth - el.offsetWidth);
    const bottom = Math.min(Math.max(0, d.bottom - (e.clientY - d.y)), window.innerHeight - el.offsetHeight);
    setPos({ right, bottom });
  }
  const up = () => { drag.current = null; };

  const btn = 'w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-white/15 hover:bg-white/25';
  return (
    <div ref={box} role="region" aria-label="Video call in progress"
      className={cn('fixed z-[85] rounded-2xl overflow-hidden bg-slate-900 text-white shadow-2xl border border-white/10 touch-none select-none cursor-grab active:cursor-grabbing',
        big ? 'w-[min(92vw,420px)]' : 'w-44 sm:w-56')}
      style={{ right: pos.right, bottom: pos.bottom }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="relative aspect-[4/3] bg-slate-800" onDoubleClick={() => setBig(b => !b)}>
        <video ref={remoteV} autoPlay playsInline muted className={cn('absolute inset-0 w-full h-full object-cover', (!c.remote || c.stage !== 'connected') && 'opacity-0')} />
        {(!c.remote || c.stage !== 'connected') && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-2">
            <div className="text-sm font-semibold truncate max-w-full">{c.info!.otherName}</div>
            <div className="text-[11px] text-slate-300">{status}</div>
          </div>
        )}
        {big && c.local && <SelfView stream={c.local} off={c.camOff} />}
        <div className="absolute top-0 inset-x-0 px-2 py-1 bg-gradient-to-b from-black/60 to-transparent text-[11px] flex justify-between gap-2">
          <span className="truncate font-semibold">{c.info!.otherName}</span><span className="tabular-nums shrink-0">{c.stage === 'connected' ? status : ''}</span>
        </div>
      </div>
      <div className="flex items-center justify-between gap-1 px-1.5 py-1.5">
        <button type="button" onClick={c.toggleMute} aria-label={c.muted ? 'Unmute' : 'Mute'} className={cn(btn, c.muted && '!bg-white !text-slate-900')}>{c.muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}</button>
        {big && <button type="button" onClick={c.toggleCam} aria-label={c.camOff ? 'Turn camera on' : 'Turn camera off'} className={cn(btn, c.camOff && '!bg-white !text-slate-900')}>{c.camOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}</button>}
        <button type="button" onClick={() => setBig(b => !b)} aria-label={big ? 'Make smaller' : 'Make bigger'} className={btn}>{big ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}</button>
        {c.canPopOut && <button type="button" onClick={() => void c.popOut()} aria-label="Pop out over other apps" title="Pop out over other apps" className={btn} disabled={!c.remote}><PictureInPicture2 className="w-4 h-4" /></button>}
        <button type="button" onClick={open} aria-label="Full screen" title="Full screen" className={cn(btn, 'text-[10px] font-bold w-auto px-2')}>Full</button>
        <button type="button" onClick={c.hangUp} aria-label="End call" className={cn(btn, '!bg-red-600')}><PhoneOff className="w-4 h-4" /></button>
      </div>
    </div>
  );
}

function SelfView({ stream, off }: { stream: MediaStream; off: boolean }) {
  const v = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (v.current) v.current.srcObject = stream; }, [stream]);
  return <video ref={v} autoPlay playsInline muted className={cn('absolute bottom-2 right-2 w-20 aspect-[3/4] object-cover rounded-lg border border-white/20 -scale-x-100', off && 'opacity-30')} />;
}
