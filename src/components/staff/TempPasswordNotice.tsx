import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { api } from '@/lib/api';

/** Signed in with a temporary password the clinic gave? Ask to choose their own (Profile → Security). */
export function TempPasswordNotice() {
  const [temp, setTemp] = useState(false);
  const here = useLocation();
  useEffect(() => {
    let alive = true;
    api.get<{ passwordSet?: boolean }>('/auth/me').then(r => { if (alive) setTemp(r?.passwordSet === false); }).catch(() => {});
    return () => { alive = false; };
  }, [here.pathname]);
  if (!temp || (here.pathname === '/app/profile' && here.search.includes('tab=security'))) return null;
  return (
    <div className="mx-4 mt-3 lg:mx-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 flex flex-wrap items-center gap-3 text-sm text-amber-900">
      <KeyRound className="w-4 h-4 flex-none" />
      <span className="flex-1">You're using a temporary password from your clinic. Choose your own so only you can sign in.</span>
      <Link to="/app/profile?tab=security" className="btn-primary btn-sm">Change password</Link>
    </div>
  );
}
