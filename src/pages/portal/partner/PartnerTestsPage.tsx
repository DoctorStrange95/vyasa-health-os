import { useState } from 'react';
import { FileText, Loader2, Save } from 'lucide-react';
import { usePartner } from '@/lib/partnerContext';
import { portalApi, type LabTest } from '@/lib/portal';
import { LabTestsEditor } from '@/components/portal/PartnerDetailsFields';
import { StaffLock } from '@/components/portal/StaffLock';
import { LabReportSettings } from '@/components/lab/LabReportSettings';
import { benchApi, forgetBenchCache, type Bench } from '@/lib/labBench';

/** The lab's test list and prices — patients see these when they choose a lab. */
export default function PartnerTestsPage() {
  const { partner, setPartner, staff } = usePartner();
  const [tests, setTests] = useState<LabTest[]>(partner?.tests ?? []);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const dirty = JSON.stringify(tests) !== JSON.stringify(partner?.tests ?? []);
  // The lab's printed report: letterhead, signatures, own pad, saved test formats.
  const [bench, setBench] = useState<Bench | null>(null);
  const [benchErr, setBenchErr] = useState('');
  const [opening, setOpening] = useState(false);
  async function openReportSettings() {
    setOpening(true); setBenchErr('');
    try { setBench((await benchApi.load(1)).bench); }
    catch (e) { setBenchErr(e instanceof Error ? e.message : 'Could not open the report settings'); }
    finally { setOpening(false); }
  }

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
      <section className="card p-4 flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[220px]">
          <div className="font-semibold text-slate-900">Lab reports</div>
          <div className="text-sm text-slate-500">Your logo, address and pathologist’s signature on printed reports, or printing on your own pad. Saved test formats and normal ranges are here too.</div>
        </div>
        <button type="button" className="btn-secondary" onClick={openReportSettings} disabled={opening}>
          {opening ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />} Report settings
        </button>
        {benchErr && <p className="basis-full text-sm text-red-600">{benchErr}</p>}
      </section>
      {bench && <LabReportSettings bench={bench} onClose={() => setBench(null)} onSaved={() => { forgetBenchCache(); setBench(null); setNote('Report settings saved'); }} />}
      {staff && <StaffLock what="change tests and prices" />}
      <section className="card p-4 sm:p-5"><fieldset disabled={staff} className="contents [&_input:disabled]:bg-slate-50 [&_select:disabled]:bg-slate-50 [&_textarea:disabled]:bg-slate-50 [&_input:disabled]:text-slate-600"><LabTestsEditor tests={tests} onChange={setTests} /></fieldset></section>
      {!staff && <div className="sticky bottom-20 md:bottom-4 z-20">
        <div className="card p-3 flex items-center justify-end gap-3 shadow-lg">
          {error && <span className="text-sm text-red-600 mr-auto">{error}</span>}
          {note && !dirty && <span className="text-sm text-emerald-700 font-semibold">{note}</span>}
          {dirty && <span className="text-sm text-slate-500">Unsaved changes</span>}
          <button type="button" className="btn-primary" disabled={!dirty || busy} onClick={save}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
          </button>
        </div>
      </div>}
    </div>
  );
}
