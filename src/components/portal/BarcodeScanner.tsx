import { useEffect, useRef, useState } from 'react';
import { Camera, Keyboard, Loader2, X } from 'lucide-react';

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (o: { formats: string[] }) => Detector;

/**
 * Scan a barcode with the phone / laptop camera. Uses the browser's built-in
 * reader where there is one (Chrome, Android) and a bundled one elsewhere
 * (iPhone Safari). A USB/Bluetooth scanner or typing the number also works.
 */
export function BarcodeScanner({ onCode, onClose, title = 'Scan barcode', placeholder = 'Or type / scan the number', hint = "Hold the barcode inside the box, about a hand's length from the camera." }: {
  onCode: (code: string) => void; onClose: () => void; title?: string; placeholder?: string; hint?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>('starting');
  const [message, setMessage] = useState('');
  const [typed, setTyped] = useState('');
  // The latest handler, without restarting the camera when the parent redraws.
  const handler = useRef(onCode);
  useEffect(() => { handler.current = onCode; });

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let stopZxing: (() => void) | null = null;
    const done = (code: string) => {
      if (stopped) return;
      stopped = true;
      try { navigator.vibrate?.(80); } catch { /* not supported */ }
      handler.current(code.trim());
    };

    (async () => {
      const Native = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
      try {
        if (Native && video.current) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          if (stopped) return;
          video.current.srcObject = stream;
          await video.current.play();
          const detector = new Native({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code', 'data_matrix', 'itf'] });
          setStatus('scanning');
          const tick = async () => {
            if (stopped || !video.current) return;
            try {
              const found = await detector.detect(video.current);
              if (found[0]?.rawValue) { done(found[0].rawValue); return; }
            } catch { /* frame not ready */ }
            setTimeout(tick, 180);
          };
          void tick();
        } else if (video.current) {
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          if (stopped) return;
          const reader = new BrowserMultiFormatReader();
          const controls = await reader.decodeFromVideoDevice(undefined, video.current, result => { if (result) done(result.getText()); });
          stopZxing = () => controls.stop();
          setStatus('scanning');
        }
      } catch (e) {
        const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
        setStatus('error');
        setMessage(denied ? 'Camera permission was not given. Allow the camera in the browser, or type the number below.' : 'No camera could be opened. Type the number below, or use a barcode scanner.');
      }
    })();

    return () => {
      stopped = true;
      stopZxing?.();
      stream?.getTracks().forEach(t => t.stop());
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <div className="font-bold text-slate-900 flex items-center gap-2"><Camera className="w-4 h-4 text-teal-600" /> {title}</div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="relative bg-black aspect-[4/3]">
          <video ref={video} className="w-full h-full object-cover" muted playsInline />
          {status === 'scanning' && (
            <div className="absolute inset-x-10 top-1/2 -translate-y-1/2 h-24 border-2 border-white/80 rounded-xl pointer-events-none">
              <div className="absolute inset-x-0 top-1/2 h-0.5 bg-red-500/80 animate-pulse" />
            </div>
          )}
          {status === 'starting' && <div className="absolute inset-0 flex items-center justify-center text-white text-sm gap-2"><Loader2 className="w-5 h-5 animate-spin" /> Opening camera…</div>}
          {status === 'error' && <div className="absolute inset-0 flex items-center justify-center text-white text-sm text-center px-6">{message}</div>}
        </div>
        {/* Its own form only: the scanner can open inside another form, which must not submit too. */}
        <form className="p-4 flex gap-2" onSubmit={e => { e.preventDefault(); e.stopPropagation(); if (typed.trim()) onCode(typed.trim()); }}>
          <div className="relative flex-1">
            <Keyboard className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="input !pl-9" inputMode="numeric" placeholder={placeholder} value={typed} onChange={e => setTyped(e.target.value)} aria-label="Barcode number" />
          </div>
          <button type="submit" className="btn-primary" disabled={!typed.trim()}>Use</button>
        </form>
        <p className="px-4 pb-4 -mt-2 text-xs text-slate-500">{hint}</p>
      </div>
    </div>
  );
}
