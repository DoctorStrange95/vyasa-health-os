import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Inbox, Loader2, Save } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { partnerProblem, portalApi, type PartnerInfo, type PortalAccount } from '@/lib/portal';
import { LabTestsEditor, PartnerDetailsFields } from '@/components/portal/PartnerDetailsFields';
import { PortalHeader } from './PortalParts';

/** A pharmacy's or lab's home: approval status, business details and (labs) the test price list. */
export default function PartnerHomePage() {
  const role = useAuthStore(s => s.user?.role);
  const [account, setAccount] = useState<PortalAccount | null>(null);
  const [saved, setSaved] = useState<PartnerInfo | null>(null);
  const [draft, setDraft] = useState<PartnerInfo | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    let alive = true;
    portalApi.me().then(m => {
      if (!alive) return;
      setAccount(m.account); setSaved(m.partner ?? null); setDraft(m.partner ?? null);
      useAuthStore.setState({ approvalStatus: m.account.approvalStatus as 'approved' | 'pending' });
    }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load your account'); });
    return () => { alive = false; };
  }, []);

  const lab = (draft?.kind ?? role) === 'lab';
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(saved);

  async function save() {
    if (!draft) return;
    const problem = partnerProblem(draft);
    if (problem) { setError(problem); return; }
    setError(''); setNote(''); setBusy(true);
    try {
      const p = await portalApi.savePartner(draft);
      setSaved(p); setDraft(p); setNote('Saved');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  }

  const status = account?.approvalStatus;
  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <PortalHeader subtitle={lab ? 'Lab account' : 'Pharmacy account'} />
      <main className="max-w-4xl mx-auto px-4 py-6 space-y-5">
        {status === 'pending' && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex gap-3 text-sm text-amber-900">
            <Clock className="w-5 h-5 flex-none text-amber-600" />
            <div><b>Waiting for verification.</b> We check your {lab ? 'registration' : 'drug licence'} before patients can see you — you'll get an email once it's done.
              Meanwhile, complete your details{lab ? ' and test price list' : ''} below.</div>
          </div>
        )}
        {status === 'approved' && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 flex gap-2 text-sm text-emerald-800">
            <CheckCircle2 className="w-5 h-5 flex-none" /> Verified — your {lab ? 'lab' : 'pharmacy'} is active on Vyasa.
          </div>
        )}
        {status === 'rejected' && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 flex gap-2 text-sm text-red-800">
            <AlertCircle className="w-5 h-5 flex-none" /> Verification was not successful. Please write to support@vyasaa.com.
          </div>
        )}

        <section className="card p-4 sm:p-5">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><Inbox className="w-5 h-5 text-teal-600" /> Orders</h2>
          <p className="text-sm text-slate-500 mt-1">{lab
            ? 'Test bookings from patients and doctors will appear here.'
            : 'Prescriptions sent by patients will appear here.'} This is being built next.</p>
        </section>

        {!draft && !error && <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
        {draft && (
          <>
            <section className="card p-4 sm:p-5">
              <h2 className="font-bold text-slate-900 mb-3">{lab ? 'Lab details' : 'Pharmacy details'}</h2>
              <PartnerDetailsFields value={draft} onChange={setDraft} />
            </section>
            {lab && (
              <section className="card p-4 sm:p-5">
                <h2 className="font-bold text-slate-900">Tests & prices</h2>
                <p className="text-xs text-slate-500 mb-3">Patients see these prices when they choose a lab.</p>
                <LabTestsEditor tests={draft.tests} onChange={tests => setDraft({ ...draft, tests })} />
              </section>
            )}
          </>
        )}
        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      </main>

      {draft && (
        <div className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200">
          <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-end gap-3">
            {note && !dirty && <span className="text-sm text-emerald-700 font-semibold">{note}</span>}
            {dirty && <span className="text-sm text-slate-500">Unsaved changes</span>}
            <button type="button" className="btn-primary" disabled={!dirty || busy} onClick={save}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
