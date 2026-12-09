import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { PortalHeader } from './PortalParts';
import { InviteHub } from '@/components/invite/InviteHub';
import { useAuthStore } from '@/store/useAuthStore';

/** Patients: invite family and friends to Vyasa. */
export default function PatientInvitePage() {
  const name = useAuthStore(s => s.user?.name ?? '');
  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader subtitle="Patient account" />
      <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
        <div className="flex items-center gap-3">
          <Link to="/patient" className="p-2 -ml-2 rounded-lg hover:bg-slate-100 text-slate-600" aria-label="Back to home"><ArrowLeft className="w-5 h-5" /></Link>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">Invite family & friends</h1>
            <p className="text-xs text-slate-500">Share your personal link — it takes them a minute to join</p>
          </div>
        </div>
        <InviteHub variant="patient" name={name} />
      </main>
    </div>
  );
}
