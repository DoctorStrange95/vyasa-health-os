import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, QrCode } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';

/** The link a doctor's phone camera opens from the QR: Vyasa, ready to open this person's record. */
export const connectLink = (healthId: string) => `${window.location.origin}/app/connect?hid=${encodeURIComponent(healthId)}`;

/**
 * This person's Vyasa Health ID — the same at every doctor and hospital on Vyasa — with Copy and a
 * QR code to show at the clinic. The doctor also needs the mobile number, so the number alone opens nothing.
 */
export function HealthIdLine({ healthId, name }: { healthId: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qr, setQr] = useState('');
  useEffect(() => {
    if (!showQr || qr) return;
    QRCode.toDataURL(connectLink(healthId), { margin: 1, width: 260, errorCorrectionLevel: 'M', color: { dark: '#0a1628', light: '#ffffff' } })
      .then(setQr).catch(() => setQr(''));
  }, [showQr, qr, healthId]);

  async function copy() {
    try { await navigator.clipboard.writeText(healthId); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* not allowed */ }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
      <span className="text-xs font-semibold text-slate-500">Vyasa Health ID</span>
      <b className="whitespace-nowrap font-mono text-sm text-teal-800 bg-teal-50 border border-teal-100 rounded-md px-1.5 py-0.5 tracking-wide">{healthId}</b>
      <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline" onClick={() => { void copy(); }}>
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? 'Copied' : 'Copy'}
      </button>
      <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline" onClick={() => setShowQr(true)}>
        <QrCode className="w-3.5 h-3.5" /> Show QR
      </button>
      {showQr && (
        <Modal open onClose={() => setShowQr(false)} title={`${name}'s Vyasa Health ID`}>
          <div className="text-center space-y-3">
            {qr ? <img src={qr} alt={`QR code for ${healthId}`} className="mx-auto w-56 h-56" /> : <div className="w-56 h-56 mx-auto rounded-xl bg-slate-100" />}
            <div className="font-mono text-2xl font-black tracking-wider text-slate-900">{healthId}</div>
            <p className="text-sm text-slate-600">
              Show this at any clinic or hospital on Vyasa. With {name}'s mobile number the doctor opens the same record —
              the doctor's prescriptions come to this app, and you can send them your reports.
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}
