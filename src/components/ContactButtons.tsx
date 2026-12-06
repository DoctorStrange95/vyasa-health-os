import { MessageCircle, Phone } from 'lucide-react';

/** Call or WhatsApp a patient (patient list, schedule, OPD). Greyed out when no phone is saved. */
export function ContactButtons({ phone, name, from }: { phone?: string; name: string; from?: string }) {
  const digits = (phone ?? '').replace(/\D/g, '');
  const ok = digits.length >= 10;
  // WhatsApp needs the country code; Indian numbers are usually saved as 10 digits.
  const wa = digits.length === 10 ? `91${digits}` : digits;
  const hello = `Namaste ${name.split(' ')[0]}, this is ${from ? `${from}'s clinic` : 'your clinic'}.`;
  const cls = 'inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors';
  if (!ok) {
    return (
      <span className="inline-flex gap-1.5" title="No phone number saved for this patient">
        <span className={`${cls} border-slate-200 text-slate-300`}><Phone className="w-3.5 h-3.5" /></span>
        <span className={`${cls} border-slate-200 text-slate-300`}><MessageCircle className="w-3.5 h-3.5" /></span>
      </span>
    );
  }
  return (
    <span className="inline-flex gap-1.5">
      <a href={`tel:${digits.length === 10 ? `+91${digits}` : `+${digits}`}`} title={`Call ${phone}`} aria-label={`Call ${name}`}
        className={`${cls} border-slate-200 text-slate-600 hover:bg-slate-50`}><Phone className="w-3.5 h-3.5" /></a>
      <a href={`https://wa.me/${wa}?text=${encodeURIComponent(hello)}`} target="_blank" rel="noopener noreferrer" title={`WhatsApp ${phone}`} aria-label={`WhatsApp ${name}`}
        className={`${cls} border-emerald-200 text-emerald-600 bg-emerald-50 hover:bg-emerald-100`}><MessageCircle className="w-3.5 h-3.5" /></a>
    </span>
  );
}
