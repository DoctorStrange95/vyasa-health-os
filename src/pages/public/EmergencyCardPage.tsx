import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Loader2, Phone, Pill, ShieldAlert } from 'lucide-react';
import { HealthCardFace } from '@/components/portal/HealthCardFace';
import { healthCardApi, type CardFace, type CardMed } from '@/lib/portal';
import { useAuthStore } from '@/store/useAuthStore';

const CLINIC_ROLES = ['doctor', 'clinic_admin', 'clinic_manager', 'receptionist', 'admin', 'nurse'];

/**
 * What anyone sees when they scan a health card's QR: who this is, blood group, allergies,
 * conditions, medicines taken now (if the patient allows) and someone to call. Never records.
 * Signed-in clinic staff also get a way to open the person's record at their clinic.
 */
export default function EmergencyCardPage() {
  const { token = '' } = useParams();
  const [card, setCard] = useState<(CardFace & { meds: CardMed[] | null; updatedAt: string | null }) | null>(null);
  const [error, setError] = useState('');
  const user = useAuthStore(s => s.user);
  useEffect(() => {
    healthCardApi.emergency(token).then(setCard).catch(e => setError(e instanceof Error ? e.message : 'This health card could not be opened'));
  }, [token]);
  const tel = card?.emergencyPhone ? `tel:${card.emergencyPhone.replace(/[^\d+]/g, '')}` : '';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-rose-600 text-white">
        <div className="max-w-xl mx-auto px-4 py-3 flex items-center gap-2">
          <ShieldAlert className="w-5 h-5" />
          <div className="font-bold">Emergency health information</div>
        </div>
      </header>
      <main className="max-w-xl mx-auto px-4 py-5 space-y-4">
        {error ? (
          <div className="card p-5 text-center space-y-2">
            <p className="font-semibold text-slate-900">{error}</p>
            <p className="text-sm text-slate-500">The person may have turned this card off or made a new one.</p>
          </div>
        ) : !card ? (
          <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>
        ) : (
          <>
            <div className="flex justify-center"><HealthCardFace face={card} /></div>
            {tel && (
              <a href={tel} className="btn-primary w-full justify-center !py-3 text-base">
                <Phone className="w-5 h-5" /> Call {card.emergencyName || 'emergency contact'}
              </a>
            )}
            {card.meds && (
              <section className="card p-4">
                <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-2"><Pill className="w-4 h-4 text-teal-600" /> Medicines taken now</h2>
                {card.meds.length ? (
                  <ul className="divide-y divide-slate-100">
                    {card.meds.map(m => (
                      <li key={m.drug} className="py-1.5 text-sm">
                        <b className="text-slate-900">{m.drug}</b> {[m.dose, m.frequency, m.route].filter(Boolean).join(' · ')}
                        {m.by && <span className="text-xs text-slate-500"> — {m.by}</span>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-slate-500">None on record in Vyasa.</p>}
              </section>
            )}
            {user && CLINIC_ROLES.includes(user.role) && card.healthId && (
              <Link to={`/app/connect?hid=${encodeURIComponent(card.healthId)}`} className="btn-secondary w-full justify-center">
                Open {card.name.split(' ')[0]}'s record at your clinic
              </Link>
            )}
            <p className="text-xs text-slate-500 text-center">
              Shared by {card.name.split(' ')[0]} through their Vyasa health card. This page does not show prescriptions or reports.
              {card.updatedAt && <> Updated {new Date(card.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.</>}
            </p>
          </>
        )}
        <div className="flex items-center justify-center gap-2 pt-2 text-xs text-slate-400">
          <img src="/logo.svg" alt="" className="w-4 h-4 rounded" /> Vyasa
        </div>
      </main>
    </div>
  );
}
