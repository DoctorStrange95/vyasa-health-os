import { forwardRef, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { CardFace } from '@/lib/portal';

const SEX: Record<string, string> = { M: 'Male', F: 'Female', Other: 'Other' };

/** A QR as a picture (made on this device; the link never leaves it). */
export function useQr(text: string | undefined, width = 240) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    if (!text) { setSrc(''); return; }
    QRCode.toDataURL(text, { margin: 1, width, errorCorrectionLevel: 'M', color: { dark: '#0a1628', light: '#ffffff' } })
      .then(u => { if (alive) setSrc(u); }).catch(() => { if (alive) setSrc(''); });
    return () => { alive = false; };
  }, [text, width]);
  return src;
}

/**
 * The health card, front side: Vyasa logo and the medical plus, name, age/sex, blood group,
 * allergies (red), conditions, someone to call, the Health ID and the QR (opens the emergency page).
 * Fixed colours and sizes so it looks the same on a phone, as a saved picture and in print.
 */
export const HealthCardFace = forwardRef<HTMLDivElement, { face: CardFace; qrUrl?: string; className?: string }>(
  function HealthCardFace({ face, qrUrl, className }, ref) {
    const qr = useQr(qrUrl);
    const who = [face.age != null ? `${face.age} yrs` : '', SEX[face.sex] ?? face.sex].filter(Boolean).join(' · ');
    return (
      <div ref={ref} className={className}
        style={{ width: '100%', maxWidth: 420, borderRadius: 18, overflow: 'hidden', color: '#fff', fontFamily: 'Inter, system-ui, sans-serif',
          background: 'linear-gradient(135deg, #0a7b6e 0%, #0d9488 55%, #14b8a6 100%)', boxShadow: '0 10px 30px rgba(13,148,136,0.25)' }}>
        {/* Top: brand and the medical plus */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px 8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {/* PNG, not SVG: the saved and printed picture draws it the same. */}
            <img src="/icon-192.png" alt="" width={28} height={28} style={{ borderRadius: 7, display: 'block' }} />
            <div>
              <div style={{ fontWeight: 800, fontSize: 15, lineHeight: '18px', letterSpacing: 0.2 }}>Vyasa</div>
              <div style={{ fontSize: 9.5, lineHeight: '12px', fontWeight: 700, letterSpacing: 1.6, opacity: 0.85 }}>HEALTH CARD</div>
            </div>
          </div>
          <div aria-hidden style={{ width: 30, height: 30, borderRadius: 8, background: '#fff', position: 'relative' }}>
            <div style={{ position: 'absolute', left: 12, top: 6, width: 6, height: 18, borderRadius: 2, background: '#e11d48' }} />
            <div style={{ position: 'absolute', left: 6, top: 12, width: 18, height: 6, borderRadius: 2, background: '#e11d48' }} />
          </div>
        </div>

        {/* Who, and the QR */}
        <div style={{ display: 'flex', gap: 12, padding: '4px 14px 10px', alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 19, fontWeight: 800, lineHeight: 1.15, wordBreak: 'break-word' }}>{face.name}</div>
            {who && <div style={{ fontSize: 12, opacity: 0.9, marginTop: 2 }}>{who}</div>}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
              <div style={{ background: '#fff', color: '#be123c', borderRadius: 10, width: 56, height: 44, boxSizing: 'border-box', paddingTop: 5, textAlign: 'center', flex: 'none' }}>
                <div style={{ fontSize: 8.5, lineHeight: '11px', height: 11, fontWeight: 800, letterSpacing: 1, color: '#64748b' }}>BLOOD</div>
                <div style={{ fontSize: 18, lineHeight: '22px', height: 22, fontWeight: 900 }}>{face.bloodGroup || '—'}</div>
              </div>
              {face.healthId && (
                <div style={{ lineHeight: 1.15 }}>
                  <div style={{ fontSize: 8.5, fontWeight: 800, letterSpacing: 1, opacity: 0.8 }}>VYASA HEALTH ID</div>
                  <div style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontWeight: 800, fontSize: 14, letterSpacing: 0.5, whiteSpace: 'nowrap' }}>{face.healthId}</div>
                </div>
              )}
            </div>
          </div>
          {qrUrl && (
            <div style={{ background: '#fff', borderRadius: 10, padding: 5, flex: 'none', textAlign: 'center' }}>
              {qr ? <img src={qr} alt="QR code" width={84} height={84} style={{ display: 'block' }} /> : <div style={{ width: 84, height: 84 }} />}
              <div style={{ fontSize: 7.5, fontWeight: 700, color: '#0f766e', marginTop: 2 }}>SCAN IN EMERGENCY</div>
            </div>
          )}
        </div>

        {/* Medical essentials */}
        <div style={{ background: 'rgba(255,255,255,0.97)', color: '#0f172a', padding: '9px 14px 10px', fontSize: 12, lineHeight: 1.35 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <span style={{ fontWeight: 800, color: '#be123c', flex: 'none' }}>Allergies:</span>
            <span style={{ color: face.allergies.length ? '#be123c' : '#64748b', fontWeight: face.allergies.length ? 700 : 500 }}>
              {face.allergies.length ? face.allergies.join(', ') : 'None known'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 3 }}>
            <span style={{ fontWeight: 800, color: '#0f766e', flex: 'none' }}>Conditions:</span>
            <span style={{ color: face.conditions.length ? '#0f172a' : '#64748b' }}>{face.conditions.length ? face.conditions.join(', ') : 'None noted'}</span>
          </div>
          {(face.emergencyName || face.emergencyPhone) && (
            <div style={{ display: 'flex', gap: 6, marginTop: 3 }}>
              <span style={{ fontWeight: 800, color: '#0f766e', flex: 'none' }}>In emergency call:</span>
              <span style={{ fontWeight: 700 }}>{[face.emergencyName, face.emergencyPhone].filter(Boolean).join(' · ')}</span>
            </div>
          )}
        </div>
      </div>
    );
  });
