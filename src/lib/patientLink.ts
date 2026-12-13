import { api } from '@/lib/api';

/**
 * Open WhatsApp with the prescription, plus the patient's own sign-in link
 * (their records open without a form). The window opens at once, so phones
 * don't block it; the link is added if it can be made, else the message goes
 * as before.
 */
export async function whatsAppWithLink(patientId: string | undefined, phone: string | undefined, text: string): Promise<void> {
  const digits = (phone ?? '').replace(/\D/g, '').slice(-10);
  const to = digits.length === 10 ? `91${digits}` : '';
  const w = window.open('', '_blank');
  let msg = text;
  if (patientId) {
    try {
      const r = await api.post<{ url: string }>(`/patients/${encodeURIComponent(patientId)}/login-link`, {});
      msg += `\n\n📱 *Your prescriptions and reports on your phone:*\nTap to open — no form to fill:\n${r.url}`;
    } catch { /* send the prescription without the link */ }
  }
  const url = `https://wa.me/${to}?text=${encodeURIComponent(msg)}`;
  if (w) w.location.href = url; else window.open(url, '_blank');
}
