import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FileText, Loader2 } from 'lucide-react';
import { api } from '@/lib/api';

interface RxShare { fileName: string; date: string; doctor: string; clinic: string; url: string }

/** A prescription PDF sent on WhatsApp: big, simple, one button to open it. */
export default function RxLinkPage() {
  const { token = '' } = useParams();
  const [rx, setRx] = useState<RxShare | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    api.get<RxShare>(`/public/rx/${encodeURIComponent(token)}`)
      .then(r => { if (alive) setRx(r); })
      .catch(e => { if (alive) setErr(e instanceof Error ? e.message : 'This link is not valid'); });
    return () => { alive = false; };
  }, [token]);

  if (!rx && !err) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-teal-500" /></div>;
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-5">
      <div className="w-full max-w-sm rounded-3xl bg-white border border-slate-200 p-6 text-center space-y-4">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center"><FileText className="w-7 h-7" /></div>
        {rx ? (
          <>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Your prescription</h1>
              <p className="text-base text-slate-600 mt-1">
                {[rx.doctor, rx.clinic].filter(Boolean).join(' · ')}
                {rx.date ? <><br />{new Date(rx.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</> : null}
              </p>
            </div>
            <a href={rx.url} target="_blank" rel="noreferrer" className="btn-primary w-full justify-center text-lg py-3">Open prescription (PDF)</a>
            <p className="text-sm text-slate-500">To see all your prescriptions and reports, use the sign-in link in the same message.</p>
          </>
        ) : (
          <>
            <h1 className="text-lg font-bold text-slate-900">This link can't be opened</h1>
            <p className="text-sm text-slate-600">{err}</p>
            <Link to="/login" className="btn-secondary w-full justify-center">Sign in to Vyasa</Link>
          </>
        )}
      </div>
    </div>
  );
}
