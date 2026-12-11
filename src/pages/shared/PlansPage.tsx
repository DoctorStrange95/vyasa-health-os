import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, MessageSquare, Sparkles, Star } from 'lucide-react';
import { FREE_UNTIL_LABEL } from '@/lib/pro';

/**
 * Plans: during prelaunch everything is free. What goes into Free and Pro is
 * still being decided with doctors, so the comparison says "coming soon"
 * rather than promising details that may change.
 */
export default function PlansPage() {
  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Plans</h1>
        <p className="text-sm text-slate-500">What you get today, and what's coming in January.</p>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {/* Now */}
        <section className="rounded-3xl border-2 border-emerald-300 bg-white p-5 relative">
          <span className="absolute -top-3 left-5 rounded-full bg-emerald-600 text-white text-[11px] font-bold px-2.5 py-0.5">Your plan now</span>
          <div className="flex items-center gap-2 text-emerald-700 font-bold"><Sparkles className="w-4 h-4" /> Prelaunch</div>
          <div className="mt-2 text-3xl font-black text-slate-900">Free</div>
          <div className="text-sm text-slate-500">until {FREE_UNTIL_LABEL}</div>
          <ul className="mt-4 space-y-2 text-sm text-slate-700">
            {['Every feature unlocked', 'No payment, no card needed', 'Nothing is charged automatically'].map(t => (
              <li key={t} className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 flex-none" />{t}</li>
            ))}
          </ul>
        </section>

        {/* January */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 relative">
          <span className="absolute -top-3 left-5 rounded-full bg-amber-400 text-slate-900 text-[11px] font-bold px-2.5 py-0.5">From 1 January</span>
          <div className="flex items-center gap-2 text-amber-700 font-bold"><Star className="w-4 h-4 fill-amber-400 text-amber-400" /> Vyasa Pro</div>
          <div className="mt-2 flex items-baseline gap-2">
            <s className="text-lg font-semibold text-slate-400">₹999</s>
            <span className="text-3xl font-black text-slate-900">₹499</span>
            <span className="text-sm text-slate-500">/ month</span>
          </div>
          <div className="text-sm text-slate-500">Launch price</div>
          <p className="mt-4 text-sm text-slate-600">A free plan will continue too. You choose if and when to take Pro.</p>
        </section>
      </div>

      {/* Comparison: coming soon */}
      <section className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-3">
        <Clock className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="font-bold text-slate-900">Full plan comparison — coming soon</h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          We're deciding what goes into Free and Pro together with doctors, so no one loses what they rely on.
          You'll see the full comparison here well before January.
        </p>
        <Link to="/app/feedback" className="btn-secondary inline-flex">
          <MessageSquare className="w-4 h-4" /> Tell us what matters to you
        </Link>
      </section>
    </div>
  );
}
