import { forwardRef, useEffect, useId, useState } from 'react';
import QRCode from 'qrcode';
import type { CardFace } from '@/lib/portal';

const SEX: Record<string, string> = { M: 'Male', F: 'Female', Other: 'Other' };

/** The card is drawn at bank-card shape (85.6 × 54 mm) in these units. */
export const CARD_W = 344;
export const CARD_H = 217;

const SANS = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Roboto Mono", monospace';
const GOLD = '#e9d8a6';

/** A QR as a picture (made on this device; the link never leaves it). */
export function useQr(text: string | undefined, width = 300) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    if (!text) { setSrc(''); return; }
    QRCode.toDataURL(text, { margin: 1, width, errorCorrectionLevel: 'M', color: { dark: '#0b1f2a', light: '#ffffff' } })
      .then(u => { if (alive) setSrc(u); }).catch(() => { if (alive) setSrc(''); });
    return () => { alive = false; };
  }, [text, width]);
  return src;
}

/** The Vyasa logo as data, so the card's saved picture carries it too (a picture can't fetch files). */
let logoData: Promise<string> | null = null;
function useLogo() {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    logoData ??= fetch('/icon-192.png').then(r => r.blob()).then(b => new Promise<string>((ok, no) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result));
      fr.onerror = () => no(fr.error);
      fr.readAsDataURL(b);
    })).catch(() => { logoData = null; return ''; });
    logoData.then(u => { if (alive) setSrc(u); });
    return () => { alive = false; };
  }, []);
  return src;
}

/** An Indian mobile written the easy-to-read way (98765 43210 / +91 98765 43210); others as typed. */
function showPhone(raw?: string): string {
  const d = (raw ?? '').replace(/\D/g, '');
  if (d.length === 10) return `${d.slice(0, 5)} ${d.slice(5)}`;
  if (d.length === 12 && d.startsWith('91')) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  return raw ?? '';
}

/** How wide a text is drawn on the card, in card units. */
let ruler: CanvasRenderingContext2D | null = null;
function textWidth(text: string, size: number, weight: number): number {
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return text.length * size * 0.6;
  ruler.font = `${weight} ${size}px ${SANS}`;
  return ruler.measureText(text).width;
}

/** The largest size, from `size` down to `min`, at which the text fits the width. */
function fitSize(text: string, size: number, min: number, weight: number, width: number): number {
  let s = size;
  while (s > min && textWidth(text, s, weight) > width) s -= 0.5;
  return s;
}

/** A list on one line of the card: as many as fit the width, then "+N more". */
export function fitList(items: string[], width: number, size: number, weight: number): string {
  const fits = (t: string) => textWidth(t, size, weight) <= width;
  if (fits(items.join(', '))) return items.join(', ');
  for (let n = items.length - 1; n >= 1; n--) {
    const t = `${items.slice(0, n).join(', ')} +${items.length - n} more`;
    if (fits(t)) return t;
  }
  let first = items[0];
  const more = items.length > 1 ? ` +${items.length - 1} more` : '';
  while (first.length > 1 && !fits(`${first}…${more}`)) first = first.slice(0, -1);
  return `${first}…${more}`;
}

/**
 * The health card, wallet size: Vyasa logo and the medical plus, blood group on the gold chip,
 * the Health ID set like a card number, name, age/sex, the QR (opens the emergency page), and
 * below allergies (red), conditions and someone to call, each only when filled in.
 * Drawn as one picture (SVG), so it looks exactly the same on a screen of any size, as a saved
 * picture and in print. The ref is the <svg>; cardPicture() turns it into a PNG.
 */
