import { api } from '@/lib/api';
import { inviteApi, joinLine } from '@/lib/invites';

// The sender's own "join Vyasa" link (their referral), fetched once.
let joinUrl: Promise<string> | null = null;
const myJoinUrl = () => (joinUrl ??= inviteApi.me().then(d => d.joinUrl ?? '').catch(() => ''));

const asDataUrl = (f: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(f);
});

/**
 * Open WhatsApp — straight to the patient's chat when their mobile is known — with the
 * prescription, a link to the prescription PDF, the patient's own sign-in link (records open
 * without a form) and the "join Vyasa" link. WhatsApp links can't carry a file, so the PDF goes
 * as a private link (90 days). The window opens at once, so phones don't block it; anything that
 * can't be made is left out and the message still goes.
 */
export async function whatsAppWithLink(
  patientId: string | undefined, phone: string | undefined, text: string,
  opts: { makePdf?: () => Promise<File | null> } = {},
): Promise<void> {
  const digits = (phone ?? '').replace(/\D/g, '').slice(-10);
  const to = digits.length === 10 ? `91${digits}` : '';
  const w = window.open('', '_blank');
  try { w?.document.write('<p style="font-family:sans-serif;padding:24px;color:#334155">Preparing the prescription for WhatsApp…</p>'); } catch { /* fine */ }

  const [pdfUrl, loginUrl, join] = await Promise.all([
    (async () => {
      if (!patientId || !opts.makePdf) return '';
      try {
        const file = await opts.makePdf();
        if (!file) return '';
        const r = await api.post<{ url: string }>(`/patients/${encodeURIComponent(patientId)}/rx-pdf`, { file: await asDataUrl(file), fileName: file.name });
        return r.url;
      } catch { return ''; }
    })(),
    patientId ? api.post<{ url: string }>(`/patients/${encodeURIComponent(patientId)}/login-link`, {}).then(r => r.url).catch(() => '') : Promise.resolve(''),
    myJoinUrl(),
  ]);

  let msg = text;
  if (pdfUrl) msg += `\n\n📄 *Prescription (PDF):*\n${pdfUrl}`;
  if (loginUrl) msg += `\n\n📱 *Your prescriptions, reports and profile on Vyasa* — tap to open, no form to fill:\n${loginUrl}`;
  if (join) msg += `\n\n${joinLine(join)}`;
  const url = `https://wa.me/${to}?text=${encodeURIComponent(msg)}`;
  if (w) w.location.href = url; else window.open(url, '_blank');
}

/** The "join Vyasa" line for other messages (empty if it can't be had). */
export async function joinVyasaLine(): Promise<string> {
  const j = await myJoinUrl();
  return j ? joinLine(j) : '';
}
