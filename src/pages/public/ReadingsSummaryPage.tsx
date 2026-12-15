import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { HeartPulse, Loader2 } from 'lucide-react';
import { readingsApi, type Reading } from '@/lib/readings';
import { ReadingsBoard } from '@/components/readings/ReadingsBoard';

/** "Show my readings": a patient's home readings, shared for one consultation (link valid 30 days). */
export default function ReadingsSummaryPage() {
  const { token = '' } = useParams();
  const [d, setD] = useState<{ name: string; age: number | null; sex: string; days: number; sharedAt: string; readings: Reading[] } | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    readingsApi.publicSummary(token).then(r => { if (alive) setD(r); }).catch(e => { if (alive) setErr(e instanceof Error ? e.message : 'This link is not valid'); });
    return () => { alive = false; };
  }, [token]);
  if (!d && !err) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-teal-500" /></div>;
  return (
    <div className="min-h-screen bg-slate-50">
      <main className="max-w-3xl mx-auto px-4 py-6 space-y-4">
        <div className="flex items-center gap-2"><img src="/logo.svg" alt="" className="w-8 h-8 rounded-lg" /><span className="text-lg font-extrabold text-slate-900">Vyasa</span></div>
        {d ? (
          <>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2"><HeartPulse className="w-6 h-6 text-teal-600" /> {d.name}'s home readings</h1>
              <p className="text-sm text-slate-600">{[d.age ? `${d.age} y` : '', d.sex].filter(Boolean).join(' · ')}{d.age || d.sex ? ' · ' : ''}last {d.days} days · shared {new Date(d.sharedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</p>
            </div>
            <ReadingsBoard readings={d.readings} days={d.days} />
          </>
        ) : (
          <div className="rounded-3xl bg-white border border-slate-200 p-6 text-center space-y-3">
            <h1 className="text-lg font-bold text-slate-900">This link can't be opened</h1>
            <p className="text-sm text-slate-600">{err}</p>
            <Link to="/login" className="btn-secondary inline-flex">Sign in to Vyasa</Link>
          </div>
        )}
      </main>
    </div>
  );
}
