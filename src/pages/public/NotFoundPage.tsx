import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { openInLatestVersion } from '@/lib/staleBuild';

/**
 * An address the app does not know. First it gets the newest version of the app (a phone may
 * still run a saved older copy that lacks newer pages); if the address is still unknown, it says
 * so plainly — never a blank page.
 */
export default function NotFoundPage() {
  const { pathname } = useLocation();
  const [updating] = useState(() => openInLatestVersion());
  const card = /health-?card/i.test(pathname);

  if (updating) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 text-sm text-slate-500">
        <Loader2 className="w-7 h-7 animate-spin text-teal-500" />
        Opening the latest Vyasa…
      </div>
    );
  }
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="card max-w-sm w-full p-6 text-center space-y-3">
        <img src="/logo.svg" alt="" className="w-10 h-10 rounded-lg mx-auto" />
        <h1 className="font-bold text-slate-900">This page isn't in Vyasa</h1>
        <p className="text-sm text-slate-500">
          {card
            ? 'This health card link is incomplete. Scan the QR code on the card again, or type the Vyasa ID printed on it at the clinic.'
            : 'The link may be mistyped or no longer used.'}
        </p>
        <Link to="/" className="btn-primary w-full justify-center">Go to Vyasa</Link>
      </div>
    </div>
  );
}
