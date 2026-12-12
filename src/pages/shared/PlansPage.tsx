import { Link } from 'react-router-dom';
import { BarChart3, Building2, CheckCircle2, MessageSquare, Sparkles, Star, Users } from 'lucide-react';
import { useAppSettings } from '@/hooks/useAppSettings';
import { freeUntilLabel } from '@/lib/appSettings';

/**
 * Plans: during prelaunch everything is free. Pro is for running a clinic —
 * the "My Clinic" tools carry a PRO tag in the menu. No price or start date is
 * shown until it is decided with doctors.
 */
const PRO_FEATURES = [
  { Icon: Users, title: 'My Team', text: 'Add doctors, nurses, reception, pharmacist and lab technician. Control everyone’s access, and see who is in and what each did today.' },
  { Icon: Building2, title: 'Your own clinic pharmacy & lab', text: 'Licence-verified on Vyasa. Patients near your clinic send prescription orders and test bookings; your team handles them.' },
  { Icon: BarChart3, title: 'Your clinic’s day at a glance', text: 'Appointments, waiting, collections, and pharmacy & lab sales — for one clinic or several branches.' },
];
export default function PlansPage() {
  const { freeUntil } = useAppSettings();
  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Plans</h1>
        <p className="text-sm text-slate-500">What you get today, and what's coming next.</p>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {/* Now */}
        <section className="rounded-3xl border-2 border-emerald-300 bg-white p-5 relative">
          <span className="absolute -top-3 left-5 rounded-full bg-emerald-600 text-white text-[11px] font-bold px-2.5 py-0.5">Your plan now</span>
          <div className="flex items-center gap-2 text-emerald-700 font-bold"><Sparkles className="w-4 h-4" /> Prelaunch</div>
          <div className="mt-2 text-3xl font-black text-slate-900">Free</div>
          <div className="text-sm text-slate-500">until {freeUntilLabel(freeUntil)}</div>
          <ul className="mt-4 space-y-2 text-sm text-slate-700">
            {['Every feature unlocked', 'No payment, no card needed', 'Nothing is charged automatically'].map(t => (
              <li key={t} className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 flex-none" />{t}</li>
            ))}
          </ul>
        </section>

        {/* Next */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 relative">
          <span className="absolute -top-3 left-5 rounded-full bg-amber-400 text-slate-900 text-[11px] font-bold px-2.5 py-0.5">Coming soon</span>
          <div className="flex items-center gap-2 text-amber-700 font-bold"><Star className="w-4 h-4 fill-amber-400 text-amber-400" /> Vyasa Pro</div>
          <div className="mt-2 text-2xl font-black text-slate-900">For doctors who run a clinic</div>
          <p className="mt-4 text-sm text-slate-600">Everything under <b>My Clinic</b> in your menu — look for the <span className="rounded px-1 py-px text-[10px] font-extrabold bg-gradient-to-r from-amber-400 to-orange-400 text-white">PRO</span> tag. A free plan continues too, and we'll tell you well before anything changes.</p>
        </section>
      </div>

      {/* What Pro adds */}
      <section className="rounded-3xl border border-amber-200 bg-gradient-to-b from-amber-50/60 to-white p-5 space-y-4">
        <div>
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><Star className="w-4 h-4 fill-amber-400 text-amber-400" /> What Pro will add</h2>
          <p className="text-sm text-slate-600">Free for you to use right now, until {freeUntilLabel(freeUntil)}.</p>
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          {PRO_FEATURES.map(({ Icon, title, text }) => (
            <div key={title} className="rounded-2xl bg-white border border-amber-100 p-4">
              <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center"><Icon className="w-5 h-5" /></span>
              <div className="mt-2 font-semibold text-slate-900">{title}</div>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">{text}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-100 pt-3">
          <p className="text-xs text-slate-500">More is being decided together with doctors, so no one loses what they rely on.</p>
          <Link to="/app/feedback" className="btn-secondary btn-sm inline-flex"><MessageSquare className="w-3.5 h-3.5" /> Tell us what matters to you</Link>
        </div>
      </section>
    </div>
  );
}
