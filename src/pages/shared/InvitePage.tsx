import { InviteHub } from '@/components/invite/InviteHub';
import { useAuthStore } from '@/store/useAuthStore';

const DOCTOR_ROLES = ['doctor', 'clinic_admin'];

/** Doctors and clinic teams: invite colleagues, share the booking page. */
export default function InvitePage() {
  const user = useAuthStore(s => s.user);
  const doctor = DOCTOR_ROLES.includes(user?.role ?? '');
  const name = user?.name ?? '';
  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Invite & share</h1>
        <p className="text-sm text-slate-500">Bring colleagues onto Vyasa and send patients to your booking page — your personal link keeps count.</p>
      </div>
      <InviteHub variant={doctor ? 'doctor' : 'staff'} name={doctor && !/^\s*dr\b/i.test(name) ? `Dr ${name}` : name} />
    </div>
  );
}
