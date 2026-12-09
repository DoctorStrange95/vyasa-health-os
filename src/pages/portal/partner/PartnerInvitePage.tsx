import { InviteHub } from '@/components/invite/InviteHub';
import { useAuthStore } from '@/store/useAuthStore';

/** Pharmacies and labs: bring customers onto Vyasa. */
export default function PartnerInvitePage() {
  const name = useAuthStore(s => s.user?.name ?? '');
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Invite customers</h1>
        <p className="text-xs text-slate-500">Customers who join from your link can send you prescriptions from their phone</p>
      </div>
      <InviteHub variant="partner" name={name} />
    </div>
  );
}
