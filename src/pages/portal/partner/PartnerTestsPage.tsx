import { useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { usePartner } from '@/lib/partnerContext';
import { portalApi, type LabTest } from '@/lib/portal';
import { LabTestsEditor } from '@/components/portal/PartnerDetailsFields';

/** The lab's test list and prices — patients see these when they choose a lab. */
export default function PartnerTestsPage() {
  const { partner, setPartner } = usePartner();
  const [tests, setTests] = useState<LabTest[]>(partner?.tests ?? []);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const dirty = JSON.stringify(tests) !== JSON.stringify(partner?.tests ?? []);

  async function save() {
    if (!partner) return;
    setBusy(true); setError(''); setNote('');
    try {
      const p = await portalApi.savePartner({ ...partner, tests });
      setPartner(p); setTests(p.tests); setNote('Saved');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Tests & prices</h1>
        <p className="text-sm text-slate-500">Patients see these prices when they choose a lab, and orders are priced from this list.</p>
      </div>
      <section className="card p-4 sm:p-5"><LabTestsEditor tests={tests} onChange={setTests} /></section>
      <div className="sticky bottom-20 md:bottom-4 z-20">
        <div className="card p-3 flex items-center justify-end gap-3 shadow-lg">
          {error && <span className="text-sm text-red-600 mr-auto">{error}</span>}
          {note && !dirty && <span className="text-sm text-emerald-700 font-semibold">{note}</span>}
          {dirty && <span className="text-sm text-slate-500">Unsaved changes</span>}
          <button type="button" className="btn-primary" disabled={!dirty || busy} onClick={save}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
          </button>
        </div>
      </div>
    </div>
  );
}