export const HealthCardFace = forwardRef<SVGSVGElement, { face: CardFace; qrUrl?: string; className?: string }>(
  function HealthCardFace({ face, qrUrl, className }, ref) {
    const qr = useQr(qrUrl);
    const logo = useLogo();
    const id = useId().replace(/[^a-zA-Z0-9]/g, '');
    const u = (n: string) => `hc${id}${n}`;

    const who = [face.age != null ? `${face.age} yrs` : '', SEX[face.sex] ?? face.sex].filter(Boolean).join(' · ');
    const hasQr = !!qrUrl;
    const textW = hasQr ? 220 : 312;
    const nameSize = fitSize(face.name, 17, 11, 800, textW);
    const nameSqueeze = textWidth(face.name, nameSize, 800) > textW; // very long: pressed to the width
    const call = [face.emergencyName, showPhone(face.emergencyPhone)].filter(Boolean).join(' · ');
    // Only what the person has filled in; nothing at all → no panel, and the ID and name sit lower.
    const rows: { k: string; color: string; v: string; weight: number; vColor: string }[] = [];
    if (face.allergies.length) rows.push({ k: 'ALLERGIES', color: '#be123c', v: fitList(face.allergies, 246, 9.5, 800), weight: 800, vColor: '#be123c' });
    if (face.conditions.length) rows.push({ k: 'CONDITIONS', color: '#0d5650', v: fitList(face.conditions, 246, 9.5, 700), weight: 700, vColor: '#0b1f2a' });
    if (call) rows.push({ k: 'EMERGENCY', color: '#0d5650', v: call, weight: 700, vColor: '#0b1f2a' });
    const dy = rows.length ? 0 : 38;
    const nameY = (face.healthId ? 143 : 121) + dy;
    const rowY = 160 + (57 - rows.length * 14) / 2 + 10; // the rows, centred in the panel

    return (
      <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${CARD_W} ${CARD_H}`} role="img"
        aria-label={`Vyasa health card of ${face.name}`} className={className}
        style={{ display: 'block', width: '100%', maxWidth: CARD_W * 1.15, height: 'auto', filter: 'drop-shadow(0 12px 22px rgba(8,30,40,0.30))' }}>
        <defs>
          <clipPath id={u('card')}><rect width={CARD_W} height={CARD_H} rx={14} /></clipPath>
          <clipPath id={u('logo')}><rect x={16} y={13} width={24} height={24} rx={6} /></clipPath>
          <clipPath id={u('top')}><rect x={16} y={90 + dy} width={textW} height={70} /></clipPath>
          <clipPath id={u('vals')}><rect x={80} y={160} width={250} height={57} /></clipPath>
          <linearGradient id={u('bg')} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#0a1c27" /><stop offset="0.48" stopColor="#0b3438" /><stop offset="1" stopColor="#0d5650" />
          </linearGradient>
          <radialGradient id={u('glow')} cx="0.92" cy="-0.1" r="0.6">
            <stop offset="0" stopColor="#5eead4" stopOpacity="0.30" /><stop offset="1" stopColor="#5eead4" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={u('gold')} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f7ecc6" /><stop offset="0.45" stopColor="#d9b866" />
            <stop offset="0.7" stopColor="#f2e1a8" /><stop offset="1" stopColor="#c9a24f" />
          </linearGradient>
        </defs>

        <g clipPath={`url(#${u('card')})`} fontFamily={SANS}>
          {/* The card, light from the top right, and a faint heartbeat line */}
          <rect width={CARD_W} height={CARD_H} fill={`url(#${u('bg')})`} />
          <rect width={CARD_W} height={CARD_H} fill={`url(#${u('glow')})`} />
          <path d="M0 98 H120 L128 98 L134 86 L141 110 L149 72 L157 116 L163 98 H206 L212 92 L218 98 H344"
            fill="none" stroke="#5eead4" strokeOpacity="0.16" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />

          {/* Brand and the medical plus */}
          {logo && <image href={logo} x={16} y={13} width={24} height={24} clipPath={`url(#${u('logo')})`} />}
          <rect x={16.5} y={13.5} width={23} height={23} rx={5.5} fill="none" stroke="#fff" strokeOpacity="0.14" />
          <text x={47} y={24.5} fill="#fff" fontSize={12.5} fontWeight={800} letterSpacing={0.3}>Vyasa</text>
          <text x={47} y={34} fill={GOLD} fontSize={6.5} fontWeight={700} letterSpacing={2.2}>HEALTH CARD</text>
          <rect x={304} y={13} width={24} height={24} rx={6} fill="#e11d48" />
          <rect x={313.5} y={17.5} width={5} height={15} rx={1.5} fill="#fff" />
          <rect x={308.5} y={22.5} width={15} height={5} rx={1.5} fill="#fff" />

          {/* The gold chip: blood group */}
          <rect x={16} y={50} width={50} height={38} rx={7} fill={`url(#${u('gold')})`} stroke="#fff0c8" strokeOpacity="0.6" />
          <text x={41} y={60.5} textAnchor="middle" fill="#6b4f12" fontSize={5.5} fontWeight={800} letterSpacing={1.2}>BLOOD</text>
          {face.bloodGroup
            ? <text x={41} y={81} textAnchor="middle" fill="#8b1028" fontSize={17} fontWeight={900}>{face.bloodGroup}</text>
            : <text x={41} y={77.5} textAnchor="middle" fill="#6b4f12" fontSize={7.5} fontWeight={700}>Not known</text>}

          <g clipPath={`url(#${u('top')})`}>
            {/* Health ID, like a card number */}
            {face.healthId && <>
              <text x={16} y={104 + dy} fill={GOLD} fontSize={6} fontWeight={800} letterSpacing={1.6}>VYASA HEALTH ID</text>
              <text x={16} y={121 + dy} fill="#fff" fontFamily={MONO} fontSize={15} fontWeight={700} letterSpacing={1.8}>{face.healthId}</text>
            </>}
            {/* Who */}
            <text x={16} y={nameY} fill="#fff" fontSize={nameSize} fontWeight={800}
              {...(nameSqueeze ? { textLength: textW, lengthAdjust: 'spacingAndGlyphs' } : {})}>{face.name}</text>
            {who && <text x={16} y={nameY + 12} fill="#fff" fillOpacity="0.72" fontSize={8.5} letterSpacing={0.3}>{who}</text>}
          </g>

          {/* QR: opens the emergency page */}
          {hasQr && <>
            <rect x={244} y={48} width={84} height={93} rx={9} fill="#fff" />
            {qr && <image href={qr} x={249} y={53} width={74} height={74} />}
            <text x={286} y={135.5} textAnchor="middle" fill="#0b3438" fontSize={5.2} fontWeight={800} letterSpacing={0.6}>SCAN IN EMERGENCY</text>
          </>}

          {/* Medical essentials (only those filled in) */}
          {rows.length > 0 && <>
            <rect x={0} y={158} width={CARD_W} height={CARD_H - 158} fill="#fbfaf6" />
            <rect x={0} y={158} width={CARD_W} height={2} fill="#d9b866" />
            {rows.map((r, i) => (
              <text key={r.k} x={16} y={rowY - 1 + i * 14} fill={r.color} fontSize={6.5} fontWeight={800} letterSpacing={1.1}>{r.k}</text>
            ))}
            <g clipPath={`url(#${u('vals')})`}>
              {rows.map((r, i) => (
                <text key={r.k} x={82} y={rowY + i * 14} fill={r.vColor} fontSize={9.5} fontWeight={r.weight}>{r.v}</text>
              ))}
            </g>
          </>}
        </g>
      </svg>
    );
  });
