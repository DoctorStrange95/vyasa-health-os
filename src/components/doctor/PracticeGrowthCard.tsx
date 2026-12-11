import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BellRing, CalendarCheck, QrCode, Smartphone } from 'lucide-react';
import { inviteApi } from '@/lib/invites';

type Practice = Awaited<ReturnType<typeof inviteApi.practice>>;

/** "Your patients on Vyasa": how many use it, and what it brought the doctor this month. */
export function PracticeGrowthCard() {
  const [d, setD] = useState<Practice | null>(null);
  useEffect(() => {
    let alive = true;
    inviteApi.practice().then(r => { if (alive) setD(r); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!d) return null;
  const pct = d.patientsSeen ? Math.round((d.patientsOnVyasa / d.patientsSeen) * 100) : 0;

  return (
    <section className="rounded-2xl border border-teal-100 bg-gradient-to-br from-teal-50 via-white to-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-[220px] flex-1">
          <div className="text-xs font-bold uppercase tracking-wide text-teal-700">Your patients on Vyasa</div>
          <div className="mt-1 text-slate-900">
            <span className="text-3xl font-black tabular-nums">{d.patientsOnVyasa}</span>
            <span className="text-sm text-slate-600"> of {d.patientsSeen} patient{d.patientsSeen === 1 ? '' : 's'} you've seen</span>
          </div>
          <div className="mt-2 h-2 rounded-full bg-teal-100 overflow-hidden" role="img" aria-label={`${pct}% of your patients use Vyasa`}>
            <div className="h-full rounded-full bg-teal-600" style={{ width: `${Math.max(pct, d.patientsOnVyasa ? 3 : 0)}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-slate-500">They get your prescriptions on their phone, follow-up reminders, and book you online.</p>
        </div>
        <Link to="/app/invite" className="btn-secondary btn-sm"><QrCode className="w-3.5 h-3.5" /> Grow this <ArrowRight className="w-3.5 h-3.5" /></Link>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {[
          { Icon: Smartphone, value: d.fromPrescriptions, label: 'joined from your prescription QR' },
          { Icon: CalendarCheck, value: d.bookedOnline30d, label: 'booked you online · 30 days' },
          { Icon: BellRing, value: d.reminders30d, label: 'follow-up reminders sent · 30 days' },
        ].map(({ Icon, value, label }) => (
          <div key={label} className="rounded-xl bg-white border border-slate-100 p-2.5">
            <Icon className="w-4 h-4 text-teal-600" />
            <div className="text-xl font-black text-slate-900 tabular-nums mt-1">{value}</div>
            <div className="text-[11px] leading-tight text-slate-500">{label}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
