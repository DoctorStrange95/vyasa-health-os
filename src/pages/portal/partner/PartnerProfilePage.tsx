import { useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { usePartner } from '@/lib/partnerContext';
import { partnerProblem, portalApi, shopDetailsMissing, type PartnerInfo } from '@/lib/portal';
import { PartnerDetailsFields } from '@/components/portal/PartnerDetailsFields';
import { StaffLock } from '@/components/portal/StaffLock';

/** The business details: name, licence, location, hours and home service. */
export default function PartnerProfilePage() {
  const { account, partner, setPartner, lab, staff, actingAs } = usePartner();
  const [draft, setDraft] = useState<PartnerInfo | null>(partner);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(partner);

  async function save() {
    if (!draft) return;
    const problem = partnerProblem(draft);
    if (problem) {
      setTried(true); setError(problem);
      requestAnimationFrame(() => (document.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus());
      return;
    }
    setError(''); setNote(''); setBusy(true);
    try {
      const p = await portalApi.savePartner(draft);
      setPartner(p); setDraft(p); setNote('Saved');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  }

  if (!draft) return <div className="card p-5 text-sm text-slate-600">Business details not found. Please write to support@vyasaa.com.</div>;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">{lab ? 'Lab profile' : 'Pharmacy profile'}</h1>
        <p className="text-sm text-slate-500">{actingAs ? 'Run by your clinic' : `Signed in as ${account.email}`}. Patients see your name, address, phone and hours.</p>
      </div>
      {staff && <StaffLock what="edit the shop details and licence" />}
      {!staff && shopDetailsMissing(partner) && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900" role="status">
          <b>Add your phone number, {lab ? 'lab' : 'shop'} address and location to start.</b> Patients and doctors find you by them, and the rest of Vyasa opens once they're saved.
        </div>
      )}
      <section className="card p-4 sm:p-5">
        <fieldset disabled={staff} className="contents [&_input:disabled]:bg-slate-50 [&_select:disabled]:bg-slate-50 [&_textarea:disabled]:bg-slate-50 [&_input:disabled]:text-slate-600">
          <PartnerDetailsFields value={draft} onChange={setDraft} showErrors={tried} />
        </fieldset>
      </section>
      {!staff && <div className="sticky bottom-20 md:bottom-4 z-20">
        <div className="card p-3 flex items-center justify-end gap-3 shadow-lg">
          {error && <span className="text-sm text-red-600 mr-auto">{error}</span>}
          {note && !dirty && <span className="text-sm text-emerald-700 font-semibold">{note}</span>}
          {dirty && !error && <span className="text-sm text-slate-500">Unsaved changes</span>}
          <button type="button" className="btn-primary" disabled={!dirty || busy} onClick={save}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
          </button>
        </div>
      </div>}
    </div>
  );
}
