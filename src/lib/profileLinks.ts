// ─── Links on a doctor's public page ─────────────────────────────────────────
// Doctors paste their Google Maps / business page, website, LinkedIn,
// Instagram, Facebook… Each gets the right name instead of "Google Maps".

export type LinkKind = 'maps' | 'linkedin' | 'instagram' | 'facebook' | 'youtube' | 'x' | 'practo' | 'website';
export interface ProfileLink { url: string; kind: LinkKind; label: string; host: string }

const KINDS: [RegExp, LinkKind, string][] = [
  [/(^|\.)(maps\.app\.goo\.gl|goo\.gl|g\.page|g\.co|business\.google\.com)$|^(www\.)?google\.[a-z.]+$/i, 'maps', 'View on Google Maps'],
  [/(^|\.)linkedin\.com$/i, 'linkedin', 'LinkedIn profile'],
  [/(^|\.)instagram\.com$/i, 'instagram', 'Instagram'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/i, 'facebook', 'Facebook page'],
  [/(^|\.)(youtube\.com|youtu\.be)$/i, 'youtube', 'YouTube channel'],
  [/(^|\.)(x\.com|twitter\.com)$/i, 'x', 'X (Twitter)'],
  [/(^|\.)practo\.com$/i, 'practo', 'Practo profile'],
];

/** One link, named by where it goes (only http/https links are used). */
export function readLink(raw: string): ProfileLink | null {
  const text = raw.trim();
  if (!text) return null;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
  const host = u.hostname.replace(/^www\./i, '');
  // google.com counts as Maps only for /maps links
  for (const [re, kind, label] of KINDS) {
    if (!re.test(u.hostname)) continue;
    if (kind === 'maps' && /google\./i.test(u.hostname) && !/^\/maps/i.test(u.pathname) && !/^(maps|business)\./i.test(u.hostname)) break;
    return { url: u.toString(), kind, label, host };
  }
  return { url: u.toString(), kind: 'website', label: 'Visit website', host };
}

/** Up to 3 links, separated by spaces, commas or new lines. */
export function readLinks(text: string | null | undefined): ProfileLink[] {
  const out: ProfileLink[] = [];
  for (const part of String(text ?? '').split(/[\s,]+/)) {
    const l = readLink(part);
    if (l && !out.some(o => o.url === l.url)) out.push(l);
    if (out.length === 3) break;
  }
  return out;
}
